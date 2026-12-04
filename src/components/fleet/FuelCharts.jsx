import { useEffect, useRef, useState } from "react";

// Small SVG charts for Fleet Management -> Fuel Consumption (no chart
// library in the app). Colors are the --series-N / --viz-* tokens in
// index.css (light and dark steps, validated against the app surfaces).



const fmt = (v, d = 2) =>
  v == null ? "-" : Number(v).toLocaleString("en-US", { maximumFractionDigits: d, minimumFractionDigits: 0 });

function useWidth() {
  const ref = useRef(null);
  const [width, setWidth] = useState(0);
  useEffect(() => {
    if (!ref.current) return undefined;
    const ro = new ResizeObserver(([e]) => setWidth(Math.floor(e.contentRect.width)));
    ro.observe(ref.current);
    return () => ro.disconnect();
  }, []);
  return [ref, width];
}

const niceMax = (v) => {
  if (!v || v <= 0) return 1;
  const p = 10 ** Math.floor(Math.log10(v));
  return [1, 2, 2.5, 5, 10].map((m) => m * p).find((m) => m >= v);
};

function Legend({ items }) {
  return (
    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs text-fg-muted">
      {items.map((s) => (
        <span key={s.key} className="inline-flex items-center gap-1.5">
          <span
            className="inline-block h-0.5 w-4 rounded"
            style={{ background: s.color, borderTop: s.dashed ? `2px dashed ${s.color}` : undefined, height: s.dashed ? 0 : undefined }}
          />
          {s.label}
        </span>
      ))}
    </div>
  );
}

