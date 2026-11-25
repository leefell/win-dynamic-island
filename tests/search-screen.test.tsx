// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { GlobalSearch } from "../src/renderer/src/screens/search";
import { defaultData } from "../src/shared/productivity";
afterEach(cleanup);
it("focuses, retains and selects query when invoked again", () => {
  const data = defaultData(),
    choose = vi.fn(),
    close = vi.fn();
  const view = render(
    <GlobalSearch
      data={data}
      onChoose={choose}
      onClose={close}
      focusToken="1"
    />,
  );
  const input = screen.getByRole("textbox") as HTMLInputElement;
  expect(document.activeElement).toBe(input);
  fireEvent.change(input, { target: { value: "texto" } });
  view.rerender(
    <GlobalSearch
      data={data}
      onChoose={choose}
      onClose={close}
      focusToken="2"
    />,
  );
  expect(input.value).toBe("texto");
  expect(input.selectionEnd).toBe(5);
  expect(input.selectionStart).toBe(0);
  fireEvent.keyDown(input, { key: "Escape" });
  expect(close).toHaveBeenCalledOnce();
});
it("clamps selection when a result disappears and ignores empty Enter", () => {
  const data = defaultData(),
    choose = vi.fn();
  data.tasks = [
    { id: "a", title: "Task A", done: false },
    { id: "b", title: "Task B", done: false },
  ];
  const view = render(
    <GlobalSearch data={data} onChoose={choose} onClose={() => {}} />,
  );
  const input = screen.getByRole("textbox");
  fireEvent.keyDown(input, { key: "Enter" });
  expect(choose).not.toHaveBeenCalled();
  fireEvent.change(input, { target: { value: "Task" } });
  fireEvent.keyDown(input, { key: "ArrowDown" });
  view.rerender(
    <GlobalSearch
      data={{ ...data, tasks: [data.tasks[0]] }}
      onChoose={choose}
      onClose={() => {}}
    />,
  );
  fireEvent.keyDown(input, { key: "Enter" });
  expect(choose.mock.calls[0][0].id).toBe("a");
});
it("keeps Tab focus inside the dialog", () => {
  render(
    <GlobalSearch
      data={defaultData()}
      onChoose={() => {}}
      onClose={() => {}}
    />,
  );
  const input = screen.getByRole("textbox"),
    close = screen.getByRole("button", { name: "Fechar busca" });
  fireEvent.keyDown(input, { key: "Tab" });
  expect(document.activeElement).toBe(close);
  fireEvent.keyDown(close, { key: "Tab", shiftKey: true });
  expect(document.activeElement).toBe(input);
});
