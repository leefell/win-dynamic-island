import { GlassButton } from "../glass-button";
import type { Run } from "./types";
import { useState, useEffect, useRef } from "react";
import { NoteSelection } from "../editor-state";
import type { Data, Note } from "../../../shared/productivity";
import { normalizeSearch, type OpenRequest } from "../../../shared/workspace";
export function Notes({
  data,
  run,
  expanded,
  request,
}: {
  data: Data;
  run: Run;
  expanded: boolean;
  request?: OpenRequest | null;
}) {
  const [selected, setSelected] = useState<string | null>(null);
  const [draft, setDraft] = useState<Note | null>(null);
  const [status, setStatus] = useState("Salvo");
  const [confirm, setConfirm] = useState(false);
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  const draftRef = useRef<Note | null>(null);
  const dirty = useRef(false);
  const deletingDraft = useRef<Promise<boolean> | null>(null);
  const revision = useRef(0);
  const selection = useRef(new NoteSelection());
  const pendingDeletes = useRef(new Set<string>());
  const [deletingNotes, setDeletingNotes] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const flush = async () => {
    if (deletingDraft.current) await deletingDraft.current;
    if (!dirty.current || !draftRef.current) return true;
    const note = draftRef.current,
      version = revision.current;
    setStatus("Salvando…");
    const ok = await run(window.desktopAPI.saveNote(note));
    if (revision.current === version) {
      dirty.current = !ok;
      setStatus(ok ? "Salvo" : "Falha ao salvar · tente novamente");
    }
    return ok && revision.current === version;
  };
  const flushRef = useRef(flush);
  flushRef.current = flush;
  useEffect(() => window.desktopAPI.onFlushNotes(() => flushRef.current()), []);
  useEffect(() => {
    if (!dirty.current) return;
    const timeout = setTimeout(
      () => void flushRef.current(),
      expanded ? 600 : 0,
    );
    return () => clearTimeout(timeout);
  }, [draft, expanded]);
  useEffect(
    () => () => {
      selection.current.cancel();
      void flushRef.current();
    },
    [],
  );
  function edit(note: Note) {
    if (pendingDeletes.current.has(note.id)) return;
    revision.current++;
    dirty.current = true;
    draftRef.current = note;
    setDraft(note);
    setStatus("Alterações pendentes");
  }
  async function select(id: string) {
    if (pendingDeletes.current.has(id)) return;
    try {
      let savedRevision = revision.current;
      await selection.current.select(
        id,
        draftRef.current?.id ?? null,
        flush,
        async () => {
          savedRevision = revision.current;
          return (await window.desktopAPI.getData()).notes;
        },
        (note) => {
          if (dirty.current || revision.current !== savedRevision) return;
          revision.current++;
          dirty.current = false;
          draftRef.current = note;
          setDraft(note);
          setSelected(note.id);
          setConfirm(false);
          setStatus("Salvo");
        },
      );
    } catch (error) {
      await run(Promise.reject(error));
    }
  }
  const selectRef = useRef(select);
  selectRef.current = select;
  useEffect(() => {
    if (request) {
      setQuery("");
      setCategory("all");
      void selectRef.current(request.id);
    }
  }, [request]);
  async function create() {
    if (!(await flush())) return;
    try {
      const id = await window.desktopAPI.createNote();
      await select(id);
    } catch (error) {
      await run(Promise.reject(error));
    }
  }
  async function remove(note: Note) {
    if (pendingDeletes.current.has(note.id)) return;
    pendingDeletes.current.add(note.id);
    setDeletingNotes(new Set(pendingDeletes.current));
    selection.current.cancel();
    const wasDirty = dirty.current;
    dirty.current = false;
    const version = ++revision.current;
    setConfirm(false);
    setStatus("Excluindo…");
    const deletion = run(window.desktopAPI.deleteNote(note.id));
    if (wasDirty) deletingDraft.current = deletion;
    try {
      const ok = await deletion;
      // A's completion must never reset B's editor or mark B as dirty.
      if (draftRef.current?.id !== note.id || revision.current !== version)
        return;
      if (ok) {
        draftRef.current = null;
        setDraft(null);
        setSelected(null);
        dirty.current = false;
      } else {
        dirty.current = wasDirty;
        setStatus("Falha ao excluir · tente novamente");
      }
    } finally {
      if (deletingDraft.current === deletion) deletingDraft.current = null;
      pendingDeletes.current.delete(note.id);
      setDeletingNotes(new Set(pendingDeletes.current));
    }
  }
  return (
    <section className="feature">
      <div className="feature-title">
        <h1>
          Notas<span>.</span>
        </h1>
        <GlassButton
          className="primary-action"
          emphasis
          onClick={() => void create()}
        >
          Nova nota
        </GlassButton>
      </div>
      <div className="notes-organization">
        <input
          aria-label="Buscar notas"
          placeholder="Buscar título, conteúdo ou categoria…"
          value={query}
          onChange={(e) => setQuery(e.target.value)}
        />
        <select
          aria-label="Filtrar categoria"
          value={category}
          onChange={(e) => setCategory(e.target.value)}
        >
          <option value="all">Todas as categorias</option>
          <option value="none">Sem categoria</option>
          {[
            ...new Set(
              data.notes.map((n) => n.category).filter((s): s is string => !!s),
            ),
          ]
            .sort()
            .map((c) => (
              <option key={c} value={`category:${c}`}>
                {c}
              </option>
            ))}
        </select>
      </div>
      <div className="note-tabs">
        {data.notes
          .filter(
            (note) =>
              normalizeSearch(
                `${note.title} ${note.content} ${note.category || ""}`,
              ).includes(normalizeSearch(query)) &&
              (category === "all" ||
                (category === "none"
                  ? !note.category
                  : note.category === category.slice(9))),
          )
          .sort((a, b) => Number(!!b.pinned) - Number(!!a.pinned))
          .map((note) => (
            <GlassButton
              key={note.id}
              aria-pressed={note.id === selected}
              disabled={deletingNotes.has(note.id)}
              onClick={() => void select(note.id)}
            >
              {note.pinned && <span aria-label="Fixada">★ </span>}
              {note.title || "Sem título"}
            </GlassButton>
          ))}
      </div>
      {draft ? (
        <div className="note-editor">
          <div className="note-metadata">
            <label>
              Categoria
              <input
                aria-label="Categoria da nota"
                placeholder="Pessoal, trabalho, ideias…"
                maxLength={40}
                value={draft.category ?? ""}
                disabled={deletingNotes.has(draft.id)}
                onChange={(e) => edit({ ...draft, category: e.target.value })}
              />
            </label>
            <GlassButton
              aria-pressed={!!draft.pinned}
              disabled={deletingNotes.has(draft.id)}
              onClick={() => edit({ ...draft, pinned: !draft.pinned })}
            >
              {draft.pinned ? "Desafixar nota" : "Fixar nota"}
            </GlassButton>
          </div>
          <input
            aria-label="Título da nota"
            placeholder="Título"
            maxLength={120}
            value={draft.title}
            disabled={deletingNotes.has(draft.id)}
            onChange={(e) => edit({ ...draft, title: e.target.value })}
          />
          <textarea
            aria-label="Conteúdo da nota"
            placeholder="Anote uma ideia…"
            maxLength={50000}
            value={draft.content}
            disabled={deletingNotes.has(draft.id)}
            onChange={(e) => edit({ ...draft, content: e.target.value })}
          />
          <div className="note-status">
            <span role="status">{status}</span>
            <GlassButton
              disabled={deletingNotes.has(draft.id)}
              onClick={() => void flush()}
            >
              Salvar agora
            </GlassButton>
            <GlassButton
              disabled={deletingNotes.has(draft.id)}
              onClick={() => setConfirm(true)}
            >
              Excluir nota
            </GlassButton>
          </div>
          {confirm && (
            <div className="confirmation">
              Excluir esta nota?
              <GlassButton onClick={() => void remove(draft)}>
                Confirmar
              </GlassButton>
              <GlassButton onClick={() => setConfirm(false)}>
                Cancelar
              </GlassButton>
            </div>
          )}
        </div>
      ) : (
        <p className="empty">
          Crie ou selecione uma nota. Salvamento automático após uma pausa na
          digitação.
        </p>
      )}
    </section>
  );
}
