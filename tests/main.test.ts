import { beforeAll, describe, expect, it, vi } from "vitest";
vi.mock("../src/main/productivity", () => ({
  setupProductivity: async () => undefined,
}));
const mock = vi.hoisted(() => {
  const handlers = new Map<string, (...args: unknown[]) => unknown>();
  const events = new Map<string, (...args: unknown[]) => unknown>();
  const windowEvents = new Map<string, (...args: unknown[]) => unknown>();
  const webEvents = new Map<string, (...args: unknown[]) => unknown>();
  const appEvents = new Map<string, (...args: unknown[]) => unknown>();
  const frame = { url: "" };
  const contents = {
    mainFrame: frame,
    send: vi.fn(),
    on: (name: string, fn: (...args: unknown[]) => unknown) =>
      webEvents.set(name, fn),
    setWindowOpenHandler: vi.fn(),
    session: {
      setPermissionRequestHandler: vi.fn(),
      setPermissionCheckHandler: vi.fn(),
    },
  };
  const win = {
    webContents: contents,
    setBounds: vi.fn(),
    setIgnoreMouseEvents: vi.fn(),
    setMenu: vi.fn(),
    show: vi.fn(),
    showInactive: vi.fn(),
    focus: vi.fn(),
    hide: vi.fn(),
    isDestroyed: () => false,
    on: (name: string, fn: (...args: unknown[]) => unknown) =>
      windowEvents.set(name, fn),
    once: vi.fn(),
    loadFile: vi.fn(),
    loadURL: vi.fn(),
  };
  return {
    handlers,
    events,
    windowEvents,
    webEvents,
    appEvents,
    recovery: vi.fn(async () => ({ response: 0 })),
    frame,
    contents,
    win,
    options: [] as unknown[],
    quit: vi.fn(),
    menu: [] as { label?: string; click?: () => void }[],
  };
});
vi.mock("electron", () => ({
  globalShortcut: { register: vi.fn(() => true), unregisterAll: vi.fn() },
  dialog: { showMessageBox: mock.recovery },
  app: {
    setAppUserModelId: vi.fn(),
    requestSingleInstanceLock: () => true,
    whenReady: () => Promise.resolve(),
    on: (name: string, fn: (...args: unknown[]) => unknown) =>
      mock.appEvents.set(name, fn),
    quit: mock.quit,
    isPackaged: false,
  },
  BrowserWindow: class {
    constructor(options: unknown) {
      mock.options.push(options);
      return mock.win;
    }
  },
  ipcMain: {
    handle: (name: string, fn: (...args: unknown[]) => unknown) =>
      mock.handlers.set(name, fn),
    on: (name: string, fn: (...args: unknown[]) => unknown) =>
      mock.events.set(name, fn),
    removeHandler: vi.fn(),
    removeAllListeners: vi.fn(),
  },
  Menu: {
    buildFromTemplate: (menu: typeof mock.menu) => {
      mock.menu = menu;
      return menu;
    },
  },
  nativeImage: { createFromBitmap: vi.fn() },
  screen: {
    getPrimaryDisplay: () => ({
      workArea: { x: 0, y: 0, width: 1920, height: 1040 },
    }),
    on: vi.fn(),
    removeListener: vi.fn(),
  },
  Tray: class {
    setToolTip = vi.fn();
    setContextMenu = vi.fn();
    on = vi.fn();
    destroy = vi.fn();
  },
}));
beforeAll(async () => {
  vi.stubEnv("ELECTRON_RENDERER_URL", "http://localhost:5173/");
  await import("../src/main/index");
  await vi.waitFor(() => expect(mock.handlers.has("island:edge")).toBe(true));
  mock.frame.url = "http://localhost:5173/";
});
const event = () => ({ sender: mock.contents, senderFrame: mock.frame });
const invoke = (channel: string, value?: unknown, sender: unknown = event()) =>
  mock.handlers.get(channel)!(sender, value);
