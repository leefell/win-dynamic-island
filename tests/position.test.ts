import { describe, expect, it } from "vitest";
import { EDGES, isEdge, position } from "../src/shared/island";
describe("Orientação da ilha", () => {
  const area = { x: -1920, y: 40, width: 1920, height: 1040 };
  it.each(EDGES)("mantém a borda %s ancorada ao expandir", (edge) => {
    const compact = position(area, { edge, expanded: false });
    const expanded = position(area, { edge, expanded: true });
    if (edge === "top") expect([compact.y, expanded.y]).toEqual([40, 40]);
    if (edge === "bottom")
      expect([
        compact.y + compact.height,
        expanded.y + expanded.height,
      ]).toEqual([1080, 1080]);
    if (edge === "left")
      expect([compact.x, expanded.x]).toEqual([-1920, -1920]);
    if (edge === "right")
      expect([compact.x + compact.width, expanded.x + expanded.width]).toEqual([
        0, 0,
      ]);
    expect(expanded.width).toBe(650);
    expect(expanded.height).toBe(460);
  });
  it.each(EDGES)("não ultrapassa uma área pequena na borda %s", (edge) => {
    const tiny = { x: 10, y: 20, width: 200, height: 180 };
    expect(position(tiny, { edge, expanded: true })).toEqual(tiny);
  });
  it("muda o sentido da ilha, não divide a tela", () => {
    expect(position(area, { edge: "left", expanded: false })).toMatchObject({
      width: 32,
      height: 400,
    });
    expect(position(area, { edge: "top", expanded: false })).toMatchObject({
      width: 400,
      height: 32,
    });
  });
  it.each([null, {}, "center", "shell", 10])(
    "rejeita borda inválida %j",
    (value) => expect(isEdge(value)).toBe(false),
  );
});
