import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Link } from "react-router-dom";
import api from "../../api/services/api";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import SearchInput from "../../components/ui/searchInput/SearchInput";
import { matchesSearch } from "../../utils/search";
import { exportDeliverySummaryExcel } from "../../utils/trips/deliverySummaryExcel";
import { downloadBlockedReason } from "../../utils/downloadLimit";
import DateRangeFilter from "../../components/ui/datePicker/DateRangeFilter";
import { toISODate } from "../../utils/isoDate";
import DailySummary from "../../components/deliverySummary/DailySummary";
import DailyHubTable from "../../components/deliverySummary/DailyHubTable";

const getErrorMessage = (error) =>
  error.response?.data?.detail || error.message || "Something went wrong.";

// Default range: the 1st of this month to today.
const defaultRange = () => {
  const today = new Date();
  return {
    from: toISODate(new Date(today.getFullYear(), today.getMonth(), 1)),
    to: toISODate(today),
  };
};

const longDate = (iso) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });

const asDate = (iso) => new Date(`${iso}T00:00:00`);
const fmt = (iso, opts) => asDate(iso).toLocaleDateString("en-US", opts);

// A whole calendar month reads "October 2026"; any other range
// "Oct 1 – Oct 27, 2026".
const isWholeMonth = ({ from, to }) => {
  const a = asDate(from);
  const b = asDate(to);
  return (
    a.getDate() === 1 &&
    a.getMonth() === b.getMonth() &&
    a.getFullYear() === b.getFullYear() &&
    new Date(b.getFullYear(), b.getMonth(), b.getDate() + 1).getDate() === 1
  );
};

const rangeLabel = (range) => {
  if (isWholeMonth(range)) return fmt(range.from, { month: "long", year: "numeric" });
  if (range.from === range.to) return fmt(range.from, { month: "short", day: "numeric", year: "numeric" });
  const sameYear = range.from.slice(0, 4) === range.to.slice(0, 4);
  return `${fmt(range.from, { month: "short", day: "numeric", ...(sameYear ? {} : { year: "numeric" }) })} – ${fmt(
    range.to,
    { month: "short", day: "numeric", year: "numeric" },
  )}`;
};

// Table headings: "Month of October 2026", else the range itself.
const rangeTitle = (range) =>
  isWholeMonth(range) ? `Month of ${rangeLabel(range)}` : rangeLabel(range);

// Short form for Excel sheet names: "Oct 2026" / "Oct 1-27" / "Oct 25-Nov 3".
const rangeShort = (range) => {
  if (isWholeMonth(range)) return fmt(range.from, { month: "short", year: "numeric" });
  const a = asDate(range.from);
  const b = asDate(range.to);
  const m = (d) => d.toLocaleDateString("en-US", { month: "short" });
  return a.getMonth() === b.getMonth() && a.getFullYear() === b.getFullYear()
    ? `${m(a)} ${a.getDate()}-${b.getDate()}`
    : `${m(a)} ${a.getDate()}-${m(b)} ${b.getDate()}`;
};

const STATUS_STYLES = {
  Yes: "text-success",
  Absent: "text-danger",
  LEAVE: "text-warning",
};

// Columns of the daily records, same order as the spreadsheet tabs.
const RECORD_COLUMNS = [
  ["Date of Transaction", (r) => longDate(r.date)],
  ["Origin", (r) => r.origin || ""],
  ["Driver", (r) => r.driver || ""],
  ["Stay-In / Pullout", () => ""],
  ["Plate Number", (r) => r.plate || ""],
  ["Type of Truck", (r) => r.truck_type || ""],
  ["Category", (r) => r.categories.join(", ")],
  ["Helper", (r) => r.helpers.join(", ")],
  ["Trip", (r) => r.status],
  ["First Dispatch", (r) => r.first_time || ""],
  ["Last Return", (r) => r.last_time || ""],
  ["Total Trips", (r) => r.trips],
];

