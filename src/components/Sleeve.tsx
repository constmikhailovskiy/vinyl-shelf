import { colorFromString } from "../../shared/normalize";
import type { Album, CoverInfo } from "../../shared/types";

const GROOVES = [46, 42, 38, 33, 28, 23];

/** The phone record header: the sleeve, with the vinyl sliding out of it. The label takes the cover's colour. */
export function Sleeve({ album, cover }: { album: Album; cover: CoverInfo | undefined }) {
  const tone = cover?.color ? cover : colorFromString(album.labels[0] ?? album.artist);
  const bottom = [album.labels[0], album.year].filter(Boolean).join(" · ");
  return (
    <div className="sleeve-wrap" data-testid="sleeve">
      <svg className="vinyl" viewBox="0 0 100 100" aria-hidden="true">
        <circle cx="50" cy="50" r="49.5" fill="#0e0d0c" />
        {GROOVES.map((r, i) => (
          <circle key={r} cx="50" cy="50" r={r} fill="none" stroke={i % 2 ? "#242220" : "#2a2826"} strokeWidth="0.4" />
        ))}
        <path d="M14 36 C 30 41, 44 42, 56 39" fill="none" stroke="#3b3936" strokeWidth="0.5" />
        <circle className="vinyl-label" cx="50" cy="50" r="16" fill={tone.color} />
        <text x="50" y="45" textAnchor="middle" fontSize="3.2" fill={tone.ink} fontFamily="Space Mono, monospace">
          {album.artist.toUpperCase()}
        </text>
        <text x="50" y="58" textAnchor="middle" fontSize="2.6" fill={tone.ink} fontFamily="Space Mono, monospace">{bottom}</text>
        <circle cx="50" cy="50" r="1.4" fill="#1c1b19" />
      </svg>
      {cover?.url
        ? <img className="sleeve-img" src={cover.url} alt={`${album.title} by ${album.artist}`} />
        : <div className="sleeve-img placeholder" style={{ background: tone.color, color: tone.ink }}><span>{album.title}</span></div>}
    </div>
  );
}
