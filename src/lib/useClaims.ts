import { useCallback, useEffect, useState } from "react";
import type { ClaimState } from "../components/WishlistView";
import { claim as postClaim, dropMyClaim, fetchClaims, loadMyClaims, mine, unclaim, type MyClaim } from "./claims";
import { ShareError } from "./shares";

const MAX_AGE_MS = 60 * 24 * 60 * 60 * 1000;
const revealKey = (shareId: string) => `vs:claims:${shareId}`;
const readRevealed = (shareId: string) => { try { return sessionStorage.getItem(revealKey(shareId)) === "1"; } catch { return false; } };

/**
 * A visitor's claims on a shared wishlist. Nothing about other people's claims is fetched or shown until the visitor
 * taps "Planning a present? Show what's taken" (remembered for this link for the session). Before that, only this
 * browser's own claims show, from its own storage.
 */
/**
 * A claim this young is kept even when the server's list doesn't show it yet: KV lists catch up within about a
 * minute. Kept short, because past it a missing claim really means the owner got the record (or it expired).
 */
const FRESH_MS = 2 * 60 * 1000;

/** `wishlistIds` is null while the shared shelf is still loading: then nothing local is pruned. */
export function useClaims(shareId: string, wishlistIds: string[] | null, enabled: boolean): ClaimState {
  const [revealed, setRevealed] = useState(() => readRevealed(shareId));
  const [claimed, setClaimed] = useState<Record<string, string> | null>(null);
  const [mineIds, setMineIds] = useState<Set<string>>(new Set());
  const [takenHere, setTakenHere] = useState<Set<string>>(new Set());
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  // Our own claims, from this browser: shown even before revealing (it's our own information). A claim on a record
  // that is no longer on the wishlist, or older than 60 days, is forgotten here, without asking the server.
  // Before the shelf has loaded we don't know what's on the wishlist, so nothing is judged (or a reload would drop
  // every claim and the friend could never undo theirs).
  const ids = wishlistIds === null ? null : wishlistIds.join("|");
  const loadLocal = useCallback(async () => {
    if (ids === null) return;
    const onList = new Set(ids ? ids.split("|") : []);
    const kept: string[] = [];
    for (const c of await loadMyClaims(shareId)) {
      if (onList.has(c.albumId) && Date.now() - new Date(c.at).getTime() < MAX_AGE_MS) kept.push(c.albumId);
      else await dropMyClaim(shareId, c.albumId);
    }
    setMineIds(new Set(kept));
  }, [shareId, ids]);

  // The server's view: who has claimed what. Our entries it no longer lists with our key's fingerprint are dropped.
  const loadServer = useCallback(async () => {
    try {
      const map = await fetchClaims(shareId);
      setClaimed(map);
      setError(null);
      const ours = new Set<string>();
      for (const entry of await loadMyClaims(shareId) as MyClaim[]) {
        if (await mine(entry, map)) ours.add(entry.albumId);
        else if (Date.now() - new Date(entry.at).getTime() < FRESH_MS) ours.add(entry.albumId); // list not caught up yet
        else await dropMyClaim(shareId, entry.albumId);
      }
      setMineIds(ours);
    } catch {
      setError("Couldn't load what's taken right now");
    }
  }, [shareId]);

  // `enabled` is false on the owner's own link: then nothing is ever asked of the server, whatever the session says.
  useEffect(() => {
    if (!enabled || ids === null) return;
    void loadLocal().then(() => { if (revealed) void loadServer(); });
  }, [loadLocal, loadServer, revealed, enabled]);

  const note = (id: string, text: string | null) =>
    setNotes((n) => { const next = { ...n }; if (text) next[id] = text; else delete next[id]; return next; });

  return {
    revealed,
    reveal() {
      try { sessionStorage.setItem(revealKey(shareId), "1"); } catch { /* storage blocked: reveal for this view only */ }
      setRevealed(true);
    },
    error,
    status(id) {
      if (mineIds.has(id)) return "mine";
      if (takenHere.has(id) || (revealed && claimed?.[id])) return "taken";
      return "free";
    },
    note: (id) => notes[id] ?? null,
    async claim(id) {
      note(id, null);
      try {
        await postClaim(shareId, id);
        setMineIds((s) => new Set(s).add(id));
      } catch (e) {
        if (e instanceof ShareError && e.status === 409) {
          setTakenHere((s) => new Set(s).add(id));
          note(id, "Someone's already bringing this — pick another?");
        } else {
          note(id, "Couldn't save that right now. Try again.");
        }
      }
    },
    async undo(id) {
      note(id, null);
      try {
        await unclaim(shareId, id);
        setMineIds((s) => { const n = new Set(s); n.delete(id); return n; });
        if (revealed) void loadServer();
      } catch {
        note(id, "Couldn't undo that right now. Try again.");
      }
    },
  };
}
