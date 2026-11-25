import type { Task } from "../shared/productivity";
export function dueReminders(tasks: Task[], now: number) {
  return tasks.filter(
    (t) =>
      !t.done &&
      t.reminderAt != null &&
      t.reminderAt <= now &&
      t.reminderFiredAt !== t.reminderAt,
  );
}
export function nextReminder(tasks: Task[]) {
  return Math.min(
    Infinity,
    ...tasks
      .filter(
        (t) =>
          !t.done && t.reminderAt != null && t.reminderFiredAt !== t.reminderAt,
      )
      .map((t) => t.reminderAt!),
  );
}
