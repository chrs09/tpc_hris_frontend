import { useEffect, useMemo, useState } from "react";
import ExcelJS from "exceljs";
import { saveAs } from "file-saver";
import { Download } from "lucide-react";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import DateInput from "../../components/ui/datePicker/DateInput";
import SearchInput from "../../components/ui/searchInput/SearchInput";
import SortFilterTh from "../../components/ui/table/SortFilterTh";
import { TABLE_HEAD, TABLE_ROW, TABLE_WRAP } from "../../components/ui/table/tableStyles";
import useTableControls from "../../hooks/useTableControls";
import { getDriverUtilization } from "../../api/driverUtilization";
import { matchesSearch } from "../../utils/search";

// HRIS -> Driver Utilization (backend app/services/driver_utilization.py).
// Per driver / helper for a month:
//   eligible working days = work days on their schedule, minus non-working
//   holidays, approved leave and Hold days (a day with a trip always counts)
//   utilization  = trip days / eligible days
//   productivity = completed trips / eligible days
// A day without a trip is Standby (Operations marked "No load"), Absent, or
// Unaccounted -- never called idle.

const pad = (n) => String(n).padStart(2, "0");
const thisMonth = () => {
  const d = new Date();
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
};
const monthRange = (ym) => {
  const [y, m] = ym.split("-").map(Number);
  const last = new Date(y, m, 0).getDate();
  return [`${ym}-01`, `${ym}-${pad(last)}`];
};
const monthLabel = (ym) => {
  const [y, m] = ym.split("-").map(Number);
  return new Date(y, m - 1, 1).toLocaleDateString("en-PH", { month: "long", year: "numeric" });
};
const fmtDay = (s) =>
  s ? new Date(`${s}T00:00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric" }) : "";

const barTone = (v) => (v >= 70 ? "bg-success" : v >= 40 ? "bg-warning" : "bg-danger");

const Bar = ({ value }) =>
  value == null ? (
    <span className="text-fg-subtle">—</span>
  ) : (
    <div className="flex items-center justify-end gap-2">
      <div className="h-2 w-20 overflow-hidden rounded-full bg-surface-hover">
        <div className={`h-full rounded-full ${barTone(value)}`} style={{ width: `${Math.min(value, 100)}%` }} />
      </div>
      <span className="w-12 text-right font-semibold tabular-nums">{value.toFixed(1)}%</span>
    </div>
  );

const COLUMNS = {
  name: {},
  kind: {},
  department: {},
  schedule: {},
  trips: {},
  eligible: {},
  trip_days: {},
  standby: {},
  absent: {},
  unaccounted: {},
  off: { value: (r) => r.leave + r.hold, filterable: false },
  utilization: { filter: (r) => (r.utilization == null ? null : r.utilization >= 70 ? "70% and up" : r.utilization >= 40 ? "40–69%" : "Below 40%") },
  productivity: { filterable: false },
};

const KINDS = [
  { value: "", label: "Drivers and helpers" },
  { value: "Driver", label: "Drivers" },
  { value: "Helper", label: "Helpers" },
];

async function exportExcel(data, ym, rows) {
  const wb = new ExcelJS.Workbook();
  const ws = wb.addWorksheet("Driver Utilization");
  ws.addRow([`Driver Utilization — ${monthLabel(ym)}`]).font = { bold: true, size: 14 };
  ws.addRow([`Counted up to ${data.counted_to || data.date_to}. Utilization = trip days ÷ eligible working days. Productivity = completed trips ÷ eligible working days.`]);
  ws.addRow([]);
  const head = ws.addRow([
    "Name", "Driver / Helper", "Department", "Schedule", "Completed trips", "Eligible working days",
    "Trip days", "Standby (no load)", "Absent", "Unaccounted", "Leave", "Hold", "Utilization %", "Trips per working day",
  ]);
  head.font = { bold: true, color: { argb: "FFFFFFFF" } };
  head.eachCell((c) => {
    c.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF0F766E" } };
  });
  rows.forEach((r) =>
    ws.addRow([
      r.name, r.kind, r.department || "", r.schedule || "Per Trip", r.trips, r.eligible, r.trip_days,
      r.standby, r.absent, r.unaccounted, r.leave, r.hold, r.utilization ?? "", r.productivity ?? "",
    ]),
  );
  const s = data.summary;
  const total = ws.addRow([
    "Total / average", "", "", "", s.trips, s.eligible, s.trip_days, s.standby, s.absent, s.unaccounted,
    "", "", s.average_utilization ?? "", s.overall_productivity ?? "",
  ]);
  total.font = { bold: true };
  ws.columns.forEach((col, i) => {
    col.width = i === 0 ? 28 : i < 4 ? 16 : 13;
  });
  const buf = await wb.xlsx.writeBuffer();
  saveAs(new Blob([buf]), `Driver Utilization ${ym}.xlsx`);
}

export default function DriverUtilizationPage() {
  const [month, setMonth] = useState(thisMonth);
  const [kind, setKind] = useState("");
  const [search, setSearch] = useState("");
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    if (!month) return undefined;
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      setError("");
      try {
        const [from, to] = monthRange(month);
        const res = await getDriverUtilization(from, to, kind);
        if (!cancelled) setData(res);
      } catch (err) {
        if (!cancelled) setError(err.response?.data?.detail || "Couldn't load the report.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [month, kind]);

  const searched = useMemo(
    () => (data?.rows || []).filter((r) => matchesSearch(search, [r.name, r.department, r.schedule])),
    [data, search],
  );
  const tc = useTableControls(searched, COLUMNS);
  const rows = tc.rows;
  const s = data?.summary;
  const notStarted = data && !data.counted_to;

  const tiles = s
    ? [
        { value: s.people, label: kind === "Helper" ? "Active helpers" : kind === "Driver" ? "Active drivers" : `Active (${s.drivers} drivers, ${s.helpers} helpers)` },
        { value: s.average_utilization == null ? "—" : `${s.average_utilization}%`, label: "Average utilization", hot: true },
        { value: s.overall_productivity ?? "—", label: "Trips per working day" },
        { value: s.trips, label: "Completed trips" },
        { value: s.standby, label: "Standby days (no load)" },
        { value: s.unaccounted, label: "Unaccounted days" },
      ]
    : [];

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <SectionTabs group="HRIS" />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-fg">Driver Utilization</h1>
          <p className="max-w-3xl text-sm text-fg-subtle">
            Trip days out of each person's eligible working days for the month. Eligible days are the
            work days on their schedule, minus non-working holidays, approved leave and Hold days; a day
            with a trip always counts. A day without a trip isn't called idle: it shows as Standby when
            Operations marked it No load on Driver Monitoring, Absent, or Unaccounted when nothing was
            recorded.
          </p>
        </div>
        <button
          type="button"
          disabled={!data || !rows.length}
          onClick={() => exportExcel(data, month, rows)}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-4 py-2 text-sm font-semibold text-fg hover:bg-surface-hover disabled:opacity-40"
        >
          <Download size={16} /> Export Excel
        </button>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-fg-muted">Month</span>
          <DateInput mode="month" value={month} onChange={(v) => v && setMonth(v)} />
        </label>
        <div className="flex gap-1 rounded-lg bg-surface-hover p-1">
          {KINDS.map((k) => (
            <button
              key={k.value}
              type="button"
              onClick={() => setKind(k.value)}
              className={`rounded-md px-3 py-1.5 text-xs font-semibold ${
                kind === k.value ? "bg-primary text-primary-foreground" : "text-fg-muted hover:text-fg"
              }`}
            >
              {k.label}
            </button>
          ))}
        </div>
        <div className="ml-auto w-full sm:w-72">
          <SearchInput value={search} onChange={setSearch} placeholder="Search name, department, schedule" />
        </div>
      </div>

      {error && <p className="rounded-xl border border-danger/30 bg-danger/10 p-3 text-sm text-danger">{error}</p>}

      {s && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6">
          {tiles.map((t) => (
            <div key={t.label} className="rounded-2xl border border-border bg-surface p-4">
              <p className={`text-2xl font-bold tabular-nums ${t.hot ? "text-primary" : "text-fg"}`}>{t.value}</p>
              <p className="text-xs text-fg-subtle">{t.label}</p>
            </div>
          ))}
        </div>
      )}
      {data && (
        <p className="text-xs text-fg-subtle">
          {notStarted
            ? `${monthLabel(month)} hasn't started yet.`
            : `${monthLabel(month)}, counted ${fmtDay(data.date_from)}–${fmtDay(data.counted_to)}. Average utilization is the average of each person's %.`}
        </p>
      )}

      <div className={TABLE_WRAP}>
        <table className="w-full text-sm">
          <thead className={TABLE_HEAD}>
            <tr>
              <SortFilterTh tc={tc} col="name">Name</SortFilterTh>
              <SortFilterTh tc={tc} col="kind">Type</SortFilterTh>
              <SortFilterTh tc={tc} col="department">Department</SortFilterTh>
              <SortFilterTh tc={tc} col="schedule">Schedule</SortFilterTh>
              <SortFilterTh tc={tc} col="trips" align="right">Trips</SortFilterTh>
              <SortFilterTh tc={tc} col="eligible" align="right">Working days</SortFilterTh>
              <SortFilterTh tc={tc} col="trip_days" align="right">Trip days</SortFilterTh>
              <SortFilterTh tc={tc} col="standby" align="right">Standby</SortFilterTh>
              <SortFilterTh tc={tc} col="absent" align="right">Absent</SortFilterTh>
              <SortFilterTh tc={tc} col="unaccounted" align="right">Unaccounted</SortFilterTh>
              <SortFilterTh tc={tc} col="off" align="right">Leave / hold</SortFilterTh>
              <SortFilterTh tc={tc} col="utilization" align="right">Utilization</SortFilterTh>
              <SortFilterTh tc={tc} col="productivity" align="right">Trips / day</SortFilterTh>
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={13} className="px-4 py-8 text-center text-fg-subtle">Loading...</td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={13} className="px-4 py-8 text-center text-fg-subtle">
                  {data?.rows?.length ? "No one matches the filters." : "No active drivers or helpers."}
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.employee_id} className={TABLE_ROW}>
                  <td className="px-4 py-3 font-medium text-fg">{r.name}</td>
                  <td className="px-4 py-3 text-fg-muted">{r.kind}</td>
                  <td className="px-4 py-3 text-fg-muted">{r.department || "—"}</td>
                  <td className="px-4 py-3 text-fg-muted">{r.schedule || "Per Trip"}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{r.trips}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{r.eligible}</td>
                  <td
                    className="px-4 py-3 text-right tabular-nums"
                    title={r.extra_trip_days ? `${r.extra_trip_days} of these on a rest day, holiday or leave day (counted as working days)` : undefined}
                  >
                    {r.trip_days}
                    {r.extra_trip_days ? <span className="text-fg-subtle"> *</span> : null}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{r.standby || "—"}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{r.absent || "—"}</td>
                  <td className={`px-4 py-3 text-right tabular-nums ${r.unaccounted ? "text-warning" : ""}`}>
                    {r.unaccounted || "—"}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums text-fg-muted">
                    {r.leave || r.hold ? `${r.leave} / ${r.hold}` : "—"}
                  </td>
                  <td className="px-4 py-3">
                    <Bar value={r.utilization} />
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{r.productivity ?? "—"}</td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-fg-subtle">
        * Includes trips on a rest day, holiday or leave day; those days count as working days so the % stays
        at or under 100%.
      </p>
    </div>
  );
}
