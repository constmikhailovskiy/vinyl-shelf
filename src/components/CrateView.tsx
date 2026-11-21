import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { colorFromString } from "../../shared/normalize";
import type { CoverInfo } from "../../shared/types";
import { clampIndex, crateOrder, stackSlots, startIndex } from "../lib/crate";
import type { Group } from "../lib/group";
import { OWN_PATHS, type ShelfPaths } from "../lib/paths";
import { rememberScroll } from "./SpinesView";
import { shownYear } from "../lib/meta";
import { count } from "../lib/plural";

/** sessionStorage key for your own shelf: the id of the record in front, so "← Crate" comes back to it. */
export const CRATE_KEY = OWN_PATHS.crateKey;
const SWIPE = 30;

function readRemembered(key: string): string | null {
  try { return sessionStorage.getItem(key); } catch { return null; }
}
function rememberAt(key: string, id: string) {
  try { sessionStorage.setItem(key, id); } catch { /* storage blocked: the crate just starts at the top */ }
}

export function CrateView({ groups, covers, paths = OWN_PATHS }: { groups: Group[]; covers: Record<string, CoverInfo>; paths?: ShelfPaths }) {
  const navigate = useNavigate();
  const order = useMemo(() => crateOrder(groups), [groups]);
  // The position is the record's id, not its index: when search narrows the list the same record stays in front
  // if it is still there, otherwise the crate starts at the first one.
  const [currentId, setCurrentId] = useState<string | null>(() => readRemembered(paths.crateKey));
  const remember = (id: string) => rememberAt(paths.crateKey, id);
  // Pointer events only measure the gesture; a click opens the record. Opening on pointerup would let the
  // browser's follow-up click land on the new record page (where "Remove from shelf" may sit under the finger).
  const start = useRef<{ x: number; y: number; id: number } | null>(null);
  const swiped = useRef(false);

  const n = order.length;
  const index = startIndex(order, currentId);
  const front = order[index];
  if (!front) return null;

  const go = (step: number) => {
    const next = order[clampIndex(index + step, n)];
    if (!next || next.album.id === front.album.id) return;
    setCurrentId(next.album.id);
    remember(next.album.id);
  };
  const open = () => { remember(front.album.id); rememberScroll(paths.scrollKey); navigate(paths.record(front.album)); };

  const onPointerDown = (e: PointerEvent) => {
    swiped.current = false;
    start.current = e.isPrimary && e.button === 0 ? { x: e.clientX, y: e.clientY, id: e.pointerId } : null;
  };
  const onPointerUp = (e: PointerEvent) => {
    const s = start.current;
    if (!s || e.pointerId !== s.id) return;
    start.current = null;
    const dx = e.clientX - s.x;
    const dy = e.clientY - s.y;
    if (Math.hypot(dx, dy) < SWIPE) return; // a tap: the click that follows opens the record
    swiped.current = true; // any real movement is a gesture, never a tap
    if (Math.abs(dy) > Math.abs(dx)) go(dy < 0 ? 1 : -1);
  };
  const onClick = () => {
    if (swiped.current) { swiped.current = false; return; }
    open();
  };
  const onKeyDown = (e: KeyboardEvent) => {
    const action = ({ ArrowUp: 1, ArrowRight: 1, ArrowDown: -1, ArrowLeft: -1 } as Record<string, number>)[e.key];
    if (action) { e.preventDefault(); go(action); }
    else if (e.key === "Enter" || e.key === " ") { e.preventDefault(); open(); }
  };

  const groupSize = groups.find((g) => g.name === front.group)?.items.length ?? 0;
  const { album } = front;

  return (
    <div className="crate" data-testid="crate-view">
      <div className="crate-bar mono">
        <span data-testid="crate-group">{front.group}</span>
        <span className="muted">{`${index + 1} / ${n}`}</span>
      </div>

      <div
        className="crate-stack"
        role="group"
        aria-label="Crate"
        tabIndex={0}
        onPointerDown={onPointerDown}
        onPointerUp={onPointerUp}
        onPointerCancel={() => { start.current = null; }}
        onPointerLeave={() => { start.current = null; }}
        onClick={onClick}
        onKeyDown={onKeyDown}
      >
        {stackSlots(index, n).map((s) => {
          const a = order[s.index]!.album;
          const cover = covers[a.id];
          const tone = cover ?? colorFromString(a.labels[0] ?? a.artist);
          return (
            <div
              key={a.id}
              data-slot={s.offset}
              className="crate-rec"
              // Centred on the box's real middle, so a phone narrower than 390 px keeps the stack centred.
              style={{ left: `calc(50% - ${s.width / 2}px)`, top: s.top, width: s.width, height: s.width, opacity: s.opacity,
                filter: `brightness(${s.dim})`, zIndex: s.z }}
            >
              {cover?.url
                ? <img src={cover.url} alt={s.offset === 0 ? `${a.title} by ${a.artist}` : ""} draggable={false} />
                : <div className="placeholder" style={{ background: tone.color, color: tone.ink }}><span>{a.title}</span></div>}
            </div>
          );
        })}
        <div className="crate-lip mono" aria-hidden="true">
          <span>{front.group}</span><span>{count(groupSize, "record")}</span>
        </div>
      </div>

      <div className="crate-meta">
        <span className="crate-artist">{album.artist}</span>
        <h2>{album.title}</h2>
        <span className="mono muted">{[shownYear(album), album.labels[0], album.catalogNos[0]].filter(Boolean).join(" · ")}</span>
      </div>

      <div className="crate-controls">
        <span className="crate-hint mono muted">Swipe up · tap to open</span>
        <div className="crate-steps">
          <button type="button" className="crate-step" aria-label="Previous record" disabled={index === 0} onClick={() => go(-1)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 5v14M6 13l6 6 6-6" /></svg>
          </button>
          <button type="button" className="crate-step next" aria-label="Next record" disabled={index === n - 1} onClick={() => go(1)}>
            <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" aria-hidden="true"><path d="M12 19V5M6 11l6-6 6 6" /></svg>
          </button>
        </div>
      </div>
      <Link to={paths.record(album)} className="crate-open" onClick={() => { remember(album.id); rememberScroll(paths.scrollKey); }}>Open record →</Link>
    </div>
  );
}
