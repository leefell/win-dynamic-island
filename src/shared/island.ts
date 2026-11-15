export const PLACEMENTS = ["center", "left", "right", "top", "bottom"] as const;
export type Placement = (typeof PLACEMENTS)[number];
export const CHANNEL = { place: "window:place" } as const;
export interface DesktopAPI {
  placeWindow(placement: Placement): Promise<void>;
}
export interface Bounds {
  x: number;
  y: number;
  width: number;
  height: number;
}
export function isPlacement(value: unknown): value is Placement {
  return typeof value === "string" && PLACEMENTS.some((item) => item === value);
}
export function position(
  area: Bounds,
  placement: Placement = "center",
): Bounds {
  if (placement === "left" || placement === "right") {
    const width = Math.floor(area.width / 2);
    return {
      x: area.x + (placement === "right" ? area.width - width : 0),
      y: area.y,
      width,
      height: area.height,
    };
  }
  if (placement === "top" || placement === "bottom") {
    const height = Math.floor(area.height / 2);
    return {
      x: area.x,
      y: area.y + (placement === "bottom" ? area.height - height : 0),
      width: area.width,
      height,
    };
  }
  const width = Math.min(1120, area.width),
    height = Math.min(760, area.height);
  return {
    x: area.x + Math.floor((area.width - width) / 2),
    y: area.y + Math.floor((area.height - height) / 2),
    width,
    height,
  };
}
export function fitBounds(bounds: Bounds, area: Bounds): Bounds {
  const width = Math.min(bounds.width, area.width),
    height = Math.min(bounds.height, area.height);
  return {
    width,
    height,
    x: Math.max(area.x, Math.min(bounds.x, area.x + area.width - width)),
    y: Math.max(area.y, Math.min(bounds.y, area.y + area.height - height)),
  };
}
