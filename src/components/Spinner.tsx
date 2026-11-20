import { Mark } from "./Mark";

/**
 * The loader: the site's scratched record spinning at 33⅓ rpm, with a slight warp wobble.
 * The scratch is what makes the spin visible. Still under reduced motion.
 */
export function Spinner({ label }: { label: string }) {
  return (
    <div className="spinner" role="status">
      <span className="spin-disc" aria-hidden="true"><Mark size={44} /></span>
      <span className="spinner-label">{label}</span>
    </div>
  );
}
