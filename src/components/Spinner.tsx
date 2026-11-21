import type { LoaderEgg } from "../lib/eggs";
import { Mark } from "./Mark";
import { SouvlakiSpit } from "./SouvlakiSpit";
import { HeyMoon } from "./HeyMoon";

/**
 * The loader: the site's scratched record spinning at 33⅓ rpm, with a slight warp wobble.
 * The scratch is what makes the spin visible. Still under reduced motion. Some albums swap in an easter egg (eggs.ts).
 */
export function Spinner({ label, egg }: { label: string; egg?: LoaderEgg | null }) {
  return (
    <div className="spinner" role="status">
      {egg === "souvlaki" ? <SouvlakiSpit /> : egg === "moon" ? <HeyMoon />
        : <span className="spin-disc" aria-hidden="true"><Mark size={44} /></span>}
      <span className="spinner-label">{label}</span>
    </div>
  );
}
