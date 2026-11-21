import { GlassButton } from "./glass-button";
import { useCallback, useEffect, useState } from "react";
import type { HubState, Media, Notices, HubCommand } from "../../shared/hub";
export type HubTab = "notifications" | "spotify" | "clipboard" | "files";
export function HubView({ tab, expanded }: { tab: HubTab; expanded: boolean }) {
  const [state, setState] = useState<HubState>({
    clips: [],
    files: [],
    capturing: false,
  });
  const [notices, setNotices] = useState<Notices>({
    status: "permission",
    items: [],
  });
  const [media, setMedia] = useState<Media>({ status: "inactive" });
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [filter, setFilter] = useState("");
  const [dragging, setDragging] = useState(false);
  const refresh = useCallback(async () => {
    if (tab === "notifications")
      setNotices(
        await window.desktopAPI.hubCommand("notifications"),
      );
    else if (tab === "spotify")
      setMedia(await window.desktopAPI.hubCommand("spotify"));
    else setState(await window.desktopAPI.hubRead());
  }, [tab]);
  useEffect(() => {
    if (!expanded) return;
    let live = true;
    let timeout: ReturnType<typeof setTimeout>;
    const tick = async () => {
      try {
        await refresh();
      } catch {
        if (live) setError("Não foi possível atualizar. Tente novamente.");
      }
      if (live) timeout = setTimeout(() => void tick(), 4000);
    };
    void tick();
    return () => {
      live = false;
      clearTimeout(timeout);
    };
  }, [refresh, expanded]);
  async function command(...args: HubCommand) {
    setBusy(true);
    setError("");
    try {
      await window.desktopAPI.hubCommand(...args);
      await refresh();
    } catch {
      setError("Não foi possível concluir a ação. Tente novamente.");
    } finally {
      setBusy(false);
    }
  }
  const titles = {
    notifications: "Notificações",
    spotify: "Spotify",
    clipboard: "Área de transferência",
    files: "Bandeja de arquivos",
  };
  return (
    <section className="feature hub">
      <div className="feature-title">
        <h1>
          {titles[tab]}
          <span>.</span>
        </h1>
        <GlassButton
          className="text-action"
          disabled={busy}
          onClick={() =>
            void refresh().catch(() => setError("Não foi possível atualizar."))
          }
        >
          Atualizar
        </GlassButton>
      </div>
      {error && (
        <p role="alert" className="helper">
          {error}
        </p>
      )}
      {tab === "notifications" && (
        <>
          <p className="helper">
            O que chegou aos seus apps, em um só lugar. Apenas notificações
            ainda disponíveis na central do Windows.
          </p>
          {notices.status !== "ready" ? (
            <div className="hub-empty">
              <span className="hub-symbol">◎</span>
              <h2>
                {notices.status === "needs-package"
                  ? "Instalação necessária"
                  : notices.status === "denied"
                    ? "Acesso desativado no Windows"
                    : notices.status === "unavailable"
                      ? "Conexão indisponível"
                      : "Conecte suas notificações"}
              </h2>
              <p>
                {notices.status === "needs-package"
                  ? "O Windows exige a versão instalada da Island para liberar acesso. Esta execução de desenvolvimento não possui a identidade necessária."
                  : notices.status === "denied"
                    ? "Permita o acesso às notificações nas configurações de privacidade do Windows e atualize esta aba."
                    : "Autorize a Island a ler notificações na janela de permissão do Windows. O conteúdo fica somente na memória desta sessão."}
              </p>
              {notices.status === "permission" && (
                <GlassButton
                  className="primary-action"
                  emphasis
                  disabled={busy}
                  onClick={() => void command("notifications-request")}
                >
                  {busy ? "Aguardando Windows…" : "Permitir acesso"}
                </GlassButton>
              )}
            </div>
          ) : (
            <>
              <input
                className="hub-search"
                aria-label="Filtrar notificações"
                placeholder="Buscar aplicativo ou mensagem"
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              />
              {notices.items
                .filter((n) =>
                  `${n.app} ${n.title} ${n.body}`
                    .toLocaleLowerCase()
                    .includes(filter.toLocaleLowerCase()),
                )
                .map((n) => (
                  <article className="hub-card" key={n.id}>
                    <div className="feature-title">
                      <strong>{n.app}</strong>
                      <time>
                        {new Date(n.time).toLocaleTimeString("pt-BR", {
                          hour: "2-digit",
                          minute: "2-digit",
                        })}
                      </time>
                    </div>
                    <h2>{n.title}</h2>
                    <p>{n.body}</p>
                  </article>
                ))}
              {!notices.items.length && (
                <p className="empty">
                  Tudo em dia. Nenhuma notificação disponível.
                </p>
              )}
            </>
          )}
        </>
      )}
      {tab === "spotify" && (
        <div className="hub-empty media-card">
          <span className="hub-symbol">◎</span>
          <p className="eyebrow">SUA TRILHA</p>
          <h2>{media.title || "Dê play no seu ritmo"}</h2>
          <p>
            {media.artist ||
              (media.status === "unavailable"
                ? "A conexão com o Windows está indisponível."
                : "Abra o Spotify e inicie uma música para controlar por aqui.")}
          </p>
          <div className="actions">
            <GlassButton
              className="text-action"
              disabled={busy || !media.canPrevious}
              onClick={() => void command("spotify-previous")}
            >
              Anterior
            </GlassButton>
            <GlassButton
              className="primary-action"
              emphasis
              disabled={busy || !media.canToggle}
              onClick={() => void command("spotify-toggle")}
            >
              {media.playing ? "Pausar" : "Reproduzir"}
            </GlassButton>
            <GlassButton
              className="text-action"
              disabled={busy || !media.canNext}
              onClick={() => void command("spotify-next")}
            >
              Próxima
            </GlassButton>
          </div>
          <GlassButton
            className="text-action"
            onClick={() => void command("spotify-open")}
          >
            Abrir Spotify ↗
          </GlassButton>
          {media.status === "unsupported" && (
            <p role="status">O Spotify não aceitou esse comando.</p>
          )}
        </div>
      )}
      {tab === "clipboard" && (
        <>
          <p className="helper">
            Guarde os próximos textos copiados, somente durante esta sessão. Até
            30 itens. Evite copiar senhas enquanto a captura estiver ativa.
          </p>
          <div className="actions">
            <GlassButton
              className="primary-action"
              emphasis
              onClick={() =>
                void command(
                  state.capturing ? "clipboard-stop" : "clipboard-start",
                )
              }
            >
              {state.capturing ? "Pausar captura" : "Ativar captura"}
            </GlassButton>
            <GlassButton
              className="text-action"
              onClick={() => void command("clipboard-clear")}
            >
              Limpar histórico
            </GlassButton>
          </div>
          {state.clips.map((c) => (
            <article className="hub-card" key={c.id}>
              <p className="clip-text">{c.text}</p>
              <GlassButton
                className="text-action"
                onClick={() => void command("clipboard-copy", c.id)}
              >
                Copiar novamente
              </GlassButton>
            </article>
          ))}
          {!state.clips.length && (
            <p className="empty">
              Seus próximos textos copiados aparecerão aqui após ativar a
              captura.
            </p>
          )}
        </>
      )}
      {tab === "files" && (
        <>
          <div
            className={`drop-zone ${dragging ? "drag-over" : ""}`}
            onDragOver={(e) => {
              e.preventDefault();
              e.dataTransfer.dropEffect = "copy";
              setDragging(true);
            }}
            onDragLeave={() => setDragging(false)}
            onDrop={(e) => {
              e.stopPropagation();
              e.preventDefault();
              setDragging(false);
              const files = Array.from(e.dataTransfer.files);
              if (!files.length) return;
              void window.desktopAPI
                .shelfAdd(files)
                .then(setState)
                .catch(() =>
                  setError(
                    "Use até 30 arquivos disponíveis neste computador. Pastas não são aceitas.",
                  ),
                );
            }}
          >
            <span className="hub-symbol" aria-hidden="true">
              ◎
            </span>
            <div className="drop-copy">
              <h2>Solte aqui. Leve depois.</h2>
              <p>Arraste arquivos para guardar e solte-os no destino depois.</p>
            </div>
          </div>
          {state.files.map((f) => (
            <article className="hub-card file-card" key={f.id}>
              <div
                draggable
                onDragStart={(e) => {
                  e.preventDefault();
                  window.desktopAPI.shelfDrag(f.id);
                }}
                title={f.path}
              >
                <strong>{f.name}</strong>
                <small>
                  {Math.ceil(f.size / 1024).toLocaleString("pt-BR")} KB ·
                  arraste para levar
                </small>
              </div>
              <GlassButton
                className="text-action"
                aria-label={`Retirar ${f.name} da bandeja`}
                onClick={() => void command("file-remove", f.id)}
              >
                Retirar
              </GlassButton>
            </article>
          ))}
          <p className="helper">
            Os originais permanecem no lugar. Retirar da bandeja não apaga
            arquivos. A lista é limpa ao encerrar a Island; o destino determina
            a operação de soltar.
          </p>
        </>
      )}
    </section>
  );
}
