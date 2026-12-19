import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Trash2, X } from "lucide-react";
import SearchSelect from "../SearchSelect";
import DateInput from "../ui/datePicker/DateInput";
import { confirmDialog, promptDialog } from "../ui/dialog/dialogService";
import {
  addAdjustmentLine,
  deleteAdjustmentLine,
  editAdjustmentRun,
  getAdjustmentRun,
  transitionAdjustmentRun,
} from "../../api/payroll/payrollAdjustments";
import { ADJ_STATUS_STYLE, adjStatusLabel } from "../../utils/payroll/adjustmentStatus";

// Pay Runs -> a paid run -> Adjustment #N: late items (pahabol) paid right
// away instead of waiting for the next payroll. The paid run stays as it
// is. Draft (Prepare adds lines) -> For Approval (Approve) -> Approved
// (Release marks paid) -> Paid; the employee then sees it on My Payslips.

const peso = (v) =>
  `₱${Number(v || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const errorText = (e) => e?.response?.data?.detail || "Something went wrong.";
const fmtDay = (d) =>
  d
    ? new Date(`${d.slice(0, 10)}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" })
    : "—";
const input =
  "w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-primary focus:outline-none";

const EMPTY_LINE = { employee: null, kind: "ADD", description: "", amount: "" };

export default function AdjustmentRunModal({ runId, onClose, onChanged }) {
  const [run, setRun] = useState(null);
  const [line, setLine] = useState(EMPTY_LINE);
  const [busy, setBusy] = useState(false);
  const [payDate, setPayDate] = useState("");
  const [note, setNote] = useState("");

  const take = (data) => {
    setRun(data);
    setPayDate(data.pay_date || "");
    setNote(data.note || "");
  };

  useEffect(() => {
    getAdjustmentRun(runId)
      .then(take)
      .catch((e) => {
        toast.error(errorText(e));
        onClose();
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [runId]);

  const act = async (fn, okText) => {
    try {
      setBusy(true);
      const data = await fn();
      take(data);
      if (okText) toast.success(okText);
      onChanged?.();
      return true;
    } catch (e) {
      toast.error(errorText(e));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const addLine = async () => {
    if (!line.employee) return toast.error("Pick the employee.");
    if (!line.description.trim()) return toast.error("Say what it's for (e.g. Late trip Dec 14).");
    if (!(Number(line.amount) > 0)) return toast.error("Enter an amount above 0.");
    const ok = await act(() =>
      addAdjustmentLine(runId, {
        employee_id: line.employee.id,
        kind: line.kind,
        description: line.description.trim(),
        amount: Number(line.amount),
      }),
    );
    if (ok) setLine({ ...EMPTY_LINE, employee: line.employee });
  };

  const move = async (action, label, needsNote = false, confirmText = null) => {
    let reason = null;
    if (needsNote) {
      reason = await promptDialog("Reason:");
      if (reason === null) return;
      if (!reason.trim()) return toast.error("Please give a reason.");
    } else if (confirmText && !(await confirmDialog(confirmText))) {
      return;
    }
    await act(() => transitionAdjustmentRun(runId, action, reason), label);
  };

  const draft = run?.status === "DRAFT";
  const can = run?.can || {};
  const changedHeader = run && ((run.pay_date || "") !== payDate || (run.note || "") !== note);

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && !busy && onClose()}
    >
      <div className="flex max-h-[92vh] w-full max-w-3xl flex-col rounded-t-2xl border border-border bg-surface text-fg shadow-2xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <h2 className="flex flex-wrap items-center gap-2 text-lg font-bold">
              {run ? run.label : "Adjustment"}
              {run && (
                <span className={`rounded-full px-2.5 py-0.5 text-xs font-semibold ${ADJ_STATUS_STYLE[run.status] || ""}`}>
                  {adjStatusLabel(run.status)}
                </span>
              )}
            </h2>
            {run && (
              <p className="text-xs text-fg-subtle">
                {run.department} · {fmtDay(run.parent.period_start)} – {fmtDay(run.parent.period_end)} · paid run
                stays as it is
              </p>
            )}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-fg-muted hover:bg-surface-hover hover:text-fg"
          >
            <X size={18} />
          </button>
        </div>

        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
          {!run ? (
            <p className="text-sm text-fg-subtle">Loading...</p>
          ) : (
            <>
              {run.return_note && draft && (
                <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">Returned: {run.return_note}</p>
              )}

              <div className="grid gap-3 sm:grid-cols-[12rem_1fr_auto] sm:items-end">
                <label className="text-sm">
                  <span className="mb-1 block text-xs font-medium text-fg-muted">Pay date</span>
                  <DateInput value={payDate} onChange={setPayDate} disabled={!draft || !can.prepare} className={input} />
                </label>
                <label className="text-sm">
                  <span className="mb-1 block text-xs font-medium text-fg-muted">Note</span>
                  <input
                    value={note}
                    maxLength={255}
                    disabled={!draft || !can.prepare}
                    onChange={(e) => setNote(e.target.value)}
                    placeholder="e.g. Late trips approved after payday"
                    className={input}
                  />
                </label>
                {draft && can.prepare && changedHeader && (
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => act(() => editAdjustmentRun(runId, payDate, note), "Saved.")}
                    className="rounded-lg border border-border px-3 py-2 text-sm hover:bg-surface-hover disabled:opacity-50"
                  >
                    Save
                  </button>
                )}
              </div>

              <div className="overflow-x-auto rounded-xl border border-border">
                <table className="w-full min-w-[560px] text-sm">
                  <thead className="bg-surface-hover text-left text-xs text-fg-muted">
                    <tr>
                      <th className="px-3 py-2 font-medium">Employee</th>
                      <th className="px-3 py-2 font-medium">For</th>
                      <th className="px-3 py-2 text-right font-medium">Amount</th>
                      <th className="px-3 py-2" />
                    </tr>
                  </thead>
                  <tbody>
                    {run.lines.length === 0 ? (
                      <tr>
                        <td colSpan={4} className="px-3 py-5 text-center text-fg-subtle">
                          No lines yet. Add each late item below.
                        </td>
                      </tr>
                    ) : (
                      run.lines.map((l) => (
                        <tr key={l.id} className="border-t border-border">
                          <td className="px-3 py-2 font-medium">{l.employee}</td>
                          <td className="px-3 py-2 text-fg-muted">{l.description}</td>
                          <td
                            className={`px-3 py-2 text-right tabular-nums ${l.kind === "DEDUCT" ? "text-danger" : "text-success"}`}
                          >
                            {l.kind === "DEDUCT" ? "−" : "+"}
                            {peso(l.amount)}
                          </td>
                          <td className="px-3 py-2 text-right">
                            {draft && can.prepare && (
                              <button
                                type="button"
                                disabled={busy}
                                onClick={() => act(() => deleteAdjustmentLine(runId, l.id))}
                                aria-label="Remove line"
                                className="rounded p-1 text-fg-subtle hover:bg-danger/10 hover:text-danger"
                              >
                                <Trash2 size={14} />
                              </button>
                            )}
                          </td>
                        </tr>
                      ))
                    )}
                  </tbody>
                  <tfoot>
                    <tr className="border-t border-border bg-surface-hover font-semibold">
                      <td colSpan={2} className="px-3 py-2">
                        Total · {run.employee_count} employee{run.employee_count === 1 ? "" : "s"}
                      </td>
                      <td className="px-3 py-2 text-right tabular-nums">{peso(run.total)}</td>
                      <td />
                    </tr>
                  </tfoot>
                </table>
              </div>

              {draft && can.prepare && (
                <div className="grid gap-2 rounded-xl border border-primary/30 bg-primary/5 p-3 sm:grid-cols-[minmax(0,1.3fr)_8rem_minmax(0,1.5fr)_8rem_auto] sm:items-end">
                  <label className="text-sm">
                    <span className="mb-1 block text-xs font-medium text-fg-muted">Employee</span>
                    <SearchSelect
                      value={line.employee}
                      options={run.employees}
                      getOptionLabel={(e) => e?.name || ""}
                      getOptionValue={(e) => e?.id}
                      onChange={(e) => setLine({ ...line, employee: e })}
                      placeholder="On this pay run"
                    />
                  </label>
                  <label className="text-sm">
                    <span className="mb-1 block text-xs font-medium text-fg-muted">Type</span>
                    <select value={line.kind} onChange={(e) => setLine({ ...line, kind: e.target.value })} className={input}>
                      <option value="ADD">+ Addition</option>
                      <option value="DEDUCT">− Deduction</option>
                    </select>
                  </label>
                  <label className="text-sm">
                    <span className="mb-1 block text-xs font-medium text-fg-muted">For</span>
                    <input
                      value={line.description}
                      maxLength={255}
                      onChange={(e) => setLine({ ...line, description: e.target.value })}
                      placeholder="e.g. Late trip ST-24610169 Dec 6"
                      className={input}
                    />
                  </label>
                  <label className="text-sm">
                    <span className="mb-1 block text-xs font-medium text-fg-muted">Amount</span>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      inputMode="decimal"
                      value={line.amount}
                      onChange={(e) => setLine({ ...line, amount: e.target.value })}
                      className={input}
                    />
                  </label>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={addLine}
                    className="rounded-lg bg-primary px-3 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
                  >
                    Add
                  </button>
                </div>
              )}

              {run.log?.length > 0 && (
                <details className="rounded-xl border border-border px-3 py-2 text-xs text-fg-muted">
                  <summary className="cursor-pointer font-medium">History ({run.log.length})</summary>
                  <ul className="mt-2 space-y-1">
                    {run.log.map((entry, i) => (
                      <li key={i}>
                        <span className="font-medium text-fg">{entry.action.replace("_", " ")}</span> →{" "}
                        {adjStatusLabel(entry.status)} · {entry.by} ·{" "}
                        {new Date(entry.at).toLocaleString("en-PH", { timeZone: "Asia/Manila" })}
                        {entry.note ? ` · ${entry.note}` : ""}
                      </li>
                    ))}
                  </ul>
                </details>
              )}
            </>
          )}
        </div>

        {run && (
          <div className="flex flex-wrap justify-end gap-2 border-t border-border px-5 py-3">
            {draft && can.prepare && (
              <>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => move("cancel", "Adjustment cancelled.", false, "Cancel this adjustment run?")}
                  className="rounded-xl border border-border px-4 py-2 text-sm text-danger hover:bg-danger/10 disabled:opacity-50"
                >
                  Cancel run
                </button>
                <button
                  type="button"
                  disabled={busy || !run.lines.length}
                  onClick={() => move("submit", "Sent for approval.")}
                  className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
                >
                  Submit for approval
                </button>
              </>
            )}
            {["FOR_APPROVAL", "APPROVED"].includes(run.status) && can.approve && (
              <button
                type="button"
                disabled={busy}
                onClick={() => move("return", "Returned to draft.", true)}
                className="rounded-xl border border-border px-4 py-2 text-sm hover:bg-surface-hover disabled:opacity-50"
              >
                Return
              </button>
            )}
            {run.status === "FOR_APPROVAL" && can.approve && (
              <button
                type="button"
                disabled={busy}
                onClick={() => move("approve", "Approved.")}
                className="rounded-xl bg-success px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50"
              >
                Approve
              </button>
            )}
            {run.status === "APPROVED" && can.release && (
              <button
                type="button"
                disabled={busy}
                onClick={() =>
                  move("mark_paid", "Marked paid.", false, `Mark ${run.label} paid (${peso(run.total)})? Employees see it on My Payslips.`)
                }
                className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
              >
                Mark paid
              </button>
            )}
          </div>
        )}
      </div>
    </div>
  );
}
