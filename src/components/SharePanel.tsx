import { useEffect, useState } from "react";
import type { Album } from "../../shared/types";
import { fmtDay } from "../lib/dates";
import { clearMyShare, loadMyShare, saveMyShare, type MyShare } from "../lib/sharedStore";
import { createShare, deleteShare, expiresOn, ShareError, shareUrl, updateShare } from "../lib/shares";
import { loadShelf } from "../lib/store";

function problem(e: unknown): string {
  if (e instanceof ShareError && e.status === 429) return "Too many shares right now. Try again later.";
  if (e instanceof ShareError && (e.status === 400 || e.status === 413 || e.status === 415)) {
    return "The server refused this shelf (too large or malformed).";
  }
  return "Couldn't reach the server. Try again.";
}
const lost = (e: unknown) => e instanceof ShareError && (e.status === 404 || e.status === 403);

/** The owner's controls: create the link, update it, stop sharing. Only this browser holds the owner key. */
export function SharePanel({ albums }: { albums: Album[] }) {
  const [mine, setMine] = useState<MyShare | null | undefined>(undefined);
  const [open, setOpen] = useState(false);
  const [name, setName] = useState("My shelf");
  const [busy, setBusy] = useState(false);
  const [confirmStop, setConfirmStop] = useState(false);
  const [note, setNote] = useState<string | null>(null);

  useEffect(() => { loadMyShare().then((m) => { setMine(m); if (m) setName(m.name); }).catch(() => setMine(null)); }, []);

  async function run(action: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setNote(null);
    try { await action(); } finally { setBusy(false); }
  }

  const create = () => run(async () => {
    try {
      const { id, ownerKey } = await createShare(name.trim(), albums);
      const now = new Date().toISOString();
      const m: MyShare = { id, ownerKey, name: name.trim(), createdAt: now, updatedAt: now };
      await saveMyShare(m);
      setMine(m);
    } catch (e) { setNote(problem(e)); }
  });

  const forget = async (message: string) => { await clearMyShare(); setMine(null); setConfirmStop(false); setNote(message); };

  const update = () => run(async () => {
    if (!mine) return;
    try {
      const { updatedAt } = await updateShare(mine.id, mine.ownerKey, name.trim(), albums);
      const m = { ...mine, name: name.trim(), updatedAt };
      await saveMyShare(m);
      setMine(m);
      setNote("Updated.");
    } catch (e) {
      if (lost(e)) await forget("That link is gone. Create a new one.");
      else setNote(problem(e));
    }
  });

  const stop = () => run(async () => {
    if (!mine) return;
    try { await deleteShare(mine.id, mine.ownerKey); await forget("Sharing stopped."); }
    catch (e) {
      if (lost(e)) await forget("Sharing stopped.");
      else setNote(problem(e));
    }
  });

  if (mine === undefined) return null;
  const blank = !name.trim();

  return (
    <div className="share">
      <button type="button" className={mine ? "share-btn on" : "share-btn"} aria-expanded={open} onClick={() => setOpen((o) => !o)}>
        {mine
          ? <span className="share-dot" aria-hidden="true" />
          : <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" aria-hidden="true"><path d="M7 17L17 7M9 7h8v8" /></svg>}
        {mine ? "Shared" : "Share"}
      </button>
      {open && (
        <div className="share-panel" role="region" aria-label="Share your shelf">
          <label className="share-field">
            <span className="mono muted">Name</span>
            <input type="text" value={name} maxLength={60} onChange={(e) => setName(e.target.value)} />
          </label>
          {mine ? (
            <>
              <div className="share-link">
                <input type="text" readOnly aria-label="Link" value={shareUrl(mine.id)} onFocus={(e) => e.currentTarget.select()} />
                <button type="button" className="ghost" onClick={() => void navigator.clipboard?.writeText(shareUrl(mine.id)).then(() => setNote("Link copied."))}>
                  Copy link
                </button>
              </div>
              <p className="mono muted share-dates">{`Updated ${fmtDay(mine.updatedAt)} · Expires ${fmtDay(expiresOn(mine.updatedAt).toISOString())}`}</p>
              <div className="share-actions">
                <button type="button" className="pill-btn on" disabled={busy || blank} onClick={() => void update()}>Update shared shelf</button>
                {confirmStop ? (
                  <button type="button" className="ghost danger" disabled={busy} onClick={() => void stop()}>Yes, stop sharing</button>
                ) : (
                  <button type="button" className="ghost" onClick={() => setConfirmStop(true)}>Stop sharing</button>
                )}
              </div>
            </>
          ) : (
            <div className="share-actions">
              <button type="button" className="pill-btn on" disabled={busy || blank} onClick={() => void create()}>Create link</button>
            </div>
          )}
          {note && <p className="share-note" role="status">{note}</p>}
        </div>
      )}
    </div>
  );
}

/** On your own link: a reminder that this is yours, and the one control you need there. */
export function OwnerNote({ id }: { id: string }) {
  const [mine, setMine] = useState<MyShare | null>(null);
  // null until your shelf has loaded: Update stays disabled, so it can never upload an empty or unread shelf.
  const [albums, setAlbums] = useState<Album[] | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    loadMyShare().then((m) => setMine(m?.id === id ? m : null)).catch(() => {});
    loadShelf().then(setAlbums).catch(() => setAlbums(null));
  }, [id]);

  async function update() {
    if (!mine || !albums?.length) return;
    setBusy(true);
    try {
      const { updatedAt } = await updateShare(mine.id, mine.ownerKey, mine.name, albums);
      const m = { ...mine, updatedAt };
      await saveMyShare(m);
      setMine(m);
      setNote("Updated. Reload to see it.");
    } catch (e) {
      if (lost(e)) { await clearMyShare(); setMine(null); setNote("That link is gone. Share again from your shelf."); }
      else setNote(problem(e));
    } finally { setBusy(false); }
  }

  if (!mine && !note) return null;
  return (
    <div className="owner-note">
      {mine && <span>This is your shared shelf</span>}
      {mine && (
        <button type="button" className="pill-btn on" disabled={busy || !albums?.length} onClick={() => void update()}>
          Update shared shelf
        </button>
      )}
      {note && <span className="share-note" role="status">{note}</span>}
    </div>
  );
}
