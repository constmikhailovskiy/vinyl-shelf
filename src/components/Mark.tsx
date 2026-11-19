/** The scratched-LP mark. Used in the header, the landing headline and the favicon only. */
export function Mark({ size, fine = false }: { size: number | string; fine?: boolean }) {
  // Large sizes get thinner lines and more grooves; small sizes stay bold to stay readable.
  const grooves = fine ? [42, 36, 30, 24] : [39, 29];
  return (
    <svg width={size} height={size} viewBox="0 0 100 100" aria-hidden="true" style={{ flex: "none" }}>
      <circle className="mark-disc" cx="50" cy="50" r="49" />
      {grooves.map((r) => (
        <circle key={r} className="mark-groove" cx="50" cy="50" r={r} strokeWidth={fine ? 0.8 : 1.5} />
      ))}
      <circle className="mark-label" cx="50" cy="50" r="15" />
      <circle className="mark-hole" cx="50" cy="50" r={fine ? 2.2 : 2.8} />
      <path className="mark-scratch" d="M10 39 C 28 45, 44 46, 58 43 S 80 38, 91 43" strokeWidth={fine ? 2.6 : 4.5} />
      <path className="mark-scratch" d="M64 60 L 79 56" strokeWidth={fine ? 1.6 : 3} />
    </svg>
  );
}
