// @vitest-environment jsdom
import { act } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Notes } from "../src/renderer/src/screens/notes";
import { Tasks } from "../src/renderer/src/screens/tasks";
import { Preferences } from "../src/renderer/src/screens/preferences";
import { defaultData } from "../src/shared/productivity";
import type { DesktopAPI } from "../src/shared/island";

function deferred() {
  let resolve!: () => void;
  let reject!: (reason: Error) => void;
  const promise = new Promise<void>((done, fail) => {
    resolve = done;
    reject = fail;
  });
  return { promise, resolve, reject };
}
const run = async (operation: Promise<unknown>) => {
  try {
    await operation;
    return true;
  } catch {
    return false;
  }
};
const a = "00000000-0000-4000-8000-000000000001";
const b = "00000000-0000-4000-8000-000000000002";
const notesData = () => ({
  ...defaultData(),
  notes: [
    { id: a, title: "Nota A", content: "Conteúdo A" },
    { id: b, title: "Nota B", content: "Conteúdo B" },
  ],
});
const tasksData = () => ({
  ...defaultData(),
  tasks: [
    { id: a, title: "Tarefa A", done: false },
    { id: b, title: "Tarefa B", done: false },
  ],
});
const api = {
  searchStatus: vi.fn(async () => ({
    state: "active",
    accelerator: "Ctrl+Shift+K",
  })),
  getData: vi.fn(async () => notesData()),
  onFlushNotes: vi.fn(() => () => {}),
  saveNote: vi.fn(async () => {}),
  deleteNote: vi.fn(async () => {}),
  saveTask: vi.fn(async () => {}),
  deleteTask: vi.fn(async () => {}),
  saveSettings: vi.fn(async () => {}),
};
beforeEach(() => {
  vi.useFakeTimers();
  vi.resetAllMocks();
  api.searchStatus.mockResolvedValue({
    state: "active",
    accelerator: "Ctrl+Shift+K",
  });
  api.getData.mockImplementation(async () => notesData());
  api.onFlushNotes.mockImplementation(() => () => {});
  for (const save of [
    api.saveNote,
    api.deleteNote,
    api.saveTask,
    api.deleteTask,
    api.saveSettings,
  ])
    save.mockResolvedValue(undefined);
  window.desktopAPI = api as unknown as DesktopAPI;
});
afterEach(async () => {
  await act(async () => cleanup());
  vi.useRealTimers();
});
const click = async (name: string) =>
  act(async () => {
    fireEvent.click(screen.getByRole("button", { name }));
  });
const noteContent = () =>
  screen.getByRole("textbox", {
    name: "Conteúdo da nota",
  }) as HTMLTextAreaElement;
const taskTitle = () =>
  screen.getByRole("textbox", { name: "Título da tarefa" }) as HTMLInputElement;
const submitTask = () => {
  fireEvent.submit(taskTitle().closest("form")!);
};

it.each(["success", "failure"])(
  "deleting A (%s) preserves edits in B and its later autosave",
  async (outcome) => {
    const deletion = deferred();
    api.deleteNote.mockReturnValueOnce(deletion.promise);
    render(<Notes data={notesData()} run={run} expanded />);
    await click("Nota A");
    await click("Excluir nota");
    await click("Confirmar");
    expect(noteContent().disabled).toBe(true);
    await click("Nota B");
    fireEvent.change(noteContent(), {
      target: { value: "Rascunho novo de B" },
    });
    await act(async () => {
      if (outcome === "success") deletion.resolve();
      else deletion.reject(new Error("disk failed"));
    });
    expect(noteContent().value).toBe("Rascunho novo de B");
    expect(
      (
        screen.getByRole("textbox", {
          name: "Título da nota",
        }) as HTMLInputElement
      ).value,
    ).toBe("Nota B");
    await act(async () => {
      await vi.advanceTimersByTimeAsync(601);
    });
    expect(api.saveNote).toHaveBeenLastCalledWith({
      id: b,
      title: "Nota B",
      content: "Rascunho novo de B",
    });
  },
);

it("failed deletion of A does not mark a clean B dirty", async () => {
  const deletion = deferred();
  api.deleteNote.mockReturnValueOnce(deletion.promise);
  render(<Notes data={notesData()} run={run} expanded />);
  await click("Nota A");
  await click("Excluir nota");
  await click("Confirmar");
  await click("Nota B");
  await act(async () => deletion.reject(new Error("disk failed")));
  await click("Salvar agora");
  expect(api.saveNote).not.toHaveBeenCalled();
  expect(noteContent().value).toBe("Conteúdo B");
});

it("a failed deletion keeps A's unsaved draft available for saving", async () => {
  const deletion = deferred();
  api.deleteNote.mockReturnValueOnce(deletion.promise);
  render(<Notes data={notesData()} run={run} expanded />);
  await click("Nota A");
  fireEvent.change(noteContent(), { target: { value: "Rascunho de A" } });
  await click("Excluir nota");
  await click("Confirmar");
  await act(async () => deletion.reject(new Error("disk failed")));
  expect(noteContent().value).toBe("Rascunho de A");
  expect(noteContent().disabled).toBe(false);
  await click("Salvar agora");
  expect(api.saveNote).toHaveBeenCalledWith({
    id: a,
    title: "Nota A",
    content: "Rascunho de A",
  });
});

