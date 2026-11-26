import { SEARCH } from "../shared/channels";
import { HUB } from "../shared/hub";
import { contextBridge, ipcRenderer, webUtils } from "electron";
import type { Data } from "../shared/productivity";
import { PRODUCTIVITY as C } from "../shared/channels";
import { CHANNEL, type DesktopAPI, type IslandState } from "../shared/island";
let flushNotes = async () => true;
ipcRenderer.on(C.flush, (_event, token: string) => {
  void flushNotes()
    .then((ok) => ipcRenderer.send(C.flushed, token, ok))
    .catch(() => ipcRenderer.send(C.flushed, token, false));
});
const api: DesktopAPI = {
  flushNotes: () => flushNotes(),
  requestSearch: () => ipcRenderer.invoke(SEARCH.request),
  rendererReady: () => ipcRenderer.invoke(CHANNEL.ready),
  closeSearch: (restore) => ipcRenderer.invoke(SEARCH.close, restore),
  searchStatus: () => ipcRenderer.invoke(SEARCH.status),
  onSearch: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, token: string) =>
      callback(token);
    ipcRenderer.on(SEARCH.open, listener);
    return () => ipcRenderer.removeListener(SEARCH.open, listener);
  },
  saveShortcut: (value) => ipcRenderer.invoke(C.shortcutSave, value),
  deleteShortcut: (id) => ipcRenderer.invoke(C.shortcutDelete, id),
  pickShortcutApp: () => ipcRenderer.invoke(C.shortcutPick),
  openShortcut: (id) => ipcRenderer.invoke(C.shortcutOpen, id),
  capture: (value) => ipcRenderer.invoke(C.capture, value),
  openCapture: () => ipcRenderer.invoke(C.captureOpen),
  onCapture: (callback) => {
    const listener = () => callback();
    ipcRenderer.on(C.captureShow, listener);
    return () => {
      ipcRenderer.removeListener(C.captureShow, listener);
    };
  },
  connectCalendar: (provider) =>
    ipcRenderer.invoke(C.calendarConnect, provider),
  calendarStatus: () => ipcRenderer.invoke(C.calendarStatus),
  cancelCalendarConnect: () => ipcRenderer.invoke(C.calendarCancel),
  refreshCalendar: () => ipcRenderer.invoke(C.calendarRefresh),
  disconnectCalendar: () => ipcRenderer.invoke(C.calendarDisconnect),
  hubRead: () => ipcRenderer.invoke(HUB.read),
  hubCommand: (...command) => ipcRenderer.invoke(HUB.command, ...command),
  shelfAdd: (files) =>
    ipcRenderer.invoke(
      HUB.addFiles,
      files.map((file) => webUtils.getPathForFile(file)),
    ),
  shelfDrag: (id) => ipcRenderer.send(HUB.drag, id),
  onFlushNotes: (callback) => {
    flushNotes = callback;
    return () => {
      flushNotes = async () => true;
    };
  },
  getData: () => ipcRenderer.invoke(C.get),
  setTaskDone: (id, done) => ipcRenderer.invoke(C.taskSetDone, { id, done }),
  saveTask: (value) => ipcRenderer.invoke(C.taskSave, value),
  deleteTask: (id) => ipcRenderer.invoke(C.taskDelete, id),
  createNote: () => ipcRenderer.invoke(C.noteCreate),
  saveNote: (value) => ipcRenderer.invoke(C.noteSave, value),
  deleteNote: (id) => ipcRenderer.invoke(C.noteDelete, id),
  timer: (value) => ipcRenderer.invoke(C.timer, value),
  saveSettings: (value) => ipcRenderer.invoke(C.settings, value),
  openApp: (id) => ipcRenderer.invoke(C.openApp, id),
  onData: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, data: Data) =>
      callback(data);
    ipcRenderer.on(C.changed, listener);
    return () => ipcRenderer.removeListener(C.changed, listener);
  },
  onError: (callback) => {
    const listener = (_event: Electron.IpcRendererEvent, message: string) =>
      callback(message);
    ipcRenderer.on(C.error, listener);
    return () => ipcRenderer.removeListener(C.error, listener);
  },
  getState: () => ipcRenderer.invoke(CHANNEL.get),
  completeCollapse: (token) => ipcRenderer.send(CHANNEL.collapsed, token),
  setMotionEnabled: (enabled) => ipcRenderer.send(CHANNEL.motion, enabled),
  setEdge: (edge) => ipcRenderer.invoke(CHANNEL.edge, edge),
  setExpanded: (value) => ipcRenderer.invoke(CHANNEL.expand, value),
  setInteractive: (value) => ipcRenderer.send(CHANNEL.pointer, value),
  onState: (callback) => {
    const listener = (
      _event: Electron.IpcRendererEvent,
      state: IslandState,
      collapseToken?: number,
    ) => callback(state, collapseToken);
    ipcRenderer.on(CHANNEL.state, listener);
    return () => ipcRenderer.removeListener(CHANNEL.state, listener);
  },
};
contextBridge.exposeInMainWorld("desktopAPI", api);
