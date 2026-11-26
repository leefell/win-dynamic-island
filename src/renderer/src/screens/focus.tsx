import { GlassButton } from "../glass-button";
import type { Run } from "./types";
import { useState } from "react";
import {
  formatTime,
  remaining,
  type Data,
  type TimerCommand,
} from "../../../shared/productivity";
export function Focus({
  data,
  run,
  now,
}: {
  data: Data;
  run: Run;
  now: number;
}) {
  const [minutes, setMinutes] = useState(25);
  const [mode, setMode] = useState<"timer" | "pomodoro">("timer");
  const timer = data.timer;
  const task = data.tasks.find(
    (task) => task.id === timer.taskId && !task.done,
  );
  const act = (command: TimerCommand) =>
    void run(window.desktopAPI.timer(command));
  const active = timer.status === "running" || timer.status === "paused";
  return (
    <section className="feature">
      <div className="feature-title">
        <h1>
          Foco<span>.</span>
        </h1>
        <span>
          {timer.mode === "pomodoro"
            ? `Sessões: ${timer.sessions}`
            : "Seu tempo"}
        </span>
      </div>
      {!active && !task && (
        <div className="segmented">
          <GlassButton
            aria-pressed={mode === "timer"}
            onClick={() => setMode("timer")}
          >
            Timer
          </GlassButton>
          <GlassButton
            aria-pressed={mode === "pomodoro"}
            onClick={() => setMode("pomodoro")}
          >
            Pomodoro
          </GlassButton>
        </div>
      )}
      {task && <p className="focus-task">{task.title}</p>}
      <div className="timer-face">
        <span>
          {timer.mode === "pomodoro"
            ? {
                focus: "Foco",
                short: "Intervalo curto",
                long: "Intervalo longo",
              }[timer.phase]
            : "Contagem regressiva"}
        </span>
        <strong aria-live="off">{formatTime(remaining(timer, now))}</strong>
        <small role="status">
          {
            {
              idle: "Pronto para começar",
              running: "Em andamento",
              paused: "Pausado",
              completed: "Tempo concluído",
            }[timer.status]
          }
        </small>
        <progress
          value={timer.durationMs - remaining(timer, now)}
          max={timer.durationMs}
        />
      </div>
      {!active && !task && (
        <label className="field">
          {mode === "timer"
            ? "Duração em minutos"
            : "Foco / intervalo curto / longo"}
          {mode === "timer" ? (
            <input
              aria-label="Duração em minutos"
              type="number"
              min="1"
              max="1440"
              value={minutes}
              onChange={(e) => setMinutes(Number(e.target.value))}
            />
          ) : (
            <span>
              {data.settings.focusMinutes} / {data.settings.shortMinutes} /{" "}
              {data.settings.longMinutes} min
            </span>
          )}
        </label>
      )}
      <div className="actions">
        {!active && !task && (
          <GlassButton
            className="primary-action"
            emphasis
            disabled={
              !Number.isInteger(minutes) || minutes < 1 || minutes > 1440
            }
            onClick={() =>
              act({ action: "start", mode, seconds: minutes * 60 })
            }
          >
            {timer.status === "idle" ? "Iniciar" : "Nova sessão"}
          </GlassButton>
        )}
        {timer.status === "running" && (
          <GlassButton
            className="primary-action"
            emphasis
            onClick={() => act({ action: "pause" })}
          >
            Pausar
          </GlassButton>
        )}
        {timer.status === "paused" && (
          <GlassButton
            className="primary-action"
            emphasis
            onClick={() => act({ action: "resume" })}
          >
            Retomar
          </GlassButton>
        )}
        {timer.status !== "idle" && (
          <GlassButton onClick={() => act({ action: "reset" })}>
            Encerrar sessão
          </GlassButton>
        )}
        {timer.status === "completed" && timer.mode === "pomodoro" && (
          <GlassButton
            className="primary-action"
            emphasis
            onClick={() => act({ action: "next" })}
          >
            {timer.phase === "focus" ? "Fazer uma pausa" : "Voltar ao foco"}
          </GlassButton>
        )}
        {timer.status === "completed" &&
          timer.mode === "pomodoro" &&
          timer.phase === "focus" && (
            <GlassButton onClick={() => act({ action: "continue" })}>
              Continuar focando
            </GlassButton>
          )}
        {task && timer.status === "completed" && (
          <GlassButton
            onClick={() =>
              void run(window.desktopAPI.setTaskDone(task.id, true))
            }
          >
            Concluir tarefa
          </GlassButton>
        )}
      </div>
      <p className="helper">
        O timer continua com a ilha recolhida. No Pomodoro, inicie a próxima
        etapa quando estiver pronto.
      </p>
    </section>
  );
}
