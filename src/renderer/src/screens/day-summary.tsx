import type { Data } from "../../../shared/productivity";
export function DaySummary({
  data,
  now,
  onTask,
}: {
  data: Data;
  now: number;
  onTask: (id: string) => void;
}) {
  const start = new Date(now);
  start.setHours(0, 0, 0, 0);
  const end = new Date(now);
  end.setHours(24, 0, 0, 0);
  const pending = data.tasks
    .filter((task) => !task.done)
    .sort((a, b) => (a.dueAt ?? Infinity) - (b.dueAt ?? Infinity));
  const today = pending.filter(
    (task) =>
      task.dueAt != null &&
      task.dueAt >= start.getTime() &&
      task.dueAt < end.getTime(),
  );
  const reminders = pending
    .filter(
      (task) =>
        task.reminderAt != null && task.reminderFiredAt !== task.reminderAt,
    )
    .sort((a, b) => a.reminderAt! - b.reminderAt!);
  const formatDate = (value: number) =>
    new Date(value).toLocaleString("pt-BR", {
      dateStyle: "short",
      timeStyle: "short",
    });
  return (
    <div className="day-summary">
      <div className="summary-stats" aria-label="Resumo das tarefas">
        <span>
          <strong>{pending.length}</strong> pendentes
        </span>
        <span>
          <strong>
            {
              pending.filter((task) => task.dueAt != null && task.dueAt < now)
                .length
            }
          </strong>{" "}
          atrasadas
        </span>
        <span>
          <strong>{today.length}</strong> com prazo hoje
        </span>
      </div>
      <div className="summary-columns">
        <section aria-label="Próximas tarefas">
          <h2>Próximos passos</h2>
          {pending.slice(0, 4).map((task) => (
            <button
              className="summary-row"
              key={task.id}
              onClick={() => onTask(task.id)}
            >
              <span>{task.title}</span>
              <small>
                {task.dueAt != null
                  ? `${task.dueAt < now ? "Atrasada · " : "Prazo · "}${formatDate(task.dueAt)}`
                  : "Sem prazo"}
              </small>
            </button>
          ))}
          {!pending.length && (
            <p className="helper">Nada pendente. Um espaço para respirar.</p>
          )}
        </section>
        <section aria-label="Lembretes de tarefas">
          <h2>Lembretes</h2>
          {reminders.slice(0, 4).map((task) => (
            <button
              className="summary-row"
              key={task.id}
              onClick={() => onTask(task.id)}
            >
              <span>{task.title}</span>
              <small>
                {task.reminderAt! <= now
                  ? "Aguardando aviso · "
                  : "Lembrar em · "}
                {formatDate(task.reminderAt!)}
              </small>
            </button>
          ))}
          {!reminders.length && (
            <p className="helper">
              Defina um lembrete em Tarefas para acompanhar o que vem depois.
            </p>
          )}
        </section>
      </div>
    </div>
  );
}
