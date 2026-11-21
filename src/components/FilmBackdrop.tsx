import { useMemo } from "react";
import { pickLoop } from "../lib/film";

function prefersReducedMotion(): boolean {
  try {
    return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  } catch {
    return false;
  }
}

/**
 * Dimmed film from a past that didn't quite happen (murmurations, water lilies, records, 1940s Soundies):
 * one random loop per visit,
 * under grain, gate weave, flicker, dust and a scratch. A still frame under reduced motion.
 */
export function FilmBackdrop({ random = Math.random }: { random?: () => number }) {
  const loop = useMemo(() => pickLoop(random), [random]);
  const still = useMemo(prefersReducedMotion, []);
  const base = `/film/${loop.id}`;
  return (
    <>
      <div className="film-layer" aria-hidden="true">
        {still ? (
          <img className="film-picture" src={`${base}.jpg`} alt="" />
        ) : (
          <video className="film-picture" autoPlay muted loop playsInline preload="auto" poster={`${base}.jpg`}>
            <source src={`${base}.webm`} type="video/webm" />
            <source src={`${base}.mp4`} type="video/mp4" />
          </video>
        )}
        <div className="film-flicker" />
        <div className="film-dust" />
        <div className="film-scratch" />
        <svg className="film-grain">
          <filter id="vs-grain">
            <feTurbulence type="fractalNoise" baseFrequency="0.9" numOctaves={2} stitchTiles="stitch" />
            <feColorMatrix type="saturate" values="0" />
          </filter>
          <rect width="100%" height="100%" filter="url(#vs-grain)" />
        </svg>
        <div className="film-vignette" />
        <div className="film-veil" />
      </div>
      {loop.href
        ? <a className="film-credit" href={loop.href} target="_blank" rel="noreferrer">{loop.credit}</a>
        : <span className="film-credit">{loop.credit}</span>}
    </>
  );
}
