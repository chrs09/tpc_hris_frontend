import { useEffect, useMemo, useState } from "react";
import { Navigate } from "react-router-dom";
import { X } from "lucide-react";
import {
  getPayrollOverview,
  getPayrollOverviewSnapshot,
} from "../../api/payroll/payrollRuns";
import { TABLE_WRAP, TABLE_HEAD, TABLE_ROW } from "../../components/ui/table/tableStyles";
import Pill from "../../components/ui/statusPill/StatusPill";
import SearchInput from "../../components/ui/searchInput/SearchInput";
import { matchesSearch } from "../../utils/search";

// Payroll Overview -- superadmin only, read-only. Every pay run across
// all payroll groups and statuses in one place (the scoped Pay Runs page
// only shows the groups a payroll grant covers). No nav link by request;
// reach it at /dashboard/payroll-overview. Backend enforces superadmin.

const STATUS_STYLE = {
  DRAFT: "neutral",
  GENERATED: "primary",
  FOR_REVIEW: "warning",
  CONTRIBUTIONS: "primary",
  HEAD_REVIEW: "warning",
  APPROVED: "success",
  LOCKED: "success",
  PAID: "success",
};

const STATUS_LABEL = {
  DRAFT: "Draft",
  GENERATED: "Generated",
  FOR_REVIEW: "For Review",
  CONTRIBUTIONS: "Contributions",
  HEAD_REVIEW: "Head Review",
  APPROVED: "Approved",
  LOCKED: "Locked",
  PAID: "Paid",
};

