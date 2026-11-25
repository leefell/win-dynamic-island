import { z } from "zod";
import type { Data } from "./productivity";

export const BUILTIN_APPS = [
  { id: "explorer", label: "Explorador de Arquivos", icon: "▱" },
  { id: "calculator", label: "Calculadora", icon: "⊞" },
  { id: "notepad", label: "Bloco de Notas", icon: "▤" },
  { id: "browser", label: "Navegador padrão", icon: "◎" },
] as const;
export const ShortcutActionSchema = z.enum([
  "focus",
  "tasks",
  "notes",
  "files",
  "clipboard",
  "capture",
]);
export type ShortcutAction = z.infer<typeof ShortcutActionSchema>;
export const ShortcutSchema = z
  .object({
    id: z.string().uuid(),
    name: z.string().trim().min(1).max(80),
    target: z.discriminatedUnion("kind", [
      z
        .object({
          kind: z.literal("url"),
          url: z
            .string()
            .url()
            .max(2048)
            .refine((s) => {
              const u = new URL(s);
              return (
                ["http:", "https:"].includes(u.protocol) &&
                !u.username &&
                !u.password
              );
            }),
        })
        .strict(),
      z
        .object({ kind: z.literal("app"), path: z.string().min(1).max(32767) })
        .strict(),
      z
        .object({ kind: z.literal("action"), action: ShortcutActionSchema })
        .strict(),
    ]),
  })
  .strict();
export type Shortcut = z.infer<typeof ShortcutSchema>;
export const CalendarEventSchema = z
  .object({
    id: z.string().max(1000),
    title: z.string().max(1000),
    start: z.number().int(),
    end: z.number().int(),
    allDay: z.boolean(),
    location: z.string().max(1000),
    startDate: z.iso.date().optional(),
    endDate: z.iso.date().optional(),
  })
  .strict();
export type CalendarEvent = z.infer<typeof CalendarEventSchema>;
export const CalendarSourceSchema = z.discriminatedUnion("kind", [
  z.object({ kind: z.literal("ics"), path: z.string().max(32767) }).strict(),
  z
    .object({
      kind: z.literal("google"),
      id: z.string().uuid(),
      calendarId: z.literal("primary"),
    })
    .strict(),
]);
export type CalendarSource = z.infer<typeof CalendarSourceSchema>;
export const emptyCalendar = () => ({
  source: null as CalendarSource | null,
  name: "",
  events: [] as CalendarEvent[],
  updatedAt: null as number | null,
  error: "",
});
export const CalendarSchema = z
  .object({
    disabled: z.boolean().optional(),
    source: z
      .union([
        z
          .string()
          .max(32767)
          .transform((path) => ({ kind: "ics" as const, path })),
        CalendarSourceSchema,
      ])
      .nullable(),
    name: z.string().max(200),
    events: z.array(CalendarEventSchema).max(1000),
    updatedAt: z.number().int().nullable(),
    error: z.string().max(500),
  })
  .strict();
export type Calendar = z.infer<typeof CalendarSchema>;
export interface CalendarStatus {
  googleAvailable: boolean;
  connecting: boolean;
  pending: boolean;
  message: string;
  nextAttemptAt: number | null;
}
export const QuickCaptureSchema = z.discriminatedUnion("kind", [
  z
    .object({
      kind: z.literal("task"),
      text: z.string().trim().min(1).max(300),
    })
    .strict(),
  z
    .object({
      kind: z.literal("note"),
      text: z.string().trim().min(1).max(50000),
    })
    .strict(),
]);
export type QuickCapture = z.infer<typeof QuickCaptureSchema>;
export interface OpenRequest {
  id: string;
  token: string;
}
export interface WorkspaceAPI {
  saveShortcut(shortcut: Shortcut): Promise<void>;
  deleteShortcut(id: string): Promise<void>;
  pickShortcutApp(): Promise<string | null>;
  openShortcut(id: string): Promise<ShortcutAction | null>;
  capture(value: QuickCapture): Promise<{ id: string; kind: "task" | "note" }>;
  openCapture(): Promise<void>;
  onCapture(callback: () => void): () => void;
  connectCalendar(provider?: "ics" | "google"): Promise<void>;
  cancelCalendarConnect(): Promise<void>;
  calendarStatus(): Promise<CalendarStatus>;
  refreshCalendar(): Promise<void>;
  disconnectCalendar(): Promise<void>;
}
export interface SearchResult {
  kind: "task" | "note" | "shortcut";
  id: string;
  title: string;
  detail: string;
}
export const normalizeSearch = (s: string) =>
  s
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "")
    .toLocaleLowerCase();
export function searchWorkspace(data: Data, query: string): SearchResult[] {
  const words = normalizeSearch(query.trim()).split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  const entries: (SearchResult & { content?: string })[] = [
    ...data.tasks.map((t) => ({
      kind: "task" as const,
      id: t.id,
      title: t.title,
      detail: t.done ? "Concluída" : "Pendente",
    })),
    ...data.notes.map((n) => ({
      kind: "note" as const,
      id: n.id,
      title: n.title || "Sem título",
      detail: `${n.category || "Sem categoria"} · ${n.content.slice(0, 150)}`,
      content: n.content,
    })),
    ...BUILTIN_APPS.map((s) => ({
      kind: "shortcut" as const,
      id: s.id,
      title: s.label,
      detail: "Aplicativo",
    })),
    ...data.shortcuts.map((s) => ({
      kind: "shortcut" as const,
      id: s.id,
      title: s.name,
      detail: s.target.kind === "url" ? s.target.url : "Atalho pessoal",
    })),
  ];
  return entries
    .filter((entry) => {
      const fullNote = entry.content ?? "";
      const text = normalizeSearch(
        `${entry.title} ${entry.detail} ${fullNote}`,
      );
      return words.every((word) => text.includes(word));
    })
    .sort(
      (a, b) =>
        Number(normalizeSearch(b.title).startsWith(words[0])) -
        Number(normalizeSearch(a.title).startsWith(words[0])),
    )
    .slice(0, 20)
    .map(({ kind, id, title, detail }) => ({ kind, id, title, detail }));
}
export function daySummary(data: Data, now: number) {
  const events = data.calendar.events.map((event) => {
    if (!event.allDay || !event.startDate || !event.endDate) return event;
    const civil = (value: string) => {
      const [y, m, d] = value.split("-").map(Number);
      return new Date(y, m - 1, d).getTime();
    };
    return {
      ...event,
      start: civil(event.startDate),
      end: civil(event.endDate),
    };
  });
  const midnight = new Date(now);
  midnight.setHours(24, 0, 0, 0);
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  return {
    tasks: data.tasks
      .filter((t) => !t.done)
      .sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity)),
    todayEvents: events.filter(
      (e) => e.start < midnight.getTime() && e.end > start.getTime(),
    ),
    upcoming: events
      .filter((e) => e.end > now)
      .sort((a, b) => a.start - b.start)
      .slice(0, 5),
  };
}
