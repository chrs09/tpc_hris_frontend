import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import SearchInput from "../../components/ui/searchInput/SearchInput";
import { TABLE_HEAD, TABLE_ROW, TABLE_WRAP } from "../../components/ui/table/tableStyles";
import { getFuelConsumption } from "../../api/adminTripManagement/fleet";
import { matchesSearch } from "../../utils/search";
import { DivergingBars, LineChart, ShareBars } from "../../components/fleet/FuelCharts";
import DateInput from "../../components/ui/datePicker/DateInput";

// Categorical series colors (index.css), fixed order.
const seriesColor = (i) => `var(--series-${(i % 6) + 1})`;

// Fleet Management -> Fuel Consumption: average km per liter per vehicle
// type and per vehicle, by week or month. Built from the drivers' fuel
// requests: odometer at each fill-up and the liters on the receipt
// (backend: app/services/fuel_consumption.py). Superadmin and people with
// Fuel Consumption ticked on the Org Chart.

const todayPH = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
const shiftDays = (iso, days) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
};
const defaultRange = (group) => {
  const to = todayPH();
  if (group === "week") return { from: shiftDays(to, -7 * 7), to };
  const d = new Date(`${to}T00:00:00Z`);
  d.setUTCMonth(d.getUTCMonth() - 5, 1);
  return { from: d.toISOString().slice(0, 10), to };
};

const num = (v, digits = 1) =>
  v == null ? "-" : Number(v).toLocaleString("en-US", { maximumFractionDigits: digits, minimumFractionDigits: 0 });
