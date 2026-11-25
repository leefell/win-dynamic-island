import { useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useAnimate } from "motion/react";
import { Mascot } from "./mascot";
import { containCompanion, planCompanionMove } from "./companion-motion";

export function Companion({ enabled }: { enabled: boolean }) {
  const home = useRef<HTMLSpanElement>(null);
  const [scope, animate] = useAnimate<HTMLButtonElement>();
  const [resting, setResting] = useState(false);
  const [moving, setMoving] = useState(false);
  const [mood, setMood] = useState<"idle" | "nap" | "grumble">("idle");
  const [clip, setClip] = useState("inset(0 0 100% 0)");
  const position = useRef({ x: 0, y: 0 });

  useEffect(() => {
    let live = true;
    let beat = 0;
    let timer: ReturnType<typeof setTimeout>;
    let landing: ReturnType<typeof setTimeout>;
    let movement: ReturnType<typeof animate> | undefined;
    let tumble: ReturnType<typeof animate> | undefined;
    const territory = () => {
      const panel = home.current?.closest(".panel");
      const header = panel?.querySelector("header")?.getBoundingClientRect();
      const nav = panel?.querySelector("nav")?.getBoundingClientRect();
      const left = Math.max(0, header?.left ?? 0);
      const top = Math.max(0, header?.top ?? 0);
      const right = Math.min(innerWidth, header?.right ?? innerWidth);
      const bottom = Math.max(
        top,
        Math.min(innerHeight, nav?.bottom ?? top + 100),
      );
      setClip(
        `inset(${top}px ${innerWidth - right}px ${innerHeight - bottom}px ${left}px)`,
      );
      return {
        left: left + 10,
        top: top + 10,
        right: Math.max(left + 10, right - 58),
        bottom: Math.max(top + 10, bottom - 58),
      };
    };
    const homePosition = () => {
      const rect = home.current?.getBoundingClientRect();
      return containCompanion(
        { x: (rect?.left ?? 24) - 6, y: (rect?.top ?? 24) - 4 },
        territory(),
      );
    };
    const placeAtHome = () => {
      movement?.stop();
      tumble?.stop();
      clearTimeout(landing);
      setMoving(false);
      setMood("idle");
      position.current = homePosition();
      if (!scope.current) return;
      movement = animate(scope.current, position.current, { duration: 0 });
      const body = scope.current.querySelector(".companion-body");
      if (body) tumble = animate(body, { rotate: 0 }, { duration: 0 });
    };
    const play = () => {
      if (!live || !enabled || resting || !scope.current) return;
      const move = planCompanionMove(position.current, territory(), beat++);
      setMood("idle");
      setMoving(true);
      scope.current.dataset.activity = move.action;
      movement = animate(
        scope.current,
        { x: move.x, y: move.y },
        {
          duration: move.duration,
          ease: move.action === "run" ? "linear" : "easeInOut",
        },
      );
      const body = scope.current.querySelector(".companion-body");
      if (body)
        tumble = animate(
          body,
          { rotate: move.rotation },
          { duration: move.duration, ease: "easeInOut" },
        );
      position.current = move.target;
      landing = setTimeout(() => {
        if (!live) return;
        setMoving(false);
        scope.current?.setAttribute("data-activity", "idle");
        setMood(beat % 10 === 0 ? "nap" : beat % 7 === 0 ? "grumble" : "idle");
      }, move.duration * 1000);
      // Schedule independently of animation promises: stopping a tween during
      // resize must never strand the autonomous loop awaiting completion.
      timer = setTimeout(play, move.duration * 1000 + 5000);
    };
    placeAtHome();
    if (enabled && !resting) timer = setTimeout(play, 700);
    const relocate = () => {
      clearTimeout(timer);
      placeAtHome();
      if (enabled && !resting) timer = setTimeout(play, 700);
    };
    window.addEventListener("resize", relocate);
    window.addEventListener("scroll", relocate, true);
    return () => {
      live = false;
      clearTimeout(timer);
      clearTimeout(landing);
      movement?.stop();
      tumble?.stop();
      window.removeEventListener("resize", relocate);
      window.removeEventListener("scroll", relocate, true);
    };
  }, [animate, enabled, resting, scope]);

  return (
    <>
      <span ref={home} className="companion-home" aria-hidden="true" />
      {createPortal(
        <div
          className={`companion-territory ${enabled ? "" : "no-motion"}`}
          style={{ clipPath: clip }}
        >
          <button
            ref={scope}
            type="button"
            className={`companion ${moving ? "companion-moving" : ""} ${resting || mood === "nap" ? "companion-resting" : ""}`}
            aria-label={
              resting ? "Acordar o mascote para passear" : "Descansar o mascote"
            }
            title={
              resting
                ? "Vamos passear? Clique para me acordar"
                : "Estou por aqui! Clique para eu descansar"
            }
            onClick={() => setResting((value) => !value)}
          >
            <span className="companion-body">
              <Mascot size={36} enabled={enabled} />
              <span className="companion-feet" aria-hidden="true">
                <i />
                <i />
              </span>
              {(resting || mood === "nap") && (
                <span className="companion-zzz" aria-hidden="true">
                  zz
                </span>
              )}
              {!resting && mood === "grumble" && (
                <span className="companion-grumble" aria-hidden="true">
                  hm…
                </span>
              )}
            </span>
          </button>
        </div>,
        document.body,
      )}
    </>
  );
}
