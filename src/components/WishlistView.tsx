import { colorFromString } from "../../shared/normalize";
import type { CoverInfo, SharedAlbum } from "../../shared/types";
import { shownYear } from "../lib/meta";
import type { ReactNode } from "react";
import { Link } from "react-router-dom";
import type { Album } from "../../shared/types";
import { recordPath } from "../lib/paths";

/** What a visitor's claim buttons need (provided by useClaims on a shared wishlist). */
export interface ClaimState {
  revealed: boolean;
  reveal(): void;
  error: string | null;
  status(id: string): "free" | "taken" | "mine";
  note(id: string): string | null;
  claim(id: string): Promise<void>;
  undo(id: string): Promise<void>;
}

type Mode =
  | { kind: "owner"; taken: Set<string>; onTake(id: string): void; onRemove(id: string): void }
  | { kind: "visitor"; claims: ClaimState | null };

/** Wishlist records as cover cards: the owner's page, or the Wishlist tab on a shared shelf. */
export function WishlistView({ items, covers, mode }: { items: SharedAlbum[]; covers: Record<string, CoverInfo>; mode: Mode }) {
  const claims = mode.kind === "visitor" ? mode.claims : null;
  return (
    <>
    {claims && !claims.revealed && (
      <div className="claims-reveal">
        <button type="button" className="link-btn" onClick={claims.reveal}>Planning a present? Show what's taken</button>
      </div>
    )}
    {claims?.error && <p className="quiet">{claims.error}</p>}
    <ul className="grid wish-grid" data-testid="wishlist-view">
      {items.map((a) => {
        const cover = covers[a.id];
        const tone = cover ?? colorFromString(a.labels[0] ?? a.artist);
        return (
          <li key={a.id} className="cell wish-card">
            {/* Your own wishes open their record page; a friend's wishlist keeps plain cards with claim buttons. */}
            <Face open={mode.kind === "owner" ? recordPath(a as Album) : null} label={`Open ${a.title} by ${a.artist}`}>
              {cover?.url ? <img src={cover.url} alt={`${a.title} by ${a.artist}`} loading="lazy" />
                : <div className="placeholder" style={{ background: tone.color, color: tone.ink }}><span>{a.title}</span></div>}
              <div className="cell-meta">
                <div className="cell-text">
                  <span className="cell-artist">{a.artist}</span>
                  <i>{a.title}</i>
                  {shownYear(a) && <span className="muted">{shownYear(a)}</span>}
                </div>
              </div>
            </Face>
            {mode.kind === "owner" && (
              mode.taken.has(a.id) ? <p className="wish-note mono">On your shelf ✓</p> : (
                // One split control at the foot of the card: fits two narrow phone columns on one line.
                <div className="wish-actions">
                  <button type="button" className="wish-take" onClick={() => mode.onTake(a.id)}>Got it</button>
                  <button type="button" className="wish-remove" onClick={() => mode.onRemove(a.id)}>Remove</button>
                </div>
              )
            )}
            {claims && <ClaimControls id={a.id} claims={claims} />}
          </li>
        );
      })}
    </ul>
    </>
  );
}

/** "I'll bring this" / "Someone's bringing this" / "You're bringing this · Undo" for one record. */
function ClaimControls({ id, claims }: { id: string; claims: ClaimState }) {
  const status = claims.status(id);
  const note = claims.note(id);
  return (
    <div className="claim">
      {status === "free" && (
        <button type="button" className="pill-btn" onClick={() => void claims.claim(id)}>I'll bring this</button>
      )}
      {status === "taken" && !note && <span className="mono muted claim-taken">Someone's bringing this</span>}
      {status === "mine" && (
        <span className="claim-mine">
          <span className="mono">You're bringing this</span>
          <button type="button" className="ghost" onClick={() => void claims.undo(id)}>Undo</button>
        </span>
      )}
      {note && <span className="claim-note">{note}</span>}
    </div>
  );
}

/** A card's cover and text: a link to the record's page when `open` is set, else as they are. */
function Face({ open, label, children }: { open: string | null; label: string; children: ReactNode }) {
  return open ? <Link to={open} className="wish-face" aria-label={label}>{children}</Link> : <>{children}</>;
}
