import { GlassButton } from "../glass-button";
import type { Run } from "./types";
import { useState, useEffect, useRef } from "react";
import { mergeSettingsDraft } from "../editor-state";
import type { SearchStatus } from "../../../shared/search";
import type { Settings } from "../../../shared/productivity";
export function Preferences({
  settings,
  run,
}: {
  settings: Settings;
  run: Run;
}) {
  const [draft, setDraft] = useState(settings);
  const [saved, setSaved] = useState("");
  const [shortcutStatus, setShortcutStatus] = useState<SearchStatus | null>(
    null,
  );
  useEffect(() => {
    void window.desktopAPI.searchStatus().then(setShortcutStatus);
  }, [settings]);
  const dirty = useRef(new Set<keyof Settings>());
  const latestDraft = useRef(draft);
  latestDraft.current = draft;
  useEffect(
    () =>
      setDraft((current) =>
        mergeSettingsDraft(current, settings, dirty.current),
      ),
    [settings],
  );
  function change<K extends keyof Settings>(key: K, value: Settings[K]) {
    dirty.current.add(key);
    setSaved("");
    setDraft((current) => ({ ...current, [key]: value }));
  }
  return (
    <form
      className="preferences"
      onSubmit={(e) => {
        e.preventDefault();
        const submitted = { ...draft };
        void run(window.desktopAPI.saveSettings(submitted)).then((ok) => {
          if (!ok) return;
          for (const key of dirty.current) {
            if (latestDraft.current[key] === submitted[key])
              dirty.current.delete(key);
          }
          setSaved(
            dirty.current.size
              ? "Há novas alterações pendentes"
              : "Preferências salvas",
          );
        });
      }}
    >
      <label>
        <input
          type="checkbox"
          checked={draft.notifications}
          onChange={(e) => change("notifications", e.target.checked)}
        />
        Notificar ao concluir
      </label>
      <label>
        <input
          type="checkbox"
          checked={draft.animations}
          onChange={(e) => change("animations", e.target.checked)}
        />
        Animações
      </label>
      <h2>Busca pelo Windows</h2>
      <label>
        <input
          type="checkbox"
          checked={draft.searchEnabled}
          onChange={(e) => change("searchEnabled", e.target.checked)}
        />
        Atalho global ativo
      </label>
      <label>
        Combinação
        <input
          aria-label="Atalho global de busca"
          value={draft.searchAccelerator}
          onChange={(e) => change("searchAccelerator", e.target.value)}
          placeholder="Ctrl+Shift+K"
        />
      </label>
      <p className="helper" role="status">
        {shortcutStatus?.state === "active"
          ? `Ativo: ${shortcutStatus.accelerator}`
          : shortcutStatus?.state === "disabled"
            ? "Atalho desativado. Use o botão ou a bandeja."
            : "Atalho indisponível ou em uso. Use o botão ou a bandeja."}{" "}
        Ctrl+K continua local. Use Ctrl ou Alt com uma letra ou número.
      </p>
      <h2>Pomodoro · minutos</h2>
      <div className="duration-fields">
        {(
          [
            { key: "focusMinutes", label: "Foco", max: 180 },
            { key: "shortMinutes", label: "Curto", max: 60 },
            { key: "longMinutes", label: "Longo", max: 120 },
          ] as const
        ).map((field) => (
          <label key={field.key}>
            {field.label}
            <input
              type="number"
              required
              min={1}
              max={field.max}
              value={draft[field.key]}
              onChange={(e) => change(field.key, Number(e.target.value))}
            />
          </label>
        ))}
      </div>
      <p className="helper">
        Intervalo longo após quatro sessões. Mudanças valem para a próxima
        etapa.
      </p>
      <GlassButton className="primary-action" emphasis>
        Salvar preferências
      </GlassButton>
      <span role="status" className="helper">
        {saved}
      </span>
    </form>
  );
}
