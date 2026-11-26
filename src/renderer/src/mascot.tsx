import { useEffect, useRef } from "react";

type MascotProps = {
  size?: number;
  className?: string;
  enabled?: boolean;
  resting?: boolean;
};

export function Mascot({
  size = 30,
  className = "",
  enabled = true,
  resting = false,
}: MascotProps) {
  const eyesRef = useRef<SVGGElement>(null);

  useEffect(() => {
    const eyes = eyesRef.current;
    const mascot = eyes?.ownerSVGElement;
    const island = mascot?.closest<HTMLElement>(".island");
    if (!enabled || resting || !eyes || !mascot || !island) return;

    let frame: number | undefined;
    let pointer: PointerEvent;
    const reset = () => {
      if (frame !== undefined) cancelAnimationFrame(frame);
      frame = undefined;
      eyes.style.removeProperty("translate");
    };
    const look = (event: PointerEvent) => {
      if (event.pointerType === "touch") return;
      pointer = event;
      if (frame !== undefined) return;
      frame = requestAnimationFrame(() => {
        frame = undefined;
        const { left, top, width, height } = mascot.getBoundingClientRect();
        const x = Math.max(
          -2.2,
          Math.min(2.2, (pointer.clientX - left - width / 2) / 48),
        );
        const y = Math.max(
          -1.3,
          Math.min(1.3, (pointer.clientY - top - height / 2) / 48),
        );
        eyes.style.translate = `${x}px ${y}px`;
      });
    };
    island.addEventListener("pointermove", look, { passive: true });
    island.addEventListener("pointerleave", reset);
    return () => {
      island.removeEventListener("pointermove", look);
      island.removeEventListener("pointerleave", reset);
      reset();
    };
  }, [enabled, resting]);

  return (
    <svg
      className={`island-mascot ${enabled && !resting ? "mascot-awake" : ""} ${resting ? "mascot-resting" : ""} ${className}`}
      width={size}
      height={size}
      viewBox="0 0 40 40"
      aria-hidden="true"
    >
      <path
        className="mascot-antenna"
        d="M17 9V6.5a3 3 0 0 1 6 0V9"
        fill="none"
        stroke="#b8a4ff"
        strokeWidth="2"
      />
      <rect x="2" y="16" width="5" height="11" rx="2.5" fill="#7463a3" />
      <rect x="33" y="16" width="5" height="11" rx="2.5" fill="#7463a3" />
      <rect
        x="5"
        y="8"
        width="30"
        height="27"
        rx="11"
        fill="#22202d"
        stroke="#b8a4ff"
        strokeWidth="1.6"
      />
      <path
        d="M10 15a8 8 0 0 1 6.6-4h6.8"
        fill="none"
        stroke="#f5f5f5"
        strokeOpacity=".45"
        strokeWidth="1"
        strokeLinecap="round"
      />
      <rect x="9" y="13" width="22" height="16" rx="7" fill="#0a0a0a" />
      <g ref={eyesRef} className="mascot-eyes" fill="#f5f5f5">
        <rect x="13.5" y="17.5" width="4" height="7" rx="2" />
        <rect x="22.5" y="17.5" width="4" height="7" rx="2" />
      </g>
      <path
        className="mascot-light"
        d="M18.5 31.7h3"
        stroke="#b8a4ff"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
    </svg>
  );
}
