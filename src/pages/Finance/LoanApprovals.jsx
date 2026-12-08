import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import {
  approveLoan,
  deleteLoan,
  getLoanApprovals,
  rejectLoan,
  withdrawLoanChange,
} from "../../api/loanAmortization";
import ApprovalProgress from "../../components/approvals/ApprovalProgress";
import ApprovedBy from "../../components/approvals/ApprovedBy";
import StatusPill from "../../components/ui/statusPill/StatusPill";
import { confirmDialog, promptDialog } from "../../components/ui/dialog/dialogService";

// Loan Amortization approvals (Org Chart): a loan entered by anyone but a
// superadmin -- or a change to an approved loan -- waits here for the
// heads with "Loan Amortization" ticked, from the encoder's unit up. The
// last head's approval puts it in the loan list (payroll deducts it).
// Shown inside the Loan Amortization page and under Approvals -> Loan
// Amortization (backend app/api/loan_amortization.py).

const TYPES = { SSS: "SSS", PAGIBIG: "Pag-IBIG" };
const SCHEDULES = { SPLIT: "Split", FIRST: "15th", SECOND: "Month end" };
const peso = (n) =>
  `₱${Number(n || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const monthLabel = (iso) =>
  iso ? new Date(`${iso}T00:00:00`).toLocaleDateString("en-PH", { month: "short", year: "numeric" }) : "—";
const errorText = (err, fallback) => err?.response?.data?.detail || fallback;

export default function LoanApprovals({ onChanged, onCount, onEdit, canEdit = false, showTitle = true }) {
  const [items, setItems] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(() => {
    getLoanApprovals()
      .then((data) => {
        setItems(data);
        onCount?.(data.filter((i) => i.status !== "REJECTED").length);
      })
      .catch((err) => {
        toast.error(errorText(err, "Couldn't load loan approvals."));
        setItems([]);
      });
  }, [onCount]);

  useEffect(() => {
    load();
  }, [load]);

  const run = async (item, action) => {
    try {
      setBusyId(item.id);
      const res = await action();
      if (res?.message) toast.success(res.message);
      load();
      onChanged?.();
    } catch (err) {
      toast.error(errorText(err, "Something went wrong."));
    } finally {
      setBusyId(null);
    }
  };

  const decide = async (item, approve) => {
    const what = `${item.request === "change" ? "the change to " : ""}${item.employee_name}'s ${TYPES[item.loan_type]} loan`;
    const note = await promptDialog(
      approve ? `Approve ${what}? Remarks (optional):` : `Reason for rejecting ${what}:`,
    );
    if (note === null) return;
    if (!approve && !note.trim()) {
      toast.error("Enter why it's rejected.");
      return;
    }
    run(item, () => (approve ? approveLoan(item.id, note) : rejectLoan(item.id, note)));
  };

  const withdraw = async (item) => {
    const ok = await confirmDialog(
      `Withdraw the change to ${item.employee_name}'s ${TYPES[item.loan_type]} loan? The loan keeps its current values.`,
      { confirmText: "Withdraw" },
    );
    if (ok) run(item, () => withdrawLoanChange(item.id));
  };

  const remove = async (item) => {
    const ok = await confirmDialog(`Delete ${item.employee_name}'s ${TYPES[item.loan_type]} loan? It was never approved.`, {
      confirmText: "Delete",
    });
    if (ok) run(item, async () => (await deleteLoan(item.id), { message: "Loan deleted." }));
  };

  return (
    <div className="space-y-4">
      {showTitle && (
        <div>
          <h1 className="text-xl font-semibold text-fg">Loan Amortization approvals</h1>
          <p className="mt-1 text-sm text-fg-subtle">
            Loans and loan changes waiting for the heads on the Org Chart. Once the last head approves, the loan
            shows in Loan Amortization and payroll deducts it.
          </p>
        </div>
      )}
      {items === null ? (
        <p className="text-sm text-fg-subtle">Loading...</p>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-fg-subtle">
          No loans waiting for approval.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {items.map((item) => {
            const rejected = item.status === "REJECTED";
            const busy = busyId === item.id;
            return (
              <div key={item.id} className="space-y-2 rounded-2xl border border-border bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold text-fg">{item.employee_name}</p>
                    <p className="text-xs text-fg-muted">
                      {TYPES[item.loan_type]} loan{item.reference_no ? ` · ${item.reference_no}` : ""}
                      {item.department ? ` · ${item.department}` : ""}
                    </p>
                  </div>
                  <StatusPill tone={rejected ? "danger" : item.request === "change" ? "primary" : "warning"}>
                    {rejected ? "Rejected" : item.request === "change" ? "Change" : "New loan"}
                  </StatusPill>
                </div>

                {item.request === "change" ? (
                  <ul className="space-y-0.5 rounded-lg border border-border bg-surface-hover/50 px-3 py-2 text-sm">
                    {item.changes.map((c) => (
                      <li key={c.field} className="text-fg-muted">
                        {c.label}: <span className="line-through">{c.from}</span> →{" "}
                        <strong className="text-fg">{c.to}</strong>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <dl className="grid grid-cols-2 gap-x-3 gap-y-1 rounded-lg border border-border bg-surface-hover/50 px-3 py-2 text-sm">
                    <dt className="text-fg-subtle">Loan amount</dt>
                    <dd className="text-right tabular-nums text-fg">{peso(item.loan_amount)}</dd>
                    <dt className="text-fg-subtle">Monthly</dt>
                    <dd className="text-right tabular-nums text-fg">
                      {peso(item.monthly_amortization)}{" "}
                      <span className="text-xs text-fg-subtle">({SCHEDULES[item.deduct_schedule]})</span>
                    </dd>
                    <dt className="text-fg-subtle">Terms</dt>
                    <dd className="text-right text-fg">
                      {item.terms_months} mo from {monthLabel(item.start_date)}
                    </dd>
                    {item.opening_paid > 0 && (
                      <>
                        <dt className="text-fg-subtle">Already paid</dt>
                        <dd className="text-right tabular-nums text-fg">{peso(item.opening_paid)}</dd>
                      </>
                    )}
                    {item.notes && (
                      <>
                        <dt className="text-fg-subtle">Notes</dt>
                        <dd className="text-right text-fg">{item.notes}</dd>
                      </>
                    )}
                  </dl>
                )}

                <p className="text-xs text-fg-muted">
                  Entered by {item.requested_by || "someone"}
                  {item.documents ? ` · ${item.documents} document${item.documents === 1 ? "" : "s"}` : ""}
                </p>
                {item.waiting_on && <p className="text-xs text-warning">Waiting on: {item.waiting_on}</p>}
                <ApprovalProgress steps={item.approval_steps} />
                <ApprovedBy log={item.approval_log} />

                <div className="flex flex-wrap gap-2 pt-1">
                  {item.can_decide && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => decide(item, false)}
                        className="flex-1 rounded-lg border border-danger/40 py-2 text-sm font-semibold text-danger hover:bg-danger/10 disabled:opacity-50"
                      >
                        Reject
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => decide(item, true)}
                        className="flex-1 rounded-lg bg-success py-2 text-sm font-semibold text-success-foreground disabled:opacity-50"
                      >
                        Approve
                      </button>
                    </>
                  )}
                  {item.request === "change" && item.can_withdraw && !item.can_decide && (
                    <button
                      type="button"
                      disabled={busy}
                      onClick={() => withdraw(item)}
                      className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-fg-muted hover:bg-surface-hover disabled:opacity-50"
                    >
                      Withdraw change
                    </button>
                  )}
                  {item.request === "new" && canEdit && onEdit && (
                    <>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => onEdit(item)}
                        className="rounded-lg border border-primary/50 px-3 py-1.5 text-xs font-medium text-primary hover:bg-primary/10 disabled:opacity-50"
                      >
                        {rejected ? "Fix and resubmit" : "Edit"}
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => remove(item)}
                        className="rounded-lg border border-danger/40 px-3 py-1.5 text-xs font-medium text-danger hover:bg-danger/10 disabled:opacity-50"
                      >
                        Delete
                      </button>
                    </>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
