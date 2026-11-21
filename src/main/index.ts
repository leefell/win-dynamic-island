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
import { animateBounds } from "./animation";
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
let captureWindow: BrowserWindow | undefined;
let tray: Tray | undefined;
let search: SearchController | undefined;
let searchOrigin: { expanded: boolean; visible: boolean } | null = null;
let quitting = false;
let productivity: Awaited<ReturnType<typeof setupProductivity>> | undefined;
let closingStorage = false;
let storageClosed = false;
let motionEnabled = true;
let cancelAnimation: (() => void) | undefined;
let state: IslandState = { edge: "top", expanded: false };
const devUrl = process.env.ELECTRON_RENDERER_URL;
const page = join(__dirname, "../renderer/index.html");
const trustedUrl = devUrl ? new URL(devUrl).href : pathToFileURL(page).href;
const captureUrl = trustedUrl + "#capture";
const labels: Record<Edge, string> = {
  top: "Em cima",
  right: "À direita",
  bottom: "Embaixo",
  left: "À esquerda",
};
function trusted(event: IpcMainInvokeEvent | IpcMainEvent) {
  return (
    [window, captureWindow].some((candidate) => !!candidate && !candidate.isDestroyed() && event.sender === candidate.webContents && event.senderFrame === candidate.webContents.mainFrame && event.senderFrame.url === (candidate === captureWindow ? captureUrl : trustedUrl))
  );
}
async function openCapture() {
  if (!captureWindow || captureWindow.isDestroyed()) {
    captureWindow = new BrowserWindow({
      width: 480, height: 340, title: "Island · Captura rápida", resizable: false,
      maximizable: false, minimizable: false, alwaysOnTop: true, show: false,
      backgroundColor: "#0a0a0a", autoHideMenuBar: true,
      webPreferences: { preload: join(__dirname, "../preload/index.js"), contextIsolation: true, nodeIntegration: false, sandbox: true, devTools: !app.isPackaged },
    });
    captureWindow.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
    captureWindow.webContents.on("will-navigate", (event) => event.preventDefault());
    captureWindow.webContents.on("will-attach-webview", (event) => event.preventDefault());
    captureWindow.on("close", (event) => { if (!quitting) { event.preventDefault(); captureWindow?.hide(); } });
    if (devUrl) await captureWindow.loadURL(captureUrl);
    else await captureWindow.loadFile(page, { hash: "capture" });
  }
  captureWindow.show(); captureWindow.focus();
}
function reposition() {
  cancelAnimation?.();
  cancelAnimation = undefined;
  if (window && !window.isDestroyed())
    window.setBounds(position(screen.getPrimaryDisplay().workArea, state));
}
function update(next: IslandState, focus = false) {
  const sameEdge = state.edge === next.edge;
  const changed = state.expanded !== next.expanded;
  cancelAnimation?.();
  cancelAnimation = undefined;
  state = next;
  window?.setIgnoreMouseEvents(false);
  window?.webContents.send(CHANNEL.state, state);
  if (window && motionEnabled && sameEdge && changed) {
    const target = position(screen.getPrimaryDisplay().workArea, state);
    cancelAnimation = animateBounds(window.getBounds(), target, (bounds) => {
      if (window && !window.isDestroyed()) window.setBounds(bounds);
    });
  } else reposition();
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
      { label: `Buscar em tudo · ${search?.status().state === "active" ? search.status().accelerator : "menu"}`, click: () => search?.open() },
      { label: "Captura rápida · Ctrl+Shift+Espaço", click: () => void openCapture().catch(console.error) },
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
    search?.rendererGone(); searchOrigin = null;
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
  search = new SearchController(globalShortcut, () => {
    if (!window || window.isDestroyed() || quitting || closingStorage) return;
    searchOrigin ??= { expanded: state.expanded, visible: window.isVisible() };
    update({ ...state, expanded: true }, true);
  }, (token) => { if (window && !window.isDestroyed()) window.webContents.send(SEARCH.open, token); });
  window.webContents.on("did-start-loading", () => search?.rendererGone());

  let searchStarted = false;
  productivity = await setupProductivity(window, trusted, (settings) => {
    if (!searchStarted) { searchStarted = true; search?.start(settings.searchEnabled, settings.searchAccelerator); }
    if (state.edge !== settings.edge) update({ ...state, edge: settings.edge });
  }, async (settings, commit) => { await search!.configure(settings.searchEnabled, settings.searchAccelerator, commit); refreshTray(); });
  const mainTrusted = (event: IpcMainInvokeEvent) => trusted(event) && event.sender === window?.webContents;
  ipcMain.handle(SEARCH.request, (event) => { if (!mainTrusted(event)) throw new Error("Emissor inválido"); search?.open(); });
  ipcMain.handle(SEARCH.ready, (event) => { if (!mainTrusted(event)) throw new Error("Emissor inválido"); search?.rendererReady(); });
  ipcMain.handle(SEARCH.status, (event) => { if (!mainTrusted(event)) throw new Error("Emissor inválido"); return search?.status(); });
  ipcMain.handle(SEARCH.close, (event, restore: unknown) => {
    if (!mainTrusted(event) || typeof restore !== "boolean") throw new Error("Emissor inválido");
    const origin = searchOrigin; searchOrigin = null;
    if (restore && origin) { update({ ...state, expanded: origin.expanded }); if (!origin.visible) window?.hide(); }
  });
  ipcMain.handle(C.captureOpen, async (event) => { if (!trusted(event)) throw new Error("Emissor inválido"); await openCapture(); });
  ipcMain.handle(C.captureHide, (event) => { if (!trusted(event)) throw new Error("Emissor inválido"); captureWindow?.hide(); });
  if (!globalShortcut.register("CommandOrControl+Shift+Space", () => void openCapture().catch(console.error))) {
    window.webContents.once("did-finish-load", () => window?.webContents.send(C.error, "O atalho Ctrl+Shift+Espaço está em uso. Use Captura rápida pelo menu da bandeja."));
  }
  ipcMain.handle(CHANNEL.get, (event) => {
    if (!trusted(event)) throw new Error("Emissor inválido");
    return state;
  });
  ipcMain.handle(CHANNEL.edge, async (event, value: unknown) => {
    if (!trusted(event) || !isEdge(value))
      throw new Error("Orientação inválida");
    if (productivity) await productivity.setEdge(value);
    update({ ...state, edge: value });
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
            "data:error",
            "Não foi possível confirmar o salvamento das notas. Salve suas alterações e tente encerrar novamente.",
          );
          window?.show();
          window?.focus();
        });
    }
    return;
  }
  cancelAnimation?.();
  quitting = true;
  tray?.destroy();
  search?.close();
  for (const channel of [SEARCH.request, SEARCH.ready, SEARCH.status, SEARCH.close]) ipcMain.removeHandler(channel);
  globalShortcut.unregisterAll();
  for (const channel of [C.captureOpen, C.captureHide]) ipcMain.removeHandler(channel);
  for (const channel of [CHANNEL.get, CHANNEL.edge, CHANNEL.expand])
    ipcMain.removeHandler(channel);
  ipcMain.removeAllListeners(CHANNEL.pointer);
  ipcMain.removeAllListeners(CHANNEL.motion);
  screen.removeListener("display-metrics-changed", reposition);
  screen.removeListener("display-added", reposition);
  screen.removeListener("display-removed", reposition);
});
app.on("window-all-closed", () => app.quit());
