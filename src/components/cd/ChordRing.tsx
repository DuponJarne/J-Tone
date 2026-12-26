/** De 12 noten in een cirkel: hoe harder een noot klinkt, hoe verder de staaf uitslaat. */
export function ChordRing({
  notes,
  energy,
  active,
  name,
}: {
  notes: readonly string[];
  energy: number[];
  active: string[];
  name: string | null;
}) {
  const at = (deg: number, r: number) => {
    const a = ((deg - 90) * Math.PI) / 180;
    return [200 + Math.cos(a) * r, 200 + Math.sin(a) * r];
  };
  const wedge = (i: number, r0: number, r1: number) => {
    const a = i * 30 - 13;
    const b = i * 30 + 13;
    const [x0, y0] = at(a, r0);
    const [x1, y1] = at(a, r1);
    const [x2, y2] = at(b, r1);
    const [x3, y3] = at(b, r0);
    return `M${x0} ${y0}L${x1} ${y1}A${r1} ${r1} 0 0 1 ${x2} ${y2}L${x3} ${y3}A${r0} ${r0} 0 0 0 ${x0} ${y0}Z`;
  };

  return (
    <svg
      viewBox="0 0 400 400"
      className="mx-auto my-6 w-full max-w-[23rem]"
      role="img"
      aria-label={name ? `Detected chord ${name}` : "No chord detected yet"}
    >
      {notes.map((note, i) => {
        const on = active.includes(note);
        const e = Math.max(0.04, Math.min(1, energy[i] || 0));
        const [x, y] = at(i * 30, 184);
        return (
          <g key={note}>
            <path d={wedge(i, 98, 166)} fill="var(--ink)" opacity={0.09} />
            <path
              d={wedge(i, 98, 98 + 68 * e)}
              fill={on ? "var(--accent)" : "var(--ink)"}
              opacity={on ? 1 : 0.4}
            />
            <text
              x={x}
              y={y}
              textAnchor="middle"
              dominantBaseline="central"
              fontSize={17}
              fontWeight={on ? 800 : 500}
              fill={on ? "var(--ink)" : "var(--ink-muted)"}
            >
              {note}
            </text>
          </g>
        );
      })}
      {name ? (
        <text
          x={200}
          y={203}
          textAnchor="middle"
          dominantBaseline="central"
          fontFamily="var(--font-display)"
          fontWeight={700}
          fontSize={Math.min(84, 270 / name.length)}
          letterSpacing="-0.04em"
          fill="var(--ink)"
        >
          {name}
        </text>
      ) : (
        <text textAnchor="middle" fontSize={17} fontWeight={500} fill="var(--ink-muted)">
          <tspan x={200} y={194}>Strum a chord</tspan>
          <tspan x={200} y={218}>to see it here</tspan>
        </text>
      )}
    </svg>
  );
}
