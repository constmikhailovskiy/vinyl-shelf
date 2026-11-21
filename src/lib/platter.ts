/** 33⅓ revolutions a minute, in degrees a second. */
export const RPM33_DEG_PER_S = (100 / 3) * 360 / 60;

/** How quickly the motor brings the platter up to speed (seconds, exponential approach). */
const SPIN_UP = 0.35;
/** How hard friction slows a coasting platter (degrees per second, per second): about 1.7 s from full speed. */
const FRICTION = 120;

export interface Platter { angle: number; speed: number }

/**
 * One step of a turntable platter: with the motor on it eases up to 33⅓ rpm; off, it coasts and friction stops it.
 * Pure, so the feel can be tested without a browser.
 */
export function stepPlatter(s: Platter, dt: number, motorOn: boolean): Platter {
  const speed = motorOn
    ? s.speed + (RPM33_DEG_PER_S - s.speed) * (1 - Math.exp(-dt / SPIN_UP))
    : Math.max(0, s.speed - FRICTION * dt);
  return { angle: (((s.angle + speed * dt) % 360) + 360) % 360, speed };
}
