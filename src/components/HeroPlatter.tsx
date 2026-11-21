import { useEffect, useRef, useState } from "react";
import { RPM33_DEG_PER_S, stepPlatter, type Platter } from "../lib/platter";
import { Mark } from "./Mark";

const reducedMotion = () => {
  try { return window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false; } catch { return false; }
};

/**
 * The record by the headline, played like a turntable: hover (or tap on a phone) starts the motor, it spins up to
 * 33⅓ rpm and tips back a little in perspective; let go and it coasts to a stop. The sheen stays put while the
 * grooves turn, as light does on a real record. Still for people who prefer reduced motion.
 */
export function HeroPlatter() {
  const el = useRef<HTMLSpanElement>(null);
  const state = useRef<Platter>({ angle: 0, speed: 0 });
  const [motor, setMotor] = useState(false);
  const motorRef = useRef(false);
  motorRef.current = motor;

  useEffect(() => {
    if (!motor && state.current.speed === 0) return;
    let frame = 0;
    let last = performance.now();
    const tick = (now: number) => {
      const dt = Math.min(0.05, (now - last) / 1000);
      last = now;
      state.current = stepPlatter(state.current, dt, motorRef.current);
      const { angle, speed } = state.current;
      const lift = speed / RPM33_DEG_PER_S;
      const node = el.current;
      if (node) {
        node.style.setProperty("--angle", angle.toFixed(2));
        node.style.setProperty("--lift", lift.toFixed(3));
        // A slightly warped record: the rim rises and falls once a turn.
        node.style.setProperty("--wobble", (Math.sin((angle * Math.PI) / 180) * lift).toFixed(3));
      }
      if (motorRef.current || speed > 0) frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [motor]);

  const set = (on: boolean) => setMotor(on && !reducedMotion());

  return (
    <span
      ref={el}
      className="platter"
      data-motor={motor ? "on" : "off"}
      aria-hidden="true"
      onPointerEnter={(e) => { if (e.pointerType === "mouse") set(true); }}
      onPointerLeave={(e) => { if (e.pointerType === "mouse") set(false); }}
      onClick={() => set(!motorRef.current)}
    >
      <span className="platter-shadow" />
      <span className="platter-tilt">
        <span className="platter-disc"><Mark size="100%" fine /></span>
        <span className="platter-sheen" />
      </span>
    </span>
  );
}
