import { useMemo, useState } from "react";
import usePagination from "../../hooks/usePagination";
import Pagination from "../ui/pagination/Pagination";
import Pill from "../ui/statusPill/StatusPill";
import ApprovalProgress from "../approvals/ApprovalProgress";
import ApprovedBy from "../approvals/ApprovedBy";
import { TABLE_HEAD, TABLE_HEAD_STICKY, TABLE_ROW, TABLE_WRAP } from "../ui/table/tableStyles";

// Leave -> "All under my team": every leave (any status) of the approver's
// team (GET /leave/my-team), so a head sees what each person has already
// filed before approving a new one. Click a person to list only theirs.
// Read-only: approving stays on "For me".

const STATUS = {
  pending: ["Pending", "bg-warning/10 text-warning ring-warning/30"],
  approved: ["Approved", "bg-success/10 text-success ring-success/30"],
  rejected: ["Rejected", "bg-danger/10 text-danger ring-danger/30"],
  cancelled: ["Cancelled", "bg-surface-active text-fg-subtle ring-border"],
};

const TH = "px-4 py-3";
const TD = "px-4 py-3.5";
const thisYear = String(new Date().getFullYear());

export default function LeaveTeamView({ requests, loading, search = "" }) {
  const [status, setStatus] = useState("");
  const [person, setPerson] = useState(null);
  const term = search.trim().toLowerCase();

  const matching = useMemo(
    () =>
      requests.filter(
        (r) =>
          !term ||
          [r.employee_name, r.leave_type, r.reason, r.status, r.start_date, r.end_date].some((v) =>
            String(v || "").toLowerCase().includes(term),
          ),
      ),
    [requests, term],
  );

  // One line per person: what they've filed and how many days approved.
  const people = useMemo(() => {
    const map = new Map();
    matching.forEach((r) => {
      const key = r.employee_id ?? `u-${r.employee_name}`;
      const p = map.get(key) || {
        key,
        name: r.employee_name || "—",
        filed: 0,
        approvedDays: 0,
        pending: 0,
        rejected: 0,
        last: null,
      };
      p.filed += 1;
      if (r.status === "approved" && String(r.start_date).startsWith(thisYear)) p.approvedDays += r.days || 0;
      if (r.status === "pending") p.pending += 1;
      if (r.status === "rejected") p.rejected += 1;
      if (r.status === "approved" && (!p.last || r.start_date > p.last)) p.last = r.start_date;
      map.set(key, p);
    });
    return [...map.values()].sort((a, b) => b.filed - a.filed || a.name.localeCompare(b.name));
  }, [matching]);

  const byPerson = person
    ? matching.filter((r) => (r.employee_id ?? `u-${r.employee_name}`) === person)
    : matching;
  const counts = useMemo(() => {
    const c = {};
    byPerson.forEach((r) => {
      c[r.status] = (c[r.status] || 0) + 1;
    });
    return c;
  }, [byPerson]);
  const shown = status ? byPerson.filter((r) => r.status === status) : byPerson;
  const pagination = usePagination(shown, 15);
  const personName = people.find((p) => p.key === person)?.name;

  if (loading) {
    return (
      <div className="rounded-2xl border border-border bg-surface-hover p-6 text-center text-sm text-fg-muted">
        Loading...
      </div>
    );
  }
  if (!requests.length) {
    return (
      <div className="rounded-2xl border border-dashed border-border bg-surface-hover p-6 text-center text-sm text-fg-muted">
        No leave filed by your team yet.
      </div>
    );
  }

  return (
    <div className="space-y-5">
      {/* Leave per person */}
      <div className="space-y-2">
        <div>
          <h3 className="text-base font-bold text-fg">Leave per person</h3>
          <p className="text-xs text-fg-subtle">
            What each person has filed, to help you decide on a new one. Click a name to see only their leave.
          </p>
        </div>
        <div className={`${TABLE_WRAP} max-h-72`}>
          <table className="w-full min-w-[620px] text-sm">
            <thead className={`sticky top-0 ${TABLE_HEAD_STICKY}`}>
              <tr>
                <th className={`${TH} text-left`}>Employee</th>
                <th className={`${TH} text-right`}>Filed</th>
                <th className={`${TH} text-right`}>Approved days ({thisYear})</th>
                <th className={`${TH} text-right`}>Pending</th>
                <th className={`${TH} text-right`}>Rejected</th>
                <th className={`${TH} text-right`}>Last approved</th>
              </tr>
            </thead>
            <tbody>
              {people.map((p) => (
                <tr
                  key={p.key}
                  onClick={() => setPerson(person === p.key ? null : p.key)}
                  className={`cursor-pointer ${TABLE_ROW} ${person === p.key ? "bg-primary/10" : ""}`}
                >
                  <td className={`${TD} font-medium text-fg`}>{p.name}</td>
                  <td className={`${TD} text-right tabular-nums text-fg`}>{p.filed}</td>
                  <td className={`${TD} text-right tabular-nums font-bold text-fg`}>{p.approvedDays}</td>
                  <td className={`${TD} text-right tabular-nums ${p.pending ? "font-bold text-warning" : "text-fg"}`}>
                    {p.pending}
                  </td>
                  <td className={`${TD} text-right tabular-nums text-fg`}>{p.rejected}</td>
                  <td className={`${TD} text-right text-fg-muted`}>{p.last || "—"}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Status filter (+ chosen person) */}
      <div className="flex flex-wrap items-center gap-2">
        {person && (
          <button
            type="button"
            onClick={() => setPerson(null)}
            className="rounded-full border border-primary bg-primary/10 px-3.5 py-1.5 text-sm font-semibold text-primary"
          >
            {personName} ✕
          </button>
        )}
        {[["", "All", byPerson.length], ...Object.entries(STATUS).map(([k, [label]]) => [k, label, counts[k] || 0])]
          .filter(([k, , n]) => !k || n > 0)
          .map(([k, label, n]) => (
            <button
              key={k || "all"}
              type="button"
              onClick={() => setStatus(k)}
              className={`rounded-full border px-3.5 py-1.5 text-sm transition-colors ${
                status === k
                  ? "border-success bg-success/10 font-semibold text-success"
                  : "border-border text-fg-muted hover:bg-surface-hover hover:text-fg"
              }`}
            >
              {label} <span className="tabular-nums">{n}</span>
            </button>
          ))}
      </div>

      {/* Every leave */}
      <div className={TABLE_WRAP}>
        <table className="w-full min-w-[900px] text-sm">
          <thead className={TABLE_HEAD}>
            <tr>
              <th className={`${TH} text-left`}>Employee</th>
              <th className={`${TH} text-left`}>Type</th>
              <th className={`${TH} text-left`}>Dates</th>
              <th className={`${TH} text-right`}>Days</th>
              <th className={`${TH} text-left`}>Reason</th>
              <th className={`${TH} text-left`}>Status</th>
              <th className={`${TH} text-left`}>Remarks</th>
            </tr>
          </thead>
          <tbody>
            {pagination.paginatedItems.map((r) => {
              const [label, colors] = STATUS[r.status] || [r.status, ""];
              return (
                <tr key={r.id} className={`align-top ${TABLE_ROW}`}>
                  <td className={TD}>
                    <p className="font-bold text-fg">{r.employee_name}</p>
                    <p className="text-xs text-fg-subtle">Filed {r.requested_at || "—"}</p>
                  </td>
                  <td className={`${TD} capitalize text-fg-muted`}>{r.leave_type}</td>
                  <td className={`${TD} whitespace-nowrap text-fg-muted`}>
                    {r.start_date}
                    {r.start_date !== r.end_date && ` – ${r.end_date}`}
                  </td>
                  <td className={`${TD} text-right tabular-nums text-fg`}>{r.days}</td>
                  <td className={`${TD} max-w-[260px] text-fg-muted`} title={r.reason}>
                    <span className="line-clamp-2">{r.reason}</span>
                  </td>
                  <td className={TD}>
                    <Pill colors={colors}>{label}</Pill>
                    <ApprovalProgress steps={r.approval_steps} className="mt-2" />
                    <ApprovedBy log={r.approval_log} className="mt-1" />
                    {r.can_act && (
                      <span className="mt-1.5 block text-[11px] font-bold text-primary">Your turn: see For me</span>
                    )}
                  </td>
                  <td className={`${TD} text-xs text-fg-subtle`}>{r.review_remarks || "—"}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <Pagination page={pagination.page} totalPages={pagination.totalPages} onChange={pagination.setPage} />
    </div>
  );
}
