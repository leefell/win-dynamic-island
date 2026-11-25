export interface Playground {
  left: number;
  right: number;
  top: number;
  bottom: number;
}
export interface Point {
  x: number;
  y: number;
}
export function containCompanion(point: Point, area: Playground): Point {
  return {
    x: Math.max(area.left, Math.min(area.right, point.x)),
    y: Math.max(area.top, Math.min(area.bottom, point.y)),
  };
}
export function planCompanionMove(from: Point, area: Playground, beat: number) {
  const action = (["run", "jump", "flip", "run", "flip", "jump"] as const)[
    beat % 6
  ];
  const ratio = beat % 2 === 0 ? 0.85 : 0.15;
  const start = containCompanion(from, area);
  const end = containCompanion(
    { x: area.left + (area.right - area.left) * ratio, y: area.bottom },
    area,
  );
  const apex =
    action === "run" ? Math.max(area.top, area.bottom - 5) : area.top;
  return {
    action,
    target: end,
    x: [start.x, (start.x + end.x) / 2, end.x],
    y: [start.y, apex, end.y],
    rotation: action === "flip" ? [0, beat % 2 ? -360 : 360] : [0, 0],
    duration:
      action === "run"
        ? Math.max(0.7, Math.min(1.4, Math.abs(end.x - start.x) / 360))
        : 0.85,
  };
}
