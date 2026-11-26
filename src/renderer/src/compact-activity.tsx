import { useEffect, useState } from "react";
import type { Media } from "../../shared/hub";
import { formatTime, remaining, type Data } from "../../shared/productivity";
import { GlassButton } from "./glass-button";
import { Mascot } from "./mascot";

export function CompactActivity({
  data,
  now,
  motionEnabled,
  onOpen,
}: {
  data: Data | null;
  now: number;
  motionEnabled: boolean;
  onOpen: (destination?: "focus" | "spotify") => void;
}) {
  const [media, setMedia] = useState<Media | null>(null);
  const timer = data?.timer;
  const hasTimer = !!timer && timer.status !== "idle";
  useEffect(() => {
    if (hasTimer) return;
    let disposed = false;
    let timeout: ReturnType<typeof setTimeout>;
    async function refresh() {
      let next: Media | null = null;
      try {
        next = await window.desktopAPI.hubCommand("spotify");
      } catch {
        /* Media is optional; keep the clock available. */
      }
      if (disposed) return;
      setMedia(next);
      timeout = setTimeout(() => void refresh(), 5000);
    }
    void refresh();
    return () => {
      disposed = true;
      clearTimeout(timeout);
    };
  }, [hasTimer]);
  const task = data?.tasks.find(
    (task) => task.id === timer?.taskId && !task.done,
  );
  const playing = media?.status === "ready" && media.playing && media.title;
  const phase =
    timer?.phase === "short" || timer?.phase === "long" ? "Pausa" : "Foco";
  const label = hasTimer
    ? `${timer.status === "completed" ? "Concluído" : timer.status === "paused" ? "Pausado" : phase}${task ? ` · ${task.title}` : ""}`
    : playing
      ? `${media.title}${media.artist ? ` · ${media.artist}` : ""}`
      : "island";
  const value = hasTimer
    ? formatTime(remaining(timer, now))
    : new Date(now).toLocaleTimeString("pt-BR", {
        hour: "2-digit",
        minute: "2-digit",
      });
  return (
    <GlassButton
      className="compact-button"
      glassClassName="compact-button"
      aria-label={`Expandir Island · ${label} · ${value}`}
      title={`${label} · ${value}`}
      onClick={() =>
        onOpen(hasTimer ? "focus" : playing ? "spotify" : undefined)
      }
    >
      <Mascot size={29} className="compact-mascot" enabled={motionEnabled} />
      <span className={hasTimer || playing ? "compact-activity" : "wordmark"}>
        {label}
      </span>
      <span className="compact-rule" />
      <time>{value}</time>
      <span className={hasTimer ? "accent-dot timer-dot" : "accent-dot"} />
      {hasTimer && (
        <progress
          className="compact-progress"
          aria-label="Progresso da sessão"
          value={timer.durationMs - remaining(timer, now)}
          max={timer.durationMs}
        />
      )}
    </GlassButton>
  );
}
