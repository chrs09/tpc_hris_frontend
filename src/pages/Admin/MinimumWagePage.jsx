import { useEffect, useState } from "react";
import toast from "react-hot-toast";
import { Pencil, Plus, Trash2 } from "lucide-react";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import DateInput from "../../components/ui/datePicker/DateInput";
import StatusPill from "../../components/ui/statusPill/StatusPill";
import { confirmDialog } from "../../components/ui/dialog/dialogService";
import { TABLE_HEAD, TABLE_ROW, TABLE_WRAP } from "../../components/ui/table/tableStyles";
import { usePageCanEdit } from "../../hooks/usePageCanEdit";
import {
  addMinimumWage,
  deleteMinimumWage,
  getMinimumWages,
  updateMinimumWage,
  wageOn,
} from "../../api/minimumWages";
import { getPhilhealthSettings } from "../../api/govContributions";

// Administrator -> Minimum Wage: minimum daily wage by effective date.
// Payroll uses the one in effect on a cutoff's end date -- PhilHealth for
// per-trip drivers / helpers is wage x 313 / 12.

const peso = (n) =>
  `₱${Number(n || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const fmtDate = (s) =>
  new Date(`${s}T00:00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });

const BLANK = { effective_date: "", daily_wage: "", area: "Class A Cities", note: "" };

