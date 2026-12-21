import { useCallback, useEffect, useMemo, useState } from "react";
import { toast } from "react-hot-toast";
import { Trash2 } from "lucide-react";
import DateInput from "../ui/datePicker/DateInput";
import { confirmDialog } from "../ui/dialog/dialogService";
import { addCarryRate, deleteCarryRate, getCarryRates } from "../../api/adminTripManagement/tripRateRules";

// Trip Categories -> a category with "Succeeding trips that day pay this
// category's next rate" (e.g. KA): what each other category's trip pays when
// it follows a first trip of this category. Dated -- a change starts from
// its date, past trips keep the old rate, locked payroll days can't change.
// A category not listed pays this category's next rate. Blank part = this
// category's own next part. Backend: app/api/tripProfile/trip_carry_rates.py.

const PARTS = [
  ["driver_next_basic", "Driver Next"],
  ["driver_next_other", "Driver Next Other"],
  ["helper_next_basic", "Helper Next"],
  ["helper_next_other", "Helper Next Other"],
];
const EMPTY = { next_profile_ids: [], effective_from: "", driver_next_basic: "", driver_next_other: "", helper_next_basic: "", helper_next_other: "", notes: "" };
const input =
  "w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-primary focus:outline-none";
const peso = (v) => `₱${Number(v || 0).toLocaleString("en-PH", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
const shortDate = (d) =>
  d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" }) : "";
const todayPh = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

export default function SucceedingRatesPanel({ profile, categories }) {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(EMPTY);
  const [saving, setSaving] = useState(false);

  // This category's own next rate (what an unlisted / blank part pays).
  const own = profile.current_rates || profile;
  const fallback = {
    driver_next_basic: own.driver_next_basic_rate ?? own.driver_next_trip_rate,
    driver_next_other: own.driver_next_other,
    helper_next_basic: own.helper_next_basic_rate ?? own.helper_next_trip_rate,
    helper_next_other: own.helper_next_other,
  };

  const load = useCallback(() => {
    getCarryRates(profile.id)
      .then(setData)
      .catch(() => setData({ rows: [], locked_until: null }));
  }, [profile.id]);
  useEffect(() => {
    load();
  }, [load]);

  // In effect today per category, and what's coming.
  const current = useMemo(() => {
    const today = todayPh();
    const byCat = {};
    (data?.rows || []).forEach((r) => {
      if (r.effective_from <= today) byCat[r.next_profile_id] = r;
    });
    return Object.values(byCat).sort((a, b) => (a.next_profile_name || "").localeCompare(b.next_profile_name || ""));
  }, [data]);

  const options = categories
    .filter((c) => c.id !== profile.id && c.is_active)
    .map((c) => ({ value: c.id, label: c.profile_name }));

  const value = (row, key) => (row[key] ?? fallback[key]) || 0;
  const total = (row, who) => Number(value(row, `${who}_next_basic`)) + Number(value(row, `${who}_next_other`));

  const add = async () => {
    if (!form.next_profile_ids.length) return toast.error("Tick at least one succeeding trip category.");
    if (!form.effective_from) return toast.error("Pick the date the rate takes effect.");
    const num = (v) => (String(v ?? "").trim() === "" ? null : Number(v));
    const parts = Object.fromEntries(PARTS.map(([k]) => [k, num(form[k])]));
    if (Object.values(parts).every((v) => v === null)) return toast.error("Fill at least one rate.");
    setSaving(true);
    try {
      await addCarryRate({ first_profile_id: profile.id, next_profile_ids: form.next_profile_ids, effective_from: form.effective_from, notes: form.notes, ...parts });
      toast.success(
        form.next_profile_ids.length === 1
          ? "Succeeding trip rate saved."
          : `Saved for ${form.next_profile_ids.length} categories.`,
      );
      setForm(EMPTY);
      load();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Couldn't save.");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (row) => {
    if (!(await confirmDialog(`Remove the ${row.next_profile_name} rate from ${shortDate(row.effective_from)}?`))) return;
    try {
      await deleteCarryRate(row.id);
      toast.success("Removed.");
      load();
    } catch (e) {
      toast.error(e?.response?.data?.detail || "Couldn't remove.");
    }
  };

  const locked = data?.locked_until;
  return (
    <div className="space-y-3 rounded-xl border border-border p-3">
      <div>
        <h4 className="text-sm font-semibold text-fg">Succeeding trip rates after {profile.profile_name}</h4>
        <p className="text-xs text-fg-subtle">
          What a trip of another category pays when it follows a {profile.profile_name} first trip that day. A
          category not listed pays {profile.profile_name}'s next rate (driver {peso(total(fallback, "driver"))}, helper{" "}
          {peso(total(fallback, "helper"))}). Saved right away -- no need to press Save.
        </p>
      </div>

      {data === null ? (
        <p className="text-xs text-fg-subtle">Loading...</p>
      ) : current.length === 0 ? (
        <p className="rounded-lg border border-dashed border-border px-3 py-2 text-xs text-fg-subtle">
          None set -- every succeeding trip pays {profile.profile_name}'s next rate.
        </p>
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead className="text-fg-subtle">
              <tr>
                <th className="py-1 text-left font-medium">Succeeding trip</th>
                <th className="py-1 text-right font-medium">Driver next</th>
                <th className="py-1 text-right font-medium">Helper next</th>
                <th className="py-1 text-right font-medium">Since</th>
              </tr>
            </thead>
            <tbody>
              {current.map((r) => (
                <tr key={r.id} className="border-t border-border">
                  <td className="py-1.5 font-medium text-fg">{r.next_profile_name}</td>
                  <td className="py-1.5 text-right tabular-nums">{peso(total(r, "driver"))}</td>
                  <td className="py-1.5 text-right tabular-nums">{peso(total(r, "helper"))}</td>
                  <td className="py-1.5 text-right text-fg-subtle">{shortDate(r.effective_from)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <div className="space-y-2 rounded-lg bg-surface-hover/50 p-2">
        <p className="text-xs font-semibold text-fg">Set a rate</p>
        {/* Several categories at once: each gets the same amounts and date. */}
        <div>
          <div className="mb-1 flex items-center justify-between text-xs text-fg-muted">
            <span>Succeeding trip categories ({form.next_profile_ids.length} ticked)</span>
            <span className="flex gap-2">
              <button
                type="button"
                onClick={() => setForm((f) => ({ ...f, next_profile_ids: options.map((o) => o.value) }))}
                className="font-semibold text-primary hover:underline"
              >
                All
              </button>
              <button
                type="button"
                onClick={() => setForm((f) => ({ ...f, next_profile_ids: [] }))}
                className="font-semibold text-fg-muted hover:underline"
              >
                None
              </button>
            </span>
          </div>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Succeeding trip categories">
            {options.map((o) => {
              const on = form.next_profile_ids.includes(o.value);
              return (
                <button
                  key={o.value}
                  type="button"
                  aria-pressed={on}
                  onClick={() =>
                    setForm((f) => ({
                      ...f,
                      next_profile_ids: on
                        ? f.next_profile_ids.filter((id) => id !== o.value)
                        : [...f.next_profile_ids, o.value],
                    }))
                  }
                  className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                    on ? "border-primary bg-primary/15 text-primary" : "border-border text-fg-muted hover:bg-surface-hover"
                  }`}
                >
                  {on ? "✓ " : ""}
                  {o.label}
                </button>
              );
            })}
          </div>
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          <DateInput
            value={form.effective_from}
            onChange={(v) => setForm((f) => ({ ...f, effective_from: v }))}
            placeholder="Effective date"
            className={`${input} sm:col-span-2`}
          />
          {PARTS.map(([key, text]) => (
            <label key={key} className="text-xs text-fg-muted" htmlFor={`carry-${key}`}>
              {text}
              <input
                id={`carry-${key}`}
                type="number"
                min="0"
                step="0.01"
                inputMode="decimal"
                placeholder={`Blank = ${peso(fallback[key])}`}
                value={form[key]}
                onChange={(e) => setForm((f) => ({ ...f, [key]: e.target.value }))}
                className={`${input} mt-1`}
              />
            </label>
          ))}
        </div>
        <input
          aria-label="Note"
          placeholder="Note (optional)"
          value={form.notes}
          onChange={(e) => setForm((f) => ({ ...f, notes: e.target.value }))}
          className={input}
        />
        <div className="flex justify-end">
          <button
            type="button"
            onClick={add}
            disabled={saving}
            className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-50"
          >
            {saving ? "Saving..." : "Add rate"}
          </button>
        </div>
      </div>

      {data?.rows?.length > 0 && (
        <details className="text-xs">
          <summary className="cursor-pointer font-semibold text-fg">History ({data.rows.length})</summary>
          <ul className="mt-2 space-y-1.5">
            {[...data.rows].reverse().map((r) => {
              const isLocked = locked && r.effective_from <= locked;
              return (
                <li key={r.id} className="flex flex-wrap items-center gap-x-2 gap-y-0.5 border-t border-border pt-1.5">
                  <span className="font-medium text-fg">{shortDate(r.effective_from)}</span>
                  <span className="text-fg">{r.next_profile_name}</span>
                  <span className="text-fg-muted">
                    driver {peso(total(r, "driver"))} · helper {peso(total(r, "helper"))}
                  </span>
                  <span className="text-fg-subtle">
                    by {r.created_by || "--"}
                    {r.notes ? ` · ${r.notes}` : ""}
                  </span>
                  {isLocked ? (
                    <span className="ml-auto text-fg-subtle" title="Payroll is locked for this date">
                      Locked
                    </span>
                  ) : (
                    <button type="button" onClick={() => remove(r)} className="ml-auto text-danger" aria-label="Remove">
                      <Trash2 size={14} />
                    </button>
                  )}
                </li>
              );
            })}
          </ul>
        </details>
      )}
    </div>
  );
}