// Lines over periods with a crosshair + tooltip. series: [{ key, label,
// color, dashed, values: { periodKey: number|null } }].
export function LineChart({ periods, series, unit = "km/L", height = 240 }) {
  const [ref, width] = useWidth();
  const [hover, setHover] = useState(null);
  const pad = { l: 40, r: 16, t: 12, b: 28 };
  const w = Math.max(width, 280);
  const iw = w - pad.l - pad.r;
  const ih = height - pad.t - pad.b;
  const all = series.flatMap((s) => periods.map((p) => s.values[p.key]).filter((v) => v != null));
  const max = niceMax(Math.max(0, ...all) * 1.1);
  const x = (i) => pad.l + (periods.length <= 1 ? iw / 2 : (i * iw) / (periods.length - 1));
  const y = (v) => pad.t + ih - (v / max) * ih;
  const ticks = [0, 0.25, 0.5, 0.75, 1].map((f) => f * max);
  const labelEvery = Math.ceil(periods.length / Math.max(1, Math.floor(iw / 70)));

  const onMove = (e) => {
    const box = e.currentTarget.getBoundingClientRect();
    const px = e.clientX - box.left;
    if (periods.length <= 1) return setHover(0);
    const i = Math.round(((px - pad.l) / iw) * (periods.length - 1));
    setHover(Math.min(periods.length - 1, Math.max(0, i)));
  };

  const hovered = hover != null ? periods[hover] : null;

  return (
    <div className="space-y-2">
      {series.length > 1 && <Legend items={series} />}
      <div ref={ref} className="relative">
        {width > 0 && (
          <svg
            width={w}
            height={height}
            className="block"
            onMouseMove={onMove}
            onMouseLeave={() => setHover(null)}
            role="img"
            aria-label={`${unit} per period`}
          >
            {ticks.map((t) => (
              <g key={t}>
                <line x1={pad.l} x2={w - pad.r} y1={y(t)} y2={y(t)} stroke="var(--viz-grid)" strokeWidth="1" />
                <text x={pad.l - 6} y={y(t) + 4} textAnchor="end" className="fill-fg-subtle text-[10px] tabular-nums">
                  {fmt(t, 1)}
                </text>
              </g>
            ))}
            {periods.map((p, i) =>
              i % labelEvery === 0 ? (
                <text key={p.key} x={x(i)} y={height - 8} textAnchor="middle" className="fill-fg-subtle text-[10px]">
                  {p.label}
                </text>
              ) : null,
            )}
            {hovered && (
              <line x1={x(hover)} x2={x(hover)} y1={pad.t} y2={pad.t + ih} stroke="var(--viz-axis)" strokeWidth="1" />
            )}
            {series.map((s) => {
              // Break the line where a period has no figure.
              const segs = [];
              let cur = [];
              periods.forEach((p, i) => {
                const v = s.values[p.key];
                if (v == null) {
                  if (cur.length) segs.push(cur);
                  cur = [];
                } else cur.push([x(i), y(v)]);
              });
              if (cur.length) segs.push(cur);
              return (
                <g key={s.key}>
                  {segs.map((pts, j) =>
                    pts.length > 1 ? (
                      <polyline
                        key={j}
                        points={pts.map((pt) => pt.join(",")).join(" ")}
                        fill="none"
                        stroke={s.color}
                        strokeWidth="2"
                        strokeDasharray={s.dashed ? "5 4" : undefined}
                        strokeLinejoin="round"
                        strokeLinecap="round"
                      />
                    ) : (
                      <circle key={j} cx={pts[0][0]} cy={pts[0][1]} r="4" fill={s.color} stroke="var(--surface)" strokeWidth="2" />
                    ),
                  )}
                  {hovered && s.values[hovered.key] != null && (
                    <circle
                      cx={x(hover)}
                      cy={y(s.values[hovered.key])}
                      r="4.5"
                      fill={s.color}
                      stroke="var(--surface)"
                      strokeWidth="2"
                    />
                  )}
                </g>
              );
            })}
          </svg>
        )}
        {hovered && (
          <div
            className="pointer-events-none absolute top-2 z-10 min-w-[150px] rounded-lg border border-border bg-surface px-3 py-2 text-xs shadow-lg"
            style={x(hover) > w / 2 ? { right: w - x(hover) + 10 } : { left: x(hover) + 10 }}
          >
            <p className="mb-1 font-semibold text-fg">{hovered.label}</p>
            {series.map((s) => (
              <p key={s.key} className="flex items-center justify-between gap-3 text-fg-muted">
                <span className="inline-flex items-center gap-1.5">
                  <span className="inline-block h-2 w-2 rounded-full" style={{ background: s.color }} />
                  {s.label}
                </span>
                <span className="font-semibold tabular-nums text-fg">
                  {s.values[hovered.key] == null ? "-" : `${fmt(s.values[hovered.key])} ${unit}`}
                </span>
              </p>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

// Part of a whole: horizontal bars with the share in %. rows: [{ key,
// label, value, color, detail }].
export function ShareBars({ rows, valueLabel }) {
  const total = rows.reduce((a, r) => a + (r.value || 0), 0);
  const max = Math.max(0, ...rows.map((r) => r.value || 0));
  if (!total) return <p className="py-6 text-center text-sm text-fg-subtle">No data.</p>;
  return (
    <div className="space-y-2.5">
      {rows.map((r) => {
        const pct = (r.value / total) * 100;
        return (
          <div key={r.key} title={`${r.label}: ${fmt(r.value, 0)} ${valueLabel} (${fmt(pct, 1)}%)`}>
            <div className="mb-1 flex items-baseline justify-between gap-3 text-xs">
              <span className="truncate text-fg">{r.label}</span>
              <span className="shrink-0 tabular-nums text-fg-muted">
                {fmt(r.value, 0)} {valueLabel} · <b className="text-fg">{fmt(pct, 1)}%</b>
              </span>
            </div>
            <div className="h-2.5 rounded-full bg-surface-hover">
              <div
                className="h-2.5 rounded-full"
                style={{ width: `${Math.max(1.5, (r.value / max) * 100)}%`, background: r.color }}
              />
            </div>
            {r.detail && <p className="mt-0.5 text-[11px] text-fg-subtle">{r.detail}</p>}
          </div>
        );
      })}
    </div>
  );
}

// Above / below a reference in %: bars grow right (better) or left
// (worse) from a center line. rows: [{ key, label, sub, pct, value }].
export function DivergingBars({ rows, betterLabel = "Better", worseLabel = "Worse", unit = "km/L" }) {
  const max = Math.max(5, ...rows.map((r) => Math.abs(r.pct)));
  return (
    <div>
      <div className="mb-2 grid grid-cols-[minmax(110px,30%)_1fr] gap-3 text-[11px] text-fg-subtle">
        <span />
        <div className="flex justify-between">
          <span>◀ {worseLabel}</span>
          <span>{betterLabel} ▶</span>
        </div>
      </div>
      <div className="space-y-1.5">
        {rows.map((r) => {
          const good = r.pct >= 0;
          const width = (Math.abs(r.pct) / max) * 38; // room for the label
          return (
            <div
              key={r.key}
              className="grid grid-cols-[minmax(110px,30%)_1fr] items-center gap-3"
              title={`${r.label}: ${fmt(r.value)} ${unit}, ${good ? "+" : ""}${fmt(r.pct, 1)}% vs fleet average`}
            >
              <div className="min-w-0">
                <p className="truncate text-xs font-medium text-fg">{r.label}</p>
                {r.sub && <p className="truncate text-[10px] text-fg-subtle">{r.sub}</p>}
              </div>
              <div className="relative h-6">
                <div className="absolute inset-y-0 left-1/2 w-px bg-[var(--viz-axis)]" />
                <div
                  className="absolute top-1 h-4 rounded"
                  style={{
                    background: good ? "var(--viz-better)" : "var(--viz-worse)",
                    width: `${Math.max(width, 0.6)}%`,
                    ...(good ? { left: "50%" } : { right: "50%" }),
                  }}
                />
                <span
                  className="absolute top-0.5 text-[11px] font-semibold tabular-nums text-fg"
                  style={good ? { left: `calc(50% + ${width}% + 4px)` } : { right: `calc(50% + ${width}% + 4px)` }}
                >
                  {good ? "▲ +" : "▼ "}
                  {fmt(r.pct, 1)}%
                </span>
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
