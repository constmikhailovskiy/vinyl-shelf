/** Dimmed, slowly drifting film-tone haze behind the landing. Pure CSS; still under reduced motion. */
export function Haze() {
  return (
    <div className="haze-layer" aria-hidden="true">
      <div className="haze h1" />
      <div className="haze h2" />
      <div className="haze h3" />
      <div className="haze h4" />
      <div className="haze-sweep" />
      <svg className="haze-grain">
        <filter id="vs-grain">
          <feTurbulence type="fractalNoise" baseFrequency="0.85" numOctaves={2} stitchTiles="stitch" />
          <feColorMatrix type="saturate" values="0" />
        </filter>
        <rect width="100%" height="100%" filter="url(#vs-grain)" />
      </svg>
      <div className="haze-veil" />
    </div>
  );
}
