import { contextBridge, ipcRenderer } from "electron";
import { CHANNEL, type DesktopAPI } from "../shared/island";
const api: DesktopAPI = {
  placeWindow: (placement) => ipcRenderer.invoke(CHANNEL.place, placement),
};
contextBridge.exposeInMainWorld("desktopAPI", api);
