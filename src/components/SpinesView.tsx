import { useState, type CSSProperties, type MouseEvent } from "react";
import { Link } from "react-router-dom";
import { colorFromString } from "../../shared/normalize";
import type { Album, CoverInfo } from "../../shared/types";
import type { Group, SortKey } from "../lib/group";
import { OWN_PATHS, type ShelfPaths } from "../lib/paths";
import { useIsPhone } from "../lib/useIsPhone";
import { count } from "../lib/plural";

// Remember where the visitor was, so "Back to shelf" returns to the same spot.
export const rememberScroll = (key = "vs:scroll") => {
  try { sessionStorage.setItem(key, String(window.scrollY)); } catch { /* storage blocked */ }
};

const WIDTH = [24, 36, 45];
const COVER = 300;
const EDGE = 16;

/**
 * The cover pops out over the neighbouring spines instead of widening the spine: widening reflowed the row, so a
 * spine near the right edge wrapped away from the cursor and back again (jitter). Near the edge it opens leftwards.
 */
export const coverOpensLeft = (spineLeft: number, viewportWidth: number) => spineLeft + COVER > viewportWidth - EDGE;
export const spineWidth = (discs: number) => WIDTH[Math.min(Math.max(discs, 1), 3) - 1]!;

interface SpineProps {
  album: Album;
  cover: CoverInfo | undefined;
  /** Phone only: this spine is pulled out and shows its cover. */
  out?: boolean;
  /** Phone only: a tap on a spine that is not out pulls it out instead of opening the record. */
  onPull?: (id: string) => void;
  paths: ShelfPaths;
}

function Spine({ album, cover, out = false, onPull, paths }: SpineProps) {
  const [open, setOpen] = useState<"left" | "right">("right");
  const measure = (e: { currentTarget: Element }) =>
    setOpen(coverOpensLeft(e.currentTarget.getBoundingClientRect().left, window.innerWidth) ? "left" : "right");
  const tone = cover ?? colorFromString(album.labels[0] ?? album.artist);
  const style = { "--w": `${spineWidth(album.discs)}px`, background: tone.color, color: tone.ink } as CSSProperties;
  const onClick = (e: MouseEvent) => {
    if (onPull && !out) { e.preventDefault(); onPull(album.id); return; }
    rememberScroll(paths.scrollKey);
  };
  return (
    <div className="slot">
      <Link
        to={paths.record(album)}
        onClick={onClick}
        className="spine"
        style={style}
        data-out={out ? "true" : undefined}
        data-open={open}
        onMouseEnter={measure}
        onFocus={measure}
        aria-label={`${album.artist} — ${album.title}`}
      >
        <span className="spine-text">
          <span className="spine-artist">{album.artist}</span>
          <span className="spine-title">{album.title}</span>
        </span>
        {cover?.url && <img className="spine-cover" src={cover.url} alt="" loading="lazy" />}
      </Link>
      {out && <span className="spine-caption mono">Tap again to open</span>}
    </div>
  );
}

export function SpinesView({ groups, sort, covers, paths = OWN_PATHS }: { groups: Group[]; sort: SortKey; covers: Record<string, CoverInfo>; paths?: ShelfPaths }) {
  const isPhone = useIsPhone();
  const [pulled, setPulled] = useState<string | null>(null);

  if (isPhone) {
    // One row per group, swiped sideways like running a finger along a shelf.
    return (
      <div className="spine-rows" data-testid="spines-view">
        {groups.map((g) => (
          <section key={g.name} className="spine-row" data-testid="spine-row">
            <div className="spine-row-head">
              <h2>{g.name}</h2>
              <span className="mono muted">{`${count(g.items.length, "record")} · swipe →`}</span>
            </div>
            <div className="spine-row-track">
              {g.items.map((a) => (
                <Spine key={a.id} album={a} cover={covers[a.id]} out={pulled === a.id} onPull={setPulled} paths={paths} />
              ))}
            </div>
          </section>
        ))}
      </div>
    );
  }

  return (
    <div className="spines" data-testid="spines-view">
      {groups.map((g) => (
        <div key={g.name} style={{ display: "contents" }}>
          {(sort !== "label" || g.items.length >= 3) && (
            <div className="slot" data-testid="group-divider">
              <div className="divider"><span>{g.name}</span></div>
            </div>
          )}
          {g.items.map((a) => <Spine key={a.id} album={a} cover={covers[a.id]} paths={paths} />)}
        </div>
      ))}
    </div>
  );
}
