import { expect, it } from "vitest";
import {
  containCompanion,
  planCompanionMove,
} from "../src/renderer/src/companion-motion";

it("runs, jumps and flips on a repeatable cycle without entering content", () => {
  const area = { left: 10, top: 12, right: 590, bottom: 70 };
  let point = { x: 24, y: 24 };
  const actions = new Set<string>();
  for (let beat = 0; beat < 60; beat++) {
    const move = planCompanionMove(point, area, beat);
    actions.add(move.action);
    for (const x of move.x)
      expect(x >= area.left && x <= area.right).toBe(true);
    for (const y of move.y)
      expect(y >= area.top && y <= area.bottom).toBe(true);
    if (move.action === "flip") expect(Math.abs(move.rotation[1])).toBe(360);
    point = move.target;
  }
  expect([...actions]).toEqual(["run", "jump", "flip"]);
});
it("clamps positions after the playground changes size", () => {
  const area = { left: 10, top: 10, right: 50, bottom: 20 };
  expect(containCompanion({ x: 500, y: 400 }, area)).toEqual({ x: 50, y: 20 });
});
