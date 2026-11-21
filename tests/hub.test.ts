import { beforeEach, afterEach, expect, it, vi } from "vitest";
import { mkdtemp, writeFile, rm, realpath } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { BrowserWindow } from "electron";
import { setupHub } from "../src/main/hub";
import { HUB, type HubState } from "../src/shared/hub";
const mocks = vi.hoisted(() => ({
  handlers: new Map<
    string,
    (event: unknown, value?: unknown, arg?: unknown) => unknown
  >(),
  events: new Map<string, (event: unknown, value?: unknown) => void>(),
  text: "",
  sensitive: false,
  write: vi.fn(),
  native: vi.fn(async () => ({ status: "inactive" })),
  drag: vi.fn(),
  open: vi.fn(),
}));
vi.mock("../src/main/native", () => ({
  NativeBridge: class {
    request = mocks.native;
    close() {}
  },
}));
vi.mock("electron", () => ({
  app: { on: vi.fn(), removeListener: vi.fn() },
  clipboard: {
    has: async () => mocks.sensitive,
    readText: async () => mocks.text,
    writeText: mocks.write,
  },
  nativeImage: { createFromBitmap: () => ({}) },
  shell: { openExternal: mocks.open },
  ipcMain: {
    handle: (
      c: string,
      fn: typeof mocks.handlers extends Map<string, infer V> ? V : never,
    ) => mocks.handlers.set(c, fn),
    removeHandler: (c: string) => mocks.handlers.delete(c),
    on: (c: string, fn: (event: unknown, value?: unknown) => void) =>
      mocks.events.set(c, fn),
    removeListener: (c: string) => mocks.events.delete(c),
  },
}));
const trusted = { sender: { startDrag: mocks.drag } };
const window = {
  isDestroyed: () => false,
  webContents: { send: vi.fn() },
} as unknown as BrowserWindow;
let close: () => void, folder: string;
const call = (c: string, v?: unknown, arg?: unknown) =>
  mocks.handlers.get(c)!(trusted, v, arg);
const state = () => call(HUB.read) as HubState;
beforeEach(async () => {
  vi.useFakeTimers();
  mocks.text = "before";
  mocks.sensitive = false;
  vi.clearAllMocks();
  folder = await mkdtemp(join(tmpdir(), "island-hub-"));
  close = setupHub(window, (e) => (e as unknown) === trusted);
});
afterEach(async () => {
  close();
  vi.useRealTimers();
  await rm(folder, { recursive: true, force: true });
});
it("rejects untrusted IPC and unknown operations", async () => {
  for (const fn of mocks.handlers.values()) expect(() => fn({})).toThrow();
  await expect(call(HUB.command, "execute-shell")).rejects.toThrow();
});
it("captures only new texts after opt-in and skips confidential data", async () => {
  await vi.advanceTimersByTimeAsync(1000);
  expect(state().clips).toHaveLength(0);
  await call(HUB.command, "clipboard-start");
  await vi.advanceTimersByTimeAsync(1000);
  expect(state().clips).toHaveLength(0);
  mocks.text = "new text";
  await vi.advanceTimersByTimeAsync(1000);
  expect(state().clips[0].text).toBe("new text");
  mocks.sensitive = true;
  mocks.text = "secret";
  await vi.advanceTimersByTimeAsync(1000);
  expect(state().clips).toHaveLength(1);
  await call(HUB.command, "clipboard-stop");
  mocks.sensitive = false;
  await vi.advanceTimersByTimeAsync(1000);
  expect(state().clips).toHaveLength(1);
});
it("bounds history, copies selected text, and clears it without clearing system clipboard", async () => {
  await call(HUB.command, "clipboard-start");
  for (let i = 0; i < 35; i++) {
    mocks.text = String(i);
    await vi.advanceTimersByTimeAsync(1000);
  }
  expect(state().clips).toHaveLength(30);
  await call(HUB.command, "clipboard-copy", state().clips[0].id);
  expect(mocks.write).toHaveBeenCalledWith("34");
  await call(HUB.command, "clipboard-clear");
  expect(state().clips).toHaveLength(0);
});
it("keeps file references, deduplicates and only drags a known id", async () => {
  const file = join(folder, "sample.txt");
  await writeFile(file, "sample");
  await call(HUB.addFiles, [file, file]);
  expect(state().files).toHaveLength(1);
  mocks.events.get(HUB.drag)!(trusted, "untrusted-path");
  expect(mocks.drag).not.toHaveBeenCalled();
  const id = state().files[0].id;
  mocks.events.get(HUB.drag)!(trusted, id);
  expect(mocks.drag).toHaveBeenCalledWith(
    expect.objectContaining({ file: await realpath(file) }),
  );
  await call(HUB.command, "file-remove", id);
  expect(state().files).toHaveLength(0);
  await call(HUB.addFiles, [file]);
  expect(state().files).toHaveLength(1);
});
it("rejects directories without partially adding the batch", async () => {
  const file = join(folder, "sample.txt");
  await writeFile(file, "sample");
  await expect(call(HUB.addFiles, [file, folder])).rejects.toThrow();
  expect(state().files).toHaveLength(0);
});
it("routes only fixed Spotify actions to native media", async () => {
  await call(HUB.command, "spotify-next");
  expect(mocks.native).toHaveBeenCalledWith("spotify-next");
  await call(HUB.command, "spotify-open");
  expect(mocks.open).toHaveBeenCalledWith("spotify:");
});
