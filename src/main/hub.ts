import {
  app,
  clipboard,
  ipcMain,
  nativeImage,
  shell,
  type BrowserWindow,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
} from "electron";
import { stat, realpath } from "node:fs/promises";
import { basename, isAbsolute } from "node:path";
import { z } from "zod";
import { HUB, type Clip, type ShelfFile, type HubAction } from "../shared/hub";
import { NativeBridge } from "./native";
import {
  HubCommandSchema,
  validateNativeResult,
} from "../shared/hub-validation";
export function setupHub(
  window: BrowserWindow,
  trusted: (e: IpcMainInvokeEvent | IpcMainEvent) => boolean,
) {
  const native = new NativeBridge();
  let clips: Clip[] = [],
    files: ShelfFile[] = [],
    capturing = false,
    last = "";
  const state = () => ({ clips, files, capturing });
  let reading = false,
    generation = 0;
  const poll = setInterval(() => {
    if (!capturing || reading) return;
    reading = true;
    const currentGeneration = generation;
    void (async () => {
      const sensitive = await clipboard.has(
        'electron application/osclipboard;format="ExcludeClipboardContentFromMonitorProcessing"',
      );
      if (sensitive) return;
      const text = await clipboard.readText();
      if (
        !capturing ||
        generation !== currentGeneration ||
        !text ||
        text === last ||
        text.length > 20000
      )
        return;
      last = text;
      clips = [
        { id: crypto.randomUUID(), text, time: Date.now() },
        ...clips.filter((c) => c.text !== text),
      ].slice(0, 30);
    })()
      .catch(() => {})
      .finally(() => {
        reading = false;
      });
  }, 1000);
  const handle = (
    channel: string,
    fn: (value: unknown, arg?: unknown) => unknown,
  ) =>
    ipcMain.handle(channel, (event, value: unknown, arg: unknown) => {
      if (!trusted(event)) throw new Error("Emissor não autorizado");
      return fn(value, arg);
    });
  handle(HUB.read, state);
  handle(HUB.command, async (value, arg) => {
    const action = HubCommandSchema.parse(value);
    if (action === "spotify-open") {
      await shell.openExternal("spotify:");
      return;
    }
    if (action.startsWith("clipboard-")) generation++;
    if (action === "clipboard-start") {
      last = await clipboard.readText();
      capturing = true;
    } else if (action === "clipboard-stop") capturing = false;
    else if (action === "clipboard-clear") {
      clips = [];
      last = await clipboard.readText();
    } else if (action === "clipboard-copy") {
      const item = clips.find((c) => c.id === z.string().uuid().parse(arg));
      if (item) {
        last = item.text;
        await clipboard.writeText(item.text);
      }
    } else if (action === "file-remove")
      files = files.filter((f) => f.id !== z.string().uuid().parse(arg));
    else
      return validateNativeResult(
        action,
        await native.request(action as HubAction),
      );
    return state();
  });
  let adding = Promise.resolve();
  handle(HUB.addFiles, (value) => {
    const paths = z.array(z.string().max(32767)).min(1).max(30).parse(value);
    const job = adding.then(async () => {
      const additions: ShelfFile[] = [];
      for (const path of paths) {
        if (!isAbsolute(path)) throw new Error("Caminho inválido");
        const resolved = await realpath(path);
        const info = await stat(resolved);
        if (!info.isFile()) throw new Error("Arraste arquivos, não pastas");
        if (
          !files.some((f) => f.path.toLowerCase() === resolved.toLowerCase()) &&
          !additions.some(
            (f) => f.path.toLowerCase() === resolved.toLowerCase(),
          )
        )
          additions.push({
            id: crypto.randomUUID(),
            path: resolved,
            name: basename(resolved),
            size: info.size,
          });
      }
      if (files.length + additions.length > 30)
        throw new Error("Limite de 30 arquivos");
      files = [...files, ...additions];
    });
    adding = job.catch(() => {});
    return job.then(state);
  });
  const drag = (event: IpcMainEvent, id: unknown) => {
    if (!trusted(event) || typeof id !== "string") return;
    const file = files.find((f) => f.id === id);
    if (!file) return;
    // Drag only paths previously accepted by the shelf; no shell execution.
    const pixels = Buffer.alloc(32 * 32 * 4);
    for (let i = 0; i < pixels.length; i += 4) {
      pixels[i] = 255;
      pixels[i + 1] = 164;
      pixels[i + 2] = 184;
      pixels[i + 3] = 255;
    }
    try {
      event.sender.startDrag({
        file: file.path,
        icon: nativeImage.createFromBitmap(pixels, { width: 32, height: 32 }),
      });
    } catch {
      if (!window.isDestroyed())
        window.webContents.send(
          "data:error",
          "O arquivo não está mais disponível para arrastar.",
        );
    }
  };
  ipcMain.on(HUB.drag, drag);
  const close = () => {
    clearInterval(poll);
    native.close();
    for (const c of [HUB.read, HUB.command, HUB.addFiles])
      ipcMain.removeHandler(c);
    ipcMain.removeListener(HUB.drag, drag);
    clips = [];
    files = [];
    app.removeListener("will-quit", close);
  };
  app.on("will-quit", close);
  return close;
}
