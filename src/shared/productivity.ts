import { SearchShortcutSchema } from "./search";
import { z } from "zod";
import {
  ShortcutSchema,
  CalendarSchema,
  emptyCalendar,
  type WorkspaceAPI,
} from "./workspace";
export const SettingsSchema = z
  .object({
    searchEnabled: z.boolean().default(true),
    searchAccelerator: SearchShortcutSchema.default("Ctrl+Shift+K"),
    notifications: z.boolean(),
    animations: z.boolean(),
    focusMinutes: z.number().int().min(1).max(180),
    shortMinutes: z.number().int().min(1).max(60),
    longMinutes: z.number().int().min(1).max(120),
    edge: z.enum(["top", "right", "bottom", "left"]),
  })
  .strict();
export const TaskSchema = z
  .object({
    id: z.string().uuid(),
    title: z.string().trim().min(1).max(300),
    done: z.boolean(),
    dueAt: z.number().int().nonnegative().nullable().optional(),
    reminderAt: z.number().int().nonnegative().nullable().optional(),
    reminderFiredAt: z.number().int().nonnegative().nullable().optional(),
  })
  .strict();
export const NoteSchema = z
  .object({
    id: z.string().uuid(),
    title: z.string().max(120),
    content: z.string().max(50000),
    pinned: z.boolean().optional(),
    category: z.string().trim().max(40).optional(),
  })
  .strict();
export const TimerSchema = z
  .object({
    status: z.enum(["idle", "running", "paused", "completed"]),
    mode: z.enum(["timer", "pomodoro"]),
    phase: z.enum(["focus", "short", "long"]),
    durationMs: z.number().int().min(1000).max(86400000),
    remainingMs: z.number().int().min(0).max(86400000),
    endsAt: z.number().int().nonnegative().nullable(),
    sessions: z.number().int().nonnegative(),
    taskId: z.string().uuid().nullable().optional(),
  })
  .strict()
  .refine(
    (t) => t.status !== "running" || t.endsAt !== null,
    "Timer ativo precisa de prazo",
  );
export const DataSchema = z
  .object({
    version: z.literal(1),
    settings: SettingsSchema,
    tasks: z.array(TaskSchema).max(2000),
    notes: z.array(NoteSchema).max(500),
    timer: TimerSchema,
    shortcuts: z.array(ShortcutSchema).max(100).default([]),
    calendar: CalendarSchema.default(emptyCalendar),
  })
  .strict();
export type Settings = z.infer<typeof SettingsSchema>;
export type Task = z.infer<typeof TaskSchema>;
export type Note = z.infer<typeof NoteSchema>;
export type Timer = z.infer<typeof TimerSchema>;
export type Data = z.infer<typeof DataSchema>;
export const defaultData = (): Data => ({
  version: 1,
  settings: {
    searchEnabled: true,
    searchAccelerator: "Ctrl+Shift+K",
    notifications: true,
    animations: true,
    focusMinutes: 25,
    shortMinutes: 5,
    longMinutes: 15,
    edge: "top",
  },
  tasks: [],
  notes: [],
  shortcuts: [],
  calendar: emptyCalendar(),
  timer: {
    status: "idle",
    mode: "timer",
    phase: "focus",
    durationMs: 1500000,
    remainingMs: 1500000,
    endsAt: null,
    sessions: 0,
  },
});
export const TimerCommandSchema = z.discriminatedUnion("action", [
  z
    .object({
      action: z.literal("start"),
      mode: z.enum(["timer", "pomodoro"]),
      seconds: z.number().int().min(1).max(86400),
      taskId: z.string().uuid().optional(),
    })
    .strict(),
  z
    .object({
      action: z.enum(["pause", "resume", "reset", "next", "continue"]),
    })
    .strict(),
]);
export type TimerCommand = z.infer<typeof TimerCommandSchema>;
export const AppIdSchema = z.enum([
  "explorer",
  "calculator",
  "notepad",
  "browser",
]);
export type AppId = z.infer<typeof AppIdSchema>;
export interface ProductivityAPI extends WorkspaceAPI {
  onFlushNotes(callback: () => Promise<boolean>): () => void;
  getData(): Promise<Data>;
  saveTask(task: Omit<Task, "done" | "reminderFiredAt">): Promise<void>;
  setTaskDone(id: string, done: boolean): Promise<void>;
  deleteTask(id: string): Promise<void>;
  createNote(): Promise<string>;
  saveNote(note: Note): Promise<void>;
  deleteNote(id: string): Promise<void>;
  timer(command: TimerCommand): Promise<void>;
  saveSettings(settings: Settings): Promise<void>;
  openApp(id: AppId): Promise<void>;
  onData(callback: (data: Data) => void): () => void;
  onError(callback: (message: string) => void): () => void;
}
export function remaining(timer: Timer, now = Date.now()) {
  return timer.status === "running"
    ? Math.max(0, (timer.endsAt ?? now) - now)
    : timer.remainingMs;
}
export function formatTime(ms: number) {
  const seconds = Math.ceil(ms / 1000);
  return [Math.floor(seconds / 60), seconds % 60]
    .map((value) => String(value).padStart(2, "0"))
    .join(":");
}
