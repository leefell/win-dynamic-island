import {
  app,
  BrowserWindow,
  ipcMain,
  Menu,
  nativeImage,
  screen,
  Tray,
  type IpcMainInvokeEvent,
} from "electron";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { CHANNEL, fitBounds, isPlacement, position } from "../shared/island";
let window: BrowserWindow | undefined;
let tray: Tray | undefined;
const devUrl = process.env.ELECTRON_RENDERER_URL;
const page = join(__dirname, "../renderer/index.html");
const trustedUrl = devUrl ? new URL(devUrl).href : pathToFileURL(page).href;
function trusted(event: IpcMainInvokeEvent) {
  return (
    !!window &&
    event.sender === window.webContents &&
    event.senderFrame === window.webContents.mainFrame &&
    event.senderFrame.url === trustedUrl
  );
}
function show() {
  if (window?.isMinimized()) window.restore();
  window?.show();
  window?.focus();
}
function fitToDisplay() {
  if (!window || window.isDestroyed() || window.isMaximized()) return;
  const bounds = window.getBounds();
  window.setBounds(
    fitBounds(bounds, screen.getDisplayMatching(bounds).workArea),
  );
}
function makeTray() {
  const pixels = Buffer.alloc(16 * 16 * 4);
  for (let y = 3; y < 13; y++)
    for (let x = 1; x < 15; x++) {
      if ((x < 3 || x > 12) && (y < 5 || y > 10)) continue;
      const offset = (y * 16 + x) * 4;
      pixels[offset] = 172;
      pixels[offset + 1] = 235;
      pixels[offset + 2] = 113;
      pixels[offset + 3] = 255;
    }
  tray = new Tray(
    nativeImage.createFromBitmap(pixels, { width: 16, height: 16 }),
  );
  tray.setToolTip("Desktop Island");
  tray.setContextMenu(
    Menu.buildFromTemplate([
      { label: "Abrir Desktop Island", click: show },
      { label: "Ocultar na bandeja", click: () => window?.hide() },
      { type: "separator" },
      { label: "Encerrar Desktop Island", click: () => app.quit() },
    ]),
  );
  tray.on("click", show);
}
async function createWindow() {
  window = new BrowserWindow({
    ...position(screen.getPrimaryDisplay().workArea),
    title: "Desktop Island",
    transparent: false,
    frame: true,
    resizable: true,
    maximizable: true,
    minimizable: true,
    skipTaskbar: false,
    alwaysOnTop: false,
    show: false,
    backgroundColor: "#15161a",
    webPreferences: {
      preload: join(__dirname, "../preload/index.js"),
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      devTools: !app.isPackaged,
    },
  });
  window.setMenu(null);
  window.webContents.setWindowOpenHandler(() => ({ action: "deny" }));
  window.webContents.on("will-navigate", (event) => event.preventDefault());
  window.webContents.on("will-attach-webview", (event) =>
    event.preventDefault(),
  );
  window.webContents.session.setPermissionRequestHandler(
    (_contents, _permission, callback) => callback(false),
  );
  window.webContents.session.setPermissionCheckHandler(() => false);
  window.webContents.on("render-process-gone", (_event, details) =>
    console.error("Renderer encerrado:", details.reason),
  );
  window.once("ready-to-show", () => window?.showInactive());
  ipcMain.handle(CHANNEL.place, (event, value: unknown) => {
    if (!trusted(event) || !isPlacement(value))
      throw new Error("Solicitação inválida");
    if (!window) return;
    const display = screen.getDisplayMatching(window.getBounds());
    if (window.isMaximized()) window.unmaximize();
    window.setBounds(position(display.workArea, value));
  });
  screen.on("display-metrics-changed", fitToDisplay);
  screen.on("display-removed", fitToDisplay);
  makeTray();
  if (devUrl) await window.loadURL(devUrl);
  else await window.loadFile(page);
}
if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on("second-instance", show);
  app
    .whenReady()
    .then(createWindow)
    .catch((error) => {
      console.error(error);
      app.quit();
    });
}
app.on("before-quit", () => {
  tray?.destroy();
  ipcMain.removeHandler(CHANNEL.place);
  screen.removeListener("display-metrics-changed", fitToDisplay);
  screen.removeListener("display-removed", fitToDisplay);
});
app.on("window-all-closed", () => app.quit());
