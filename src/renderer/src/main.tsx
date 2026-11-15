import { StrictMode, useEffect, useState } from "react";
import { createRoot } from "react-dom/client";
import type { DesktopAPI, Placement } from "../../shared/island";
import "./style.css";
declare global {
  interface Window {
    desktopAPI: DesktopAPI;
  }
}
const sections = [
  { id: "home", label: "Visão geral", icon: "◫" },
  {
    id: "focus",
    label: "Foco",
    icon: "◷",
    description: "Timers e sessões de Pomodoro para dar ritmo ao seu dia.",
  },
  {
    id: "tasks",
    label: "Tarefas",
    icon: "☑",
    description:
      "Um lugar para organizar o que importa e acompanhar seus próximos passos.",
  },
  {
    id: "notes",
    label: "Notas",
    icon: "▤",
    description: "Suas ideias e anotações, sempre por perto.",
  },
  {
    id: "shortcuts",
    label: "Atalhos",
    icon: "↗",
    description: "Acesso rápido aos aplicativos que fazem parte da sua rotina.",
  },
  { id: "appearance", label: "Área de trabalho", icon: "▣" },
] as const;
type Section = (typeof sections)[number]["id"];
const placements: { value: Placement; label: string; icon: string }[] = [
  { value: "left", label: "Esquerda", icon: "◧" },
  { value: "right", label: "Direita", icon: "◨" },
  { value: "top", label: "Em cima", icon: "⬒" },
  { value: "bottom", label: "Embaixo", icon: "⬓" },
  { value: "center", label: "Centralizar", icon: "▣" },
];
function App() {
  const [section, setSection] = useState<Section>("home");
  const [now, setNow] = useState(new Date());
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const current = sections.find((item) => item.id === section)!;
  const time = now.toLocaleTimeString("pt-BR", {
    hour: "2-digit",
    minute: "2-digit",
  });
  useEffect(() => {
    const timer = setInterval(() => setNow(new Date()), 15000);
    return () => clearInterval(timer);
  }, []);
  async function place(value: Placement) {
    setBusy(true);
    try {
      await window.desktopAPI.placeWindow(value);
      setMessage(
        "Posição ajustada. Você também pode arrastar a barra de título.",
      );
    } catch {
      setMessage("Não foi possível ajustar a posição. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  return (
    <div className="app-shell">
      <aside className="sidebar">
        <div className="brand">
          <span className="brand-mark">◒</span>
          <div>
            island<small>Seu espaço pessoal</small>
          </div>
        </div>
        <p className="nav-label">ESPAÇO DE TRABALHO</p>
        <nav aria-label="Navegação principal">
          {sections.map((item) => (
            <button
              key={item.id}
              title={item.label}
              aria-label={item.label}
              className={section === item.id ? "nav-item active" : "nav-item"}
              aria-current={section === item.id ? "page" : undefined}
              onClick={() => {
                setSection(item.id);
                setMessage("");
              }}
            >
              <span className="nav-icon" aria-hidden="true">
                {item.icon}
              </span>
              <span className="nav-text">{item.label}</span>
              {"description" in item && (
                <span className="nav-dot" title="Em breve" />
              )}
            </button>
          ))}
        </nav>
        <div className="sidebar-bottom">
          <div className="local-status">
            <i />
            <span>No seu computador</span>
          </div>
          <p>
            Um pouco mais de espaço.
            <br />
            Um pouco menos de distração.
          </p>
          <span className="version">PRÉVIA DO APLICATIVO · 0.2</span>
        </div>
      </aside>
      <div className="main-shell">
        <header className="topbar">
          <div>
            <span className="breadcrumb">Meu espaço</span>
            <span className="slash">/</span>
            <strong>{current.label}</strong>
          </div>
          <button
            className="workspace-button"
            aria-label="Posicionar janela"
            onClick={() => setSection("appearance")}
          >
            ▣ <span>Posicionar janela</span>
          </button>
        </header>
        <main className="content">
          {section === "home" ? (
            <>
              <div className="welcome">
                <div>
                  <p className="eyebrow">UM LUGAR PARA O SEU DIA</p>
                  <h1>
                    {now.getHours() < 12
                      ? "Bom dia"
                      : now.getHours() < 18
                        ? "Boa tarde"
                        : "Boa noite"}
                    <span className="accent">.</span>
                  </h1>
                  <p className="muted">Seu espaço de trabalho, do seu jeito.</p>
                </div>
                <div className="date-block">
                  <time>{time}</time>
                  <span>
                    {now.toLocaleDateString("pt-BR", {
                      weekday: "long",
                      day: "numeric",
                      month: "long",
                    })}
                  </span>
                </div>
              </div>
              <section className="hero">
                <div className="hero-copy">
                  <span className="pill">UMA NOVA FORMA DE ORGANIZAR</span>
                  <h2>
                    Mais espaço para
                    <br />o que importa.
                  </h2>
                  <p>
                    Encaixe o Island ao lado do seu trabalho.
                    <br />
                    Mantenha suas ferramentas por perto.
                  </p>
                  <button
                    className="primary"
                    onClick={() => setSection("appearance")}
                  >
                    Organizar minha área <span>↗</span>
                  </button>
                </div>
                <div className="desktop-art" aria-hidden="true">
                  <div className="art-title">
                    <i />
                    <i />
                    <i />
                  </div>
                  <div className="art-body">
                    <div className="art-sidebar">
                      <b>◒</b>
                      <i />
                      <i />
                      <i />
                    </div>
                    <div className="art-content">
                      <span>Seu espaço.</span>
                      <div className="art-line" />
                      <div className="art-card">
                        ◷ <small>Uma coisa de cada vez.</small>
                      </div>
                      <div className="art-grid">
                        <i />
                        <i />
                        <i />
                      </div>
                    </div>
                  </div>
                </div>
              </section>
              <div className="section-title">
                <h2>Suas ferramentas</h2>
                <span>O que vem por aí</span>
              </div>
              <div className="tool-grid">
                {sections
                  .filter((item) => "description" in item)
                  .map((item) => (
                    <button
                      className="tool-card"
                      key={item.id}
                      onClick={() => setSection(item.id)}
                    >
                      <div className="tool-top">
                        <span className="tool-icon">{item.icon}</span>
                        <span className="soon">Em breve</span>
                      </div>
                      <h3>{item.label}</h3>
                      <p>{"description" in item ? item.description : ""}</p>
                      <span className="card-link">
                        Conhecer o espaço <b>→</b>
                      </span>
                    </button>
                  ))}
              </div>
              <footer className="page-footer">
                <span>
                  <i /> Feito para acompanhar o seu ritmo.
                </span>
                <span>Design em evolução</span>
              </footer>
            </>
          ) : section === "appearance" ? (
            <>
              <div className="page-heading">
                <p className="eyebrow">A JANELA SE ADAPTA A VOCÊ</p>
                <h1>
                  Seu lugar na tela<span className="accent">.</span>
                </h1>
                <p className="muted">
                  Escolha uma posição ou arraste a janela livremente pelo
                  Windows.
                </p>
              </div>
              <section className="settings-card">
                <h2>Posição da janela</h2>
                <p>
                  O Island ocupa metade da área útil na direção escolhida, no
                  monitor em que está aberto.
                </p>
                <div className="placement-grid">
                  {placements.map((item) => (
                    <button
                      disabled={busy}
                      key={item.value}
                      aria-label={item.label}
                      onClick={() => void place(item.value)}
                    >
                      <span aria-hidden="true">{item.icon}</span>
                      {item.label}
                    </button>
                  ))}
                </div>
                <p role="status" className="status-message">
                  {message || "A barra de tarefas do Windows permanece livre."}
                </p>
              </section>
              <section className="settings-card tip">
                <span>⌘</span>
                <div>
                  <h2>Os controles que você já conhece</h2>
                  <p>
                    Use os botões da barra de título para minimizar, maximizar
                    ou fechar. No Windows 11, Win + Z abre os layouts de
                    encaixe; Win + ← ou → posiciona a janela nas laterais.
                  </p>
                  <p>
                    O Island acompanha sua área de trabalho e permanece aberto
                    quando você usa outro aplicativo.
                  </p>
                </div>
              </section>
            </>
          ) : (
            <div className="feature-preview">
              <span className="feature-icon">{current.icon}</span>
              <span className="soon">Em breve</span>
              <h1>{current.label}</h1>
              <p>{"description" in current ? current.description : ""}</p>
              <div className="preview-note">
                Este espaço é uma prévia visual. A funcionalidade será
                implementada em uma próxima etapa.
              </div>
              <button className="primary" onClick={() => setSection("home")}>
                Voltar à visão geral
              </button>
            </div>
          )}
        </main>
      </div>
    </div>
  );
}
createRoot(document.getElementById("root")!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
