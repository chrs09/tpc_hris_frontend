import { useEffect, useState } from "react";
import { X } from "lucide-react";
import { getCashAdvanceLog } from "../../api/cashAdvanceRequests";

const isSuperadmin = () => localStorage.getItem("role") === "superadmin";

// The Cash Advance # (CA-0001). For a superadmin it's a button that
// opens the request's log; everyone else sees plain text.
export function CaRef({ id, refNo, onOpen, className = "", suffix = "" }) {
  if (!refNo) return null;
  if (!isSuperadmin() || !onOpen) {
    return (
      <span className={className}>
        {refNo}
        {suffix}
      </span>
    );
  }
  return (
    <span className={className}>
      <button
        type="button"
        onClick={(e) => {
          e.stopPropagation();
          onOpen(id);
        }}
        className="font-mono font-semibold text-primary underline decoration-dotted underline-offset-2 hover:decoration-solid focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 rounded-sm"
        title="See approvals and rejections"
      >
        {refNo}
      </button>
      {suffix}
    </span>
  );
}

// Dot colour per event.
const TONE = {
  filed: "bg-fg-muted",
  approved: "bg-success",
  rejected: "bg-danger",
  exception_rejected: "bg-danger",
  declined_revised_terms: "bg-danger",
  cancelled: "bg-danger",
  skipped: "bg-warning",
  exception_requested: "bg-warning",
  released: "bg-primary",
};

const LABEL_TONE = {
  approved: "text-success",
  rejected: "text-danger",
  exception_rejected: "text-danger",
  declined_revised_terms: "text-danger",
  cancelled: "text-danger",
};

const STATUS_TEXT = {
  pending: "Pending",
  approved: "Approved",
  rejected: "Rejected",
  cancelled: "Cancelled",
  released: "Released",
  awaiting_acceptance: "Waiting for the employee to accept revised terms",
};

const when = (ev) =>
  ev.at
    ? new Date(ev.at).toLocaleString("en-PH", {
        month: "short",
        day: "numeric",
        year: "numeric",
        hour: "numeric",
        minute: "2-digit",
      })
    : ev.at_text || "Date not recorded (older than System Logs keep, or changed outside the app)";

const peso = (n) => `₱${Number(n).toLocaleString("en-PH", { maximumFractionDigits: 2 })}`;

// Superadmin: the log of one cash advance -- who filed, approved,
// rejected, asked for an exception, released or archived it, and when.
export default function CashAdvanceLogModal({ requestId, onClose }) {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");

  useEffect(() => {
    if (!requestId) return undefined;
    let live = true;
    getCashAdvanceLog(requestId)
      .then((res) => live && setData(res))
      .catch((err) => live && setError(err?.response?.data?.detail || "Couldn't load the log."));
    const onKey = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => {
      live = false;
      window.removeEventListener("keydown", onKey);
    };
  }, [requestId, onClose]);

  if (!requestId) return null;
  const shown = data?.display_status || data?.status;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Cash advance log"
        className="flex max-h-[88vh] w-full max-w-lg flex-col overflow-hidden rounded-3xl border border-border bg-surface shadow-lg"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div className="min-w-0">
            <h3 className="text-lg font-bold text-fg">
              Log {data?.reference_no && <span className="font-mono text-primary">{data.reference_no}</span>}
            </h3>
            {data && (
              <p className="mt-0.5 text-sm text-fg-subtle">
                {data.employee_name} · {peso(data.amount)} requested
                {data.approved_amount != null && data.approved_amount !== data.amount
                  ? ` · ${peso(data.approved_amount)} approved`
                  : ""}
              </p>
            )}
          </div>
          <button type="button" onClick={onClose} className="text-fg-muted hover:text-fg" aria-label="Close">
            <X size={20} />
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto px-5 py-4">
          {error ? (
            <p className="text-sm text-danger">{error}</p>
          ) : !data ? (
            <p className="text-sm text-fg-subtle">Loading…</p>
          ) : (
            <>
              <p className="mb-4 text-sm text-fg">
                Now: <span className="font-semibold">{STATUS_TEXT[shown] || shown}</span>
                {data.waiting_on && <span className="text-fg-subtle"> · waiting on {data.waiting_on}</span>}
              </p>
              {data.approver_away_note && (
                <p className="-mt-2 mb-4 text-xs text-warning">{data.approver_away_note}</p>
              )}
              <ol className="relative ml-1.5 border-l border-border">
                {data.events.map((ev, i) => (
                  <li key={i} className="relative pb-4 pl-5 last:pb-0">
                    <span
                      className={`absolute -left-[5px] top-1.5 h-2.5 w-2.5 rounded-full ring-2 ring-surface ${TONE[ev.kind] || "bg-fg-muted"}`}
                    />
                    <p className="text-sm">
                      <span className={`font-semibold ${LABEL_TONE[ev.kind] || "text-fg"}`}>{ev.label}</span>
                      {ev.by && <span className="text-fg"> by {ev.by}</span>}
                      {ev.amount != null && ev.kind !== "filed" && (
                        <span className="text-fg-subtle"> · {peso(ev.amount)}</span>
                      )}
                    </p>
                    <p className="text-xs text-fg-subtle">{when(ev)}</p>
                    {ev.note && (
                      <p className="mt-1 whitespace-pre-line rounded-lg bg-surface-hover px-2.5 py-1.5 text-xs text-fg">
                        {ev.kind === "released" ? `Reference: ${ev.note}` : ev.note}
                      </p>
                    )}
                  </li>
                ))}
              </ol>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
