import {
  remaining,
  type Timer,
  type TimerCommand,
  type Settings,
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
): Timer {
  const timer = finishTimer(current, now);
  if (command.action === "start") {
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
    };
  }
  if (command.action === "pause" && timer.status === "running")
    return {
      ...timer,
      status: "paused",
      remainingMs: remaining(timer, now),
      endsAt: null,
    };
  if (command.action === "resume" && timer.status === "paused")
    return { ...timer, status: "running", endsAt: now + timer.remainingMs };
  if (command.action === "reset")
    return {
      ...timer,
      status: "idle",
      remainingMs: timer.durationMs,
      endsAt: null,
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
