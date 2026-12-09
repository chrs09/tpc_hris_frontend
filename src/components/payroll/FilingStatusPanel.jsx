import { useEffect, useState } from "react";
import { format } from "date-fns";
import { getFilingStatus } from "../../api/payroll/payrollCutoffs";

// Payroll page: what isn't cleared yet for this group's cutoff (pending
// time / trip corrections, trips not finance-approved, trip expenses not
// settled) and the group's filing deadline (Payroll Groups -> Cutoff).

const day = (ymd) => (ymd ? format(new Date(`${ymd}T00:00:00`), "MMM d") : "");
const STATUS = {
  ASSIGNED: "Assigned",
  ACTIVE: "On the road",
  PENDING_MANUAL_APPROVAL: "Manual entry approval",
  PENDING_APPROVAL: "Coordinator approval",
  PENDING_OFFICE_REVIEW: "Office review",
  PENDING_FINANCE_REVIEW: "Finance review",
};

export default function FilingStatusPanel({ group, dateFrom, dateTo }) {
  const [data, setData] = useState(null);
  const [open, setOpen] = useState(null);

  useEffect(() => {
    if (!group || !dateFrom || !dateTo) return undefined;
    let alive = true;
    getFilingStatus(group, dateFrom, dateTo)
      .then((d) => alive && setData(d))
      .catch(() => alive && setData(null));
    return () => {
      alive = false;
    };
  }, [group, dateFrom, dateTo]);

  if (!data) return null;
  const sections = [
    {
      key: "time_corrections",
      label: "Time corrections pending",
      rows: data.time_corrections,
      count: data.time_corrections_count,
      line: (r) => `${r.employee || "-"} · ${day(r.date)}`,
    },
    {
      key: "trip_corrections",
      label: "Trip corrections pending",
      rows: data.trip_corrections,
      count: data.trip_corrections_count,
      line: (r) => `${r.ticket_no || `Trip #${r.trip_id}`} · ${r.driver || "-"} · ${day(r.date)}`,
    },
    {
      key: "trips",
      label: "Trips not yet finance-approved",
      rows: data.trips,
      count: data.trips_count,
      line: (r) =>
        `${r.ticket_no || `Trip #${r.trip_id}`} · ${r.driver || "-"} · ${day(r.date)} · ${STATUS[r.status] || r.status}`,
    },
    {
      key: "trip_expenses",
      label: "Trip expenses not settled",
      rows: data.trip_expenses,
      count: data.trip_expenses_count,
      line: (r) =>
        `${r.ticket_no || `Trip #${r.trip_id}`} · ${r.driver || "-"} · ${r.kind === "budget" ? "Budget" : "Report"} · ${r.status.replace(/_/g, " ")}`,
    },
  ];
  const total = sections.reduce((s, x) => s + x.count, 0);
  const f = data.filing;
  if (!total && !f) return null;

  const tone = total === 0 ? "border-success/40 bg-success/10" : "border-warning/40 bg-warning/10";

  return (
    <div className={`rounded-xl border px-4 py-3 text-sm text-fg ${tone}`}>
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <p className="font-semibold">
          {total === 0 ? "Everything for this cutoff is cleared" : `${total} item${total === 1 ? "" : "s"} not cleared for this cutoff`}
        </p>
        {f && (
          <p className="text-xs text-fg-muted">
            Filing {f.filing_open ? "closes" : "closed"} {day(f.file_by)} · approvals{" "}
            {f.approval_open ? "close" : "closed"} {day(f.approve_by)}
          </p>
        )}
      </div>
      {total > 0 && (
        <div className="mt-2 flex flex-wrap gap-2">
          {sections
            .filter((s) => s.count > 0)
            .map((s) => (
              <button
                key={s.key}
                type="button"
                onClick={() => setOpen(open === s.key ? null : s.key)}
                className={`rounded-full border px-3 py-1 text-xs font-medium ${
                  open === s.key ? "border-primary bg-primary text-primary-foreground" : "border-border bg-surface hover:bg-surface-hover"
                }`}
              >
                {s.label}: {s.count}
              </button>
            ))}
        </div>
      )}
      {open && (
        <ul className="mt-2 max-h-56 space-y-0.5 overflow-y-auto rounded-lg bg-surface p-2 text-xs text-fg-muted">
          {sections
            .find((s) => s.key === open)
            .rows.map((r) => (
              <li key={`${open}-${r.id ?? r.trip_id}`}>{sections.find((s) => s.key === open).line(r)}</li>
            ))}
          {sections.find((s) => s.key === open).count > sections.find((s) => s.key === open).rows.length && (
            <li className="italic">Showing the first {sections.find((s) => s.key === open).rows.length}.</li>
          )}
        </ul>
      )}
    </div>
  );
}
