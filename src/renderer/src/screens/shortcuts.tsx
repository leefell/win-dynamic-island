import { useRef, useState } from "react";
import { GlassButton } from "../glass-button";
import type { Run } from "./types";
import type { Data } from "../../../shared/productivity";
import {
  BUILTIN_APPS,
  type Shortcut,
  type ShortcutAction,
} from "../../../shared/workspace";
const blank = (): Shortcut => ({
  id: crypto.randomUUID(),
  name: "",
  target: { kind: "url", url: "https://" },
});
export function Shortcuts({
  data,
  run,
  onAction,
}: {
  data: Data;
  run: Run;
  onAction: (action: ShortcutAction) => void;
}) {
  const [draft, setDraft] = useState<Shortcut>(blank);
  const [editing, setEditing] = useState(false);
  const [deleting, setDeleting] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  const actions: { id: ShortcutAction; label: string }[] = [
    { id: "focus", label: "Abrir Foco" },
    { id: "tasks", label: "Abrir Tarefas" },
    { id: "notes", label: "Abrir Notas" },
    { id: "files", label: "Abrir Arquivos" },
    { id: "clipboard", label: "Abrir Copiados" },
    { id: "capture", label: "Captura rápida" },
  ];
  async function save() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      if (await run(window.desktopAPI.saveShortcut(draft))) {
        setDraft(blank());
        setEditing(false);
      }
    } finally {
      lock.current = false;
      setBusy(false);
    }
  }
  async function pick() {
    if (lock.current) return;
    lock.current = true;
    setBusy(true);
    try {
      const path = await window.desktopAPI.pickShortcutApp();
      if (path) setDraft((d) => ({ ...d, target: { kind: "app", path } }));
    } catch (error) {
      await run(Promise.reject(error));
    } finally {
      lock.current = false;
      setBusy(false);
      await window.desktopAPI.setExpanded(true);
    }
  }
  async function open(id: string) {
    await run(
      window.desktopAPI.openShortcut(id).then((action) => {
        if (action) onAction(action);
      }),
    );
  }
  return (
    <section className="feature">
      <div className="feature-title">
        <h1>
          Atalhos<span>.</span>
        </h1>
        <GlassButton
          disabled={busy}
          onClick={() => {
            setDraft(blank());
            setEditing(true);
          }}
        >
          Novo atalho
        </GlassButton>
      </div>
      <p className="helper">
        Seus apps, sites e ações favoritos. Sem comandos ou argumentos de
        terminal.
      </p>
      <div className="shortcut-grid">
        {BUILTIN_APPS.map((item) => (
          <GlassButton
            key={item.id}
            onClick={() => void run(window.desktopAPI.openApp(item.id))}
          >
            <span>{item.icon}</span>
            {item.label}
            <small>Abrir ↗</small>
          </GlassButton>
        ))}
      </div>
      {data.shortcuts.map((item) => (
        <article className="custom-shortcut" key={item.id}>
          <button onClick={() => void open(item.id)}>
            <strong>{item.name}</strong>
            <small>
              {item.target.kind === "url"
                ? item.target.url
                : item.target.kind === "app"
                  ? "Aplicativo"
                  : "Ação da Island"}
            </small>
          </button>
          <GlassButton
            disabled={busy}
            aria-label={`Editar atalho ${item.name}`}
            onClick={() => {
              setDraft(item);
              setEditing(true);
            }}
          >
            Editar
          </GlassButton>
          <GlassButton
            disabled={busy}
            aria-label={`Excluir atalho ${item.name}`}
            onClick={() => setDeleting(item.id)}
          >
            Excluir
          </GlassButton>
          {deleting === item.id && (
            <div className="confirmation">
              Excluir este atalho?
              <GlassButton
                onClick={() => {
                  if (lock.current) return;
                  lock.current = true;
                  setBusy(true);
                  void run(window.desktopAPI.deleteShortcut(item.id))
                    .then((ok) => {
                      if (ok) {
                        setDeleting(null);
                        if (draft.id === item.id) {
                          setDraft(blank());
                          setEditing(false);
                        }
                      }
                    })
                    .finally(() => {
                      lock.current = false;
                      setBusy(false);
                    });
                }}
              >
                Confirmar
              </GlassButton>
              <GlassButton onClick={() => setDeleting(null)}>
                Cancelar
              </GlassButton>
            </div>
          )}
        </article>
      ))}
      {editing && (
        <form
          className="shortcut-form"
          onSubmit={(e) => {
            e.preventDefault();
            void save();
          }}
        >
          <fieldset disabled={busy}>
            <legend>
              {data.shortcuts.some((s) => s.id === draft.id)
                ? "Editar atalho"
                : "Criar atalho"}
            </legend>
            <label>
              Nome
              <input
                required
                maxLength={80}
                value={draft.name}
                onChange={(e) => setDraft({ ...draft, name: e.target.value })}
              />
            </label>
            <label>
              Tipo
              <select
                value={draft.target.kind}
                onChange={(e) =>
                  setDraft({
                    ...draft,
                    target:
                      e.target.value === "app"
                        ? { kind: "app", path: "" }
                        : e.target.value === "action"
                          ? { kind: "action", action: "focus" }
                          : { kind: "url", url: "https://" },
                  })
                }
              >
                <option value="url">Site</option>
                <option value="app">Aplicativo</option>
                <option value="action">Ação da Island</option>
              </select>
            </label>
            {draft.target.kind === "url" && (
              <label>
                Endereço
                <input
                  type="url"
                  required
                  placeholder="https://exemplo.com"
                  value={draft.target.url}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      target: { kind: "url", url: e.target.value },
                    })
                  }
                />
              </label>
            )}
            {draft.target.kind === "app" && (
              <>
                <GlassButton type="button" onClick={() => void pick()}>
                  Escolher aplicativo .exe
                </GlassButton>
                <p className="helper">
                  {draft.target.path || "Selecione o aplicativo no computador."}
                </p>
              </>
            )}
            {draft.target.kind === "action" && (
              <label>
                Ação
                <select
                  value={draft.target.action}
                  onChange={(e) =>
                    setDraft({
                      ...draft,
                      target: {
                        kind: "action",
                        action: e.target.value as ShortcutAction,
                      },
                    })
                  }
                >
                  {actions.map((a) => (
                    <option key={a.id} value={a.id}>
                      {a.label}
                    </option>
                  ))}
                </select>
              </label>
            )}
            <div className="actions">
              <GlassButton
                className="primary-action"
                disabled={
                  !draft.name.trim() ||
                  (draft.target.kind === "app" && !draft.target.path)
                }
              >
                Salvar atalho
              </GlassButton>
              <GlassButton type="button" onClick={() => setEditing(false)}>
                Cancelar
              </GlassButton>
            </div>
          </fieldset>
        </form>
      )}
    </section>
  );
}
