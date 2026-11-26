// @vitest-environment jsdom
import { act } from "react";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { CompactActivity } from "../src/renderer/src/compact-activity";
import { Focus } from "../src/renderer/src/screens/focus";
import { Tasks } from "../src/renderer/src/screens/tasks";
import { defaultData } from "../src/shared/productivity";
import type { DesktopAPI } from "../src/shared/island";
const task = {
  id: "00000000-0000-4000-8000-000000000001",
  title: "Estudar",
  done: false,
};
const api = {
  hubCommand: vi.fn(),
  timer: vi.fn(),
  setTaskDone: vi.fn(),
};
const run = async (promise: Promise<unknown>) => {
  try {
    await promise;
    return true;
  } catch {
    return false;
  }
};
beforeEach(() => {
  vi.resetAllMocks();
  api.hubCommand.mockResolvedValue({
    status: "ready",
    playing: true,
    title: "Música",
    artist: "Artista",
  });
  api.timer.mockResolvedValue(undefined);
  api.setTaskDone.mockResolvedValue(undefined);
  window.desktopAPI = api as unknown as DesktopAPI;
});
afterEach(cleanup);
it("mostra música sem foco, prioriza a tarefa pausada e abre Foco", async () => {
  const data = defaultData();
  const onOpen = vi.fn();
  const view = render(
    <CompactActivity
      data={data}
      now={0}
      motionEnabled={false}
      onOpen={onOpen}
    />,
  );
  await screen.findByText("Música · Artista");
  fireEvent.click(screen.getByRole("button"));
  expect(onOpen).toHaveBeenLastCalledWith("spotify");
  data.tasks = [task];
  data.timer = { ...data.timer, status: "paused", taskId: task.id };
  view.rerender(
    <CompactActivity
      data={data}
      now={0}
      motionEnabled={false}
      onOpen={onOpen}
    />,
  );
  expect(screen.getByText("Pausado · Estudar")).toBeTruthy();
  expect(screen.queryByText("Música · Artista")).toBeNull();
  fireEvent.click(screen.getByRole("button"));
  expect(onOpen).toHaveBeenLastCalledWith("focus");
});
it("mantém o relógio disponível quando a consulta de música falha", async () => {
  api.hubCommand.mockRejectedValue(new Error("unavailable"));
  await act(async () =>
    render(
      <CompactActivity
        data={defaultData()}
        now={0}
        motionEnabled={false}
        onOpen={() => {}}
      />,
    ),
  );
  expect(screen.getByText("island")).toBeTruthy();
});
it("permite continuar, descansar e concluir a tarefa após a sessão", async () => {
  const data = defaultData();
  data.tasks = [task];
  data.timer = {
    ...data.timer,
    mode: "pomodoro",
    status: "completed",
    remainingMs: 0,
    taskId: task.id,
    sessions: 1,
  };
  render(<Focus data={data} now={0} run={run} />);
  await act(async () =>
    fireEvent.click(screen.getByRole("button", { name: "Continuar focando" })),
  );
  expect(api.timer).toHaveBeenLastCalledWith({ action: "continue" });
  await act(async () =>
    fireEvent.click(screen.getByRole("button", { name: "Fazer uma pausa" })),
  );
  expect(api.timer).toHaveBeenLastCalledWith({ action: "next" });
  await act(async () =>
    fireEvent.click(screen.getByRole("button", { name: "Concluir tarefa" })),
  );
  expect(api.setTaskDone).toHaveBeenCalledWith(task.id, true);
});
it("inicia foco na tarefa com a duração configurada e só navega após salvar", async () => {
  const data = defaultData();
  data.tasks = [task];
  data.settings.focusMinutes = 35;
  const onFocus = vi.fn();
  render(<Tasks data={data} run={run} onFocus={onFocus} />);
  api.timer.mockRejectedValueOnce(new Error("disk failed"));
  await act(async () =>
    fireEvent.click(screen.getByRole("button", { name: "Focar em Estudar" })),
  );
  expect(onFocus).not.toHaveBeenCalled();
  await act(async () =>
    fireEvent.click(screen.getByRole("button", { name: "Focar em Estudar" })),
  );
  expect(api.timer).toHaveBeenLastCalledWith({
    action: "start",
    mode: "pomodoro",
    seconds: 2100,
    taskId: task.id,
  });
  expect(onFocus).toHaveBeenCalledOnce();
});
