import { useState } from "react";
import { Mascot } from "./mascot";

export function Companion({ enabled }: { enabled: boolean }) {
  const [resting, setResting] = useState(false);

  return (
    <button
      type="button"
      className="companion"
      aria-label="Descansar mascote"
      aria-pressed={resting}
      title={resting ? "Acordar mascote" : "Descansar mascote"}
      onClick={() => setResting((value) => !value)}
    >
      <Mascot size={34} enabled={enabled} resting={resting} />
    </button>
  );
}
