import { useEffect, useRef, useState } from "react";
import { forgetLaunchKey, takeLaunchKey, type JoinPreview } from "../lib/sync/link";
import type { SyncState } from "../lib/sync/state";
import { useSync } from "../lib/sync/useSync";
import { Footer, Header } from "./Header";
import { QrCode } from "./QrCode";
import { count } from "../lib/plural";

export interface DevicesLinker {
  startLink(origin: string): Promise<{ code: string; expiresAt: string; url: string }>;
  previewJoin(from: { code: string } | { key: string }): Promise<JoinPreview | "bad-code">;
  confirmJoin(p: JoinPreview): Promise<void>;
  unlink(): Promise<void>;
  stopEverywhere(): Promise<void>;
}
/** `initialKey`: a QR's key, for tests; left out, the page reads it from the address itself. */
export interface DevicesDeps { linker: DevicesLinker; loadLink(): Promise<SyncState | null>; initialKey?: string | null }

/** The app's own linker and link, loaded on first use (tests pass their own). */
function useDeps(given?: DevicesDeps): DevicesDeps | null {
  const [deps, setDeps] = useState<DevicesDeps | null>(given ?? null);
  useEffect(() => {
    if (given) return;
    void (async () => {
      const [{ deviceLinker }, { loadSync }] = await Promise.all([import("../lib/sync/link"), import("../lib/sync/state")]);
      setDeps({ linker: await deviceLinker(), loadLink: loadSync });
    })();
  }, [given]);
  return deps;
}

/** What the link is doing: the last sync, or why it isn't syncing. */
function linkState(status: string, link: SyncState): string {
  if (status === "rejected" || link.lastError === "rejected" || link.lastError === "format") {
    return "sync stopped: the synced copy refused this device's records. Unlink and link again to start afresh.";
  }
  if (status === "offline" || status === "error" || link.lastError) return "sync paused: couldn't reach the server. Retrying.";
  return syncedAgo(link.lastSyncAt);
}

const pretty = (code: string) => `${code.slice(0, 4)}-${code.slice(4)}`;
function syncedAgo(at: string | null): string {
  if (!at) return "not synced yet";
  const s = (Date.now() - new Date(at).getTime()) / 1000;
  if (s < 60) return "synced just now";
  if (s < 3600) return `synced ${Math.round(s / 60)} min ago`;
  return `synced ${new Date(at).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}`;
}

/**
 * /devices (and /link from a scanned QR): link this device to another with a code or a QR, so both keep one shelf
 * and wishlist; unlink, or stop syncing everywhere.
 */
