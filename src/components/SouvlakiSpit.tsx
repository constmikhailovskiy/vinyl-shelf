import { useId } from "react";

// Meat, pepper, onion, meat, tomato, meat: muted to sit in the graphite-and-bone palette.
const CHUNKS = ["#7a4329", "#55703c", "#d8cdb2", "#7a4329", "#9c3d2c", "#7a4329"];
const W = 13;
const GAP = 3;
const X0 = 20;

/**
 * Easter egg for Slowdive's "Souvlaki": a skewer turning on a spit over embers. The grill marks roll upwards,
 * which reads as the skewer turning towards you. Our own drawing, not the album's artwork.
 */
export function SouvlakiSpit() {
  const id = useId().replace(/:/g, "");
  return (
    <svg className="spit" data-egg="souvlaki" width="120" height="54" viewBox="0 0 120 54" aria-hidden="true">
      <defs>
        {CHUNKS.map((_, i) => (
          <clipPath key={i} id={`${id}c${i}`}>
            <rect x={X0 + i * (W + GAP)} y={13} width={W} height={22} rx={4} />
          </clipPath>
        ))}
      </defs>
      {/* The skewer, with a ring to turn it by. */}
      <line x1="9" y1="24" x2="116" y2="24" stroke="#a9a39a" strokeWidth="1.6" strokeLinecap="round" />
      <circle cx="7" cy="24" r="4.5" fill="none" stroke="#a9a39a" strokeWidth="1.6" />
      {CHUNKS.map((fill, i) => {
        const x = X0 + i * (W + GAP);
        return (
          <g key={i} clipPath={`url(#${id}c${i})`}>
            <rect x={x} y={13} width={W} height={22} fill={fill} />
            <g className="spit-roll" style={{ animationDelay: `${-i * 0.11}s` }}>
              {[0, 1, 2, 3, 4, 5, 6].map((k) => (
                <line key={k} x1={x - 1} y1={11 + k * 6} x2={x + W + 1} y2={13 + k * 6} stroke="#1c1a17" strokeOpacity=".55" strokeWidth="1.3" />
              ))}
            </g>
            {/* A fixed highlight on top and shade below keep it round while the marks roll. */}
            <rect x={x} y={13} width={W} height={6} fill="#fff" fillOpacity=".12" />
            <rect x={x} y={29} width={W} height={6} fill="#000" fillOpacity=".22" />
          </g>
        );
      })}
      {/* Embers. */}
      {[30, 48, 66, 84, 100].map((cx, i) => (
        <circle key={cx} className="spit-ember" cx={cx} cy={47} r={2.2} fill={i % 2 ? "#c8693a" : "#d9a35a"}
          style={{ animationDelay: `${i * 0.23}s` }} />
      ))}
    </svg>
  );
}
