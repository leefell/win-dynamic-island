import { GlassButton } from "../glass-button";
import type { Run } from "./types";
import { useEffect, useRef, useState } from "react";
import type { Data, Task } from "../../../shared/productivity";
import type { OpenRequest } from "../../../shared/workspace";
import { localDateInput, dateInputMillis } from "../local-date";
export function Tasks({
  data,
  run,
  request,
  onFocus,
}: {
  data: Data;
  run: Run;
  request?: OpenRequest | null;
  onFocus?: () => void;
}) {
  const [title, setTitle] = useState("");
  const drafts = useRef<
    { id: string | null; title: string; due: string; reminder: string }[]
  >([]);
  const [draftCount, setDraftCount] = useState(0);
  const [due, setDue] = useState("");
  const [reminder, setReminder] = useState("");
  const [editing, setEditing] = useState<string | null>(null);
  const [filter, setFilter] = useState<"pending" | "done">("pending");
  const [deleting, setDeleting] = useState<string | null>(null);
  const revision = useRef(0);
  const editingRef = useRef<string | null>(null);
  const saving = useRef(false);
  const [pending, setPending] = useState(false);
  const pendingDeletes = useRef(new Set<string>());
  const [deletingTasks, setDeletingTasks] = useState<ReadonlySet<string>>(
    new Set(),
  );
  function changeEditor(nextTitle: string, nextId = editingRef.current) {
    if (nextId !== editingRef.current || (!nextTitle && nextId === null)) {
      const task = data.tasks.find((t) => t.id === nextId);
      setDue(localDateInput(task?.dueAt));
      setReminder(localDateInput(task?.reminderAt));
    }
    revision.current++;
    editingRef.current = nextId;
    setEditing(nextId);
    setTitle(nextTitle);
  }
  const chooseRef = useRef<(id: string) => void>(() => {});
  chooseRef.current = (id: string) => {
    if (id === editingRef.current) return;
    const task = data.tasks.find((t) => t.id === id);
    if (!task) return;
    const old = data.tasks.find((t) => t.id === editingRef.current);
    if (
      title.trim() &&
      (title !== old?.title ||
        due !== localDateInput(old?.dueAt) ||
        reminder !== localDateInput(old?.reminderAt))
    ) {
      drafts.current = [
        ...drafts.current.filter((d) => d.id !== editingRef.current),
        { id: editingRef.current, title, due, reminder },
      ];
      setDraftCount(drafts.current.length);
    }
    changeEditor(task.title, task.id);
    setFilter(task.done ? "done" : "pending");
  };
  useEffect(() => {
    if (request) chooseRef.current(request.id);
  }, [request]);
  async function save() {
    if (
      saving.current ||
      !title.trim() ||
      (editing && pendingDeletes.current.has(editing))
    )
      return;
    saving.current = true;
    setPending(true);
    const version = revision.current;
    const sourceId = editingRef.current;
    const old = data.tasks.find((t) => t.id === editing);
    const task: Omit<Task, "done" | "reminderFiredAt"> = {
      id: old?.id ?? crypto.randomUUID(),
      title: title.trim(),
      ...(due || old?.dueAt != null ? { dueAt: dateInputMillis(due) } : {}),
      ...(reminder || old?.reminderAt != null
        ? { reminderAt: dateInputMillis(reminder) }
        : {}),
    };
    try {
      if (
        (await run(window.desktopAPI.saveTask(task))) &&
        revision.current === version &&
        editingRef.current === sourceId
      ) {
        changeEditor("", null);
      }
    } finally {
      saving.current = false;
      setPending(false);
    }
  }
  async function remove(id: string) {
    if (pendingDeletes.current.has(id)) return;
    pendingDeletes.current.add(id);
    setDeletingTasks(new Set(pendingDeletes.current));
    const version = revision.current;
    setDeleting(null);
    try {
      const ok = await run(window.desktopAPI.deleteTask(id));
      if (ok && editingRef.current === id && revision.current === version)
        changeEditor("", null);
    } finally {
      pendingDeletes.current.delete(id);
      setDeletingTasks(new Set(pendingDeletes.current));
    }
  }
  return (
    <section className="feature">
      <h1>
        Tarefas<span>.</span>
      </h1>
      {draftCount > 0 && (
        <GlassButton
          type="button"
          onClick={() => {
            const draft = drafts.current.pop();
            if (!draft) return;
            if (draft.id && !data.tasks.some((t) => t.id === draft.id)) {
              setDraftCount(drafts.current.length);
              return;
            }
            if (title.trim())
              drafts.current.unshift({
                id: editingRef.current,
                title,
                due,
                reminder,
              });
            changeEditor(draft.title, draft.id);
            setDue(draft.due);
            setReminder(draft.reminder);
            setDraftCount(drafts.current.length);
          }}
        >
          Retomar rascunho ({draftCount})
        </GlassButton>
      )}
      <form
        className="inline-form task-compose"
        onSubmit={(e) => {
          e.preventDefault();
          void save();
        }}
      >
        <input
          aria-label="Título da tarefa"
          placeholder="Qual é o próximo passo?"
          maxLength={300}
          value={title}
          onChange={(e) => changeEditor(e.target.value)}
          disabled={editing !== null && deletingTasks.has(editing)}
        />
        <GlassButton
          className="primary-action"
          emphasis
          disabled={
            pending ||
            !title.trim() ||
            (editing !== null && deletingTasks.has(editing))
          }
        >
          {editing ? "Salvar" : "Adicionar"}
        </GlassButton>
        <div className="task-dates">
          <label>
            Prazo
            <input
              aria-label="Prazo da tarefa"
              type="datetime-local"
              value={due}
              disabled={editing !== null && deletingTasks.has(editing)}
              onChange={(e) => {
                revision.current++;
                setDue(e.target.value);
              }}
            />
          </label>
          <label>
            Lembrar em
            <input
              aria-label="Lembrete da tarefa"
              type="datetime-local"
              value={reminder}
              disabled={editing !== null && deletingTasks.has(editing)}
              onChange={(e) => {
                revision.current++;
                setReminder(e.target.value);
              }}
            />
          </label>
        </div>
        <p className="helper">
          Lembretes são enviados enquanto a Island estiver em execução,
          inclusive recolhida. Confira se as notificações estão ativadas em
          Ajustes.
        </p>
      </form>
      {editing && (
        <GlassButton
          className="text-action"
          onClick={() => {
            changeEditor("", null);
          }}
        >
          Cancelar edição
        </GlassButton>
      )}
      <div className="segmented">
        <GlassButton
          aria-pressed={filter === "pending"}
          onClick={() => setFilter("pending")}
        >
          Pendentes ({data.tasks.filter((t) => !t.done).length})
        </GlassButton>
        <GlassButton
          aria-pressed={filter === "done"}
          onClick={() => setFilter("done")}
        >
          Concluídas ({data.tasks.filter((t) => t.done).length})
        </GlassButton>
      </div>
      <div className="record-list">
        {data.tasks
          .filter((t) => t.done === (filter === "done"))
          .map((task) => (
            <div className="task-row" key={task.id}>
              <label>
                <input
                  type="checkbox"
                  aria-label={`Concluir ${task.title}`}
                  checked={task.done}
                  disabled={deletingTasks.has(task.id)}
                  onChange={(e) =>
                    void run(
                      window.desktopAPI.setTaskDone(task.id, e.target.checked),
                    )
                  }
                />
                <span className={task.done ? "done" : ""}>{task.title}</span>
              </label>
              {(task.dueAt || task.reminderAt) && (
                <p
                  className={`task-deadline ${!task.done && task.dueAt && task.dueAt < Date.now() ? "overdue" : ""}`}
                >
                  {task.dueAt
                    ? `Prazo: ${new Date(task.dueAt).toLocaleString("pt-BR")}`
                    : "Sem prazo"}
                  {task.reminderAt
                    ? ` · ${task.reminderFiredAt === task.reminderAt ? "Lembrete processado" : "Lembrete"}: ${new Date(task.reminderAt).toLocaleString("pt-BR")}`
                    : ""}
                </p>
              )}
              <div className="row-actions">
                {!task.done && (
                  <GlassButton
                    aria-label={`Focar em ${task.title}`}
                    disabled={
                      deletingTasks.has(task.id) ||
                      ((data.timer.status === "running" ||
                        data.timer.status === "paused") &&
                        data.timer.taskId !== task.id)
                    }
                    title="Iniciar uma sessão de foco nesta tarefa"
                    onClick={async () => {
                      if (
                        data.timer.taskId === task.id &&
                        data.timer.status !== "idle"
                      ) {
                        onFocus?.();
                      } else if (
                        await run(
                          window.desktopAPI.timer({
                            action: "start",
                            mode: "pomodoro",
                            seconds: data.settings.focusMinutes * 60,
                            taskId: task.id,
                          }),
                        )
                      )
                        onFocus?.();
                    }}
                  >
                    {data.timer.taskId === task.id ? "Ver foco" : "Focar"}
                  </GlassButton>
                )}
                <GlassButton
                  aria-label={`Editar ${task.title}`}
                  disabled={deletingTasks.has(task.id)}
                  onClick={() => {
                    changeEditor(task.title, task.id);
                  }}
                >
                  Editar
                </GlassButton>
                <GlassButton
                  aria-label={`Excluir ${task.title}`}
                  disabled={deletingTasks.has(task.id)}
                  onClick={() => setDeleting(task.id)}
                >
                  Excluir
                </GlassButton>
              </div>
              {deleting === task.id && (
                <div className="confirmation">
                  Excluir esta tarefa?
                  <GlassButton onClick={() => void remove(task.id)}>
                    Confirmar
                  </GlassButton>
                  <GlassButton onClick={() => setDeleting(null)}>
                    Cancelar
                  </GlassButton>
                </div>
              )}
            </div>
          ))}
      </div>
      {!data.tasks.some((t) => t.done === (filter === "done")) && (
        <p className="empty">Nenhuma tarefa nesta lista.</p>
      )}
    </section>
  );
}
