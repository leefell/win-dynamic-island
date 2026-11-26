import type { SearchAPI } from "./search";
import type { HubAPI } from "./hub";
export const EDGES = ["top", "right", "bottom", "left"] as const;
import type { ProductivityAPI } from "./productivity";
export type Edge = (typeof EDGES)[number];
export interface IslandState {
  edge: Edge;
  expanded: boolean;
}
export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}
export const CHANNEL = {
  ready: "island:ready",
  get: "island:get",
  edge: "island:edge",
  expand: "island:expand",
  collapsed: "island:collapsed",
  pointer: "island:pointer",
  state: "island:state",
  motion: "island:motion",
} as const;
export interface DesktopAPI extends ProductivityAPI, HubAPI, SearchAPI {
  getState(): Promise<IslandState>;
  rendererReady(): Promise<void>;
  setEdge(edge: Edge): Promise<void>;
  setExpanded(expanded: boolean): Promise<void>;
  completeCollapse(token: number): void;
  setInteractive(interactive: boolean): void;
  setMotionEnabled(enabled: boolean): void;
  onState(
    callback: (state: IslandState, collapseToken?: number) => void,
  ): () => void;
}
export const CAPSULE_LENGTH = 400;
export const CAPSULE_DEPTH = 32;
export function isEdge(value: unknown): value is Edge {
  return typeof value === "string" && EDGES.some((edge) => edge === value);
}
export function position(area: Bounds, state: IslandState): Bounds {
  const vertical = state.edge === "left" || state.edge === "right";
  const width = Math.min(
    area.width,
    state.expanded ? 650 : vertical ? CAPSULE_DEPTH : CAPSULE_LENGTH,
  );
  const height = Math.min(
    area.height,
    state.expanded ? 460 : vertical ? CAPSULE_LENGTH : CAPSULE_DEPTH,
  );
  return {
    x:
      state.edge === "left"
        ? area.x
        : state.edge === "right"
          ? area.x + area.width - width
          : area.x + Math.round((area.width - width) / 2),
    y:
      state.edge === "top"
        ? area.y
        : state.edge === "bottom"
          ? area.y + area.height - height
          : area.y + Math.round((area.height - height) / 2),
    width,
    height,
  };
}
