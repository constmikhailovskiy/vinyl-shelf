import { Link } from "react-router-dom";
import { relativeDay } from "../lib/dates";
import { count as plural } from "../lib/plural";

interface Props {
  name: string;
  count: number;
  updatedAt: string;
  liked: boolean;
  gone: boolean;
  myShelfHref: string;
  onToggleLiked(): void;
  /** Shelf · Wishlist tabs: shown only when the shared wishlist isn't empty. */
  wishCount?: number;
  tab?: "shelf" | "wishlist";
  onTab?(t: "shelf" | "wishlist"): void;
}

/** The strip on top of someone else's shelf: whose it is, Save to Liked, and the way back to your own. */
export function SharedBar({ name, count, updatedAt, liked, gone, myShelfHref, onToggleLiked, wishCount = 0, tab = "shelf", onTab }: Props) {
  return (
    <div className="shared-bar" data-testid="shared-bar">
      <div className="shared-who">
        <span className="shared-name">{name}</span>
        <span className="mono muted">{`${plural(count, "record")} · updated ${relativeDay(updatedAt)}`}</span>
        {gone && <span className="shared-gone mono">no longer shared</span>}
      </div>
      {wishCount > 0 && onTab && (
        <div className="segmented shared-tabs" role="group" aria-label="Show">
          <button type="button" aria-pressed={tab === "shelf"} onClick={() => onTab("shelf")}>{`Shelf (${count})`}</button>
          <button type="button" aria-pressed={tab === "wishlist"} onClick={() => onTab("wishlist")}>{`Wishlist (${wishCount})`}</button>
        </div>
      )}
      <div className="shared-actions">
        <button type="button" className={liked ? "pill-btn on" : "pill-btn"} aria-pressed={liked} onClick={onToggleLiked}>
          {liked ? "Saved ✓" : "Save to Liked Shelves"}
        </button>
        <Link to={myShelfHref} className="shared-back">← My shelf</Link>
      </div>
    </div>
  );
}
