import { describe, expect, it, vi } from "vitest";
import {
  NoteSelection,
  mergeSettingsDraft,
} from "../src/renderer/src/editor-state";
import { defaultData } from "../src/shared/productivity";

const note = (id: string, content: string) => ({ id, title: id, content });
function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => {
    resolve = done;
  });
  return { promise, resolve };
}
describe("Note selection while autosave is pending", () => {
  it("does not restore the persisted version when clicking the current note", async () => {
    const flush = vi.fn(async () => true),
      read = vi.fn(async () => [note("a", "old")]),
      apply = vi.fn();
    await new NoteSelection().select("a", "a", flush, read, apply);
    expect(flush).not.toHaveBeenCalled();
    expect(read).not.toHaveBeenCalled();
    expect(apply).not.toHaveBeenCalled();
  });
  it("reads the destination only after a delayed save completes", async () => {
    const save = deferred<boolean>();
    let stored = [note("b", "old")];
    const apply = vi.fn(),
      read = vi.fn(async () => stored);
    const selection = new NoteSelection().select(
      "b",
      "a",
      () => save.promise,
      read,
      apply,
    );
    expect(read).not.toHaveBeenCalled();
    stored = [note("b", "latest")];
    save.resolve(true);
    await selection;
    expect(apply).toHaveBeenCalledWith(note("b", "latest"));
  });
  it("ignores out-of-order selections and failed saves", async () => {
    const first = deferred<ReturnType<typeof note>[]>();
    const select = new NoteSelection(),
      apply = vi.fn();
    const a = select.select(
      "b",
      "a",
      async () => true,
      () => first.promise,
      apply,
    );
    await Promise.resolve();
    await select.select(
      "c",
      "a",
      async () => true,
      async () => [note("c", "new")],
      apply,
    );
    first.resolve([note("b", "late")]);
    await a;
    await select.select(
      "b",
      "c",
      async () => false,
      async () => [note("b", "old")],
      apply,
    );
    expect(apply.mock.calls).toEqual([[note("c", "new")]]);
  });
});
it("preserves dirty preference fields across timer and orientation publications", () => {
  const settings = defaultData().settings;
  const draft = { ...settings, focusMinutes: 42, animations: false };
  const incoming = { ...settings, edge: "left" as const };
  const result = mergeSettingsDraft(
    draft,
    incoming,
    new Set(["focusMinutes", "animations"]),
  );
  expect(result).toEqual({ ...incoming, focusMinutes: 42, animations: false });
  expect(
    mergeSettingsDraft(
      result,
      { ...incoming },
      new Set(["focusMinutes", "animations"]),
    ),
  ).toEqual(result);
});
