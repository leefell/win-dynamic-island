import { describe, expect, it } from "vitest";
import {
  fitBounds,
  isPlacement,
  position,
  PLACEMENTS,
} from "../src/shared/island";
describe("Geometria da janela", () => {
  const area = { x: -1920, y: 40, width: 1920, height: 1040 };
  it("centraliza sem exceder área útil", () => {
    expect(position(area)).toEqual({
      x: -1520,
      y: 180,
      width: 1120,
      height: 760,
    });
  });
  it.each(PLACEMENTS)(
    "mantém %s dentro da área útil, inclusive dimensões ímpares",
    (placement) => {
      const odd = { x: -1377, y: 45, width: 1377, height: 723 };
      const result = position(odd, placement);
      expect(result.x).toBeGreaterThanOrEqual(odd.x);
      expect(result.y).toBeGreaterThanOrEqual(odd.y);
      expect(result.x + result.width).toBeLessThanOrEqual(odd.x + odd.width);
      expect(result.y + result.height).toBeLessThanOrEqual(odd.y + odd.height);
    },
  );
  it("alinha as quatro bordas e divide a dimensão correta", () => {
    expect(position(area, "left")).toEqual({
      x: -1920,
      y: 40,
      width: 960,
      height: 1040,
    });
    expect(position(area, "right")).toEqual({
      x: -960,
      y: 40,
      width: 960,
      height: 1040,
    });
    expect(position(area, "top")).toEqual({
      x: -1920,
      y: 40,
      width: 1920,
      height: 520,
    });
    expect(position(area, "bottom")).toEqual({
      x: -1920,
      y: 560,
      width: 1920,
      height: 520,
    });
  });
  it("recupera janela que ficou fora do monitor após desconexão", () => {
    expect(
      fitBounds(
        { x: 2500, y: -100, width: 1200, height: 900 },
        { x: 0, y: 0, width: 800, height: 600 },
      ),
    ).toEqual({ x: 0, y: 0, width: 800, height: 600 });
  });
  it.each([null, {}, "shell", "", 10])(
    "rejeita argumento não autorizado %j",
    (value) => expect(isPlacement(value)).toBe(false),
  );
});
