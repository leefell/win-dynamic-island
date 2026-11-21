import { useRef, useState } from "react";
import { GlassButton } from "../glass-button";
export function QuickCapture() {
  const [kind, setKind] = useState<"task" | "note">("task");
  const [text, setText] = useState("");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);
  const lock = useRef(false);
  async function save() {
    if (lock.current || !text.trim()) return;
    lock.current = true; setBusy(true); setMessage("");
    const value = text;
    try {
      await window.desktopAPI.capture({ kind, text: value });
      setText((current) => current === value ? "" : current);
      setMessage(kind === "task" ? "Tarefa criada. Pode capturar a próxima." : "Nota salva. Pode capturar a próxima.");
    } catch { setMessage("Não foi possível salvar. Seu texto foi mantido."); }
    finally { lock.current = false; setBusy(false); }
  }
  return <main className="quick-capture" onKeyDown={(event) => {
    if (event.key === "Escape") { event.preventDefault(); void window.desktopAPI.hideCapture(); }
    if (event.key === "Enter" && (event.ctrlKey || (kind === "task" && !event.shiftKey))) { event.preventDefault(); void save(); }
  }}>
    <p className="eyebrow">CAPTURA RÁPIDA</p><h1>Guarde antes de esquecer<span>.</span></h1>
    <div className="segmented"><GlassButton aria-pressed={kind === "task"} onClick={() => { setKind("task"); setMessage(""); }}>Tarefa</GlassButton><GlassButton aria-pressed={kind === "note"} onClick={() => { setKind("note"); setMessage(""); }}>Nota</GlassButton></div>
    <textarea autoFocus aria-label="Texto da captura" placeholder={kind === "task" ? "O que precisa fazer?" : "Sua ideia, do jeito que veio…"} value={text} maxLength={kind === "task" ? 300 : 50000} onChange={(event) => setText(event.target.value)} />
    <div className="actions"><GlassButton className="primary-action" disabled={busy || !text.trim() || (kind === "task" && text.trim().length > 300)} onClick={() => void save()}>Salvar {kind === "task" ? "tarefa" : "nota"}</GlassButton><GlassButton onClick={() => void window.desktopAPI.hideCapture()}>Fechar</GlassButton></div>
    <p className="helper" role="status">{message || "Ctrl+Enter salva · Esc oculta · Ctrl+Shift+Espaço abre novamente"}</p>
  </main>;
}