describe("IPC e janela da ilha", () => {
  it("restaura janela pequena sem borda e mantém sandbox", () => {
    expect(mock.options[0]).toMatchObject({
      width: 400,
      height: 32,
      transparent: true,
      frame: false,
      resizable: false,
      skipTaskbar: true,
      alwaysOnTop: true,
      webPreferences: {
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
      },
    });
  });
  it("rejeita emissor, subframe e URL não autorizados", async () => {
    await expect(
      invoke("island:edge", "left", { ...event(), sender: {} }),
    ).rejects.toThrow();
    await expect(
      invoke("island:edge", "left", {
        ...event(),
        senderFrame: { ...mock.frame },
      }),
    ).rejects.toThrow();
    mock.frame.url = "https://example.org/";
    expect(() => invoke("island:get")).toThrow();
    mock.frame.url = "http://localhost:5173/";
  });
  it("valida valores de orientação e expansão", async () => {
    await expect(invoke("island:edge", "center")).rejects.toThrow();
    expect(() => invoke("island:expand", "true")).toThrow();
  });
  it("orienta verticalmente e expande para dentro sem soltar a borda", () => {
    invoke("island:edge", "right");
    expect(mock.win.setBounds).toHaveBeenLastCalledWith({
      x: 1888,
      y: 320,
      width: 32,
      height: 400,
    });
    mock.events.get("island:motion")!(event(), false);
    invoke("island:expand", true);
    expect(mock.win.setBounds).toHaveBeenLastCalledWith({
      x: 1270,
      y: 290,
      width: 650,
      height: 460,
    });
    expect(mock.win.focus).toHaveBeenCalled();
    mock.windowEvents.get("blur")!();
    expect(invoke("island:get")).toEqual({ edge: "right", expanded: false });
  });
  it("abre a captura na mesma ilha quando o renderer está pronto", () => {
    mock.contents.send.mockClear();
    invoke("capture:open");
    expect(invoke("island:get")).toEqual({ edge: "right", expanded: true });
    expect(mock.contents.send).not.toHaveBeenCalledWith("capture:show");
    invoke("island:ready");
    expect(mock.contents.send).toHaveBeenCalledWith("capture:show");
    expect(mock.options).toHaveLength(1);
    mock.windowEvents.get("blur")!();
  });
  it("encaminha cliques transparentes somente para argumentos válidos", () => {
    mock.events.get("island:pointer")!(event(), false);
    expect(mock.win.setIgnoreMouseEvents).toHaveBeenLastCalledWith(true, {
      forward: true,
    });
    const count = mock.win.setIgnoreMouseEvents.mock.calls.length;
    mock.events.get("island:pointer")!(event(), "false");
    expect(mock.win.setIgnoreMouseEvents).toHaveBeenCalledTimes(count);
  });
  it("fechar oculta e menu de encerramento termina a aplicação", () => {
    const preventDefault = vi.fn();
    mock.windowEvents.get("close")!({ preventDefault });
    expect(preventDefault).toHaveBeenCalled();
    expect(mock.win.hide).toHaveBeenCalled();
    mock.menu.find((item) => item.label === "Encerrar Island")!.click!();
    expect(mock.quit).toHaveBeenCalled();
  });
  it("offers interface recovery after a renderer crash without promising draft recovery", async () => {
    mock.win.loadURL.mockClear();
    mock.events.get("island:motion")!(event(), false);
    mock.webEvents.get("render-process-gone")!({}, { reason: "crashed" });
    await vi.waitFor(() =>
      expect(mock.win.loadURL).toHaveBeenCalledWith("http://localhost:5173/"),
    );
    expect(mock.recovery).toHaveBeenCalledWith(
      expect.objectContaining({
        buttons: ["Reabrir interface", "Encerrar Island"],
        detail: expect.stringContaining("podem ter sido perdidos"),
      }),
    );
  });
  it("routes a restart request through the normal quit flow", () => {
    const count = mock.quit.mock.calls.length;
    mock.appEvents.get("second-instance")!({}, ["electron", "."]);
    expect(mock.quit).toHaveBeenCalledTimes(count);
    mock.appEvents.get("second-instance")!({}, [
      "electron",
      ".",
      "--island-quit",
    ]);
    expect(mock.quit).toHaveBeenCalledTimes(count + 1);
  });
});
