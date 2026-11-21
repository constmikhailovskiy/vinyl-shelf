import { useId } from "react";

/**
 * Easter egg for Molly Nilsson ("Hey Moon"): a pale moon cycling its phases on a dark sky. A dark disc slides across
 * the moon, clipped to it: full → waning → new → waxing → full. The dark side stays faintly there, like earthshine.
 * Our own drawing. Still (half lit) under reduced motion.
 */
export function HeyMoon() {
  const id = useId().replace(/:/g, "");
  return (
    <svg className="moon" data-egg="moon" width="54" height="54" viewBox="0 0 54 54" aria-hidden="true">
      <defs>
        <clipPath id={`${id}m`}><circle cx="27" cy="27" r="20" /></clipPath>
      </defs>
      {/* A few stars, twinkling out of step. */}
      {[[6, 9, 0], [47, 12, 0.6], [44, 46, 1.2]].map(([x, y, d]) => (
        <circle key={`${x}`} className="moon-star" cx={x} cy={y} r="0.9" fill="#e9e4d8" style={{ animationDelay: `${d}s` }} />
      ))}
      <g clipPath={`url(#${id}m)`}>
        <circle cx="27" cy="27" r="20" fill="#e9e4d8" />
        {/* Craters, faint. */}
        <circle cx="20" cy="21" r="4" fill="#cfc8b8" opacity=".55" />
        <circle cx="33" cy="33" r="5.5" fill="#cfc8b8" opacity=".45" />
        <circle cx="31" cy="17" r="2.2" fill="#cfc8b8" opacity=".6" />
        <g className="moon-shadow">
          <circle cx="27" cy="27" r="20.5" fill="#1b1a18" opacity=".9" />
        </g>
      </g>
      <circle cx="27" cy="27" r="20" fill="none" stroke="#e9e4d8" strokeOpacity=".18" />
    </svg>
  );
}