// Delivery Summary -- the monthly Coca-Cola delivery report, laid out like
// the "Tytan Prime Coca-Cola Delivery Summary" sheet and built from the
// trips: a Total Trips Summary tab (drivers per truck type, locations,
// daily, and a driver / plate / date lookup) and a records tab per truck
// type. Every driver, location and day is listed, 0s included.
export default function DeliverySummary() {
  const [range, setRange] = useState(defaultRange);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);
  const [tab, setTab] = useState("summary");
  const [search, setSearch] = useState("");
  // Drivers: one row per driver with a column per truck type, or the
  // spreadsheet's per-truck blocks.
  const [driverLayout, setDriverLayout] = useState("by_driver");

  useEffect(() => {
    let cancelled = false;
    api
      .get("/admin/delivery-summary", {
        params: { date_from: range.from, date_to: range.to },
      })
      .then((res) => {
        if (cancelled) return;
        setData(res.data);
        setTab("summary");
      })
      .catch((error) => !cancelled && toast.error(getErrorMessage(error)))
      .finally(() => !cancelled && setLoading(false));
    return () => {
      cancelled = true;
    };
  }, [range]);

  const changeRange = (next) => {
    if (!next.from || !next.to) return;
    if (next.from === range.from && next.to === range.to) return;
    setLoading(true);
    setRange(next);
  };

  // Driver rows grouped per truck type, like the 6W DS / 10W VAN blocks.
  const driverBlocks = useMemo(
    () =>
      (data?.truck_types || [])
        .map((truck) => ({
          truck,
          rows: data.by_driver.filter((r) => r.truck_type === truck),
        }))
        .filter((block) => block.rows.length),
    [data],
  );

  // One row per driver, a column per truck type (+ total).
  const driverMatrix = useMemo(() => {
    if (!data) return { trucks: [], rows: [] };
    const trucks = data.truck_types.filter((t) =>
      data.by_driver.some((r) => r.truck_type === t && r.trips > 0),
    );
    const byId = new Map();
    data.by_driver.forEach((r) => {
      const row = byId.get(r.driver_id) || { driver: r.driver, counts: {}, total: 0 };
      row.counts[r.truck_type] = (row.counts[r.truck_type] || 0) + r.trips;
      row.total += r.trips;
      byId.set(r.driver_id, row);
    });
    const rows = [...byId.values()].sort(
      (a, b) => b.total - a.total || a.driver.localeCompare(b.driver),
    );
    return { trucks, rows };
  }, [data]);

  // Totals check: every view should add up to the same number of trips.
  const totalsCheck = useMemo(() => {
    if (!data) return null;
    const sum = (list) => list.reduce((acc, r) => acc + r.trips, 0);
    const drivers = sum(data.by_driver);
    const locations = sum(data.by_location);
    const daily = sum(data.by_day);
    const records = Object.values(data.records).reduce((acc, rows) => acc + sum(rows), 0);
    return {
      drivers,
      locations,
      daily,
      records,
      ok: [drivers, locations, daily, records].every((n) => n === data.total_trips),
    };
  }, [data]);

  const [exporting, setExporting] = useState(false);
  // Non-superadmins: current and previous month only.
  const exportBlocked = downloadBlockedReason(range.from);
  const exportExcel = async () => {
    if (!data) return;
    if (exportBlocked) {
      toast.error(exportBlocked);
      return;
    }
    try {
      setExporting(true);
      const daily = await api.get("/admin/delivery-summary/daily", {
        params: { day: range.from, day_to: range.to },
      });
      await exportDeliverySummaryExcel({
        dailyTrips: daily.data.trips,
        data,
        monthLabel: rangeLabel(range),
        periodTitle: rangeTitle(range),
        shortLabel: rangeShort(range),
        driverBlocks,
        recordColumns: RECORD_COLUMNS,
        longDate,
      });
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setExporting(false);
    }
  };

  const records = data && tab !== "summary" && tab !== "daily" ? data.records[tab] || [] : [];
  const visibleRecords = records.filter((r) =>
    matchesSearch(search, r.driver, r.origin, r.plate, r.categories, r.helpers, r.status, r.date),
  );

  return (
    <div className="space-y-5">
      <SectionTabs group="Trip Management" />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-fg">Delivery Summary</h1>
          <p className="mt-1 text-sm text-fg-subtle">
            Coca-Cola delivery summary for the dates picked, built from the trips
            (cancelled trips aren&apos;t counted).
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <DateRangeFilter
            from={range.from}
            to={range.to}
            onChange={changeRange}
            maxDays={93}
          />
          <button
            type="button"
            onClick={exportExcel}
            disabled={!data || loading || exporting || Boolean(exportBlocked)}
            title={exportBlocked || undefined}
            className="rounded-lg bg-success px-4 py-2 text-sm font-semibold text-success-foreground disabled:opacity-50"
          >
            {exporting ? "Exporting..." : "Export Excel"}
          </button>
          {exportBlocked && (
            <p className="w-full text-right text-xs text-warning">{exportBlocked}</p>
          )}
        </div>
      </div>

      {data && (
        <div className="flex gap-1 overflow-x-auto border-b border-border">
          {[
            ["summary", "Total Trips Summary"],
            ["daily", "Daily Summary"],
            ...data.truck_types.map((t) => [t, `${t} Records ${rangeLabel(range)}`]),
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => {
                setTab(key);
                setSearch("");
              }}
              className={`whitespace-nowrap border-b-2 px-4 py-2 text-sm font-medium ${
                tab === key
                  ? "border-primary text-primary"
                  : "border-transparent text-fg-subtle hover:text-fg"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      )}

      {data && !loading && tab !== "daily" && (
        <div className="space-y-2">
          {data.no_truck_type?.length > 0 && (
            <div className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-fg">
              <p className="font-semibold text-warning">
                {data.no_truck_type.reduce((acc, v) => acc + v.trips, 0)} trip(s) used vehicles
                with no vehicle type, so they&apos;re under &quot;No vehicle type&quot;.
              </p>
              <p className="mt-1 text-xs text-fg-muted">
                Set the vehicle type on:{" "}
                {data.no_truck_type.map((v) => `${v.vehicle} (${v.trips})`).join(", ")} --{" "}
                <Link
                  to="/dashboard/admin/trip-maintenance?tab=units"
                  className="font-semibold text-primary hover:underline"
                >
                  open Fleet &rarr; Vehicle List
                </Link>
              </p>
            </div>
          )}
          <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
            <p className="text-fg-subtle">
              Trips are counted under the truck used on that trip. A driver who
              switched trucks appears under each truck they drove.
            </p>
            {totalsCheck && (
              <p
                className={`font-semibold ${totalsCheck.ok ? "text-success" : "text-warning"}`}
                title="Every table adds up to the same number of trips"
              >
                {totalsCheck.ok ? "✓" : "⚠"} Drivers {totalsCheck.drivers} · Locations{" "}
                {totalsCheck.locations} · Daily {totalsCheck.daily} · Records{" "}
                {totalsCheck.records}
              </p>
            )}
          </div>
        </div>
      )}

      {tab === "daily" && data ? (
        <DailySummary />
      ) : loading || !data ? (
        <p className="py-10 text-center text-sm text-fg-subtle">Loading...</p>
      ) : tab === "summary" ? (
        // Three columns sharing rows (subgrid): titles, then controls, then
        // the tables -- so the tables start and end at the same height.
        <div className="grid grid-cols-1 gap-x-5 gap-y-3 xl:grid-cols-3 xl:grid-rows-[auto_auto_auto]">
          {/* DRIVERS */}
          <div className="grid gap-3 xl:row-span-3 xl:grid-rows-subgrid">
            <h2 className="text-center text-lg font-bold text-fg">DRIVERS</h2>
            <div className="flex items-end justify-center gap-1 text-xs">
              {[
                ["by_driver", "By driver"],
                ["sheet", "Like the sheet"],
              ].map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setDriverLayout(key)}
                  className={`rounded-full border px-3 py-1 font-medium ${
                    driverLayout === key
                      ? "border-primary bg-primary text-primary-foreground"
                      : "border-border text-fg-muted hover:bg-surface-hover"
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>
            <div>
              {driverLayout === "by_driver" ? (
                <SheetTable
                  bodyClass={TABLE_HEIGHT}
                  head={[
                    "Count",
                    `${rangeTitle(range)} · Driver`,
                    ...driverMatrix.trucks,
                    "Total Trips",
                  ]}
                  rows={driverMatrix.rows.map((r, i) => [
                    i + 1,
                    r.driver,
                    ...driverMatrix.trucks.map((t) => r.counts[t] || "–"),
                    r.total,
                  ])}
                  total={data.total_trips}
                />
              ) : (
                <div className={`${TABLE_HEIGHT} space-y-4 overflow-y-auto`}>
                  {driverBlocks.map((block) => (
                    <SheetTable
                      key={block.truck}
                      bodyClass=""
                      head={["Count", `${rangeTitle(range)} · Driver`, "Type of Truck", "Total Trips"]}
                      rows={block.rows.map((r, i) => [i + 1, r.driver, r.truck_type, r.trips])}
                      total={block.rows.reduce((sum, r) => sum + r.trips, 0)}
                    />
                  ))}
                </div>
              )}
            </div>
          </div>

          {/* LOCATION, with the trip lookup on top */}
          <div className="grid gap-3 xl:row-span-3 xl:grid-rows-subgrid">
            <h2 className="text-center text-lg font-bold text-fg">LOCATION</h2>
            <TripLookup data={data} />
            <div>
              <SheetTable
                bodyClass={TABLE_HEIGHT}
                head={[`${rangeTitle(range)} · Location`, "Type of Truck", "Total Trips"]}
                rows={data.by_location.map((r) => [r.location, r.truck_type, r.trips])}
                total={data.total_trips}
              />
            </div>
          </div>

          {/* DAILY: newest date first */}
          <div className="grid gap-3 xl:row-span-3 xl:grid-rows-subgrid">
            <h2 className="text-center text-lg font-bold text-fg">DAILY</h2>
            <div className="hidden xl:block" />
            <div>
              {data.daily_table ? (
                <DailyHubTable table={data.daily_table} bodyClass={TABLE_HEIGHT} />
              ) : (
                <SheetTable
                  bodyClass={TABLE_HEIGHT}
                  head={[`${rangeTitle(range)} · By Date`, "Location", "Total Trips"]}
                  rows={[...data.by_day]
                    .sort((a, b) => b.date.localeCompare(a.date))
                    .map((r) => [longDate(r.date), r.location, r.trips])}
                  total={data.total_trips}
                />
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex justify-end">
            <SearchInput value={search} onChange={setSearch} placeholder="Search driver, plate, origin..." />
          </div>
          <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
            <table className="w-full text-sm text-fg">
              <thead className="bg-success/15 text-fg">
                <tr>
                  {RECORD_COLUMNS.map(([title]) => (
                    <th key={title} className="whitespace-nowrap px-3 py-2 text-left font-semibold">
                      {title}
                    </th>
                  ))}
                </tr>
              </thead>
              <tbody>
                {visibleRecords.map((r) => (
                  <tr key={`${r.date}-${r.driver_id}-${r.truck_type}`} className="border-t border-border">
                    {RECORD_COLUMNS.map(([title, get]) => (
                      <td
                        key={title}
                        className={`whitespace-nowrap px-3 py-2 ${
                          title === "Trip" ? `font-semibold ${STATUS_STYLES[r.status] || ""}` : ""
                        }`}
                      >
                        {get(r) === "" ? <span className="text-fg-subtle">--</span> : get(r)}
                        {title === "Driver" &&
                          r.other_trucks?.map((other) => (
                            <span
                              key={other.truck_type}
                              title={`${r.driver} also drove ${other.truck_type} this day (${other.trips} trip${other.trips === 1 ? "" : "s"}) -- counted on that truck's tab.`}
                              className="ml-2 inline-flex rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary"
                            >
                              &#8644; also {other.truck_type} today ({other.trips})
                            </span>
                          ))}
                      </td>
                    ))}
                  </tr>
                ))}
                {visibleRecords.length === 0 && (
                  <tr>
                    <td colSpan={RECORD_COLUMNS.length} className="px-3 py-8 text-center text-fg-subtle">
                      {records.length ? "No records match." : `No ${tab} trips in ${rangeLabel(range)} yet.`}
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
          <p className="text-xs text-fg-subtle">
            {records.length} driver-days · {records.reduce((sum, r) => sum + r.trips, 0)} trips.
            Stay-In / Pullout isn&apos;t recorded in the system yet.
          </p>
        </div>
      )}
    </div>
  );
}

// The three Summary tables share one height so they line up.
const TABLE_HEIGHT = "h-[60vh]";

// A summary block styled like the sheet: orange/green header, green total.
// bodyClass: the scroll area's height ("" = no scroll of its own).
const SheetTable = ({ head, rows, total, bodyClass = "max-h-[60vh]" }) => (
  <div className="overflow-hidden rounded-xl border border-border">
    <div className={`${bodyClass} overflow-y-auto`}>
      <table className="w-full text-sm text-fg">
        <thead className="sticky top-0">
          <tr>
            {head.map((h, i) => (
              <th
                key={h}
                className={`px-2 py-2 text-center text-xs font-bold text-black ${
                  i === 0 && head[0] === "Count" ? "bg-amber-400" : "bg-green-500"
                }`}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {rows.map((row, i) => (
            <tr key={i} className="border-t border-border bg-green-500/10">
              {row.map((cell, j) => (
                <td
                  key={j}
                  className={`px-2 py-1 text-center ${
                    head[0] === "Count" && j === 0 ? "bg-amber-400/80 font-semibold text-black" : ""
                  } ${j === row.length - 1 ? "font-semibold" : ""}`}
                >
                  {cell}
                </td>
              ))}
            </tr>
          ))}
          {rows.length === 0 && (
            <tr>
              <td colSpan={head.length} className="px-2 py-4 text-center text-fg-subtle">
                --
              </td>
            </tr>
          )}
        </tbody>
        <tfoot className="sticky bottom-0">
          <tr className="bg-green-600 font-bold text-white">
            <td colSpan={head.length - 1} className="px-2 py-1.5 text-right">
              Total
            </td>
            <td className="px-2 py-1.5 text-center">{total}</td>
          </tr>
        </tfoot>
      </table>
    </div>
  </div>
);

// The sheet's lookup box: Driver + Plate No. + Date of Transaction ->
// Total Trips.
function TripLookup({ data }) {
  const allRecords = useMemo(
    () => Object.values(data.records || {}).flat(),
    [data],
  );
  const drivers = [...new Set(data.by_driver.map((r) => r.driver))].sort();
  const [driver, setDriver] = useState("");
  const [plate, setPlate] = useState("");
  const [date, setDate] = useState("");

  const plates = [
    ...new Set(allRecords.filter((r) => r.driver === driver && r.plate).map((r) => r.plate)),
  ];
  const matches = allRecords.filter(
    (r) =>
      r.driver === driver &&
      (!plate || r.plate === plate) &&
      (!date || r.date === date),
  );
  const total = driver ? matches.reduce((sum, r) => sum + r.trips, 0) : null;

  const field = "w-full rounded border border-border bg-background px-2 py-1 text-sm text-fg";
  return (
    <div className="rounded-xl border-2 border-fg/40 bg-surface p-3">
      <table className="w-full text-sm text-fg">
        <tbody>
          <tr>
            <td className="w-36 py-1 pr-2 font-medium">Driver:</td>
            <td className="py-1">
              <select
                value={driver}
                onChange={(e) => {
                  setDriver(e.target.value);
                  setPlate("");
                }}
                className={field}
              >
                <option value="">Select driver</option>
                {drivers.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </td>
            <td rowSpan={3} className="w-24 border-l border-border pl-2 text-center">
              <p className="text-xs text-fg-subtle">Total Trips</p>
              <p className="text-2xl font-bold">{total ?? "--"}</p>
            </td>
          </tr>
          <tr>
            <td className="py-1 pr-2 font-medium">Plate No.:</td>
            <td className="py-1">
              <select value={plate} onChange={(e) => setPlate(e.target.value)} className={field}>
                <option value="">Any plate</option>
                {plates.map((p) => (
                  <option key={p} value={p}>
                    {p}
                  </option>
                ))}
              </select>
            </td>
          </tr>
          <tr>
            <td className="py-1 pr-2 font-medium">Date of Transaction:</td>
            <td className="py-1">
              <select value={date} onChange={(e) => setDate(e.target.value)} className={field}>
                <option value="">All dates</option>
                {data.by_day.map((d) => (
                  <option key={d.date} value={d.date}>
                    {longDate(d.date)}
                  </option>
                ))}
              </select>
            </td>
          </tr>
        </tbody>
      </table>
    </div>
  );
}
