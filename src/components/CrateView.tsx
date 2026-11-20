import { useMemo, useRef, useState, type KeyboardEvent, type PointerEvent } from "react";
import { Link, useNavigate } from "react-router-dom";
import { colorFromString } from "../../shared/normalize";
import type { CoverInfo } from "../../shared/types";
import { clampIndex, crateOrder, stackSlots, startIndex } from "../lib/crate";
import type { Group } from "../lib/group";
import { recordPath } from "../lib/paths";

/** sessionStorage key: the id of the record in front, so "← Crate" comes back to it. */
export const CRATE_KEY = "vs:crate";
const SWIPE = 30;

function readRemembered(): string | null {
  try { return sessionStorage.getItem(CRATE_KEY); } catch { return null; }
}
function remember(id: string) {
  try { sessionStorage.setItem(CRATE_KEY, id); } catch { /* storage blocked: the crate just starts at the top */ }
}

export function CrateView({ groups, covers }: { groups: Group[]; covers: Record<string, CoverInfo> }) {
  const navigate = useNavigate();
  const order = useMemo(() => crateOrder(groups), [groups]);
  // The position is the record's id, not its index: when search narrows the list the same record stays in front
  // if it is still there, otherwise the crate starts at the first one.
  const [currentId, setCurrentId] = useState<string | null>(readRemembered);
  const y0 = useRef<number | null>(null);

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
  const open = () => { remember(front.album.id); navigate(recordPath(front.album)); };

  const onPointerUp = (e: PointerEvent) => {
    if (y0.current === null) return;
    const dy = e.clientY - y0.current;
    y0.current = null;
    if (dy < -SWIPE) go(1);
    else if (dy > SWIPE) go(-1);
    else open();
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
        onPointerDown={(e) => { y0.current = e.clientY; }}
        onPointerUp={onPointerUp}
        onPointerCancel={() => { y0.current = null; }}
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
          <span>{front.group}</span><span>{`${groupSize} records`}</span>
        </div>
      </div>

      <div className="crate-meta">
        <span className="crate-artist">{album.artist}</span>
        <h2>{album.title}</h2>
        <span className="mono muted">{[album.year, album.labels[0], album.catalogNos[0]].filter(Boolean).join(" · ")}</span>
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
      <Link to={recordPath(album)} className="crate-open" onClick={() => remember(album.id)}>Open record →</Link>
    </div>
  );
}
