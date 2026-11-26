import { SearchController } from "./search";
import { SEARCH } from "../shared/channels";
import { setupHub } from "./hub";
import {
  app,
  dialog,
  globalShortcut,
  BrowserWindow,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  Tray,
  type IpcMainEvent,
  type IpcMainInvokeEvent,
} from "electron";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { setupProductivity } from "./productivity";
import { PRODUCTIVITY as C } from "../shared/channels";
import {
  CHANNEL,
  EDGES,
  isEdge,
  position,
  type Edge,
  type IslandState,
} from "../shared/island";
let window: BrowserWindow | undefined;
let rendererReady = false;
let capturePending = false;
let tray: Tray | undefined;
let search: SearchController | undefined;
let searchOrigin: { expanded: boolean; visible: boolean } | null = null;
let quitting = false;
let productivity: Awaited<ReturnType<typeof setupProductivity>> | undefined;
let closingStorage = false;
let storageClosed = false;
let motionEnabled = true;
let collapseSequence = 0;
let pendingCollapse:
  | { token: number; timeout: ReturnType<typeof setTimeout> }
  | undefined;
let state: IslandState = { edge: "top", expanded: false };
const devUrl = process.env.ELECTRON_RENDERER_URL;
const page = join(__dirname, "../renderer/index.html");
const trustedUrl = devUrl ? new URL(devUrl).href : pathToFileURL(page).href;
const labels: Record<Edge, string> = {
  top: "Em cima",
  right: "À direita",
  bottom: "Embaixo",
  left: "À esquerda",
};
function trusted(event: IpcMainInvokeEvent | IpcMainEvent) {
  return (
    !!window &&
    !window.isDestroyed() &&
    event.sender === window.webContents &&
    event.senderFrame === window.webContents.mainFrame &&
    event.senderFrame.url === trustedUrl
  );
}
function openCapture() {
  if (!window || window.isDestroyed() || quitting || closingStorage) return;
  searchOrigin = null;
  update({ ...state, expanded: true }, true);
  if (rendererReady) window.webContents.send(C.captureShow);
  else capturePending = true;
}
function reposition() {
  clearTimeout(pendingCollapse?.timeout);
  pendingCollapse = undefined;
  if (!window || window.isDestroyed()) return;
  const target = position(screen.getPrimaryDisplay().workArea, state);
  window.setBounds(target);
  if (state.edge === "bottom" && !state.expanded) {
    const actual = window.getBounds();
    // Windows can enforce a taller compact window at some display scales.
    if (actual.height > target.height + 1)
      window.setPosition(actual.x, target.y + target.height - actual.height);
  }
}
function update(next: IslandState, focus = false) {
  const sameEdge = state.edge === next.edge;
  const changed = state.expanded !== next.expanded;
  const openingDuringCollapse = sameEdge && next.expanded && !!pendingCollapse;
  state = next;
  if (!sameEdge || changed) {
    if (sameEdge && !next.expanded && motionEnabled && rendererReady) {
      pendingCollapse = {
        token: ++collapseSequence,
        timeout: setTimeout(reposition, 500),
      };
    } else if (openingDuringCollapse) {
      clearTimeout(pendingCollapse?.timeout);
      pendingCollapse = undefined;
    } else reposition();
  }
  window?.webContents.send(CHANNEL.state, state, pendingCollapse?.token);
  if (focus) {
    window?.show();
    window?.focus();
  }
  refreshTray();
}
function show() {
  window?.showInactive();
  reposition();
}
function refreshTray() {
  tray?.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Mostrar Island", click: show },
      {
        label: `Buscar em tudo · ${search?.status().state === "active" ? search.status().accelerator : "menu"}`,
        click: () => search?.open(),
      },
      { label: "Captura rápida · Ctrl+Shift+Espaço", click: openCapture },
      {
        label: "Orientação",
        submenu: EDGES.map((edge) => ({
          label: labels[edge],
          type: "radio" as const,
          checked: state.edge === edge,
          click: () => {
            void productivity?.setEdge(edge).catch(console.error);
          },
        })),
      },
      {
        label: "Ocultar Island",
        click: () => {
          update({ ...state, expanded: false });
          window?.hide();
        },
      },
      { type: "separator" },
      { label: "Encerrar Island", click: () => app.quit() },
    ]),
  );
}
function makeTray() {
  const pixels = Buffer.alloc(16 * 16 * 4);
  for (let y = 3; y < 13; y++)
    for (let x = 1; x < 15; x++) {
      if ((x < 3 || x > 12) && (y < 5 || y > 10)) continue;
      const i = (y * 16 + x) * 4;
      pixels[i] = 255;
      pixels[i + 1] = 164;
      pixels[i + 2] = 184;
      pixels[i + 3] = 255;
    }
  tray = new Tray(
    nativeImage.createFromBitmap(pixels, { width: 16, height: 16 }),
  );
  tray.setToolTip("Island");
  tray.on("click", show);
  refreshTray();
}
async function createWindow() {
  if (app.isPackaged && /^\\\\(?:\?\\UNC\\|[^?.\\])/i.test(app.getAppPath())) {
    dialog.showErrorBox(
      "Island · Pasta de rede",
      "Extraia o ZIP inteiro em uma pasta local do computador, como %LOCALAPPDATA%\\Island, e abra Island.exe nessa pasta.",
    );
    app.exit(1);
    return;
  }
  app.setAppUserModelId("com.island.desktop");
  window = new BrowserWindow({
    ...position(screen.getPrimaryDisplay().workArea, state),
    title: "Island",
    transparent: true,
    frame: false,
    resizable: false,
    maximizable: false,
    minimizable: false,
    fullscreenable: false,
    skipTaskbar: true,
    alwaysOnTop: true,
    show: false,
    hasShadow: false,
    backgroundColor: "#00000000",
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      backgroundThrottling: false,
      devTools: !app.isPackaged,
    },
  });
  window.setMenu(null);
  setupHub(window, trusted);
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.webContents.on("will-attach-webview", (event) =>
    event.preventDefault(),
  );
  window.webContents.session.setPermissionRequestHandler(
    (_contents, _permission, callback) => callback(false),
  );
  window.webContents.session.setPermissionCheckHandler(() => false);
  window.webContents.on("render-process-gone", (_event, details) => {
    rendererReady = false;
    search?.rendererGone();
    searchOrigin = null;
    console.error("Renderer encerrado:", details.reason);
    if (quitting || closingStorage) return;
    window?.setIgnoreMouseEvents(false);
    void dialog
      .showMessageBox({
        type: "warning",
        title: "Island · interface interrompida",
        message: "A interface da Island foi interrompida.",
        detail:
          "Os dados já recebidos serão gravados. Rascunhos que ainda estavam somente na interface podem ter sido perdidos.",
        buttons: ["Reabrir interface", "Encerrar Island"],
        defaultId: 0,
        cancelId: 1,
      })
      .then(async ({ response }) => {
        if (response === 1) {
          app.quit();
          return;
        }
        if (!window || window.isDestroyed() || closingStorage) return;
        if (devUrl) await window.loadURL(devUrl);
        else await window.loadFile(page);
        update({ ...state, expanded: true }, true);
      })
      .catch(console.error);
  });
  window.on("blur", () => {
    searchOrigin = null;
    if (state.expanded) update({ ...state, expanded: false });
  });
  window.on("close", (event) => {
    if (!quitting) {
      event.preventDefault();
      update({ ...state, expanded: false });
      window?.hide();
    }
  });
  window.once("ready-to-show", show);
  search = new SearchController(
    globalShortcut,
    () => {
      if (!window || window.isDestroyed() || quitting || closingStorage) return;
      searchOrigin ??= {
        expanded: state.expanded,
        visible: window.isVisible(),
      };
      update({ ...state, expanded: true }, true);
    },
    (token) => {
      if (window && !window.isDestroyed())
        window.webContents.send(SEARCH.open, token);
    },
  );
  window.webContents.on("did-start-loading", () => {
    rendererReady = false;
    search?.rendererGone();
  });

  let searchStarted = false;
  productivity = await setupProductivity(
    window,
    trusted,
    (settings) => {
      if (!searchStarted) {
        searchStarted = true;
        search?.start(settings.searchEnabled, settings.searchAccelerator);
      }
      if (state.edge !== settings.edge)
        update({ ...state, edge: settings.edge });
    },
    async (settings, commit) => {
      await search!.configure(
        settings.searchEnabled,
        settings.searchAccelerator,
        commit,
      );
      refreshTray();
    },
  );
  ipcMain.handle(SEARCH.request, (event) => {
    if (!trusted(event)) throw new Error("Emissor inválido");
    search?.open();
  });
  ipcMain.handle(CHANNEL.ready, (event) => {
    if (!trusted(event)) throw new Error("Emissor inválido");
    rendererReady = true;
    search?.rendererReady();
    if (capturePending) {
      capturePending = false;
      openCapture();
    }
  });
  ipcMain.handle(SEARCH.status, (event) => {
    if (!trusted(event)) throw new Error("Emissor inválido");
    return search?.status();
  });
  ipcMain.handle(SEARCH.close, (event, restore: unknown) => {
    if (!trusted(event) || typeof restore !== "boolean")
      throw new Error("Emissor inválido");
    const origin = searchOrigin;
    searchOrigin = null;
    if (restore && origin) {
      update({ ...state, expanded: origin.expanded });
      if (!origin.visible) window?.hide();
    }
  });
  ipcMain.handle(C.captureOpen, (event) => {
    if (!trusted(event)) throw new Error("Emissor inválido");
    openCapture();
  });
  if (!globalShortcut.register("CommandOrControl+Shift+Space", openCapture)) {
    window.webContents.once("did-finish-load", () =>
      window?.webContents.send(
        C.error,
        "O atalho Ctrl+Shift+Espaço está em uso. Use Captura rápida pelo menu da bandeja.",
      ),
    );
  }
  ipcMain.handle(CHANNEL.get, (event) => {
    if (!trusted(event)) throw new Error("Emissor inválido");
    return state;
  });
  ipcMain.handle(CHANNEL.edge, async (event, value: unknown) => {
    if (!trusted(event) || !isEdge(value))
      throw new Error("Orientação inválida");
    if (productivity) await productivity.setEdge(value);
    else update({ ...state, edge: value });
  });
  ipcMain.handle(CHANNEL.expand, (event, value: unknown) => {
    if (!trusted(event) || typeof value !== "boolean")
      throw new Error("Estado inválido");
    update({ ...state, expanded: value }, value);
  });
  ipcMain.on(CHANNEL.pointer, (event, value: unknown) => {
    if (trusted(event) && typeof value === "boolean")
      window?.setIgnoreMouseEvents(!value, { forward: true });
  });
  ipcMain.on(CHANNEL.collapsed, (event, token: unknown) => {
    if (
      trusted(event) &&
      typeof token === "number" &&
      token === pendingCollapse?.token
    )
      reposition();
  });
  ipcMain.on(CHANNEL.motion, (event, value: unknown) => {
    if (!trusted(event) || typeof value !== "boolean") return;
    motionEnabled = value;
    if (!value) reposition();
  });
  screen.on("display-metrics-changed", reposition);
  screen.on("display-added", reposition);
  screen.on("display-removed", reposition);
  makeTray();
  if (devUrl) await window.loadURL(devUrl);
  else await window.loadFile(page);
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", (_event, commandLine) => {
    if (commandLine.includes("--island-quit")) app.quit();
    else show();
  });
  app
    .whenReady()
    .then(createWindow)
    .catch((error) => {
      console.error(error);
      app.quit();
    });
}
app.on("before-quit", (event) => {
  if (productivity && !storageClosed) {
    event.preventDefault();
    if (!closingStorage) {
      closingStorage = true;
      void productivity
        .close()
        .then(() => {
          storageClosed = true;
          app.quit();
        })
        .catch((error) => {
          closingStorage = false;
          console.error(error);
          window?.webContents.send(
            C.error,
            "Não foi possível confirmar o salvamento das notas. Salve suas alterações e tente encerrar novamente.",
          );
          window?.show();
          window?.focus();
        });
    }
    return;
  }
  clearTimeout(pendingCollapse?.timeout);
  quitting = true;
  tray?.destroy();
  search?.close();
  for (const channel of [SEARCH.request, SEARCH.status, SEARCH.close])
    ipcMain.removeHandler(channel);
  globalShortcut.unregisterAll();
  ipcMain.removeHandler(C.captureOpen);
  for (const channel of [
    CHANNEL.ready,
    CHANNEL.get,
    CHANNEL.edge,
    CHANNEL.expand,
  ])
    ipcMain.removeHandler(channel);
  ipcMain.removeAllListeners(CHANNEL.pointer);
  ipcMain.removeAllListeners(CHANNEL.collapsed);
  ipcMain.removeAllListeners(CHANNEL.motion);
  screen.removeListener("display-metrics-changed", reposition);
  screen.removeListener("display-added", reposition);
  screen.removeListener("display-removed", reposition);
});
app.on("window-all-closed", () => app.quit());
