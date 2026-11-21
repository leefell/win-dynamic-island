import { useEffect, useRef, useState } from "react";

type MascotProps = { size?: number; className?: string; enabled?: boolean };

/** A small Island creature that watches the pointer and reacts when tapped. */
export function Mascot({
  size = 30,
  className = "",
  enabled = true,
}: MascotProps) {
  const face = useRef<SVGSVGElement>(null);
  const reactionTimer = useRef<number | undefined>(undefined);
  const [gaze, setGaze] = useState({ x: 0, y: 0 });
  const [blinking, setBlinking] = useState(false);
  const [happy, setHappy] = useState(false);
  const [curious, setCurious] = useState(false);
  const smiling = enabled && happy;
  const eyesClosed = enabled && blinking;

  useEffect(() => {
    if (!enabled) return;
    let frame = 0;
    let blinkTimer = 0;
    let reopenTimer = 0;
    const followPointer = (event: PointerEvent) => {
      const bounds = face.current?.getBoundingClientRect();
      if (!bounds?.width || !bounds.height) return;
      const dx = (event.clientX - (bounds.left + bounds.width / 2)) / 80;
      const dy = (event.clientY - (bounds.top + bounds.height / 2)) / 80;
      const next = {
        x: Math.max(-1.8, Math.min(1.8, dx)),
        y: Math.max(-1.2, Math.min(1.2, dy)),
      };
      window.cancelAnimationFrame(frame);
      frame = window.requestAnimationFrame(() => setGaze(next));
    };
    const scheduleBlink = () => {
      blinkTimer = window.setTimeout(
        () => {
          setBlinking(true);
          reopenTimer = window.setTimeout(() => {
            setBlinking(false);
            scheduleBlink();
          }, 125);
        },
        2200 + Math.random() * 2600,
      );
    };
    window.addEventListener("pointermove", followPointer, { passive: true });
    const lookForward = () => setGaze({ x: 0, y: 0 });
    document.documentElement.addEventListener("pointerleave", lookForward);
    scheduleBlink();
    return () => {
      window.removeEventListener("pointermove", followPointer);
      document.documentElement.removeEventListener("pointerleave", lookForward);
      window.cancelAnimationFrame(frame);
      window.clearTimeout(blinkTimer);
      window.clearTimeout(reopenTimer);
      window.clearTimeout(reactionTimer.current);
    };
  }, [enabled]);

  const react = () => {
    if (!enabled) return;
    setHappy(true);
    window.clearTimeout(reactionTimer.current);
    reactionTimer.current = window.setTimeout(() => setHappy(false), 1400);
  };

  return (
    <svg
      ref={face}
      className={`island-mascot ${smiling ? "mascot-happy" : ""} ${enabled && curious ? "mascot-curious" : ""} ${className}`}
      width={size}
      height={size}
      viewBox="0 0 48 48"
      role="img"
      aria-label="Mascote Island"
      onClick={react}
      onPointerEnter={() => {
        if (enabled) setCurious(true);
      }}
      onPointerLeave={() => setCurious(false)}
    >
      <path
        d="M24 5.5c10.6 0 18.3 8.1 18.3 19.1 0 11.2-7.6 18.1-18.3 18.1S5.7 35.8 5.7 24.6C5.7 13.6 13.4 5.5 24 5.5Z"
        fill="#f4f1fa"
        stroke="#ffffff"
        strokeOpacity=".82"
        strokeWidth="1.1"
      />
      <path
        d="M12.2 17.5c2.5-5.3 6.7-7.9 12.5-8.2"
        fill="none"
        stroke="#fff"
        strokeOpacity=".78"
        strokeWidth="1.5"
        strokeLinecap="round"
      />
      <g className={eyesClosed ? "mascot-eyes blinking" : "mascot-eyes"}>
        <g
          className="mascot-pupils"
          style={{
            transform: enabled ? `translate(${gaze.x}px, ${gaze.y}px)` : "none",
          }}
        >
          {smiling ? (
            <g
              fill="none"
              stroke="#282631"
              strokeWidth="2.3"
              strokeLinecap="round"
            >
              <path d="M15 24q3-4.5 6 0" />
              <path d="M27 24q3-4.5 6 0" />
            </g>
          ) : (
            <>
              <ellipse
                cx="18"
                cy="23"
                rx="2.8"
                ry={eyesClosed ? "0.4" : "3.1"}
                fill="#282631"
              />
              <ellipse
                cx="30"
                cy="23"
                rx="2.8"
                ry={eyesClosed ? "0.4" : "3.1"}
                fill="#282631"
              />
              {!eyesClosed && (
                <>
                  <circle cx="17.4" cy="22" r=".9" fill="#fff" />
                  <circle cx="29.4" cy="22" r=".9" fill="#fff" />
                </>
              )}
            </>
          )}
        </g>
      </g>
      <path
        className="mascot-brow"
        d="M26.5 16.5q3-1.5 6 .5"
        fill="none"
        stroke="#383541"
        strokeWidth="1.4"
        strokeLinecap="round"
      />
      <circle cx="13.8" cy="29" r="1.8" fill="#b8a4ff" fillOpacity=".45" />
      <circle cx="34.2" cy="29" r="1.8" fill="#b8a4ff" fillOpacity=".45" />
      <path
        d={
          smiling ? "M19.5 32c2.5 3.5 6.5 3.5 9 0" : "M20.5 32c2 2.2 5 2.2 7 0"
        }
        fill="none"
        stroke="#383541"
        strokeWidth={smiling ? "2" : "1.6"}
        strokeLinecap="round"
      />
      <circle
        className={smiling ? "mascot-sparkle visible" : "mascot-sparkle"}
        cx="38"
        cy="15"
        r="1.7"
        fill="#b8a4ff"
      />
    </svg>
  );
}
