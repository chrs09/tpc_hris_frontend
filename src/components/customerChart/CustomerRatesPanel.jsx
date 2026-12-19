import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { History, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import DateInput from "../ui/datePicker/DateInput";
import { confirmDialog } from "../ui/dialog/dialogService";
import RateHistoryModal from "../tripMaintenance/RateHistoryModal";
import {
  createTripRateRule,
  deleteTripRateRule,
  getTripRateRules,
  updateTripRateRule,
} from "../../api/adminTripManagement/tripRateRules";

// Customer Chart -> customer -> Rates: the customer's own driver / helper
// rates by trip category (or any) and truck type (or any), each from an
// effective date. A trip for this customer pays these first -- before any
// Driver Rates lane or the category's own rate (app/services/trip_rates.py).
// A rate left blank falls back to the lane / category; a blank allowance /
// other counts as 0. Rates in a locked payroll can't change: a new rate
// with a later date replaces them.

const errorText = (error) => error?.response?.data?.detail || "Something went wrong.";
const input =
  "w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-primary focus:outline-none";
const peso = (v) =>
  v == null ? "—" : `₱${Number(v).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const fmtDay = (d) =>
  new Date(`${d}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
const nextDay = (d) => {
  const t = new Date(`${d}T00:00:00`);
  t.setDate(t.getDate() + 1);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
};

const RATES = [
  ["driver_first_trip_rate", "Driver 1st (basic)"],
  ["driver_allowance", "Driver allowance"],
  ["driver_other", "Driver other"],
  ["driver_next_trip_rate", "Driver next"],
  ["helper_first_trip_rate", "Helper 1st"],
  ["helper_next_trip_rate", "Helper next"],
];
const EMPTY = {
  trip_rate_profile_id: "",
  truck_type_id: "",
  effective_from: "",
  notes: "",
  ...Object.fromEntries(RATES.map(([k]) => [k, ""])),
};
const prevDay = (d) => {
  const t = new Date(`${d}T00:00:00`);
  t.setDate(t.getDate() - 1);
  return `${t.getFullYear()}-${String(t.getMonth() + 1).padStart(2, "0")}-${String(t.getDate()).padStart(2, "0")}`;
};
const todayPH = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
const HISTORY_RATES = [
  ...RATES,
  ["driver_next_other", "Driver next other"],
  ["helper_first_other", "Helper 1st other"],
  ["helper_next_other", "Helper next other"],
];
const HISTORY_LABELS = {
  category: "Category",
  truck: "Truck",
  from: "Customer",
  to: "To",
  effective_from: "Effective",
  notes: "Notes",
  ...Object.fromEntries(HISTORY_RATES),
};
const historyValue = (key, value) => {
  const blank = value === null || value === undefined || value === "";
  if (HISTORY_RATES.some(([k]) => k === key)) return blank ? "lane / category" : peso(value);
  if (key === "effective_from") return blank ? "-" : fmtDay(value);
  if (key === "notes") return blank ? "(none)" : value;
  return blank ? "Any" : String(value);
};
const sameRow = (a, b) =>
  (a.trip_rate_profile_id ?? null) === (b.trip_rate_profile_id ?? null) &&
  (a.truck_type_id ?? null) === (b.truck_type_id ?? null);

const num = (v) => (v === "" || v == null ? null : Number(v));
const driverTotal = (r) =>
  r.driver_first_trip_rate == null
    ? null
    : Number(r.driver_first_trip_rate) + Number(r.driver_allowance || 0) + Number(r.driver_other || 0);

export default function CustomerRatesPanel({ customer, canEdit }) {
  const [data, setData] = useState(null);
  const [form, setForm] = useState(null); // { id?, ...EMPTY }
  const [saving, setSaving] = useState(false);
  const [historyId, setHistoryId] = useState(null);

  const load = useCallback(
    () =>
      getTripRateRules(customer.id)
        .then(setData)
        .catch((e) => toast.error(errorText(e))),
    [customer.id],
  );
  useEffect(() => {
    load();
  }, [load]);

  const lockedUntil = data?.locked_until;
  const isLocked = (r) => lockedUntil && r.effective_from <= lockedUntil;
  const categories = data?.options?.categories || [];
  const trucks = data?.options?.truck_types || [];

  const openNew = (from) =>
    setForm({
      ...EMPTY,
      ...(from
        ? {
            trip_rate_profile_id: from.trip_rate_profile_id ?? "",
            truck_type_id: from.truck_type_id ?? "",
            ...Object.fromEntries(RATES.map(([k]) => [k, from[k] ?? ""])),
          }
        : {}),
      effective_from: lockedUntil ? nextDay(lockedUntil) : "",
    });
  const openEdit = (r) =>
    isLocked(r)
      ? openNew(r)
      : setForm({
          id: r.id,
          trip_rate_profile_id: r.trip_rate_profile_id ?? "",
          truck_type_id: r.truck_type_id ?? "",
          effective_from: r.effective_from,
          notes: r.notes || "",
          ...Object.fromEntries(RATES.map(([k]) => [k, r[k] ?? ""])),
        });

  const save = async () => {
    if (form.driver_first_trip_rate === "") {
      toast.error("Enter the Driver 1st rate.");
      return;
    }
    if (!form.effective_from) {
      toast.error("Pick the effective date.");
      return;
    }
    if (lockedUntil && form.effective_from <= lockedUntil) {
      toast.error(`Payroll is locked up to ${fmtDay(lockedUntil)}. Pick a later date.`);
      return;
    }
    const payload = {
      customer_id: customer.id,
      trip_rate_profile_id: form.trip_rate_profile_id ? Number(form.trip_rate_profile_id) : null,
      truck_type_id: form.truck_type_id ? Number(form.truck_type_id) : null,
      effective_from: form.effective_from,
      notes: form.notes.trim() || null,
      ...Object.fromEntries(RATES.map(([k]) => [k, num(form[k])])),
    };
    try {
      setSaving(true);
      if (form.id) await updateTripRateRule(form.id, payload);
      else await createTripRateRule(payload);
      toast.success("Customer rate saved.");
      setForm(null);
      await load();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setSaving(false);
    }
  };

  const remove = async (r) => {
    if (!(await confirmDialog("Delete this customer rate? Trips go back to the lane / category rate."))) return;
    try {
      await deleteTripRateRule(r.id);
      toast.success("Customer rate deleted.");
      await load();
    } catch (e) {
      toast.error(errorText(e));
    }
  };

  const rules = data?.rules || [];

  // The rate's category + truck periods, newest first (for History).
  const periodsOf = (rule) => {
    if (!rule) return [];
    const now = todayPH();
    const sorted = rules
      .filter((r) => sameRow(r, rule))
      .sort((a, b) => (a.effective_from < b.effective_from ? -1 : 1));
    const current = [...sorted].reverse().find((r) => r.effective_from <= now) || sorted[0];
    return sorted
      .map((r, i) => {
        const locked = isLocked(r);
        return {
          ...r,
          until: sorted[i + 1] ? prevDay(sorted[i + 1].effective_from) : null,
          locked,
          status:
            r.effective_from > now ? "Upcoming" : r === current ? "Current" : locked ? "Locked" : "Past",
        };
      })
      .reverse();
  };

  return (
    <section className="space-y-3 rounded-2xl border border-border p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h3 className="text-sm font-semibold text-fg">Customer rates</h3>
          <p className="text-xs text-fg-subtle">
            Paid first on {customer.name}&apos;s trips, before lane and category rates. Blank = the
            lane / category rate.
          </p>
        </div>
        {canEdit && !form && (
          <button
            type="button"
            onClick={() => openNew(null)}
            className="flex items-center gap-1 rounded-xl border border-dashed border-border px-3 py-1.5 text-sm text-fg-muted hover:border-primary hover:text-primary"
          >
            <Plus size={14} /> Add rate
          </button>
        )}
      </div>

      {!data ? (
        <p className="text-sm text-fg-subtle">Loading...</p>
      ) : rules.length === 0 && !form ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-5 text-center text-sm text-fg-subtle">
          No customer rates. Trips use the lane / category rate.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border">
          <table className="w-full min-w-[640px] text-sm">
            <thead className="bg-surface-hover text-left text-xs text-fg-muted">
              <tr>
                <th className="px-3 py-2 font-medium">Category · Truck</th>
                <th className="px-3 py-2 text-right font-medium">Driver 1st</th>
                <th className="px-3 py-2 text-right font-medium">Driver next</th>
                <th className="px-3 py-2 text-right font-medium">Helper 1st</th>
                <th className="px-3 py-2 text-right font-medium">Helper next</th>
                <th className="px-3 py-2 font-medium">From</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {rules.map((r) => (
                <tr key={r.id} className="border-t border-border">
                  <td className="px-3 py-2">
                    <p className="font-medium">{r.trip_rate_profile || "Any category"}</p>
                    <p className="text-xs text-fg-subtle">{r.truck_type || "Any truck"}</p>
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">
                    {peso(driverTotal(r))}
                    {(r.driver_allowance || r.driver_other) > 0 && (
                      <p className="text-[11px] text-fg-subtle">
                        {Number(r.driver_first_trip_rate).toFixed(2)} + {Number(r.driver_allowance || 0).toFixed(2)} +{" "}
                        {Number(r.driver_other || 0).toFixed(2)}
                      </p>
                    )}
                  </td>
                  <td className="px-3 py-2 text-right tabular-nums">{peso(r.driver_next_trip_rate)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{peso(r.helper_first_trip_rate)}</td>
                  <td className="px-3 py-2 text-right tabular-nums">{peso(r.helper_next_trip_rate)}</td>
                  <td className="whitespace-nowrap px-3 py-2">
                    <span className="inline-flex items-center gap-1">
                      {isLocked(r) && <Lock size={12} className="text-fg-subtle" aria-label="Locked by payroll" />}
                      {fmtDay(r.effective_from)}
                    </span>
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    <button
                      type="button"
                      onClick={() => setHistoryId(r.id)}
                      title="Periods and changes"
                      aria-label="History"
                      className="rounded p-1 text-fg-subtle hover:bg-surface-hover hover:text-primary"
                    >
                      <History size={14} />
                    </button>
                    {canEdit && (
                      <>
                        <button
                          type="button"
                          onClick={() => openEdit(r)}
                          title={isLocked(r) ? "Locked by payroll: add a new rate period" : "Edit"}
                          aria-label="Edit"
                          className="rounded p-1 text-fg-subtle hover:bg-surface-hover hover:text-primary"
                        >
                          <Pencil size={14} />
                        </button>
                        {!isLocked(r) && (
                          <button
                            type="button"
                            onClick={() => remove(r)}
                            title="Delete"
                            aria-label="Delete"
                            className="rounded p-1 text-fg-subtle hover:bg-danger/10 hover:text-danger"
                          >
                            <Trash2 size={14} />
                          </button>
                        )}
                      </>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {form && (
        <div className="space-y-3 rounded-xl border border-primary/30 bg-primary/5 p-4">
          <p className="text-sm font-semibold">
            {form.id ? "Edit customer rate" : "New customer rate"}
            {lockedUntil && (
              <span className="ml-2 text-xs font-normal text-fg-subtle">
                Payroll locked up to {fmtDay(lockedUntil)}
              </span>
            )}
          </p>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              <span className="mb-1 block text-xs font-medium text-fg-muted">Trip category</span>
              <select
                value={form.trip_rate_profile_id}
                onChange={(e) => setForm({ ...form, trip_rate_profile_id: e.target.value })}
                className={input}
              >
                <option value="">Any category</option>
                {categories.map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                    {c.is_active ? "" : " (archived)"}
                  </option>
                ))}
              </select>
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-xs font-medium text-fg-muted">Truck type</span>
              <select
                value={form.truck_type_id}
                onChange={(e) => setForm({ ...form, truck_type_id: e.target.value })}
                className={input}
              >
                <option value="">Any truck</option>
                {trucks.map((t) => (
                  <option key={t.id} value={t.id}>
                    {t.name}
                  </option>
                ))}
              </select>
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3 sm:grid-cols-3">
            {RATES.map(([key, label]) => (
              <label key={key} className="text-sm">
                <span className="mb-1 block text-xs font-medium text-fg-muted">
                  {label}
                  {key === "driver_first_trip_rate" && <span className="text-danger"> *</span>}
                </span>
                <input
                  type="number"
                  min="0"
                  step="0.01"
                  inputMode="decimal"
                  value={form[key]}
                  onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                  className={input}
                />
              </label>
            ))}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="text-sm">
              <span className="mb-1 block text-xs font-medium text-fg-muted">Effective date *</span>
              <DateInput
                value={form.effective_from}
                min={lockedUntil ? nextDay(lockedUntil) : undefined}
                onChange={(value) => setForm({ ...form, effective_from: value })}
                className={input}
              />
            </label>
            <label className="text-sm">
              <span className="mb-1 block text-xs font-medium text-fg-muted">Notes</span>
              <input
                value={form.notes}
                maxLength={255}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                className={input}
                placeholder="e.g. Contract rate 2027"
              />
            </label>
          </div>
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setForm(null)}
              disabled={saving}
              className="rounded-xl border border-border px-4 py-2 text-sm hover:bg-surface-hover disabled:opacity-50"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={save}
              disabled={saving}
              className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
            >
              {saving ? "Saving..." : "Save rate"}
            </button>
          </div>
        </div>
      )}

      <RateHistoryModal
        isOpen={Boolean(historyId)}
        onClose={() => setHistoryId(null)}
        rule={rules.find((r) => r.id === historyId)}
        labels={HISTORY_LABELS}
        formatValue={historyValue}
        periods={periodsOf(rules.find((r) => r.id === historyId))}
        rateFields={HISTORY_RATES}
        formatDate={fmtDay}
      />
    </section>
  );
}
