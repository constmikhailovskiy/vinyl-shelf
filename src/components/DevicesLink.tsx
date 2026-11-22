import { Link } from "react-router-dom";
import { useLinked } from "../lib/sync/useLinked";
import { useSync } from "../lib/sync/useSync";

/**
 * Devices as a page action, beside Import (records in) and Share (records out): linking keeps them in step. A rare,
 * once-per-device setup, so an icon here rather than a place in the main nav. Once linked, a dot says whether it's in
 * sync (accent) or paused (muted).
 */
export function DevicesLink() {
  const link = useLinked();
  const { status } = useSync();
  const paused = status === "offline" || status === "error" || status === "rejected";
  const label = link ? (paused ? "Devices: linked, sync paused" : "Devices: linked, in sync") : "Link a device";
  return (
    <Link to="/devices" className="share-btn devices-link" aria-label={label} title={label}
      {...(link ? { "data-sync": paused ? "paused" : "ok" } : {})}>
      <svg width="16" height="16" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round"
        strokeLinejoin="round" aria-hidden="true">
        <rect x="2" y="5" width="13" height="10" rx="1.5" />
        <path d="M1 18h15" />
        <rect x="17" y="8" width="6" height="12" rx="1.5" />
      </svg>
      {link && <span className="devices-dot" aria-hidden="true" />}
    </Link>
  );
}
