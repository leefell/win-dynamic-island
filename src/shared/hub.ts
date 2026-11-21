export const HUB = {
  read: "hub:read",
  command: "hub:command",
  addFiles: "hub:files",
  drag: "hub:drag",
} as const;
export type HubAction =
  | "notifications"
  | "notifications-request"
  | "spotify"
  | "spotify-toggle"
  | "spotify-next"
  | "spotify-previous";
export interface Notice {
  id: string;
  app: string;
  title: string;
  body: string;
  time: number;
}
export interface Notices {
  status: "ready" | "needs-package" | "permission" | "denied" | "unavailable";
  items: Notice[];
}
export interface Media {
  status: "ready" | "inactive" | "unsupported" | "unavailable";
  title?: string;
  artist?: string;
  playing?: boolean;
  canToggle?: boolean;
  canNext?: boolean;
  canPrevious?: boolean;
}
export interface Clip {
  id: string;
  text: string;
  time: number;
}
export interface ShelfFile {
  id: string;
  name: string;
  path: string;
  size: number;
}
export interface HubState {
  clips: Clip[];
  capturing: boolean;
  files: ShelfFile[];
}
export interface HubAPI {
  hubRead(): Promise<HubState>;
  hubCommand<C extends HubCommand>(...command: C): Promise<HubResults[C[0]]>;
  shelfAdd(files: File[]): Promise<HubState>;
  shelfDrag(id: string): void;
}
export interface HubResults {
  notifications: Notices;
  "notifications-request": Notices;
  spotify: Media;
  "spotify-toggle": Media;
  "spotify-next": Media;
  "spotify-previous": Media;
  "spotify-open": void;
  "clipboard-start": HubState;
  "clipboard-stop": HubState;
  "clipboard-clear": HubState;
  "clipboard-copy": HubState;
  "file-remove": HubState;
}
export type HubCommandAction = keyof HubResults;
export type HubCommand = {
  [A in HubCommandAction]: A extends "clipboard-copy" | "file-remove"
    ? [action: A, id: string]
    : [action: A];
}[HubCommandAction];
