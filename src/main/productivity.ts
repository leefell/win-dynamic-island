import { SearchShortcutConflict } from "./search";
import {
  app,
  ipcMain,
  Notification,
  powerMonitor,
  shell,
  type BrowserWindow,
  type IpcMainInvokeEvent,
  type IpcMainEvent,
} from "electron";
import { execFile } from "node:child_process";
import { join } from "node:path";
import { z } from "zod";
import { PRODUCTIVITY as C } from "../shared/channels";
import {
  AppIdSchema,
  NoteSchema,
  SettingsSchema,
  TaskSchema,
  TimerCommandSchema,
  remaining,
  type Data,
  type Settings,
} from "../shared/productivity";
import { Storage } from "./storage";
import { commandTimer, finishTimer } from "./timer";
import { setupWorkspace } from "./workspace";
import { dueReminders, nextReminder } from "./reminders";

export async function setupProductivity(
  window: BrowserWindow,
  trusted: (e: IpcMainInvokeEvent | IpcMainEvent) => boolean,
  applySettings: (s: Settings) => void,
  saveSettings?: (settings: Settings, commit: () => Promise<void>) => Promise<void>,
) {
  const storage = new Storage(
    join(app.getPath("userData"), "productivity-v1.json"),
  );
  const warning = await storage.load();
  let timer: ReturnType<typeof setTimeout> | undefined;
  let stopped = false;
  let reminderTimer: ReturnType<typeof setTimeout> | undefined;
  let rendererAlive = true;
  let releaseFlush: (() => void) | undefined;
  const rendererGone = () => {
    rendererAlive = false;
    releaseFlush?.();
  };
  const rendererReady = () => {
    rendererAlive = true;
  };
  window.webContents.on("render-process-gone", rendererGone);
  window.webContents.on("did-finish-load", rendererReady);
  const report = (error: unknown) => {
    console.error(error);
    if (!window.isDestroyed())
      window.webContents.send(
        C.error,
        "Não foi possível salvar os dados. Suas alterações não foram confirmadas; tente novamente.",
      );
  };
  const publish = (data: Data) => {
    if (!window.isDestroyed()) window.webContents.send(C.changed, data);
    applySettings(data.settings);
    schedule();
    scheduleReminders();
  };
  async function checkTimer() {
    try {
      let completed = false;
      const data = await storage.transact((draft) => {
        const next = finishTimer(draft.timer, Date.now());
        completed = next !== draft.timer;
        draft.timer = next;
      });
      publish(data);
      if (
        completed &&
        data.settings.notifications &&
        Notification.isSupported()
      ) {
        try {
          new Notification({
            title: "Island · tempo concluído",
            body:
              data.timer.mode === "pomodoro"
                ? "Etapa concluída. Abra Foco para iniciar a próxima."
                : "Seu timer chegou ao fim.",
          }).show();
        } catch (error) {
          console.error("Notificação indisponível", error);
          window.webContents.send(
            C.error,
            "Timer concluído. A notificação do Windows não pôde ser exibida.",
          );
        }
      }
    } catch (error) {
      report(error);
      if (!stopped) timer = setTimeout(() => void checkTimer(), 5000);
    }
  }
  function schedule() {
    clearTimeout(timer);
    const current = storage.snapshot().timer;
    if (!stopped && current.status === "running")
      timer = setTimeout(
        () => void checkTimer(),
        Math.max(1, Math.min(2147483647, remaining(current))),
      );
  }
  function scheduleReminders() {
    clearTimeout(reminderTimer);
    const next = nextReminder(storage.snapshot().tasks);
    if (!stopped && Number.isFinite(next)) reminderTimer = setTimeout(() => void checkReminders(), Math.max(1, Math.min(2147483647, next - Date.now())));
  }
  async function checkReminders() {
    try {
      if (!dueReminders(storage.snapshot().tasks, Date.now()).length) { scheduleReminders(); return; }
      let messages: string[] = [];
      const data = await storage.transact((draft) => {
        const due = dueReminders(draft.tasks, Date.now());
        messages = due.map((task) => task.title);
        for (const task of due) task.reminderFiredAt = task.reminderAt;
      });
      publish(data);
      if (messages.length && data.settings.notifications && Notification.isSupported()) {
        try { new Notification({ title: messages.length === 1 ? "Island · lembrete" : `Island · ${messages.length} lembretes`, body: messages.slice(0, 3).join("\n") }).show(); }
        catch { window.webContents.send(C.error, "Há tarefas com lembretes vencidos. Confira Tarefas."); }
      }
    } catch (error) { report(error); if (!stopped) reminderTimer = setTimeout(() => void checkReminders(), 5000); }
  }
  function handle(
    channel: string,
    fn: (value: unknown) => Promise<unknown> | unknown,
  ) {
    ipcMain.handle(channel, async (event, value: unknown) => {
      if (!trusted(event)) throw new Error("Emissor não autorizado");
      try {
        return await fn(value);
      } catch (error) {
        if (channel === C.settings && error instanceof SearchShortcutConflict) throw new Error(error.message, { cause: error });
        console.error(channel, error);
        throw new Error(
          "Operação não concluída. Verifique os campos e tente novamente.",
          { cause: error },
        );
      }
    });
  }
  async function change(fn: (data: Data) => void) {
    publish(await storage.transact(fn));
  }
  const workspace = setupWorkspace(window, storage, handle, publish);
  handle(C.get, () => {
    if (warning) window.webContents.send(C.error, warning);
    return storage.snapshot();
  });
  handle(C.taskSave, async (value) => {
    const task = TaskSchema.parse(value);
    await change((data) => {
      const index = data.tasks.findIndex((t) => t.id === task.id);
      const previous = data.tasks[index];
      const saved = { ...task, reminderFiredAt: previous?.reminderAt === task.reminderAt ? previous?.reminderFiredAt : undefined };
      if (index < 0) data.tasks.push(saved);
      else data.tasks[index] = saved;
    });
  });
  handle(C.taskDelete, async (value) => {
    const id = z.string().uuid().parse(value);
    await change((data) => {
      data.tasks = data.tasks.filter((t) => t.id !== id);
    });
  });
  handle(C.noteCreate, async () => {
    const id = crypto.randomUUID();
    await change((data) => {
      data.notes.unshift({ id, title: "", content: "" });
    });
    return id;
  });
  handle(C.noteSave, async (value) => {
    const note = NoteSchema.parse(value);
    await change((data) => {
      const index = data.notes.findIndex((n) => n.id === note.id);
      if (index < 0) throw new Error("Nota não existe");
      data.notes[index] = note;
    });
  });
  handle(C.noteDelete, async (value) => {
    const id = z.string().uuid().parse(value);
    await change((data) => {
      data.notes = data.notes.filter((n) => n.id !== id);
    });
  });
  handle(C.timer, async (value) => {
    const command = TimerCommandSchema.parse(value);
    await change((data) => {
      data.timer = commandTimer(data.timer, command, data.settings, Date.now());
    });
  });
  handle(C.settings, async (value) => {
    const settings = SettingsSchema.parse(value);
    const commit = () => change((data) => { data.settings = settings; });
    if (saveSettings) await saveSettings(settings, commit); else await commit();
  });
  handle(C.openApp, async (value) => {
    const id = AppIdSchema.parse(value);
    if (id === "browser") return shell.openExternal("https://www.google.com");
    if (id === "explorer") {
      const result = await shell.openPath(app.getPath("home"));
      if (result) throw new Error(result);
      return;
    }
    const executable = join(
      process.env.SystemRoot ?? "C:\\Windows",
      "System32",
      id === "calculator" ? "calc.exe" : "notepad.exe",
    );
    await new Promise<void>((resolve, reject) => {
      const child = execFile(executable, [], { windowsHide: false });
      child.once("error", reject);
      child.once("spawn", () => resolve());
    });
  });
  const resume = () => {
    if (storage.snapshot().timer.status === "running") void checkTimer();
    void checkReminders();
  };
  powerMonitor.on("resume", resume);
  applySettings(storage.snapshot().settings);
  schedule();
  scheduleReminders();
  window.webContents.once("did-finish-load", () => {
    publish(storage.snapshot());
    if (warning) window.webContents.send(C.error, warning);
  });
  return {
    setEdge: async (edge: Settings["edge"]) =>
      change((data) => {
        data.settings.edge = edge;
      }),
    close: async () => {
      if (!window.isDestroyed() && rendererAlive) {
        await new Promise<void>((resolve, reject) => {
          const token = crypto.randomUUID();
          const cleanup = () => {
            clearTimeout(timeout);
            ipcMain.removeListener(C.flushed, listener);
            releaseFlush = undefined;
          };
          const listener = (
            event: IpcMainEvent,
            reply: unknown,
            ok: unknown,
          ) => {
            if (!trusted(event) || reply !== token || typeof ok !== "boolean")
              return;
            cleanup();
            if (ok) resolve();
            else reject(new Error("Há notas não salvas"));
          };
          const timeout = setTimeout(() => {
            cleanup();
            reject(new Error("A interface não confirmou o salvamento"));
          }, 4000);
          releaseFlush = () => {
            cleanup();
            resolve();
          };
          ipcMain.on(C.flushed, listener);
          window.webContents.send(C.flush, token);
        });
      }
      stopped = true;
      clearTimeout(timer);
      clearTimeout(reminderTimer);
      await workspace.close();
      powerMonitor.removeListener("resume", resume);
      window.webContents.removeListener("render-process-gone", rendererGone);
      window.webContents.removeListener("did-finish-load", rendererReady);
      for (const channel of [
        C.get,
        C.taskSave,
        C.taskDelete,
        C.noteCreate,
        C.noteSave,
        C.noteDelete,
        C.timer,
        C.settings,
        C.openApp,
        ...workspace.channels,
      ])
        ipcMain.removeHandler(channel);
      await storage.settled();
    },
  };
}
