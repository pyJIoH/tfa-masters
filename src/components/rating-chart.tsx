type Point = { label: string; value: number };

/**
 * Простой график: как менялся рейтинг от турнира к турниру.
 * SVG масштабируется целиком вместе с подписями, поэтому для телефона рисуем отдельный, более узкий
 * вариант: иначе на узком экране подписи сжимаются до 5 пикселей и не читаются.
 */
export function RatingChart({ points }: { points: Point[] }) {
  return (
    <figure>
      <div className="sm:hidden">
        <ChartSvg points={points} width={340} />
      </div>
      <div className="hidden sm:block">
        <ChartSvg points={points} width={640} />
      </div>
      <figcaption className="sr-only">
        {points.map((p) => `${p.label}: ${p.value}`).join("; ")}
      </figcaption>
    </figure>
  );
}

/** Подпись под осью не длиннее половины ширины, чтобы названия первого и последнего турнира не наезжали друг на друга. */
function fit(label: string, maxChars: number): string {
  return label.length > maxChars ? `${label.slice(0, maxChars - 1).trimEnd()}…` : label;
}

function ChartSvg({ points, width }: { points: Point[]; width: number }) {
  const height = 180;
  const pad = { top: 26, right: 28, bottom: 30, left: 28 };
  const values = points.map((p) => p.value);
  const min = Math.min(...values);
  const max = Math.max(...values);
  // Линия занимает полосу между plotTop и plotBottom: сверху и снизу остаётся место для подписей значений.
  const plotTop = pad.top + 8;
  const plotBottom = height - pad.bottom - 26;
  // Совсем маленькие изменения не растягиваем на всю высоту.
  const range = Math.max(max - min, 6);
  const lo = (max + min) / 2 - range / 2;

  const x = (i: number) =>
    pad.left + (points.length === 1 ? 0 : (i / (points.length - 1)) * (width - pad.left - pad.right));
  const y = (v: number) => plotBottom - ((v - lo) / range) * (plotBottom - plotTop);
  const line = points.map((p, i) => `${i === 0 ? "M" : "L"}${x(i).toFixed(1)} ${y(p.value).toFixed(1)}`).join(" ");
  const area = `${line} L${x(points.length - 1).toFixed(1)} ${height - pad.bottom} L${x(0).toFixed(1)} ${height - pad.bottom} Z`;
  // Подписи под осью: примерно 6,5 пикселя на букву при размере 11.
  const maxChars = Math.floor((width - pad.left - pad.right) / 2 / 6.5);
  // Подписи значений — у первой, последней и экстремальных точек, чтобы не слипались.
  const labelled = new Set([0, points.length - 1, values.indexOf(max), values.indexOf(min)]);
  // Подпись ставим с той стороны, куда линия не уходит: во «впадине» — под точкой, иначе — над ней.
  const labelBelow = (i: number) => {
    const neighbours = [values[i - 1], values[i + 1]].filter((v) => v !== undefined);
    return neighbours.every((v) => v >= values[i]) && neighbours.some((v) => v > values[i]);
  };

  return (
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
              y={labelBelow(i) ? y(p.value) + 20 : y(p.value) - 11}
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
        {fit(points[0].label, maxChars)}
      </text>
      <text x={width - pad.right} y={height - 9} fontSize="11" fill="var(--muted)" textAnchor="end">
        {fit(points[points.length - 1].label, maxChars)}
      </text>
    </svg>
  );
}