export default function MinimumWagePage() {
  const canEdit = usePageCanEdit();
  const [wages, setWages] = useState([]);
  const [loading, setLoading] = useState(true);
  const [factor, setFactor] = useState(313);
  const [form, setForm] = useState(null); // null = closed; { id?, ...fields }
  const [saving, setSaving] = useState(false);

  const load = async () => {
    try {
      setWages(await getMinimumWages());
    } catch {
      toast.error("Couldn't load the minimum wages.");
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    const run = async () => {
      await load();
      try {
        const s = await getPhilhealthSettings();
        if (s?.factor) setFactor(Number(s.factor));
      } catch {
        /* keep 313 */
      }
    };
    run();
  }, []);

  const current = wageOn(wages, todayISO());

  const save = async () => {
    const payload = {
      effective_date: form.effective_date,
      daily_wage: Number(form.daily_wage),
      area: form.area,
      note: form.note,
    };
    if (!payload.effective_date || !(payload.daily_wage > 0)) {
      toast.error("Enter the start date and a daily wage.");
      return;
    }
    try {
      setSaving(true);
      if (form.id) await updateMinimumWage(form.id, payload);
      else await addMinimumWage(payload);
      toast.success(form.id ? "Minimum wage updated." : "Minimum wage added.");
      setForm(null);
      await load();
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Couldn't save.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (w) => {
    const ok = await confirmDialog(
      `Delete the ${peso(w.daily_wage)} minimum wage starting ${fmtDate(w.effective_date)}? Payroll falls back to the one before it for those cutoffs.`,
    );
    if (!ok) return;
    try {
      await deleteMinimumWage(w.id);
      toast.success("Deleted.");
      await load();
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Couldn't delete.");
    }
  };

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <SectionTabs group="Administrator" />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-bold text-fg">Minimum Wage</h1>
          <p className="max-w-2xl text-sm text-fg-subtle">
            The minimum daily wage and the date it starts. Payroll uses the one in effect on a
            cutoff's last day. PhilHealth for per-trip drivers and helpers is this wage × {factor} ÷ 12.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={() => setForm({ ...BLANK })}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground"
          >
            <Plus size={16} /> Add minimum wage
          </button>
        )}
      </div>

      {current && (
        <div className="rounded-2xl border border-border bg-surface p-4">
          <p className="text-sm text-fg-muted">In effect today</p>
          <p className="text-3xl font-bold text-fg">{peso(current.daily_wage)} / day</p>
          <p className="text-xs text-fg-subtle">
            Since {fmtDate(current.effective_date)}
            {current.area ? ` · ${current.area}` : ""} · PhilHealth MBS{" "}
            {peso((current.daily_wage * factor) / 12)}
          </p>
        </div>
      )}

      <div className={TABLE_WRAP}>
        <table className="w-full text-sm">
          <thead className={TABLE_HEAD}>
            <tr>
              <th className="px-4 py-3 text-left">Starts</th>
              <th className="px-4 py-3 text-right">Daily wage</th>
              <th className="px-4 py-3 text-right">PhilHealth MBS (× {factor} ÷ 12)</th>
              <th className="px-4 py-3 text-left">Area</th>
              <th className="px-4 py-3 text-left">Note</th>
              <th className="px-4 py-3 text-left">Status</th>
              <th className="px-4 py-3 text-left">Last changed by</th>
              {canEdit && <th className="px-4 py-3 text-right">Actions</th>}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-fg-subtle">Loading...</td>
              </tr>
            ) : wages.length === 0 ? (
              <tr>
                <td colSpan={8} className="px-4 py-8 text-center text-fg-subtle">
                  No minimum wage yet. Add one so payroll can work out PhilHealth for per-trip staff.
                </td>
              </tr>
            ) : (
              wages.map((w) => {
                const status =
                  w.effective_date > todayISO() ? "Upcoming" : current?.id === w.id ? "Current" : "Past";
                return (
                  <tr key={w.id} className={TABLE_ROW}>
                    <td className="px-4 py-3 font-medium text-fg">{fmtDate(w.effective_date)}</td>
                    <td className="px-4 py-3 text-right font-semibold text-fg">{peso(w.daily_wage)}</td>
                    <td className="px-4 py-3 text-right text-fg-muted">{peso((w.daily_wage * factor) / 12)}</td>
                    <td className="px-4 py-3 text-fg-muted">{w.area || "—"}</td>
                    <td className="px-4 py-3 text-fg-muted">{w.note || "—"}</td>
                    <td className="px-4 py-3">
                      <StatusPill
                        tone={status === "Current" ? "success" : status === "Upcoming" ? "primary" : "neutral"}
                      >
                        {status}
                      </StatusPill>
                    </td>
                    <td className="px-4 py-3 text-xs text-fg-subtle">{w.updated_by || "—"}</td>
                    {canEdit && (
                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() =>
                              setForm({
                                id: w.id,
                                effective_date: w.effective_date,
                                daily_wage: String(w.daily_wage),
                                area: w.area || "",
                                note: w.note || "",
                              })
                            }
                            className="rounded-lg border border-border p-1.5 text-fg-muted hover:text-fg"
                            title="Edit"
                          >
                            <Pencil size={14} />
                          </button>
                          <button
                            type="button"
                            onClick={() => remove(w)}
                            className="rounded-lg border border-border p-1.5 text-red-500 hover:bg-red-500/10"
                            title="Delete"
                          >
                            <Trash2 size={14} />
                          </button>
                        </div>
                      </td>
                    )}
                  </tr>
                );
              })
            )}
          </tbody>
        </table>
      </div>

      {form && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-surface p-5 shadow-xl">
            <h2 className="text-lg font-semibold text-fg">
              {form.id ? "Edit minimum wage" : "Add minimum wage"}
            </h2>
            <div className="mt-4 space-y-3">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-fg-muted">Starts on</span>
                <DateInput
                  value={form.effective_date}
                  onChange={(v) => setForm((p) => ({ ...p, effective_date: v }))}
                  className="w-full"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-fg-muted">Daily wage (₱)</span>
                <input
                  type="number"
                  step="0.01"
                  min="0"
                  value={form.daily_wage}
                  onChange={(e) => setForm((p) => ({ ...p, daily_wage: e.target.value }))}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-fg"
                />
                {Number(form.daily_wage) > 0 && (
                  <span className="mt-1 block text-xs text-fg-subtle">
                    PhilHealth MBS: {form.daily_wage} × {factor} ÷ 12 ={" "}
                    {peso((Number(form.daily_wage) * factor) / 12)}
                  </span>
                )}
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-fg-muted">Area</span>
                <input
                  value={form.area}
                  onChange={(e) => setForm((p) => ({ ...p, area: e.target.value }))}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-fg"
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-fg-muted">Note (optional)</span>
                <input
                  value={form.note}
                  placeholder="e.g. Wage Order No."
                  onChange={(e) => setForm((p) => ({ ...p, note: e.target.value }))}
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-fg"
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setForm(null)}
                className="rounded-lg border border-border px-4 py-2 text-sm text-fg-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={save}
                disabled={saving}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
              >
                {saving ? "Saving..." : form.id ? "Save changes" : "Add minimum wage"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