const peso = (v) =>
  v == null ? "-" : `₱${Number(v).toLocaleString("en-US", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const inputCls =
  "h-10 rounded-xl border border-border bg-background px-3 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary/30";

// One period's cell: km/L big, km and liters under it.
function Cell({ c }) {
  if (!c || !c.km_per_liter) {
    return (
      <span className="text-xs text-fg-subtle" title={c?.fills ? `${c.fills} fill-up(s), no measured run` : ""}>
        {c?.fills ? `${c.fills} fill` : "-"}
      </span>
    );
  }
  return (
    <div title={`${num(c.km)} km on ${num(c.liters, 2)} L · ${c.runs} run(s)${c.cost_per_km ? ` · ${peso(c.cost_per_km)}/km` : ""}`}>
      <p className="font-semibold text-fg">{num(c.km_per_liter, 2)}</p>
      <p className="text-[11px] text-fg-subtle">
        {num(c.km, 0)} km · {num(c.liters, 0)} L
      </p>
    </div>
  );
}

function ReportTable({ title, subtitle, periods, rows, rowLabel, extra }) {
  return (
    <section className="space-y-2">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="text-base font-semibold text-fg">{title}</h2>
          {subtitle && <p className="text-xs text-fg-subtle">{subtitle}</p>}
        </div>
        {extra}
      </div>
      <div className={TABLE_WRAP}>
        <table className="w-full min-w-[720px] text-sm">
          <thead className={TABLE_HEAD}>
            <tr>
              <th className="sticky left-0 z-10 bg-surface-hover px-4 py-3 text-left">{rowLabel}</th>
              {periods.map((p) => (
                <th key={p.key} className="whitespace-nowrap px-3 py-3 text-right">
                  {p.label}
                </th>
              ))}
              <th className="whitespace-nowrap px-4 py-3 text-right">Average</th>
              <th className="whitespace-nowrap px-4 py-3 text-right">₱ / km</th>
            </tr>
          </thead>
          <tbody>
            {rows.length === 0 ? (
              <tr>
                <td colSpan={periods.length + 3} className="px-4 py-8 text-center text-fg-subtle">
                  No fill-ups with odometer readings in this range.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.key} className={`${TABLE_ROW} ${r.strong ? "bg-primary/5 font-semibold" : ""}`}>
                  <td className="sticky left-0 z-10 bg-surface px-4 py-3">{r.label}</td>
                  {periods.map((p) => (
                    <td key={p.key} className="px-3 py-3 text-right align-top">
                      <Cell c={r.periods?.[p.key]} />
                    </td>
                  ))}
                  <td className="px-4 py-3 text-right align-top">
                    <Cell c={r.total} />
                  </td>
                  <td className="px-4 py-3 text-right align-top text-fg-muted">{peso(r.total?.cost_per_km)}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
    </section>
  );
}

export default function FuelConsumption() {
  const [group, setGroup] = useState("month");
  const [range, setRange] = useState(() => defaultRange("month"));
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [typeFilter, setTypeFilter] = useState("");
  const [search, setSearch] = useState("");

  useEffect(() => {
    if (!range.from || !range.to || range.from > range.to) return undefined;
    let alive = true;
    // eslint-disable-next-line react-hooks/set-state-in-effect
    setLoading(true);
    getFuelConsumption({ dateFrom: range.from, dateTo: range.to, group })
      .then((res) => alive && setData(res))
      .catch((err) => alive && toast.error(err?.response?.data?.detail || "Couldn't load the report."))
      .finally(() => alive && setLoading(false));
    return () => {
      alive = false;
    };
  }, [group, range]);

  const switchGroup = (g) => {
    setGroup(g);
    setRange(defaultRange(g));
  };

  const periods = data?.periods || [];
  const typeRows = useMemo(() => {
    if (!data) return [];
    return [
      ...data.by_type.map((t) => ({
        key: t.truck_type,
        label: (
          <span>
            {t.truck_type}
            <span className="ml-1.5 text-xs font-normal text-fg-subtle">
              {t.units} unit{t.units === 1 ? "" : "s"}
            </span>
          </span>
        ),
        periods: t.periods,
        total: t.total,
      })),
      ...(data.by_type.length > 1
        ? [{ key: "_fleet", label: "All vehicles", periods: data.fleet.periods, total: data.fleet.total, strong: true }]
        : []),
    ];
  }, [data]);

  const unitRows = useMemo(
    () =>
      (data?.by_unit || [])
        .filter((u) => !typeFilter || u.truck_type === typeFilter)
        .filter((u) => matchesSearch(search, u.plate_number, u.unit_code, u.truck_type))
        .map((u) => ({
          key: u.unit_id,
          label: (
            <span>
              <span className="block font-medium">{u.plate_number || u.unit_code}</span>
              <span className="block text-[11px] text-fg-subtle">
                {[u.unit_code !== u.plate_number ? u.unit_code : null, u.truck_type].filter(Boolean).join(" · ")}
                {u.skipped ? ` · ${u.skipped} reading${u.skipped === 1 ? "" : "s"} skipped` : ""}
              </span>
            </span>
          ),
          periods: u.periods,
          total: u.total,
        })),
    [data, typeFilter, search],
  );

  const fleet = data?.fleet?.total;
  // Latest period with a figure vs the one before it.
  const measured = periods.filter((p) => data?.fleet?.periods?.[p.key]?.km_per_liter);
  const last = measured[measured.length - 1];
  const prev = measured[measured.length - 2];
  const change = (field) => {
    const a = data?.fleet?.periods?.[last?.key]?.[field];
    const b = data?.fleet?.periods?.[prev?.key]?.[field];
    return a != null && b ? ((a - b) / b) * 100 : null;
  };
  const cards = [
    { label: "Average km / liter", value: num(fleet?.km_per_liter, 2), delta: change("km_per_liter"), upIsGood: true },
    { label: "Km measured", value: num(fleet?.km, 0), delta: change("km") },
    { label: "Liters used", value: num(fleet?.liters, 0), delta: change("liters") },
    { label: "Cost per km", value: peso(fleet?.cost_per_km), delta: change("cost_per_km"), upIsGood: false },
  ];

  // Charts. A type keeps its color (its place in the full list).
  const typeColor = Object.fromEntries((data?.by_type || []).map((t, i) => [t.truck_type, seriesColor(i)]));
  const trendSeries = [
    ...(data?.by_type || []).map((t) => ({
      key: t.truck_type,
      label: t.truck_type,
      color: typeColor[t.truck_type],
      values: Object.fromEntries(periods.map((p) => [p.key, t.periods?.[p.key]?.km_per_liter ?? null])),
    })),
    ...((data?.by_type || []).length > 1
      ? [
          {
            key: "_fleet",
            label: "All vehicles",
            color: "var(--fg-muted)",
            dashed: true,
            values: Object.fromEntries(periods.map((p) => [p.key, data.fleet.periods?.[p.key]?.km_per_liter ?? null])),
          },
        ]
      : []),
  ];
  const shareRows = (data?.by_type || [])
    .map((t) => ({
      key: t.truck_type,
      label: t.truck_type,
      value: t.total.fill_liters,
      color: typeColor[t.truck_type],
      detail: `${t.units} unit${t.units === 1 ? "" : "s"}${t.total.fill_amount ? ` · ${peso(t.total.fill_amount)}` : ""}`,
    }))
    .sort((a, b) => b.value - a.value);
  const vsFleet = (data?.by_unit || [])
    .filter((u) => u.total.km_per_liter && fleet?.km_per_liter)
    .map((u) => ({
      key: u.unit_id,
      label: u.plate_number || u.unit_code,
      sub: u.truck_type,
      value: u.total.km_per_liter,
      pct: (u.total.km_per_liter / fleet.km_per_liter - 1) * 100,
    }))
    .sort((a, b) => b.pct - a.pct);

  return (
    <div className="space-y-5">
      <SectionTabs group="Fleet Management" />

      <div>
        <h1 className="text-xl font-semibold text-fg">Fuel Consumption</h1>
        <p className="mt-1 max-w-3xl text-sm text-fg-subtle">
          Average km per liter by vehicle type and by vehicle, from the drivers&apos; fuel requests: the odometer
          at each fill-up and the liters on the receipt.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="flex gap-1 rounded-xl border border-border bg-surface p-1">
          {[
            { key: "week", label: "Per week" },
            { key: "month", label: "Per month" },
          ].map((g) => (
            <button
              key={g.key}
              type="button"
              onClick={() => switchGroup(g.key)}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold transition ${
                group === g.key ? "bg-primary text-primary-foreground" : "text-fg-muted hover:bg-surface-hover"
              }`}
            >
              {g.label}
            </button>
          ))}
        </div>
        <label className="text-xs text-fg-subtle">
          From
          <DateInput
            value={range.from}
            max={range.to}
            onChange={(value) => setRange((r) => ({ ...r, from: value }))}
            className={`${inputCls} mt-1 block`}
          />
        </label>
        <label className="text-xs text-fg-subtle">
          To
          <DateInput
            value={range.to}
            min={range.from}
            max={todayPH()}
            onChange={(value) => setRange((r) => ({ ...r, to: value }))}
            className={`${inputCls} mt-1 block`}
          />
        </label>
        {loading && <span className="pb-2 text-xs text-fg-subtle">Loading...</span>}
      </div>

      <div className="grid grid-cols-2 gap-4 lg:grid-cols-4">
        {cards.map((c) => (
          <div key={c.label} className="rounded-xl border border-border bg-surface px-4 py-4 shadow-sm sm:px-5">
            <p className="text-xl font-bold text-fg sm:text-2xl">{data ? c.value : "-"}</p>
            <p className="mt-1 text-xs text-fg-muted sm:text-sm">{c.label}</p>
            {data && c.delta != null && (
              <p
                className={`mt-1 text-[11px] font-semibold ${
                  c.upIsGood == null
                    ? "text-fg-muted"
                    : (c.delta >= 0) === c.upIsGood
                      ? "text-success"
                      : "text-danger"
                }`}
                title={`${last?.label} vs ${prev?.label}`}
              >
                {c.delta >= 0 ? "▲ +" : "▼ "}
                {num(c.delta, 1)}% <span className="font-normal text-fg-subtle">vs {prev?.label}</span>
              </p>
            )}
          </div>
        ))}
      </div>

      {data && (data.by_type.length > 0 ? (
        <div className="grid gap-4 xl:grid-cols-5">
          <section className="rounded-2xl border border-border bg-surface p-4 xl:col-span-3">
            <h2 className="text-base font-semibold text-fg">Average km / liter {group === "week" ? "per week" : "per month"}</h2>
            <p className="mb-3 text-xs text-fg-subtle">By vehicle type. Higher is better. Hover for the figures.</p>
            <LineChart periods={periods} series={trendSeries} />
          </section>
          <section className="rounded-2xl border border-border bg-surface p-4 xl:col-span-2">
            <h2 className="text-base font-semibold text-fg">Share of fuel by vehicle type</h2>
            <p className="mb-3 text-xs text-fg-subtle">Liters fueled in this range, % of the total.</p>
            <ShareBars rows={shareRows} valueLabel="L" />
          </section>
          {vsFleet.length > 0 && (
            <section className="rounded-2xl border border-border bg-surface p-4 xl:col-span-5">
              <h2 className="text-base font-semibold text-fg">Vehicles vs fleet average</h2>
              <p className="mb-3 text-xs text-fg-subtle">
                Each vehicle&apos;s km / liter in this range, % above or below the fleet average of{" "}
                {num(fleet?.km_per_liter, 2)} km/L.
              </p>
              <div className={vsFleet.length > 14 ? "max-h-[420px] overflow-y-auto pr-1" : ""}>
                <DivergingBars rows={vsFleet} betterLabel="More km per liter" worseLabel="Fewer km per liter" />
              </div>
            </section>
          )}
        </div>
      ) : null)}

      {data && (
        <>
          <ReportTable
            title="By vehicle type"
            subtitle="Total km ÷ total liters of the type's units, so a unit that ran more counts more."
            periods={periods}
            rows={typeRows}
            rowLabel="Vehicle type"
          />

          <ReportTable
            title="By vehicle"
            periods={periods}
            rows={unitRows}
            rowLabel="Vehicle"
            extra={
              <div className="flex flex-wrap items-center gap-2">
                <select
                  value={typeFilter}
                  onChange={(e) => setTypeFilter(e.target.value)}
                  className={inputCls}
                  aria-label="Vehicle type"
                >
                  <option value="">All types</option>
                  {data.by_type.map((t) => (
                    <option key={t.truck_type} value={t.truck_type}>
                      {t.truck_type}
                    </option>
                  ))}
                </select>
                <SearchInput value={search} onChange={setSearch} placeholder="Search plate or unit" />
              </div>
            }
          />

          <div className="rounded-xl border border-border bg-surface p-4 text-xs text-fg-subtle">
            <p className="font-semibold text-fg-muted">How it&apos;s measured</p>
            <ul className="mt-1 list-disc space-y-0.5 pl-4">
              <li>
                From one fill-up to the next, the unit ran (odometer now − odometer before) km on the liters put in at
                the earlier fill-up. That run counts in the {group === "week" ? "week (Mon–Sun)" : "month"} of the later
                fill-up.
              </li>
              <li>Liters come from the receipt the driver typed in, else the liters on the fuel code.</li>
              <li>
                A reading is skipped when the odometer isn&apos;t higher than the one before, or jumps more than{" "}
                {num(data.max_km_per_run, 0)} km. {data.skipped ? `${data.skipped} skipped in this range.` : ""}
              </li>
              <li>Hover a figure for the km, liters, number of runs and ₱ per km behind it.</li>
            </ul>
          </div>
        </>
      )}
    </div>
  );
}