export function DevicesPage({ deps: given }: { deps?: DevicesDeps }) {
  // A scanned QR's key: taken (and wiped from the address bar) on the very first render, before anything loads.
  const [initialKey] = useState(() => (given?.initialKey !== undefined ? given.initialKey : takeLaunchKey()));
  const deps = useDeps(given);
  const { status } = useSync();
  const [link, setLink] = useState<SyncState | null | undefined>(undefined);
  const [offer, setOffer] = useState<{ code: string; url: string } | null>(null);
  const [code, setCode] = useState("");
  const [ask, setAsk] = useState<JoinPreview | null>(null);
  const [stopping, setStopping] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const reload = async () => { if (deps) setLink(await deps.loadLink()); };
  // Again whenever sync reports something: a link stopped elsewhere, a new error, a fresh "synced" time.
  useEffect(() => { void reload(); }, [deps, status]); // eslint-disable-line react-hooks/exhaustive-deps

  async function act(fn: () => Promise<void>) {
    if (busy) return;
    setBusy(true);
    setMessage(null);
    try { await fn(); } catch { setMessage("Couldn't reach the server. Try again in a moment."); } finally { setBusy(false); }
  }

  async function join(from: { code: string } | { key: string }) {
    if (!deps) return;
    const p = await deps.linker.previewJoin(from);
    if (p === "bad-code") { setMessage("That code didn't work. Codes last 10 minutes."); return; }
    if (p.empty) { await deps.linker.confirmJoin(p); await reload(); return; } // nothing here to combine
    setAsk(p);
  }

  // Opened from a scanned QR: ask straight away (once, even when React runs effects twice).
  const started = useRef(false);
  useEffect(() => {
    if (!deps || !initialKey || started.current) return;
    started.current = true;
    forgetLaunchKey();
    void act(() => join({ key: initialKey }));
  }, [deps]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="page">
      <Header />
      <main className="devices">
        <div className="toolbar"><div className="toolbar-title"><h1>Devices</h1></div></div>
        <div className="devices-body">
          {status === "stopped" && !link && <p className="quiet" role="status">This link was stopped on another device.</p>}
          {message && <p className="row-error" role="alert">{message}</p>}

          {ask ? (
            <section className="devices-ask">
              <p>{`This device has ${count(ask.here, "record")}, your other device has ${ask.there}. Linking combines them: both will have ${ask.combined}.`}</p>
              <div className="record-actions">
                <button type="button" className="pill-btn on" disabled={busy}
                  onClick={() => void act(async () => { await deps!.linker.confirmJoin(ask); setAsk(null); await reload(); })}>Link and combine</button>
                <button type="button" className="ghost" disabled={busy} onClick={() => setAsk(null)}>Cancel</button>
              </div>
            </section>
          ) : link ? (
            <section>
              <p className="devices-state" role="status">{`Linked · ${linkState(status, link)}`}</p>
              {offer ? <Offer {...offer} /> : (
                <button type="button" className="pill-btn" disabled={busy}
                  onClick={() => void act(async () => { setOffer(await deps!.linker.startLink(window.location.origin)); })}>Link another device</button>
              )}
              <div className="record-actions devices-leave">
                <button type="button" className="ghost" disabled={busy}
                  onClick={() => void act(async () => { await deps!.linker.unlink(); setOffer(null); await reload(); })}>Unlink this device</button>
                {stopping ? (
                  <>
                    <span className="muted">This deletes the synced copy. Other devices unlink on their next sync and keep their records.</span>
                    <button type="button" className="ghost danger" disabled={busy}
                      onClick={() => void act(async () => { await deps!.linker.stopEverywhere(); setStopping(false); setOffer(null); await reload(); })}>
                      Yes, stop syncing everywhere
                    </button>
                    <button type="button" className="ghost" onClick={() => setStopping(false)}>Keep syncing</button>
                  </>
                ) : (
                  <button type="button" className="ghost" onClick={() => setStopping(true)}>Stop syncing everywhere</button>
                )}
              </div>
            </section>
          ) : link === null ? (
            <section className="devices-start">
              <p className="muted">Keep one shelf and wishlist on your phone and your computer. No account: a code links them.</p>
              {offer ? <Offer {...offer} /> : (
                <button type="button" className="pill-btn on" disabled={busy}
                  onClick={() => void act(async () => { setOffer(await deps!.linker.startLink(window.location.origin)); await reload(); })}>Link a device</button>
              )}
              <form className="devices-code" onSubmit={(e) => { e.preventDefault(); void act(() => join({ code })); }}>
                <label htmlFor="link-code">Or enter the code from your other device</label>
                <div className="devices-code-row">
                  <input id="link-code" type="text" aria-label="Code from your other device" placeholder="XXXX-XXXX" autoComplete="off"
                    autoCapitalize="characters" value={code} onChange={(e) => setCode(e.target.value)} />
                  <button type="submit" className="ghost" disabled={busy || code.trim().length < 6}>Link</button>
                </div>
              </form>
            </section>
          ) : null}
        </div>
      </main>
      <Footer />
    </div>
  );
}

/** The code to type and the QR to scan, on the device that starts a link. */
function Offer({ code, url }: { code: string; url: string }) {
  return (
    <div className="devices-offer">
      <QrCode text={url} label="QR code to link a device" />
      <div>
        <p className="muted">On your other device, scan this, or open Devices and type:</p>
        <p className="devices-code-big mono">{pretty(code)}</p>
        <p className="muted">Expires in 10 min. Works once.</p>
      </div>
    </div>
  );
}
