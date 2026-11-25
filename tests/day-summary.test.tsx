// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { DaySummary } from "../src/renderer/src/screens/day-summary";
import { defaultData } from "../src/shared/productivity";
afterEach(cleanup);
const now = new Date(2026, 10, 17, 12).getTime();
it("keeps the daily summary usable without a calendar or connection controls", () => {
  const data = defaultData();
  data.calendar = {
    ...data.calendar,
    source: { kind: "ics", path: "fixture.ics" },
    name: "Agenda antiga",
    events: [
      {
        id: "fixture",
        title: "Evento externo",
        start: now,
        end: now + 3600000,
        allDay: false,
        location: "",
      },
    ],
  };
  render(<DaySummary data={data} now={now} onTask={() => {}} />);
  expect(
    screen.getByText("Nada pendente. Um espaço para respirar."),
  ).toBeTruthy();
  expect(
    screen.queryByText(/Evento externo|Conectar|Google|ICS|Sua agenda/),
  ).toBeNull();
  expect(
    screen.getByRole("region", { name: "Lembretes de tarefas" }),
  ).toBeTruthy();
});
it("opens the correct pending task and shows only unsent reminders", () => {
  const data = defaultData(),
    onTask = vi.fn();
  data.tasks = [
    {
      id: "a",
      title: "Revisar orçamento",
      done: false,
      dueAt: now - 1000,
      reminderAt: now + 1000,
    },
    {
      id: "b",
      title: "Aviso enviado",
      done: false,
      reminderAt: now - 1000,
      reminderFiredAt: now - 1000,
    },
    { id: "c", title: "Já concluída", done: true, reminderAt: now + 1000 },
  ];
  render(<DaySummary data={data} now={now} onTask={onTask} />);
  const reminders = within(
    screen.getByRole("region", { name: "Lembretes de tarefas" }),
  );
  fireEvent.click(reminders.getByRole("button", { name: /Revisar orçamento/ }));
  expect(onTask).toHaveBeenCalledWith("a");
  expect(reminders.queryByText("Aviso enviado")).toBeNull();
  expect(screen.queryByText("Já concluída")).toBeNull();
});
it("counts deadlines using the current local day", () => {
  const data = defaultData();
  data.tasks = [
    { id: "a", title: "Hoje", done: false, dueAt: now + 1000 },
    {
      id: "b",
      title: "Amanhã",
      done: false,
      dueAt: new Date(2026, 10, 18, 0).getTime(),
    },
  ];
  render(<DaySummary data={data} now={now} onTask={() => {}} />);
  expect(screen.getByText("com prazo hoje").textContent).toBe(
    "1 com prazo hoje",
  );
});
