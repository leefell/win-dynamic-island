import { expect, it } from "vitest";
import { defaultData, DataSchema } from "../src/shared/productivity";
import {
  searchWorkspace,
  daySummary,
  ShortcutSchema,
  QuickCaptureSchema,
} from "../src/shared/workspace";
import { parseCalendar } from "../src/main/calendar";
import { dueReminders, nextReminder } from "../src/main/reminders";
const id = "00000000-0000-4000-8000-000000000001";
it("migrates previous local data without losing notes", () => {
  const { shortcuts: _s, calendar: _c, ...old } = defaultData();
  void _s;
  void _c;
  old.notes.push({ id, title: "Original", content: "Preservado" });
  const data = DataSchema.parse(old);
  expect(data.notes[0].content).toBe("Preservado");
  expect(data.shortcuts).toEqual([]);
  expect(data.calendar.source).toBeNull();
});
it("searches full notes and categories without accents", () => {
  const data = defaultData();
  data.notes.push({
    id,
    title: "Plano",
    content: "Reunião amanhã",
    category: "Trabalho",
  });
  expect(searchWorkspace(data, "reuniao trabalho")[0]?.id).toBe(id);
  expect(searchWorkspace(data, "inexistente")).toEqual([]);
  expect(searchWorkspace(data, " ")).toEqual([]);
});
it("rejects executable links, credentials and empty captures", () => {
  for (const url of [
    "file:///C:/app.exe",
    "javascript:alert(1)",
    "https://user:pass@example.com",
  ]) {
    expect(
      ShortcutSchema.safeParse({
        id,
        name: "Teste",
        target: { kind: "url", url },
      }).success,
    ).toBe(false);
  }
  expect(
    QuickCaptureSchema.safeParse({ kind: "task", text: "   " }).success,
  ).toBe(false);
});
it("fires only unfinished reminders once per scheduled time", () => {
  const task = { id, title: "Revisar", done: false, reminderAt: 100 };
  expect(dueReminders([task], 99)).toEqual([]);
  expect(dueReminders([task], 100)).toEqual([task]);
  expect(dueReminders([{ ...task, reminderFiredAt: 100 }], 101)).toEqual([]);
  expect(nextReminder([{ ...task, done: true }])).toBe(Infinity);
});
it("orders pending tasks by deadline and excludes completed tasks", () => {
  const data = defaultData();
  data.tasks = [
    { id, title: "Depois", done: false, dueAt: 200 },
    { id: "b", title: "Antes", done: false, dueAt: 100 },
    { id: "c", title: "Feita", done: true },
  ];
  expect(daySummary(data, 0).tasks.map((t) => t.title)).toEqual([
    "Antes",
    "Depois",
  ]);
});
it("expands daily ICS recurrence and excludes cancelled events", () => {
  const text = [
    "BEGIN:VCALENDAR",
    "VERSION:2.0",
    "BEGIN:VEVENT",
    "UID:daily",
    "DTSTART:20261117T120000Z",
    "DTEND:20261117T130000Z",
    "RRULE:FREQ=DAILY;COUNT=3",
    "SUMMARY:Revisar",
    "END:VEVENT",
    "BEGIN:VEVENT",
    "UID:cancelled",
    "DTSTART:20261117T140000Z",
    "STATUS:CANCELLED",
    "END:VEVENT",
    "END:VCALENDAR",
  ].join("\r\n");
  const events = parseCalendar(text, Date.parse("2026-11-17T00:00:00Z"));
  expect(events).toHaveLength(3);
  expect(events[0].title).toBe("Revisar");
  expect(events[1].start - events[0].start).toBe(86400000);
});
it("rejects calendars with unresolved timezones", () => {
  expect(() =>
    parseCalendar(
      "BEGIN:VCALENDAR\r\nVERSION:2.0\r\nBEGIN:VEVENT\r\nUID:x\r\nDTSTART;TZID=Missing:20261117T120000\r\nEND:VEVENT\r\nEND:VCALENDAR",
    ),
  ).toThrow(/VTIMEZONE/);
});
