import { afterEach, describe, expect, it, vi } from "vitest";
import { animateBounds, interpolateBounds } from "../src/main/animation";
afterEach(() => vi.useRealTimers());
describe("Transição nativa", () => {
  const from = { x: 100, y: 0, width: 400, height: 32 };
  const to = { x: 102, y: 0, width: 650, height: 460 };
  it("mantém a borda ancorada sem ultrapassar o destino", () => {
    for (const t of [0, 0.1, 0.5, 0.9, 1]) {
      const frame = interpolateBounds(from, to, t);
      expect(frame.y).toBe(0);
      expect(frame.height).toBeGreaterThanOrEqual(32);
      expect(frame.height).toBeLessThanOrEqual(460);
    }
    expect(interpolateBounds(from, to, 1)).toEqual(to);
  });
  it("finaliza na geometria exata e desliga o timer", () => {
    vi.useFakeTimers();
    const apply = vi.fn();
    animateBounds(from, to, apply);
    vi.advanceTimersByTime(300);
    expect(apply).toHaveBeenLastCalledWith(to);
    expect(vi.getTimerCount()).toBe(0);
  });
  it("cancela uma transição interrompida sem aplicar quadros antigos", () => {
    vi.useFakeTimers();
    const apply = vi.fn();
    const cancel = animateBounds(from, to, apply);
    vi.advanceTimersByTime(80);
    cancel();
    const count = apply.mock.calls.length;
    vi.advanceTimersByTime(500);
    expect(apply).toHaveBeenCalledTimes(count);
    expect(vi.getTimerCount()).toBe(0);
  });
});