const peso = (n) =>
  `₱${Number(n || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const dateLabel = (iso) =>
  iso
    ? new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "—";

const rowName = (row) => {
  const e = row.employee || {};
  return `${e.first_name || ""} ${e.last_name || ""}`.trim() || e.name || "—";
};

// One run's saved figures (every employee row), opened from the table.
function SnapshotModal({ run, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    let live = true;
    getPayrollOverviewSnapshot(run.department, run.cutoff_period)
      .then((res) => live && setData(res || { rows: [] }))
      .catch((err) => live && setError(err?.response?.data?.detail || "Couldn't load the figures."));
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      live = false;
      window.removeEventListener("keydown", onKey);
    };
  }, [run, onClose]);

  const rows = data?.rows || [];

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        className="flex max-h-[88vh] w-full max-w-3xl flex-col overflow-hidden rounded-3xl border border-border bg-surface shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <h3 className="text-lg font-bold text-fg">{run.department}</h3>
            <p className="mt-0.5 text-sm text-fg-subtle">
              {dateLabel(run.period_start)} – {dateLabel(run.period_end)} ·{" "}
              {STATUS_LABEL[run.status] || run.status}
            </p>
          </div>
          <button type="button" onClick={onClose} className="text-fg-muted hover:text-fg" aria-label="Close">
            <X size={20} />
          </button>
        </div>
        <div className="min-h-0 flex-1 overflow-auto px-5 py-4">
          {error ? (
            <p className="text-sm text-danger">{error}</p>
          ) : !data ? (
            <p className="text-sm text-fg-subtle">Loading…</p>
          ) : rows.length === 0 ? (
            <p className="text-sm text-fg-subtle">
              No saved figures — this run hasn&apos;t been generated yet.
            </p>
          ) : (
            <table className="w-full text-sm">
              <thead className={TABLE_HEAD}>
                <tr>
                  <th className="px-3 py-2 text-left">Employee</th>
                  <th className="px-3 py-2 text-right">Gross</th>
                  <th className="px-3 py-2 text-right">Net</th>
                </tr>
              </thead>
              <tbody>
                {rows.map((row, i) => (
                  <tr key={i} className={TABLE_ROW}>
                    <td className="px-3 py-2 text-fg">{rowName(row)}</td>
                    <td className="px-3 py-2 text-right tabular-nums text-fg-muted">
                      {peso(row.grossPay)}
                    </td>
                    <td className="px-3 py-2 text-right font-semibold tabular-nums text-fg">
                      {peso(row.netPay)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          )}
        </div>
      </div>
    </div>
  );
}

export default function PayrollOverviewPage() {
  const isSuperadmin = localStorage.getItem("role") === "superadmin";
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [picked, setPicked] = useState(null);

  useEffect(() => {
    if (!isSuperadmin) return;
    let live = true;
    getPayrollOverview()
      .then((res) => live && setData(res))
      .catch((err) => live && setError(err?.response?.data?.detail || "Couldn't load payroll."));
    return () => {
      live = false;
    };
  }, [isSuperadmin]);

  const runs = useMemo(
    () =>
      (data?.runs || []).filter((r) =>
        matchesSearch(search, r.department, r.status, r.period_start, r.period_end),
      ),
    [data, search],
  );

  if (!isSuperadmin) return <Navigate to="/dashboard" replace />;

  return (
    <div className="space-y-5 p-1">
      <div>
        <h1 className="text-2xl font-bold text-fg">Payroll Overview</h1>
        <p className="mt-1 text-sm text-fg-subtle">
          Every pay run across all payroll groups and statuses. Read-only — figures are
          a saved snapshot. Superadmin only.
        </p>
      </div>

      {data && (
        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Card label="Pay runs" value={data.total_runs} />
          <Card label="Groups" value={new Set((data.runs || []).map((r) => r.department)).size} />
          <Card label="Total gross" value={peso(data.grand_gross)} />
          <Card label="Total net" value={peso(data.grand_net)} />
        </div>
      )}

      <SearchInput
        value={search}
        onChange={setSearch}
        placeholder="Search payroll group or status…"
        className="max-w-sm"
      />

      {error ? (
        <p className="text-sm text-danger">{error}</p>
      ) : !data ? (
        <p className="text-sm text-fg-subtle">Loading…</p>
      ) : (
        <div className={TABLE_WRAP}>
          <table className="w-full text-sm">
            <thead className={TABLE_HEAD}>
              <tr>
                <th className="px-4 py-3 text-left">Pay date</th>
                <th className="px-4 py-3 text-left">Cutoff</th>
                <th className="px-4 py-3 text-left">Payroll group</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3 text-right">Employees</th>
                <th className="px-4 py-3 text-right">Gross</th>
                <th className="px-4 py-3 text-right">Net</th>
                <th className="px-4 py-3 text-left">Generated</th>
                <th className="px-4 py-3" />
              </tr>
            </thead>
            <tbody>
              {runs.length === 0 ? (
                <tr>
                  <td colSpan={9} className="px-4 py-8 text-center text-fg-subtle">
                    No pay runs.
                  </td>
                </tr>
              ) : (
                runs.map((run) => (
                  <tr key={`${run.department}-${run.cutoff_period}`} className={TABLE_ROW}>
                    <td className="whitespace-nowrap px-4 py-3 font-semibold text-fg">
                      {dateLabel(run.pay_date)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-fg-muted">
                      {dateLabel(run.period_start)} – {dateLabel(run.period_end)}
                    </td>
                    <td className="px-4 py-3 text-fg">{run.department}</td>
                    <td className="px-4 py-3">
                      <Pill tone={STATUS_STYLE[run.status] || "neutral"}>
                        {STATUS_LABEL[run.status] || run.status}
                      </Pill>
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-fg-muted">
                      {run.employee_count}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-fg-muted">
                      {peso(run.total_gross)}
                    </td>
                    <td className="px-4 py-3 text-right font-semibold tabular-nums text-fg">
                      {peso(run.total_net)}
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-xs text-fg-muted">
                      {run.generated_at ? (
                        <>
                          {dateLabel(run.generated_at)}
                          {run.generated_by ? ` · ${run.generated_by}` : ""}
                        </>
                      ) : (
                        "Not yet"
                      )}
                    </td>
                    <td className="px-4 py-3 text-right">
                      {run.has_snapshot && (
                        <button
                          type="button"
                          onClick={() => setPicked(run)}
                          className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-fg hover:bg-surface-hover"
                        >
                          View figures
                        </button>
                      )}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      )}

      {picked && (
        <SnapshotModal key={`${picked.department}-${picked.cutoff_period}`} run={picked} onClose={() => setPicked(null)} />
      )}
    </div>
  );
}

function Card({ label, value }) {
  return (
    <div className="rounded-2xl border border-border bg-surface px-4 py-3">
      <p className="text-xs uppercase tracking-wide text-fg-subtle">{label}</p>
      <p className="mt-1 text-lg font-bold text-fg">{value}</p>
    </div>
  );
}
