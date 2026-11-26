// @vitest-environment jsdom
import { cleanup, fireEvent, render, within } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { Companion } from "../src/renderer/src/companion";

afterEach(cleanup);

it("acompanha o mouse na ilha e volta ao centro ao sair ou descansar", () => {
  vi.useFakeTimers();
  try {
    const { container } = render(
      <div className="island">
        <header>
          <Companion enabled />
        </header>
        <main>Conteúdo</main>
      </div>,
    );
    const island = container.querySelector<HTMLElement>(".island")!;
    const eyes = island.querySelector<SVGGElement>(".mascot-eyes")!;
    const move = () => {
      fireEvent.pointerMove(island.querySelector("main")!, {
        clientX: 240,
        clientY: 240,
        pointerType: "mouse",
      });
      vi.advanceTimersByTime(32);
    };
    move();
    expect(eyes.style.translate).toBe("2.2px 1.3px");
    fireEvent.pointerLeave(island);
    expect(eyes.style.translate).toBe("");

    move();
    fireEvent.click(
      within(island).getByRole("button", { name: "Descansar mascote" }),
    );
    move();
    expect(eyes.style.translate).toBe("");
  } finally {
    vi.useRealTimers();
  }
});

it("mantém o mascote no cabeçalho ao descansar e acordar", () => {
  const { container, rerender } = render(
    <header>
      <Companion enabled />
    </header>,
  );
  const header = container.querySelector("header")!;
  const button = within(header).getByRole("button", {
    name: "Descansar mascote",
  });
  const mascot = button.querySelector("svg")!;
  expect(mascot.classList.contains("mascot-awake")).toBe(true);

  fireEvent.click(button);
  expect(button.getAttribute("aria-pressed")).toBe("true");
  expect(mascot.classList.contains("mascot-resting")).toBe(true);
  expect(mascot.classList.contains("mascot-awake")).toBe(false);
  expect(mascot.closest("header")).toBe(header);

  fireEvent.click(button);
  expect(button.getAttribute("aria-pressed")).toBe("false");
  expect(mascot.classList.contains("mascot-awake")).toBe(true);

  rerender(
    <header>
      <Companion enabled={false} />
    </header>,
  );
  expect(mascot.classList.contains("mascot-awake")).toBe(false);
});
