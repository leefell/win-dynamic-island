import { beforeAll, describe, expect, it, vi } from "vitest";
const mock = vi.hoisted(() => {
  const handlers = new Map<string, (...args: unknown[]) => unknown>();
  const events = new Map<string, (...args: unknown[]) => unknown>();
  const windowEvents = new Map<string, (...args: unknown[]) => unknown>();
  const frame = { url: "" };
  const contents = {
    mainFrame: frame,
    on: vi.fn(),
    setWindowOpenHandler: vi.fn(),
    session: {
      setPermissionRequestHandler: vi.fn(),
      setPermissionCheckHandler: vi.fn(),
    },
  };
  const area = { x: 0, y: 0, width: 1920, height: 1040 };
  const win = {
    webContents: contents,
    setBounds: vi.fn(),
    getBounds: () => ({ x: 100, y: 100, width: 1120, height: 760 }),
    setMenu: vi.fn(),
    show: vi.fn(),
    showInactive: vi.fn(),
    focus: vi.fn(),
    hide: vi.fn(),
    restore: vi.fn(),
    isMinimized: () => false,
    isMaximized: vi.fn(() => false),
    unmaximize: vi.fn(),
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
    frame,
    contents,
    win,
    area,
    options: [] as unknown[],
    quit: vi.fn(),
    menu: [] as { label?: string; click?: () => void }[],
  };
});
vi.mock("electron", () => ({
  app: {
    requestSingleInstanceLock: () => true,
    whenReady: () => Promise.resolve(),
    on: (name: string, fn: (...args: unknown[]) => unknown) =>
      mock.events.set(name, fn),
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
    removeHandler: vi.fn(),
  },
  Menu: {
    buildFromTemplate: (menu: typeof mock.menu) => {
      mock.menu = menu;
      return menu;
    },
  },
  nativeImage: { createFromBitmap: vi.fn() },
  screen: {
    getPrimaryDisplay: () => ({ workArea: mock.area }),
    getDisplayMatching: () => ({ workArea: mock.area }),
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
  await vi.waitFor(() => expect(mock.handlers.has("window:place")).toBe(true));
  mock.frame.url = "http://localhost:5173/";
});
const event = () => ({ sender: mock.contents, senderFrame: mock.frame });
const place = (...args: unknown[]) =>
  mock.handlers.get("window:place")!(...args);
describe("Janela convencional e IPC", () => {
  it("mantém segurança e habilita controles nativos sem overlay", () => {
    expect(mock.options[0]).toMatchObject({
      transparent: false,
      frame: true,
      resizable: true,
      maximizable: true,
      minimizable: true,
      skipTaskbar: false,
      alwaysOnTop: false,
      webPreferences: {
        contextIsolation: true,
        sandbox: true,
        nodeIntegration: false,
      },
    });
  });
  it("rejeita outro emissor, subframe e URL", () => {
    expect(() => place({ ...event(), sender: {} }, "left")).toThrow();
    expect(() =>
      place({ ...event(), senderFrame: { ...mock.frame } }, "left"),
    ).toThrow();
    mock.frame.url = "https://example.org/";
    expect(() => place(event(), "left")).toThrow();
    mock.frame.url = "http://localhost:5173/";
  });
  it("rejeita argumentos arbitrários", () =>
    expect(() => place(event(), "execute")).toThrow());
  it("posiciona no monitor atual e restaura maximização primeiro", () => {
    mock.win.isMaximized.mockReturnValueOnce(true);
    place(event(), "right");
    expect(mock.win.unmaximize).toHaveBeenCalled();
    expect(mock.win.setBounds).toHaveBeenLastCalledWith({
      x: 960,
      y: 0,
      width: 960,
      height: 1040,
    });
  });
  it("não intercepta perda de foco nem fechar; encerra com a última janela", () => {
    expect(mock.windowEvents.has("blur")).toBe(false);
    expect(mock.windowEvents.has("close")).toBe(false);
    mock.events.get("window-all-closed")!();
    expect(mock.quit).toHaveBeenCalled();
  });
  it("oferece ocultar na bandeja e encerrar explicitamente", () => {
    mock.menu.find((item) => item.label === "Ocultar na bandeja")!.click!();
    expect(mock.win.hide).toHaveBeenCalled();
    mock.menu.find((item) => item.label === "Encerrar Desktop Island")!
      .click!();
    expect(mock.quit).toHaveBeenCalled();
  });
});
