import { colorFromString } from "../../shared/normalize";
import type { Album, CoverInfo } from "../../shared/types";
import { vinylColor } from "../lib/vinylColor";
import { shownYear } from "../lib/meta";

const GROOVES = [46, 42, 38, 33, 28, 23];

/** The phone record header: the sleeve, with the vinyl sliding out of it. The label takes the cover's colour. */
export function Sleeve({ album, cover }: { album: Album; cover: CoverInfo | undefined }) {
  const tone = cover?.color ? cover : colorFromString(album.labels[0] ?? album.artist);
  const bottom = [album.labels[0], shownYear(album)].filter(Boolean).join(" · ");
  // Coloured pressings from the Discogs format ("LP, Album, Ltd, Whi"); classic black otherwise.
  const pressing = vinylColor(album.format);
  const disc = pressing?.fill ?? "#0e0d0c";
  return (
    <div className="sleeve-wrap" data-testid="sleeve">
      <svg className="vinyl" viewBox="0 0 100 100" {...(pressing ? { role: "img", "aria-label": `${pressing.name} vinyl` } : { "aria-hidden": true })}>
        {/* The record turns on hover; the group spins so the slide-out animation on the svg is untouched. */}
        <g className="vinyl-spin">
          <circle className="vinyl-disc" cx="50" cy="50" r="49.5" fill={disc} fillOpacity={pressing?.clear ? 0.72 : 1} />
          {GROOVES.map((r, i) => (
            <circle key={r} cx="50" cy="50" r={r} fill="none" stroke={pressing ? pressing.groove : i % 2 ? "#242220" : "#2a2826"} strokeWidth="0.4" />
          ))}
          <path d="M14 36 C 30 41, 44 42, 56 39" fill="none" stroke={pressing ? pressing.groove : "#3b3936"} strokeWidth="0.5" />
          <circle className="vinyl-label" cx="50" cy="50" r="16" fill={tone.color} />
          <text x="50" y="45" textAnchor="middle" fontSize="3.2" fill={tone.ink} fontFamily="Space Mono, monospace">
            {album.artist.toUpperCase()}
          </text>
          <text x="50" y="58" textAnchor="middle" fontSize="2.6" fill={tone.ink} fontFamily="Space Mono, monospace">{bottom}</text>
          <circle cx="50" cy="50" r="1.4" fill="#1c1b19" />
        </g>
      </svg>
      {cover?.url
        ? <img className="sleeve-img" src={cover.url} alt={`${album.title} by ${album.artist}`} />
        : <div className="sleeve-img placeholder" style={{ background: tone.color, color: tone.ink }}><span>{album.title}</span></div>}
    </div>
  );
}
