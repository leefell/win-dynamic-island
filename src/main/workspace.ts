import {
  app,
  dialog,
  shell,
  safeStorage,
  powerMonitor,
  type BrowserWindow,
} from "electron";
import { realpath, stat } from "node:fs/promises";
import { extname, isAbsolute, join } from "node:path";
import { z } from "zod";
import { PRODUCTIVITY as C } from "../shared/channels";
import { ShortcutSchema, QuickCaptureSchema } from "../shared/workspace";
import type { Data } from "../shared/productivity";
import type { Storage } from "./storage";
import { readCalendar } from "./calendar";
import { CalendarService } from "./calendar/service";
import { GoogleProvider } from "./calendar/google";
import { ProtectedCalendarVault } from "./calendar/vault";

type Handle = (
  channel: string,
  fn: (value: unknown) => Promise<unknown> | unknown,
) => void;
// Product scope for v1. Re-enabling requires a development/release change;
// environment variables and stored account data cannot override this gate.
export const CALENDAR_ENABLED_IN_CURRENT_RELEASE = false;
const CALENDAR_PAUSED_MESSAGE =
  "Calendário adiado nesta versão. Meu dia reúne tarefas, prazos e lembretes.";
export function setupWorkspace(
  window: BrowserWindow,
  storage: Storage,
  handle: Handle,
  publish: (data: Data) => void,
) {
  const approvedApps = new Set<string>();
  const channels: string[] = [];
  const register: Handle = (channel, fn) => {
    channels.push(channel);
    handle(channel, fn);
  };
  const change = async (fn: (data: Data) => void) =>
    publish(await storage.transact(fn));
  register(C.capture, async (value) => {
    const capture = QuickCaptureSchema.parse(value),
      id = crypto.randomUUID();
    await change((data) => {
      if (capture.kind === "task")
        data.tasks.push({ id, title: capture.text, done: false });
      else
        data.notes.unshift({
          id,
          title: capture.text.split(/\r?\n/)[0].slice(0, 120),
          content: capture.text,
        });
    });
    return { id, kind: capture.kind };
  });
  register(C.shortcutPick, async () => {
    const picked = await dialog.showOpenDialog(window, {
      title: "Escolher aplicativo",
      properties: ["openFile"],
      filters: [{ name: "Aplicativos", extensions: ["exe"] }],
    });
    if (picked.canceled || !picked.filePaths[0]) return null;
    const path = await realpath(picked.filePaths[0]);
    if (
      !isAbsolute(path) ||
      extname(path).toLowerCase() !== ".exe" ||
      !(await stat(path)).isFile()
    )
      throw new Error("Escolha um executável .exe");
    if (approvedApps.size >= 100) approvedApps.clear();
    approvedApps.add(path);
    return path;
  });
  register(C.shortcutSave, async (value) => {
    const shortcut = ShortcutSchema.parse(value);
    if (shortcut.target.kind === "app") {
      const old = storage
        .snapshot()
        .shortcuts.find((s) => s.id === shortcut.id);
      if (
        !approvedApps.has(shortcut.target.path) &&
        !(
          old?.target.kind === "app" && old.target.path === shortcut.target.path
        )
      )
        throw new Error("Escolha o aplicativo pelo seletor");
    }
    await change((data) => {
      const index = data.shortcuts.findIndex((s) => s.id === shortcut.id);
      if (index < 0) data.shortcuts.push(shortcut);
      else data.shortcuts[index] = shortcut;
    });
  });
  register(C.shortcutDelete, async (value) => {
    const id = z.string().uuid().parse(value);
    await change((data) => {
      data.shortcuts = data.shortcuts.filter((s) => s.id !== id);
    });
  });
  register(C.shortcutOpen, async (value) => {
    const id = z.string().uuid().parse(value);
    const shortcut = storage.snapshot().shortcuts.find((s) => s.id === id);
    if (!shortcut) throw new Error("Atalho não encontrado");
    if (shortcut.target.kind === "action") return shortcut.target.action;
    if (shortcut.target.kind === "url")
      await shell.openExternal(shortcut.target.url);
    else {
      if (
        !isAbsolute(shortcut.target.path) ||
        extname(shortcut.target.path).toLowerCase() !== ".exe" ||
        !(await stat(shortcut.target.path)).isFile()
      )
        throw new Error("Aplicativo indisponível");
      const error = await shell.openPath(shortcut.target.path);
      if (error) throw new Error(error);
    }
    return null;
  });
  if (!CALENDAR_ENABLED_IN_CURRENT_RELEASE) {
    const paused = () => {
      throw new Error(CALENDAR_PAUSED_MESSAGE);
    };
    register(C.calendarConnect, paused);
    register(C.calendarRefresh, paused);
    register(C.calendarCancel, () => {});
    register(C.calendarStatus, () => ({
      googleAvailable: false,
      connecting: false,
      pending: false,
      message: CALENDAR_PAUSED_MESSAGE,
      nextAttemptAt: null,
    }));
    // Only an explicit cleanup command may touch preserved calendar records.
    // No provider is instantiated, hydrated or revoked by this local cleanup.
    register(C.calendarDisconnect, async () => {
      const cleanup = createCalendarService(false);
      try {
        await cleanup.disconnect();
      } finally {
        await cleanup.close();
      }
    });
    return { channels, close: async () => {} };
  }
  function createCalendarService(allowProvider: boolean) {
    const clientId = allowProvider
      ? process.env.ISLAND_GOOGLE_CLIENT_ID
      : undefined;
    return new CalendarService({
      snapshot: () => storage.snapshot().calendar,
      publish: async (calendar, valid) => {
        await change((data) => {
          if (valid()) data.calendar = calendar;
        });
      },
      readICS: readCalendar,
      vault: new ProtectedCalendarVault(
        join(app.getPath("userData"), "calendar-protected-v1.bin"),
        {
          available: () => safeStorage.isEncryptionAvailable(),
          encrypt: (value) => safeStorage.encryptStringAsync(value),
          decrypt: async (value) =>
            (await safeStorage.decryptStringAsync(value)).result,
        },
      ),
      provider: clientId
        ? new GoogleProvider(
            clientId,
            (url) => shell.openExternal(url),
            process.env.ISLAND_GOOGLE_DESKTOP_CLIENT_SECRET,
          )
        : undefined,
    });
  }
  const service = createCalendarService(true);
  register(C.calendarConnect, async (value) => {
    const provider = z.enum(["ics", "google"]).default("ics").parse(value);
    if (provider === "google") return service.connectGoogle();
    const picked = await dialog.showOpenDialog(window, {
      title: "Conectar calendário ICS",
      properties: ["openFile"],
      filters: [{ name: "Calendário", extensions: ["ics"] }],
    });
    if (!picked.canceled && picked.filePaths[0])
      await service.connectICS(await realpath(picked.filePaths[0]));
  });
  register(C.calendarRefresh, () => service.refresh());
  register(C.calendarDisconnect, () => service.disconnect());
  register(C.calendarCancel, () => service.cancelConnect());
  register(C.calendarStatus, () => service.getStatus());
  const tick = () => {
    const calendar = storage.snapshot().calendar,
      status = service.getStatus();
    if (
      status.nextAttemptAt !== null
        ? Date.now() >= status.nextAttemptAt
        : !calendar.updatedAt || Date.now() - calendar.updatedAt >= 15 * 60000
    )
      void service.refresh().catch(() => {});
  };
  const interval = setInterval(tick, 30000);
  powerMonitor.on("resume", tick);
  void service.start().catch(() => {});
  return {
    channels,
    close: async () => {
      clearInterval(interval);
      powerMonitor.removeListener("resume", tick);
      await service.close();
    },
  };
}
