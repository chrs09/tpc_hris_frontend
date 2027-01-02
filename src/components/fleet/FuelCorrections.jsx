import { useState } from "react";
import toast from "react-hot-toast";
import StatusPill from "../ui/statusPill/StatusPill";
import { promptDialog } from "../ui/dialog/dialogService";
import useModuleAccess from "../../hooks/useModuleAccess";
import { correctFuelReceipt, decideFuelCorrection } from "../../api/fuelRequests";

// Finance's corrections on a fuel request (Fuel Requests -> Check Receipt /
// View): the form, the approval of one filed after completion, and the log.
// Who: superadmin, or the Org Chart tick "Correct receipt figures
// (Finance)". Issued liters and the receipt photo can't change here.
const CORRECT_KEY = "fleet_management.fuel_correct";

const peso = (n) =>
  n == null
    ? "-"
    : `₱${Number(n).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const litersText = (n) => (n == null ? "-" : `${Number(n)} L`);
const money = (n) => String(Math.round(n * 100) / 100);

const input =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary/30";

const STATUS = {
  applied: ["success", "Applied"],
  pending: ["warning", "Waiting for approval"],
  rejected: ["danger", "Rejected"],
};

// `run(action, message)` saves and refreshes the request.
export default function FuelCorrections({ req, run, busy }) {
  const { canEditModule, isSuperAdmin } = useModuleAccess();
  const canCorrect = canEditModule(CORRECT_KEY);
  const [form, setForm] = useState(null); // { liters, perLiter, amount, reason }

  const rows = req.corrections || [];
  const pending = rows.find((c) => c.status === "pending");
  const completed = req.status === "completed";
  const canFile = canCorrect && !pending && ["receipt_submitted", "completed"].includes(req.status);
  const mine = pending && Number(pending.corrected_by_user_id) === Number(localStorage.getItem("user_id"));
  const canDecide = canCorrect && pending && (isSuperAdmin || !mine);

  if (!rows.length && !canFile) return null;

  const openForm = () =>
    setForm({
      liters: req.actual_liters != null ? String(req.actual_liters) : "",
      perLiter: req.price_per_liter != null ? String(req.price_per_liter) : "",
      amount: req.actual_price != null ? String(req.actual_price) : "",
      reason: "",
    });

  // Liters or price per liter changed -> amount follows; amount typed ->
  // price per liter follows.
  const change = (field, value) =>
    setForm((f) => {
      const next = { ...f, [field]: value };
      const l = Number(next.liters);
      if (field === "amount") {
        if (l > 0 && Number(value) > 0) next.perLiter = money(Number(value) / l);
      } else if (field !== "reason" && l > 0 && Number(next.perLiter) > 0) {
        next.amount = money(l * Number(next.perLiter));
      }
      return next;
    });

  const unchanged =
    form && Number(form.liters) === req.actual_liters && Number(form.amount) === req.actual_price;

  const save = async () => {
    if (!(Number(form.liters) > 0) || !(Number(form.amount) > 0)) {
      toast.error("Enter the liters and the amount from the receipt.");
      return;
    }
    const saved = await run(
      () => correctFuelReceipt(req.id, { liters: form.liters, amount: form.amount, reason: form.reason.trim() }),
      completed && !isSuperAdmin ? "Correction sent for approval." : "Corrected. The original values are kept in the log.",
    );
    if (saved) setForm(null);
  };

  const reject = async () => {
    const note = await promptDialog("Reject this correction? The figures stay as they are. Reason (required):");
    if (note === null) return;
    if (!note.trim()) {
      toast.error("A reason is required.");
      return;
    }
    run(() => decideFuelCorrection(req.id, pending.id, false, note.trim()), "Correction rejected.");
  };

  return (
    <section className="space-y-3 rounded-xl border border-border p-4 text-sm">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Finance corrections</h3>
        {canFile && !form && (
          <button
            type="button"
            onClick={openForm}
            className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold hover:bg-surface-hover"
          >
            Correct liters / amount
          </button>
        )}
      </div>

      {form && canFile && (
        <div className="space-y-3 rounded-lg bg-surface-hover p-3">
          <p className="text-xs text-fg-muted">
            Enter what the receipt shows. The issued {litersText(req.liters)} and the receipt photo don&apos;t change.
            {completed &&
              (isSuperAdmin
                ? " This request is completed, so the change is logged as an adjustment."
                : " This request is completed, so someone else has to approve the correction before it applies.")}
          </p>
          <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
            {[
              ["liters", "Actual liters", litersText(req.actual_liters)],
              ["perLiter", "Price per liter (₱)", peso(req.price_per_liter)],
              ["amount", "Actual amount (₱)", peso(req.actual_price)],
            ].map(([field, label, now]) => (
              <label key={field} className="block">
                <span className="mb-1 block text-xs font-medium text-fg-muted">{label}</span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={form[field]}
                  onChange={(e) => change(field, e.target.value)}
                  className={input}
                />
                <span className="mt-1 block text-xs text-fg-subtle">Now: {now}</span>
              </label>
            ))}
          </div>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-fg-muted">Reason (required)</span>
            <input
              value={form.reason}
              onChange={(e) => change("reason", e.target.value)}
              placeholder="e.g. Incorrect encoding"
              className={input}
            />
          </label>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              disabled={busy}
              onClick={() => setForm(null)}
              className="rounded-lg border border-border px-4 py-2 font-medium hover:bg-surface disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              disabled={busy || unchanged || !form.reason.trim()}
              onClick={save}
              className="rounded-lg bg-primary px-4 py-2 font-semibold text-primary-foreground disabled:opacity-50"
            >
              {busy ? "Saving..." : completed && !isSuperAdmin ? "Send for approval" : "Save correction"}
            </button>
          </div>
        </div>
      )}

      {[...rows].reverse().map((c) => (
        <div key={c.id} className="rounded-lg border border-border p-3">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs text-fg-subtle">
              {c.corrected_by || "-"} · {c.created_at}
              {c.kind === "adjustment" && " · after completion"}
            </p>
            <StatusPill tone={STATUS[c.status]?.[0]}>{STATUS[c.status]?.[1] || c.status}</StatusPill>
          </div>
          <table className="mt-2 w-full text-sm">
            <thead className="text-xs text-fg-subtle">
              <tr>
                <th className="py-1 text-left font-medium">Figure</th>
                <th className="py-1 text-right font-medium">Original</th>
                <th className="py-1 text-right font-medium">Corrected</th>
              </tr>
            </thead>
            <tbody>
              {[
                ["Liters", litersText(c.original_liters), litersText(c.corrected_liters)],
                ["Price per liter", peso(c.original_per_liter), peso(c.corrected_per_liter)],
                ["Amount", peso(c.original_amount), peso(c.corrected_amount)],
              ].map(([label, from, to]) => (
                <tr key={label} className="border-t border-border">
                  <td className="py-1 text-fg-muted">{label}</td>
                  <td className="py-1 text-right text-fg-muted">{from}</td>
                  <td className={`py-1 text-right ${from === to ? "text-fg-muted" : "font-semibold"}`}>{to}</td>
                </tr>
              ))}
            </tbody>
          </table>
          <p className="mt-2">
            <span className="text-fg-subtle">Reason: </span>
            {c.reason}
          </p>
          <p className="text-xs text-fg-subtle">
            Supporting document:{" "}
            {c.receipt_photo_url ? (
              <a href={c.receipt_photo_url} target="_blank" rel="noreferrer" className="font-medium text-primary hover:underline">
                receipt photo
              </a>
            ) : (
              "no receipt photo"
            )}
          </p>
          {c.decided_by && (
            <p className="text-xs text-fg-subtle">
              {c.status === "rejected" ? "Rejected" : "Approved"} by {c.decided_by} · {c.decided_at}
              {c.decision_note ? ` · ${c.decision_note}` : ""}
            </p>
          )}
          {c.status === "pending" &&
            (canDecide ? (
              <div className="mt-3 flex gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={reject}
                  className="rounded-lg border border-danger/30 px-4 py-2 font-medium text-danger hover:bg-danger/10 disabled:opacity-50"
                >
                  Reject
                </button>
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => run(() => decideFuelCorrection(req.id, c.id, true), "Correction approved and applied.")}
                  className="flex-1 rounded-lg bg-success py-2 font-semibold text-success-foreground disabled:opacity-50"
                >
                  Approve correction
                </button>
              </div>
            ) : (
              <p className="mt-2 text-xs text-warning">
                The figures stay as they are until {mine ? "someone else" : "Finance or a superadmin"} approves this.
              </p>
            ))}
        </div>
      ))}
    </section>
  );
}
