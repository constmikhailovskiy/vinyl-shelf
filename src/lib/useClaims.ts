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
export function useClaims(shareId: string): ClaimState {
  const [revealed, setRevealed] = useState(() => readRevealed(shareId));
  const [claimed, setClaimed] = useState<Record<string, string> | null>(null);
  const [mineIds, setMineIds] = useState<Set<string>>(new Set());
  const [takenHere, setTakenHere] = useState<Set<string>>(new Set());
  const [notes, setNotes] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);

  // Our own claims, from this browser: shown even before revealing (it's our own information).
  const loadLocal = useCallback(async () => {
    const local = (await loadMyClaims(shareId)).filter((c) => Date.now() - new Date(c.at).getTime() < MAX_AGE_MS);
    setMineIds(new Set(local.map((c) => c.albumId)));
    return local;
  }, [shareId]);

  // The server's view: who has claimed what. Our entries it no longer lists with our key's fingerprint are dropped.
  const loadServer = useCallback(async () => {
    try {
      const map = await fetchClaims(shareId);
      setClaimed(map);
      setError(null);
      const ours = new Set<string>();
      for (const entry of await loadMyClaims(shareId) as MyClaim[]) {
        if (await mine(entry, map)) ours.add(entry.albumId);
        else await dropMyClaim(shareId, entry.albumId);
      }
      setMineIds(ours);
    } catch {
      setError("Couldn't load what's taken right now");
    }
  }, [shareId]);

  useEffect(() => {
    void loadLocal().then(() => { if (revealed) void loadServer(); });
  }, [loadLocal, loadServer, revealed]);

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
