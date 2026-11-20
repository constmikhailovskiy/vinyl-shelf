import { colorFromString } from "../../shared/normalize";
import type { CoverInfo, SharedAlbum } from "../../shared/types";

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
  return (
    <ul className="grid wish-grid" data-testid="wishlist-view">
      {items.map((a) => {
        const cover = covers[a.id];
        const tone = cover ?? colorFromString(a.labels[0] ?? a.artist);
        return (
          <li key={a.id} className="cell wish-card">
            {cover?.url ? <img src={cover.url} alt={`${a.title} by ${a.artist}`} loading="lazy" />
              : <div className="placeholder" style={{ background: tone.color, color: tone.ink }}><span>{a.title}</span></div>}
            <div className="cell-meta">
              <div className="cell-text">
                <span className="cell-artist">{a.artist}</span>
                <i>{a.title}</i>
                {a.year && <span className="muted">{a.year}</span>}
              </div>
            </div>
            {mode.kind === "owner" && (
              mode.taken.has(a.id) ? <p className="wish-note mono">On your shelf ✓</p> : (
                <div className="wish-actions">
                  <button type="button" className="pill-btn on" onClick={() => mode.onTake(a.id)}>Got it</button>
                  <button type="button" className="ghost" onClick={() => mode.onRemove(a.id)}>Remove</button>
                </div>
              )
            )}
          </li>
        );
      })}
    </ul>
  );
}
