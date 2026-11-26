import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { mkdtemp, rm } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import type { BrowserWindow, IpcMainInvokeEvent } from "electron";
import { setupProductivity } from "../src/main/productivity";
import { Storage } from "../src/main/storage";
import { PRODUCTIVITY as C } from "../src/shared/channels";
import type { Data } from "../src/shared/productivity";
const mocks = vi.hoisted(() => ({
  directory: "",
  handlers: new Map<
    string,
    (event: unknown, value?: unknown) => Promise<unknown>
  >(),
  listeners: new Map<string, (...args: unknown[]) => void>(),
  shellOpen: vi.fn(async () => ""),
  exec: vi.fn(),
  acknowledge: true,
  notificationsSupported: false,
  showNotification: vi.fn(),
}));
vi.mock("electron", async () => {
  const { EventEmitter } = await import("node:events");
  return {
    app: { getPath: () => mocks.directory },
    ipcMain: {
      handle: (
        name: string,
        handler: (event: unknown, value?: unknown) => Promise<unknown>,
      ) => mocks.handlers.set(name, handler),
      removeHandler: (name: string) => mocks.handlers.delete(name),
      on: (name: string, handler: (...args: unknown[]) => void) =>
        mocks.listeners.set(name, handler),
      removeListener: (name: string) => mocks.listeners.delete(name),
    },
    Notification: class extends EventEmitter {
      static isSupported() {
        return mocks.notificationsSupported;
      }
      show() {
        mocks.showNotification();
        this.emit("show");
      }
    },
    powerMonitor: { on: vi.fn(), removeListener: vi.fn() },
    shell: { openExternal: mocks.shellOpen, openPath: mocks.shellOpen },
  };
});
vi.mock("node:child_process", () => ({ execFile: mocks.exec }));
const event = { allowed: true };
const window = {
  isDestroyed: () => false,
  webContents: {
    on: (name: string, listener: (...args: unknown[]) => void) =>
      mocks.listeners.set(name, listener),
    removeListener: (name: string) => mocks.listeners.delete(name),
    once: vi.fn(),
    send: (channel: string, token: string) => {
      if (channel === C.flush && mocks.acknowledge)
        mocks.listeners.get(C.flushed)?.(event, token, true);
    },
  },
} as unknown as BrowserWindow;
let service: Awaited<ReturnType<typeof setupProductivity>>;
const call = (channel: string, value?: unknown, sender: unknown = event) =>
  mocks.handlers.get(channel)!(sender, value);
beforeAll(async () => {
  mocks.directory = await mkdtemp(join(tmpdir(), "island-service-test-"));
  service = await setupProductivity(
    window,
    (e) => (e as unknown) === event,
    vi.fn(),
  );
});
afterAll(async () => {
  await service.close();
  await rm(mocks.directory, { recursive: true, force: true });
});
describe("Operações e segurança", () => {
  it("rejeita todos os canais privilegiados para emissor não autorizado", async () => {
    for (const channel of mocks.handlers.keys())
      await expect(
        call(channel, undefined, {} as IpcMainInvokeEvent),
      ).rejects.toThrow("Emissor");
  });
  it("cria, edita, conclui e exclui tarefa", async () => {
    const id = crypto.randomUUID();
    await call(C.taskSave, { id, title: "Teste" });
    await Promise.all([
      call(C.taskSetDone, { id, done: true }),
      call(C.taskSave, { id, title: "Editada" }),
    ]);
    const storage = new Storage(join(mocks.directory, "productivity-v1.json"));
    await storage.load();
    expect(storage.snapshot().tasks[0]).toEqual({
      id,
      title: "Editada",
      done: true,
    });
    await call(C.taskDelete, id);
    await storage.load();
    expect(storage.snapshot().tasks).toEqual([]);
  });
  it.each(["done", "delete"])(
    "persiste foco vinculado e remove o vínculo ao %s sem perder o timer",
    async (action) => {
      const id = crypto.randomUUID();
      await call(C.taskSave, { id, title: "Estudar" });
      await call(C.timer, {
        action: "start",
        mode: "pomodoro",
        seconds: 1,
        taskId: id,
      });
      const disk = new Storage(join(mocks.directory, "productivity-v1.json"));
      await disk.load();
      expect(disk.snapshot().timer.taskId).toBe(id);
      if (action === "done") await call(C.taskSetDone, { id, done: true });
      else await call(C.taskDelete, id);
      await disk.load();
      expect(disk.snapshot().timer).toMatchObject({
        taskId: null,
        status: "running",
      });
      await call(C.timer, { action: "reset" });
      await call(C.taskDelete, id);
    },
  );
  it("mantém lembretes vencidos pendentes até reativar as notificações", async () => {
    const id = crypto.randomUUID();
    const reminderAt = Date.now() - 1000;
    const settings = ((await call(C.get)) as Data).settings;
    mocks.notificationsSupported = true;
    try {
      await call(C.settings, { ...settings, notifications: false });
      await call(C.taskSave, { id, title: "Prazo", reminderAt });
      const pending = (await call(C.get)) as Data;
      expect(
        pending.tasks.find((task) => task.id === id)?.reminderFiredAt,
      ).toBeUndefined();
      expect(mocks.showNotification).not.toHaveBeenCalled();
      await call(C.settings, settings);
      await vi.waitFor(async () => {
        const current = (await call(C.get)) as Data;
        expect(
          current.tasks.find((task) => task.id === id)?.reminderFiredAt,
        ).toBe(reminderAt);
      });
      expect(mocks.showNotification).toHaveBeenCalledTimes(1);
    } finally {
      mocks.notificationsSupported = false;
      await call(C.taskDelete, id);
      await call(C.settings, settings);
    }
  });
  it("salva notas e não recria uma nota excluída por gravação atrasada", async () => {
    const id = await call(C.noteCreate);
    await call(C.noteSave, {
      id,
      title: "Ideia",
      content: "Conteúdo persistente",
    });
    const storage = new Storage(join(mocks.directory, "productivity-v1.json"));
    await storage.load();
    expect(storage.snapshot().notes[0].content).toBe("Conteúdo persistente");
    await call(C.noteDelete, id);
    await expect(
      call(C.noteSave, { id, title: "", content: "atrasada" }),
    ).rejects.toThrow();
  });
  it("rejeita comandos arbitrários e abre somente destino de navegador fixo", async () => {
    await expect(call(C.openApp, "cmd.exe")).rejects.toThrow();
    expect(mocks.exec).not.toHaveBeenCalled();
    await call(C.openApp, "browser");
    expect(mocks.shellOpen).toHaveBeenCalledWith("https://www.google.com");
  });
  it("drains accepted writes if the renderer crashes while quit is waiting for notes", async () => {
    const id = crypto.randomUUID();
    const saving = call(C.taskSave, { id, title: "Before crash" });
    mocks.acknowledge = false;
    const closing = service.close();
    expect(mocks.listeners.has(C.flushed)).toBe(true);
    mocks.listeners.get("render-process-gone")?.();
    await saving;
    await closing;
    expect(mocks.listeners.has(C.flushed)).toBe(false);
    const disk = new Storage(join(mocks.directory, "productivity-v1.json"));
    await disk.load();
    expect(disk.snapshot().tasks.find((task) => task.id === id)?.title).toBe(
      "Before crash",
    );
  });
});