it("saves A's draft before selecting B after a failed deletion", async () => {
  const deletion = deferred();
  api.deleteNote.mockReturnValueOnce(deletion.promise);
  render(<Notes data={notesData()} run={run} expanded />);
  await click("Nota A");
  fireEvent.change(noteContent(), { target: { value: "Rascunho de A" } });
  await click("Excluir nota");
  await click("Confirmar");
  await click("Nota B");
  expect(noteContent().value).toBe("Rascunho de A");
  await act(async () => deletion.reject(new Error("disk failed")));
  expect(api.saveNote).toHaveBeenCalledWith({
    id: a,
    title: "Nota A",
    content: "Rascunho de A",
  });
  expect(noteContent().value).toBe("Conteúdo B");
});

it("selecting the current note before autosave never restores the stale prop", async () => {
  render(<Notes data={notesData()} run={run} expanded />);
  await click("Nota A");
  fireEvent.change(noteContent(), { target: { value: "Texto mais recente" } });
  await click("Nota A");
  expect(noteContent().value).toBe("Texto mais recente");
  expect(api.saveNote).not.toHaveBeenCalled();
  await act(async () => {
    await vi.advanceTimersByTimeAsync(601);
  });
  expect(api.saveNote).toHaveBeenCalledWith({
    id: a,
    title: "Nota A",
    content: "Texto mais recente",
  });
});

it("guards two form submissions in the same tick and releases the guard on failure", async () => {
  const saving = deferred();
  api.saveTask.mockReturnValueOnce(saving.promise);
  render(<Tasks data={tasksData()} run={run} />);
  fireEvent.change(taskTitle(), { target: { value: "Uma tarefa" } });
  act(() => {
    submitTask();
    submitTask();
  });
  expect(api.saveTask).toHaveBeenCalledTimes(1);
  expect(
    (screen.getByRole("button", { name: "Adicionar" }) as HTMLButtonElement)
      .disabled,
  ).toBe(true);
  await act(async () => saving.reject(new Error("disk failed")));
  expect(taskTitle().value).toBe("Uma tarefa");
  expect(
    (screen.getByRole("button", { name: "Adicionar" }) as HTMLButtonElement)
      .disabled,
  ).toBe(false);
  await act(async () => submitTask());
  expect(api.saveTask).toHaveBeenCalledTimes(2);
});

it("a delayed create leaves the next typed task untouched", async () => {
  const saving = deferred();
  api.saveTask.mockReturnValueOnce(saving.promise);
  render(<Tasks data={tasksData()} run={run} />);
  fireEvent.change(taskTitle(), { target: { value: "Primeira tarefa" } });
  act(() => submitTask());
  fireEvent.change(taskTitle(), { target: { value: "Próxima tarefa" } });
  await act(async () => saving.resolve());
  expect(taskTitle().value).toBe("Próxima tarefa");
  expect(api.saveTask).toHaveBeenCalledTimes(1);
});

it("a delayed save of A leaves B's selected editor and new text intact", async () => {
  const saving = deferred();
  api.saveTask.mockReturnValueOnce(saving.promise);
  render(<Tasks data={tasksData()} run={run} />);
  await click("Editar Tarefa A");
  act(() => submitTask());
  await click("Editar Tarefa B");
  fireEvent.change(taskTitle(), { target: { value: "B em edição" } });
  await act(async () => saving.resolve());
  expect(taskTitle().value).toBe("B em edição");
  expect(screen.getByRole("button", { name: "Salvar" })).toBeTruthy();
  await act(async () => submitTask());
  expect(api.saveTask).toHaveBeenLastCalledWith({
    id: b,
    title: "B em edição",
  });
});

it("a delayed delete of task A does not clear B's editor", async () => {
  const deletion = deferred();
  api.deleteTask.mockReturnValueOnce(deletion.promise);
  render(<Tasks data={tasksData()} run={run} />);
  await click("Editar Tarefa A");
  await click("Excluir Tarefa A");
  await click("Confirmar");
  await click("Editar Tarefa B");
  fireEvent.change(taskTitle(), { target: { value: "B preservada" } });
  await act(async () => deletion.resolve());
  expect(taskTitle().value).toBe("B preservada");
  await act(async () => submitTask());
  expect(api.saveTask).toHaveBeenLastCalledWith({
    id: b,
    title: "B preservada",
  });
});

it("a settings publication preserves unsaved form fields in the mounted component", () => {
  const settings = defaultData().settings;
  const view = render(<Preferences settings={settings} run={run} />);
  const focus = screen.getByRole("spinbutton", {
    name: "Foco",
  }) as HTMLInputElement;
  fireEvent.change(focus, { target: { value: "42" } });
  view.rerender(
    <Preferences settings={{ ...settings, edge: "left" }} run={run} />,
  );
  expect(focus.value).toBe("42");
});

it("preserves unsent task text when search opens a different task", async () => {
  const data = tasksData();
  const view = render(<Tasks data={data} run={run} />);
  fireEvent.change(screen.getByRole("textbox", { name: "Título da tarefa" }), {
    target: { value: "Rascunho local" },
  });
  view.rerender(
    <Tasks data={data} run={run} request={{ id: b, token: "search" }} />,
  );
  expect(
    (
      screen.getByRole("textbox", {
        name: "Título da tarefa",
      }) as HTMLInputElement
    ).value,
  ).toBe("Tarefa B");
  await click("Retomar rascunho (1)");
  expect(
    (
      screen.getByRole("textbox", {
        name: "Título da tarefa",
      }) as HTMLInputElement
    ).value,
  ).toBe("Rascunho local");
  expect(api.saveTask).not.toHaveBeenCalled();
});
