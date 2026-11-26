import {
  remaining,
  type Timer,
  type TimerCommand,
  type Settings,
  type Task,
} from "../shared/productivity";
export function finishTimer(timer: Timer, now: number): Timer {
  if (timer.status !== "running" || remaining(timer, now) > 0) return timer;
  return {
    ...timer,
    status: "completed",
    endsAt: null,
    remainingMs: 0,
    sessions:
      timer.sessions +
      (timer.mode === "pomodoro" && timer.phase === "focus" ? 1 : 0),
  };
}
export function commandTimer(
  current: Timer,
  command: TimerCommand,
  settings: Settings,
  now: number,
  tasks: readonly Task[] = [],
): Timer {
  const timer = finishTimer(current, now);
  if (command.action === "start") {
    if (command.taskId) {
      if (!tasks.some((task) => task.id === command.taskId && !task.done))
        throw new Error("Tarefa indisponível para foco");
      if (timer.status === "running" || timer.status === "paused")
        throw new Error("Encerre a sessão atual antes de iniciar outra tarefa");
    }
    const durationMs =
      command.mode === "pomodoro"
        ? settings.focusMinutes * 60000
        : command.seconds * 1000;
    return {
      mode: command.mode,
      phase: "focus",
      status: "running",
      durationMs,
      remainingMs: durationMs,
      endsAt: now + durationMs,
      sessions: 0,
      taskId: command.taskId ?? null,
    };
  }
  if (command.action === "pause" && timer.status === "running")
    return {
      ...timer,
      status: "paused",
      remainingMs: remaining(timer, now),
      endsAt: null,
    };
  if (
    command.action === "continue" &&
    timer.status === "completed" &&
    timer.mode === "pomodoro"
  ) {
    const durationMs = settings.focusMinutes * 60000;
    return {
      ...timer,
      phase: "focus",
      status: "running",
      durationMs,
      remainingMs: durationMs,
      endsAt: now + durationMs,
    };
  }
  if (command.action === "resume" && timer.status === "paused")
    return { ...timer, status: "running", endsAt: now + timer.remainingMs };
  if (command.action === "reset")
    return {
      ...timer,
      status: "idle",
      remainingMs: timer.durationMs,
      endsAt: null,
      taskId: null,
    };
  if (
    command.action === "next" &&
    timer.mode === "pomodoro" &&
    timer.status === "completed"
  ) {
    const phase =
      timer.phase === "focus"
        ? timer.sessions % 4 === 0
          ? "long"
          : "short"
        : "focus";
    const durationMs =
      (phase === "focus"
        ? settings.focusMinutes
        : phase === "short"
          ? settings.shortMinutes
          : settings.longMinutes) * 60000;
    return {
      ...timer,
      phase,
      durationMs,
      remainingMs: durationMs,
      status: "running",
      endsAt: now + durationMs,
    };
  }
  return timer;
}
