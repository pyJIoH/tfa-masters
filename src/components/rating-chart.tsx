/** Простой график: как менялся рейтинг от турнира к турниру. */
export function RatingChart({ points }: { points: { label: string; value: number }[] }) {
  const width = 640;
  const height = 180;
  const pad = { top: 26, right: 28, bottom: 30, left: 28 };
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = Math.max(max - min, 20);
  const lo = min - span * 0.15;
  const hi = max + span * 0.15;

  const x = (i: number) =>
    pad.left + (points.length === 1 ? 0 : (i / (points.length - 1)) * (width - pad.left - pad.right));
  const y = (v: number) => pad.top + (1 - (v - lo) / (hi - lo)) * (height - pad.top - pad.bottom);
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join(" ");
  const area = `${line} L${x(points.length - 1).toFixed(1)} ${height - pad.bottom} L${x(0).toFixed(1)} ${height - pad.bottom} Z`;
  // Подписи значений — у первой, последней и экстремальных точек, чтобы не слипались.
  const labelled = new Set([0, points.length - 1, values.indexOf(max), values.indexOf(min)]);

  return (
    <figure>
      <svg viewBox={`0 0 ${width} ${height}`} className="w-full" role="img" aria-label="График рейтинга по турнирам">
        <line
          x1={pad.left}
          x2={width - pad.right}
          y1={height - pad.bottom}
          y2={height - pad.bottom}
          stroke="var(--line)"
          strokeWidth="1"
        />
        <path d={area} fill="var(--brand)" opacity="0.08" />
        <path d={line} fill="none" stroke="var(--brand)" strokeWidth="2.5" strokeLinejoin="round" strokeLinecap="round" />
        {points.map((p, i) => (
          <g key={i}>
            <circle cx={x(i)} cy={y(p.value)} r="4.5" fill="var(--surface)" stroke="var(--brand)" strokeWidth="2.5" />
            {labelled.has(i) && (
              <text
                x={x(i)}
                y={y(p.value) - 11}
                textAnchor={i === 0 ? "start" : i === points.length - 1 ? "end" : "middle"}
                fontSize="13"
                fontWeight="700"
                fill="var(--ink)"
                style={{ fontVariantNumeric: "tabular-nums" }}
              >
                {p.value}
              </text>
            )}
            <title>{`${p.label}: ${p.value}`}</title>
          </g>
        ))}
        <text x={pad.left} y={height - 9} fontSize="11" fill="var(--muted)">
          {points[0].label}
        </text>
        <text x={width - pad.right} y={height - 9} fontSize="11" fill="var(--muted)" textAnchor="end">
          {points[points.length - 1].label}
        </text>
      </svg>
      <figcaption className="sr-only">
        {points.map((p) => `${p.label}: ${p.value}`).join("; ")}
      </figcaption>
    </figure>
  );
}
