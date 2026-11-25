import { useEffect, useRef, useState } from "react";
import type { Data } from "../../../shared/productivity";
import { searchWorkspace, type SearchResult } from "../../../shared/workspace";
export function GlobalSearch({
  data,
  onChoose,
  onClose,
  focusToken,
}: {
  focusToken?: string;
  data: Data;
  onChoose: (result: SearchResult) => void;
  onClose: () => void;
}) {
  const [query, setQuery] = useState("");
  const [index, setIndex] = useState(0);
  const results = searchWorkspace(data, query);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => {
    input.current?.focus();
    input.current?.select();
  }, [focusToken]);
  const selectedIndex = Math.max(0, Math.min(index, results.length - 1));
  return (
    <div
      className="search-overlay"
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <section
        className="search-dialog"
        role="dialog"
        aria-modal="true"
        aria-label="Busca rápida"
        onKeyDown={(event) => {
          event.stopPropagation();
          if (
            (event.ctrlKey || event.metaKey) &&
            event.key.toLowerCase() === "k"
          ) {
            event.preventDefault();
            input.current?.focus();
            input.current?.select();
          }
          if (event.key === "Tab") {
            const controls = Array.from(
              event.currentTarget.querySelectorAll<HTMLElement>("button,input"),
            );
            const current = controls.indexOf(
              document.activeElement as HTMLElement,
            );
            event.preventDefault();
            controls[
              (current + (event.shiftKey ? -1 : 1) + controls.length) %
                controls.length
            ]?.focus();
          }
          if (event.key === "Escape") {
            event.preventDefault();
            onClose();
          }
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setIndex((i) => Math.max(0, Math.min(i + 1, results.length - 1)));
          }
          if (event.key === "ArrowUp") {
            event.preventDefault();
            setIndex((i) => Math.max(0, i - 1));
          }
          if (
            event.key === "Enter" &&
            event.target === input.current &&
            results[selectedIndex]
          ) {
            event.preventDefault();
            onChoose(results[selectedIndex]);
          }
        }}
      >
        <div className="search-heading">
          <strong>Encontre seu próximo passo</strong>
          <button onClick={onClose} aria-label="Fechar busca">
            ×
          </button>
        </div>
        <input
          ref={input}
          aria-label="Buscar em tarefas, notas e atalhos"
          value={query}
          onChange={(e) => {
            setQuery(e.target.value);
            setIndex(0);
          }}
          placeholder="Tarefas, notas, categorias, aplicativos…"
        />
        <div className="search-results">
          {results.map((result, n) => (
            <button
              key={`${result.kind}:${result.id}`}
              className={n === selectedIndex ? "search-selected" : ""}
              onMouseEnter={() => setIndex(n)}
              onClick={() => onChoose(result)}
            >
              <small>
                {
                  { task: "Tarefa", note: "Nota", shortcut: "Atalho" }[
                    result.kind
                  ]
                }
              </small>
              <strong>{result.title}</strong>
              <span>{result.detail}</span>
            </button>
          ))}
        </div>
        <p className="helper" role="status" aria-live="polite">
          {query.trim()
            ? results.length
              ? `${results.length} resultados · ↑ ↓ para navegar · Enter abre · Esc fecha`
              : "Nenhum resultado encontrado."
            : "Busque em todo o seu espaço."}
        </p>
      </section>
    </div>
  );
}
