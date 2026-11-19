import type { CSSProperties } from "react";
import { Link } from "react-router-dom";
import { colorFromString } from "../../shared/normalize";
import type { Album, CoverInfo } from "../../shared/types";
import type { Group, SortKey } from "../lib/group";
import { recordPath } from "../lib/paths";

// Remember where the visitor was, so "Back to shelf" returns to the same spot.
export const rememberScroll = () => {
  try { sessionStorage.setItem("vs:scroll", String(window.scrollY)); } catch { /* storage blocked */ }
};

const WIDTH = [24, 36, 45];
export const spineWidth = (discs: number) => WIDTH[Math.min(Math.max(discs, 1), 3) - 1]!;

function Spine({ album, cover }: { album: Album; cover: CoverInfo | undefined }) {
  const tone = cover ?? colorFromString(album.labels[0] ?? album.artist);
  const style = { "--w": `${spineWidth(album.discs)}px`, background: tone.color, color: tone.ink } as CSSProperties;
  return (
    <div className="slot">
      <Link to={recordPath(album)} onClick={rememberScroll} className="spine" style={style} aria-label={`${album.artist} — ${album.title}`}>
        <span className="spine-text">
          <span className="spine-artist">{album.artist}</span>
          <span className="spine-title">{album.title}</span>
        </span>
        {cover?.url && <img className="spine-cover" src={cover.url} alt="" loading="lazy" />}
      </Link>
    </div>
  );
}

export function SpinesView({ groups, sort, covers }: { groups: Group[]; sort: SortKey; covers: Record<string, CoverInfo> }) {
  return (
    <div className="spines" data-testid="spines-view">
      {groups.map((g) => (
        <div key={g.name} style={{ display: "contents" }}>
          {(sort !== "label" || g.items.length >= 3) && (
            <div className="slot" data-testid="group-divider">
              <div className="divider"><span>{g.name}</span></div>
            </div>
          )}
          {g.items.map((a) => <Spine key={a.id} album={a} cover={covers[a.id]} />)}
        </div>
      ))}
    </div>
  );
}
