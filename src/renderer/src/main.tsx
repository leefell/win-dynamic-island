import type { SearchStatus } from "../../shared/search";
import { GlassButton } from "./glass-button";
import { HubView, type HubTab } from "./hub";
import { Mascot } from "./mascot";
import { Companion } from "./companion";
import { motion, MotionConfig } from "motion/react";
import {
  StrictMode,
  useCallback,
  useEffect,
  useRef,
  useState,
  type CSSProperties,
} from "react";
import { createRoot } from "react-dom/client";
import {
  EDGES,
  CAPSULE_DEPTH,
  CAPSULE_LENGTH,
  type DesktopAPI,
  type Edge,
  type IslandState,
} from "../../shared/island";
import { formatTime, remaining, type Data } from "../../shared/productivity";
import { Focus, Notes, Preferences, Shortcuts, Tasks } from "./features";
import { GlobalSearch } from "./screens/search";
import { DaySummary } from "./screens/day-summary";
import { QuickCapture } from "./screens/capture";
import {
  BUILTIN_APPS,
  type OpenRequest,
  type SearchResult,
  type ShortcutAction,
} from "../../shared/workspace";
import "./style.css";
declare global {
  interface Window {
    desktopAPI: DesktopAPI;
  }
}
const labels: Record<Edge, string> = {
  top: "Em cima",
  right: "Direita",
  bottom: "Embaixo",
  left: "Esquerda",
};
const arrows: Record<Edge, string> = {
  top: "↑",
  right: "→",
  bottom: "↓",
  left: "←",
};
const tabs = [
  { id: "home", label: "Meu dia" },
  { id: "focus", label: "Foco" },
  { id: "tasks", label: "Tarefas" },
  { id: "notes", label: "Notas" },
  { id: "shortcuts", label: "Atalhos" },
  { id: "notifications", label: "Notificações" },
  { id: "spotify", label: "Spotify" },
  { id: "clipboard", label: "Copiados" },
  { id: "files", label: "Arquivos" },
  { id: "settings", label: "Ajustes" },
] as const;
type Tab = (typeof tabs)[number]["id"] | "capture";
function App() {
  const [state, setState] = useState<IslandState>({
    edge: "top",
    expanded: false,
  });
  const [data, setData] = useState<Data | null>(null);
  const [now, setNow] = useState(Date.now());
  const [tab, setTab] = useState<Tab>("home");
  const [error, setError] = useState("");
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchToken, setSearchToken] = useState("");
  const [searchStatus, setSearchStatus] = useState<SearchStatus | null>(null);
  const searchReturnFocus = useRef<HTMLElement | null>(null);
  const searchActive = useRef(false);
  const choosingSearch = useRef(false);
  const searchGeneration = useRef(0);
  useEffect(() => {
    if (!searchOpen) searchReturnFocus.current?.focus();
  }, [searchOpen]);
  const [noteRequest, setNoteRequest] = useState<OpenRequest | null>(null);
  const [taskRequest, setTaskRequest] = useState<OpenRequest | null>(null);
  const [draggingTab, setDraggingTab] = useState(false);
  const navDrag = useRef<{
    pointerId: number;
    originX: number;
    active: boolean;
  } | null>(null);
  const suppressNavClick = useRef(false);
  const chooseTabAt = useCallback(
    (nav: HTMLElement, x: number) => {
      const buttons = Array.from(
        nav.querySelectorAll<HTMLButtonElement>("button[data-tab-id]"),
      );
      let best: HTMLButtonElement | undefined;
      let bestDistance = Number.POSITIVE_INFINITY;
      for (const button of buttons) {
        const rect = button.getBoundingClientRect();
        const distance = Math.abs(x - (rect.left + rect.right) / 2);
        if (distance < bestDistance) {
          best = button;
          bestDistance = distance;
        }
      }
      const id = best?.dataset.tabId as Tab | undefined;
      if (id && id !== tab) setTab(id);
    },
    [tab],
  );
  const [reduced, setReduced] = useState(false);
  const collapseToken = useRef<number | undefined>(undefined);
  const motionEnabled = !reduced && (data?.settings.animations ?? true);
  const ready = data !== null;
  useEffect(() => {
    if (ready) void runStatus();
    async function runStatus() {
      try {
        setSearchStatus(await window.desktopAPI.searchStatus());
      } catch {
        /* Main may be closing. */
      }
    }
  }, [ready, data?.settings.searchEnabled, data?.settings.searchAccelerator]);
  const run = useCallback(async (operation: Promise<unknown>) => {
    try {
      await operation;
      return true;
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "Operação não concluída. Tente novamente.",
      );
      return false;
    }
  }, []);
  const openTask = (id: string) => {
    setTaskRequest({ id, token: crypto.randomUUID() });
    setTab("tasks");
  };
  const onAction = (action: ShortcutAction) => {
    if (action === "capture") void run(window.desktopAPI.openCapture());
    else setTab(action);
  };
  const closeSearch = (restore = true) => {
    searchGeneration.current++;
    searchActive.current = false;
    setSearchOpen(false);
    void run(window.desktopAPI.closeSearch(restore));
  };
  const chooseResult = async (result: SearchResult) => {
    if (choosingSearch.current) return;
    choosingSearch.current = true;
    const generation = searchGeneration.current;
    try {
      const latest = await window.desktopAPI.getData();
      const exists =
        result.kind === "task"
          ? latest.tasks.some((t) => t.id === result.id)
          : result.kind === "note"
            ? latest.notes.some((n) => n.id === result.id)
            : BUILTIN_APPS.some((s) => s.id === result.id) ||
              latest.shortcuts.some((s) => s.id === result.id);
      if (!exists) {
        setError("Item não encontrado");
        return;
      }
      if (
        !(await window.desktopAPI.flushNotes()) ||
        generation !== searchGeneration.current ||
        !searchActive.current
      )
        return;
      closeSearch(false);
      if (result.kind === "task") openTask(result.id);
      else if (result.kind === "note") {
        setNoteRequest({ id: result.id, token: crypto.randomUUID() });
        setTab("notes");
      } else {
        const fixed = BUILTIN_APPS.find((app) => app.id === result.id);
        if (fixed) void run(window.desktopAPI.openApp(fixed.id));
        else
          void run(
            window.desktopAPI.openShortcut(result.id).then((action) => {
              if (action) onAction(action);
            }),
          );
      }
    } finally {
      choosingSearch.current = false;
    }
  };
  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const sync = () => setReduced(media.matches);
    sync();
    media.addEventListener("change", sync);
    const off = window.desktopAPI.onState((next, token) => {
      collapseToken.current = token;
      setState(next);
    });
    const offData = window.desktopAPI.onData(setData);
    const offError = window.desktopAPI.onError(setError);
    const offSearch = window.desktopAPI.onSearch((token) => {
      if (!searchActive.current)
        searchReturnFocus.current =
          document.activeElement instanceof HTMLElement
            ? document.activeElement
            : null;
      searchGeneration.current++;
      searchActive.current = true;
      setSearchToken(token);
      setSearchOpen(true);
    });
    const offCapture = window.desktopAPI.onCapture(() => {
      searchGeneration.current++;
      searchActive.current = false;
      setSearchOpen(false);
      setTab("capture");
    });
    void run(window.desktopAPI.getState().then(setState));
    void run(
      window.desktopAPI.getData().then(async (next) => {
        setData(next);
        await window.desktopAPI.rendererReady();
      }),
    );
    const key = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        void run(window.desktopAPI.requestSearch());
      }
      if (event.key === "Escape" && !event.defaultPrevented)
        void run(window.desktopAPI.setExpanded(false));
    };
    let interactive: boolean | undefined;
    const setInteractive = (next: boolean) => {
      if (next === interactive) return;
      interactive = next;
      window.desktopAPI.setInteractive(next);
    };
    const pointer = (event: PointerEvent) =>
      setInteractive(
        event.target instanceof Element && !!event.target.closest(".island"),
      );
    const leave = () => setInteractive(false);
    window.addEventListener("keydown", key);
    window.addEventListener("pointermove", pointer);
    window.addEventListener("pointerover", pointer);
    document.documentElement.addEventListener("pointerleave", leave);
    return () => {
      off();
      offData();
      offError();
      offSearch();
      offCapture();
      media.removeEventListener("change", sync);
      window.removeEventListener("keydown", key);
      window.removeEventListener("pointermove", pointer);
      window.removeEventListener("pointerover", pointer);
      document.documentElement.removeEventListener("pointerleave", leave);
    };
  }, [run]);
  useEffect(() => {
    window.desktopAPI.setMotionEnabled(
      !reduced && (data?.settings.animations ?? true),
    );
  }, [reduced, data?.settings.animations]);
  useEffect(() => {
    const id = setInterval(
      () => setNow(Date.now()),
      data?.timer.status === "running" ? 1000 : 15000,
    );
    setNow(Date.now());
    return () => clearInterval(id);
  }, [data?.timer]);
  useEffect(() => {
    if (!state.expanded) {
      searchGeneration.current++;
      searchActive.current = false;
      setSearchOpen(false);
    }
    if (state.expanded && !searchActive.current)
      document.querySelector<HTMLButtonElement>(".close-button")?.focus();
  }, [state.expanded]);
  const date = new Date(now),
    time = date.toLocaleTimeString("pt-BR", {
      hour: "2-digit",
      minute: "2-digit",
    });
  const vertical = state.edge === "left" || state.edge === "right";
  const timerActive =
    data && (data.timer.status === "running" || data.timer.status === "paused");
  return (
    <MotionConfig reducedMotion={motionEnabled ? "user" : "always"}>
      <main
        onDragOver={(event) => {
          if (!event.dataTransfer.types.includes("Files")) return;
          event.preventDefault();
          setTab("files");
          if (!state.expanded) void run(window.desktopAPI.setExpanded(true));
        }}
        onDrop={(event) => {
          if (!event.dataTransfer.files.length) return;
          event.preventDefault();
          setTab("files");
          void run(
            window.desktopAPI.shelfAdd(Array.from(event.dataTransfer.files)),
          );
        }}
        style={
          {
            "--capsule-length": `${CAPSULE_LENGTH}px`,
            "--capsule-depth": `${CAPSULE_DEPTH}px`,
          } as CSSProperties
        }
        onTransitionEnd={(event) => {
          if (
            event.target !== event.currentTarget ||
            event.propertyName !== "clip-path" ||
            state.expanded
          )
            return;
          const token = collapseToken.current;
          if (token !== undefined) window.desktopAPI.completeCollapse(token);
        }}
        className={`island edge-${state.edge} ${state.expanded ? "expanded" : "compact"} ${vertical ? "vertical" : "horizontal"} ${reduced || data?.settings.animations === false ? "no-motion" : ""}`}
        aria-label="Island"
      >
        {!state.expanded && (
          <GlassButton
            className="compact-button"
            glassClassName="compact-button"
            aria-label="Expandir Island"
            onClick={() => void run(window.desktopAPI.setExpanded(true))}
          >
            <Mascot
              size={29}
              className="compact-mascot"
              enabled={motionEnabled}
            />
            <span className="wordmark">island</span>
            <span className="compact-rule" />
            <time>
              {timerActive ? formatTime(remaining(data.timer, now)) : time}
            </time>
            <span
              className={timerActive ? "accent-dot timer-dot" : "accent-dot"}
            />
            {timerActive && (
              <progress
                className="compact-progress"
                value={data.timer.durationMs - remaining(data.timer, now)}
                max={data.timer.durationMs}
              />
            )}
          </GlassButton>
        )}
        <div className="panel" inert={!state.expanded || searchOpen}>
          <header>
            <div className="brand">
              {state.expanded && <Companion enabled={motionEnabled} />}
              <strong>island</strong>
              <span className="edition">SEU ESPAÇO</span>
            </div>
            <GlassButton
              className="close-button"
              glassClassName="close-glass"
              aria-label="Recolher Island"
              title="Recolher · Esc"
              onClick={() => void run(window.desktopAPI.setExpanded(false))}
            >
              −
            </GlassButton>
          </header>
          <nav
            aria-label="Navegação"
            className={`feature-nav ${draggingTab ? "tab-dragging" : ""}`}
            onPointerDown={(event) => {
              if (
                event.button !== 0 ||
                !(event.target instanceof Element) ||
                !event.target.closest("button[data-tab-id]")
              )
                return;
              suppressNavClick.current = false;
              navDrag.current = {
                pointerId: event.pointerId,
                originX: event.clientX,
                active: false,
              };
              event.currentTarget.setPointerCapture(event.pointerId);
            }}
            onPointerMove={(event) => {
              const drag = navDrag.current;
              if (!drag || drag.pointerId !== event.pointerId) return;
              if (!drag.active && Math.abs(event.clientX - drag.originX) < 10)
                return;
              drag.active = true;
              setDraggingTab(true);
              event.preventDefault();
              chooseTabAt(event.currentTarget, event.clientX);
              const bounds = event.currentTarget.getBoundingClientRect();
              if (event.clientX < bounds.left + 30)
                event.currentTarget.scrollLeft -= 8;
              else if (event.clientX > bounds.right - 30)
                event.currentTarget.scrollLeft += 8;
            }}
            onPointerUp={(event) => {
              const drag = navDrag.current;
              if (!drag || drag.pointerId !== event.pointerId) return;
              chooseTabAt(event.currentTarget, event.clientX);
              if (drag.active) {
                suppressNavClick.current = true;
                window.setTimeout(() => {
                  suppressNavClick.current = false;
                }, 120);
                setDraggingTab(false);
              }
              navDrag.current = null;
              if (event.currentTarget.hasPointerCapture(event.pointerId))
                event.currentTarget.releasePointerCapture(event.pointerId);
            }}
            onPointerCancel={() => {
              navDrag.current = null;
              suppressNavClick.current = false;
              setDraggingTab(false);
            }}
          >
            {tabs.map((item) => (
              <GlassButton
                key={item.id}
                data-tab-id={item.id}
                className={tab === item.id ? "active" : ""}
                glassClassName="feature-nav-button"
                aria-pressed={tab === item.id}
                onClick={(event) => {
                  if (suppressNavClick.current) {
                    event.preventDefault();
                    return;
                  }
                  setTab(item.id);
                }}
              >
                <span className="nav-label">{item.label}</span>
                {tab === item.id && (
                  <motion.span
                    className="nav-indicator"
                    layoutId="active-tab"
                    transition={
                      motionEnabled
                        ? { type: "spring", stiffness: 420, damping: 34 }
                        : { duration: 0 }
                    }
                  />
                )}
              </GlassButton>
            ))}
          </nav>
          {searchStatus?.state === "unavailable" && (
            <p className="helper" role="status">
              Atalho de busca indisponível ou em uso. Use Buscar em tudo ou a
              bandeja; altere a combinação em Ajustes.
            </p>
          )}
          <div className="workspace-toolbar">
            <GlassButton
              onClick={() => void run(window.desktopAPI.requestSearch())}
            >
              ⌕ Buscar em tudo <small>Ctrl+K</small>
            </GlassButton>
            <GlassButton
              onClick={() => void run(window.desktopAPI.openCapture())}
            >
              ＋ Captura rápida
            </GlassButton>
          </div>
          {!data ? (
            <p className="empty">Carregando seus dados…</p>
          ) : (
            <>
              <div hidden={tab !== "capture"}>
                <QuickCapture
                  active={state.expanded && tab === "capture" && !searchOpen}
                  onClose={() => setTab("home")}
                />
              </div>
              <section className="overview" hidden={tab !== "home"}>
                <div className="greeting">
                  <div>
                    <p className="eyebrow">UM RESPIRO NO SEU DIA</p>
                    <h1>
                      {date.getHours() < 12
                        ? "Bom dia"
                        : date.getHours() < 18
                          ? "Boa tarde"
                          : "Boa noite"}
                      <span>.</span>
                    </h1>
                    <p className="date">
                      {date.toLocaleDateString("pt-BR", {
                        weekday: "long",
                        day: "numeric",
                        month: "long",
                      })}
                    </p>
                  </div>
                  <time className="clock">{time}</time>
                </div>
                <button
                  type="button"
                  className="focus-card dashboard-focus"
                  onClick={() => setTab("focus")}
                >
                  <div className="focus-heading">
                    <span className="focus-icon">◷</span>
                    <span className="soon">
                      {timerActive
                        ? data.timer.status === "paused"
                          ? "PAUSADO"
                          : "EM FOCO"
                        : data.timer.status === "completed"
                          ? "CONCLUÍDO"
                          : "COMEÇAR"}
                    </span>
                  </div>
                  <h2>
                    {timerActive
                      ? formatTime(remaining(data.timer, now))
                      : data.timer.status === "completed"
                        ? "Tempo concluído."
                        : "Uma coisa de cada vez."}
                  </h2>
                  <p>
                    {timerActive
                      ? "Seu timer continua com a ilha recolhida."
                      : "Timer e Pomodoro para acompanhar seu ritmo."}
                  </p>
                  <div className="stitches" />
                </button>
                <div className="tools">
                  {(
                    [
                      {
                        id: "tasks",
                        icon: "☑",
                        title: "Tarefas",
                        detail: `${data.tasks.filter((t) => !t.done).length} pendentes`,
                      },
                      {
                        id: "notes",
                        icon: "▤",
                        title: "Notas",
                        detail: `${data.notes.length} salvas`,
                      },
                      {
                        id: "shortcuts",
                        icon: "↗",
                        title: "Atalhos",
                        detail: "Abrir apps",
                      },
                    ] as const
                  ).map((item) => (
                    <GlassButton
                      key={item.id}
                      onClick={(event) => {
                        if (suppressNavClick.current) {
                          event.preventDefault();
                          return;
                        }
                        setTab(item.id);
                      }}
                    >
                      <span>{item.icon}</span>
                      <strong>{item.title}</strong>
                      <small>{item.detail}</small>
                    </GlassButton>
                  ))}
                </div>
                <DaySummary data={data} now={now} onTask={openTask} />
              </section>
              <div hidden={tab !== "focus"}>
                <Focus data={data} run={run} now={now} />
              </div>
              <div hidden={tab !== "tasks"}>
                <Tasks data={data} run={run} request={taskRequest} />
              </div>
              <div hidden={tab !== "notes"}>
                <Notes
                  data={data}
                  run={run}
                  expanded={state.expanded}
                  request={noteRequest}
                />
              </div>
              <div hidden={tab !== "shortcuts"}>
                <Shortcuts data={data} run={run} onAction={onAction} />
              </div>
              {["notifications", "spotify", "clipboard", "files"].includes(
                tab,
              ) && (
                <div>
                  <HubView
                    key={tab}
                    tab={tab as HubTab}
                    expanded={state.expanded}
                  />
                </div>
              )}
              <section className="settings" hidden={tab !== "settings"}>
                <p className="eyebrow">DO SEU JEITO</p>
                <h1>
                  Ajustes<span>.</span>
                </h1>
                <div className="edges">
                  {EDGES.map((edge) => (
                    <GlassButton
                      key={edge}
                      className={state.edge === edge ? "selected" : ""}
                      aria-label={labels[edge]}
                      aria-pressed={state.edge === edge}
                      onClick={() => void run(window.desktopAPI.setEdge(edge))}
                    >
                      <span>{arrows[edge]}</span>
                      {labels[edge]}
                    </GlassButton>
                  ))}
                </div>
                <Preferences settings={data.settings} run={run} />
              </section>
            </>
          )}
          <footer>
            <span>Seus dados ficam neste computador.</span>
          </footer>
        </div>
        {data && searchOpen && state.expanded && (
          <GlobalSearch
            data={data}
            focusToken={searchToken}
            onChoose={(result) => void run(chooseResult(result))}
            onClose={() => closeSearch()}
          />
        )}
        {error && (
          <div className="error" role="alert">
            {error}
            <GlassButton aria-label="Fechar aviso" onClick={() => setError("")}>
              ×
            </GlassButton>
          </div>
        )}
      </main>
    </MotionConfig>
  );
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
