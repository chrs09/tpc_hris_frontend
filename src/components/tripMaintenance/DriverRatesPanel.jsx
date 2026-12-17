import { useEffect, useMemo, useState } from "react";
import { Download, History, Lock, Pencil, Plus, Trash2 } from "lucide-react";
import RateHistoryModal from "./RateHistoryModal";
import { exportDriverRates } from "../../utils/trips/tripRatesExcel";
import { toast } from "react-hot-toast";
import MaintenanceModal from "./MaintenanceModal";
import SearchSelect from "../SearchSelect";
import SearchInput from "../ui/searchInput/SearchInput";
import { confirmDialog } from "../ui/dialog/dialogService";
import {
  createTripRateRule,
  deleteTripRateRule,
  getTripRateRules,
  updateTripRateRule,
} from "../../api/adminTripManagement/tripRateRules";
import { matchesSearch } from "../../utils/search";
import DateInput from "../ui/datePicker/DateInput";

// Driver / helper rates that depend on the trip itself: category, truck
// type and lane (origin -> destination area), each from an effective
// date. How a trip picks its rate: tpc_hris_backend/app/services/trip_rates.py.

const RATE_FIELDS = [
  ["driver_first_trip_rate", "Driver 1st"],
  ["driver_allowance", "Driver allowance"],
  ["driver_other", "Driver other"],
  ["driver_next_trip_rate", "Driver next"],
  ["driver_next_other", "Driver next other"],
  ["helper_first_trip_rate", "Helper 1st"],
  ["helper_first_other", "Helper other"],
  ["helper_next_trip_rate", "Helper next"],
  ["helper_next_other", "Helper next other"],
  // 2-helper categories when only 1 helper goes.
  ["one_helper_driver_first_trip_rate", "1 helper: driver 1st"],
  ["one_helper_driver_allowance", "1 helper: driver allowance"],
  ["one_helper_driver_other", "1 helper: driver other"],
  ["one_helper_driver_next_trip_rate", "1 helper: driver next"],
  ["one_helper_driver_next_other", "1 helper: driver next other"],
  ["one_helper_first_trip_rate", "1 helper: 1st"],
  ["one_helper_first_other", "1 helper: other"],
  ["one_helper_next_trip_rate", "1 helper: next"],
  ["one_helper_next_other", "1 helper: next other"],
];

const today = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

const EMPTY_FORM = {
  trip_rate_profile_id: null,
  truck_type_id: null,
  origin_store_id: null,
  // To: an area (every outlet in it) or one exact outlet.
  destination_area: "",
  destination_store_id: null,
  driver_first_trip_rate: "",
  driver_allowance: "",
  driver_other: "",
  driver_next_trip_rate: "",
  driver_next_other: "",
  helper_first_trip_rate: "",
  helper_first_other: "",
  helper_next_trip_rate: "",
  helper_next_other: "",
  one_helper_first_trip_rate: "",
  one_helper_first_other: "",
  one_helper_next_trip_rate: "",
  one_helper_next_other: "",
  one_helper_driver_first_trip_rate: "",
  one_helper_driver_allowance: "",
  one_helper_driver_other: "",
  one_helper_driver_next_trip_rate: "",
  one_helper_driver_next_other: "",
  effective_from: today(),
  notes: "",
};

const ANY = { id: null, name: "Any" };

const peso = (value) =>
  value === null || value === undefined
    ? null
    : new Intl.NumberFormat("en-PH", {
        style: "currency",
        currency: "PHP",
        minimumFractionDigits: 0,
      }).format(value);

const formatDate = (iso) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-PH", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });

// The day after a YYYY-MM-DD date.
const nextDay = (iso) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + 1);
  return d.toISOString().slice(0, 10);
};

// The day before a YYYY-MM-DD date.
const prevDay = (iso) => {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - 1);
  return d.toISOString().slice(0, 10);
};

// Rates with the same category, truck, from and to are one lane; each of
// its rows is a period, from its effective date to the day before the next.
const laneKey = (r) =>
  [
    r.trip_rate_profile_id,
    r.truck_type_id,
    r.origin_store_id,
    r.destination_area || "",
    r.destination_store_id,
  ].join("|");

// History labels and values.
const HISTORY_LABELS = {
  category: "Category",
  truck: "Truck",
  from: "From",
  to: "To",
  effective_from: "Effective",
  notes: "Notes",
  ...Object.fromEntries(RATE_FIELDS),
};
const isRateField = (key) => RATE_FIELDS.some(([k]) => k === key);
const historyValue = (key, value) => {
  const blank = value === null || value === undefined || value === "";
  if (isRateField(key)) return blank ? "category" : peso(value);
  if (key === "effective_from") return blank ? "-" : formatDate(value);
  if (key === "notes") return blank ? "(none)" : value;
  return blank ? "Any" : String(value);
};

export default function DriverRatesPanel({ canEdit }) {
  const [rules, setRules] = useState([]);
  const [options, setOptions] = useState({
    categories: [],
    truck_types: [],
    origins: [],
    destinations: [],
    areas: [],
  });
  const [lockedUntil, setLockedUntil] = useState(null);
  const [search, setSearch] = useState("");
  const [showModal, setShowModal] = useState(false);
  const [editing, setEditing] = useState(null);
  const [form, setForm] = useState(EMPTY_FORM);
  const [saving, setSaving] = useState(false);
  // History modal: { rule } for one lane, { rule: null } for everything.
  const [history, setHistory] = useState(null);
  // Editing a locked lane: the new period starts after the lock.
  const [newPeriodOf, setNewPeriodOf] = useState(null);

  const load = async () => {
    try {
      const data = await getTripRateRules();
      setRules(data.rules || []);
      setOptions(data.options || {});
      setLockedUntil(data.locked_until);
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Failed to load driver rates");
    }
  };

  useEffect(() => {
    load();
  }, []);

  const isLocked = (rule) => Boolean(lockedUntil && rule.effective_from <= lockedUntil);

  const filtered = useMemo(
    () =>
      rules.filter((rule) =>
        matchesSearch(
          search,
          rule.trip_rate_profile,
          rule.truck_type,
          rule.origin_store,
          rule.destination_area,
          rule.destination_store,
          rule.notes,
        ),
      ),
    [rules, search],
  );

  // One row per lane: the period in effect today (or the first upcoming
  // one), with all its periods for the Periods window.
  const lanes = useMemo(() => {
    const now = today();
    const groups = new Map();
    for (const rule of filtered) {
      const key = laneKey(rule);
      if (!groups.has(key)) groups.set(key, []);
      groups.get(key).push(rule);
    }
    const list = [...groups.entries()].map(([key, group]) => {
      const sorted = [...group].sort((a, b) =>
        a.effective_from < b.effective_from ? -1 : a.effective_from > b.effective_from ? 1 : 0,
      );
      const current =
        [...sorted].reverse().find((r) => r.effective_from <= now) || sorted[0];
      const periods = sorted
        .map((rule, i) => {
          const locked = Boolean(lockedUntil && rule.effective_from <= lockedUntil);
          const status =
            rule.effective_from > now
              ? "Upcoming"
              : rule === current
                ? "Current"
                : locked
                  ? "Locked"
                  : "Past";
          return {
            ...rule,
            until: sorted[i + 1] ? prevDay(sorted[i + 1].effective_from) : null,
            locked,
            status,
          };
        })
        .reverse();
      const upcoming = sorted.filter((r) => r.effective_from > now);
      return { key, current, periods, upcoming };
    });
    return list.sort((a, b) =>
      a.current.effective_from < b.current.effective_from
        ? 1
        : a.current.effective_from > b.current.effective_from
          ? -1
          : b.current.id - a.current.id,
    );
  }, [filtered, lockedUntil]);

  const openNew = () => {
    setEditing(null);
    setNewPeriodOf(null);
    setForm({ ...EMPTY_FORM, effective_from: today() });
    setShowModal(true);
  };

  const ruleForm = (rule) => ({
    trip_rate_profile_id: rule.trip_rate_profile_id,
    truck_type_id: rule.truck_type_id,
    origin_store_id: rule.origin_store_id,
    destination_area: rule.destination_area || "",
    destination_store_id: rule.destination_store_id || null,
    ...Object.fromEntries(RATE_FIELDS.map(([key]) => [key, rule[key] ?? ""])),
    effective_from: rule.effective_from,
    notes: rule.notes || "",
  });

  // A locked period stays as paid; editing the lane starts a new period
  // the day after the locked payroll, which wins from that date on.
  const openNewPeriod = (rule) => {
    setEditing(null);
    setNewPeriodOf(rule);
    setForm({ ...ruleForm(rule), effective_from: nextDay(lockedUntil), notes: "" });
    setShowModal(true);
  };

  const openEdit = (rule) => {
    if (isLocked(rule)) {
      openNewPeriod(rule);
      return;
    }
    setNewPeriodOf(null);
    setEditing(rule);
    setForm(ruleForm(rule));
    setShowModal(true);
  };

  const save = async () => {
    const payload = {
      ...form,
      destination_area: form.destination_area.trim() || null,
      notes: form.notes.trim() || null,
      ...Object.fromEntries(
        RATE_FIELDS.map(([key]) => [key, form[key] === "" ? null : Number(form[key])]),
      ),
    };
    if (RATE_FIELDS.every(([key]) => payload[key] === null)) {
      toast.error("Enter at least one rate.");
      return;
    }
    if (!payload.effective_from) {
      toast.error("Pick the date this rate starts.");
      return;
    }
    if (lockedUntil && payload.effective_from <= lockedUntil) {
      toast.error(
        `Payroll is locked up to ${formatDate(lockedUntil)}. Pick ${formatDate(nextDay(lockedUntil))} or later.`,
      );
      return;
    }
    setSaving(true);
    try {
      if (editing) await updateTripRateRule(editing.id, payload);
      else await createTripRateRule(payload);
      toast.success(
        editing ? "Rate updated" : newPeriodOf ? `New period from ${formatDate(payload.effective_from)} added` : "Rate added",
      );
      setShowModal(false);
      await load();
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Failed to save rate");
    } finally {
      setSaving(false);
    }
  };

  const remove = async (rule) => {
    if (!(await confirmDialog("Delete this rate? Trips will use the next matching rate or the category rate."))) {
      return;
    }
    try {
      await deleteTripRateRule(rule.id);
      toast.success("Rate deleted");
      await load();
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Failed to delete rate");
    }
  };

  const pick = (list, id) => list.find((item) => item.id === id) || ANY;
  const categoryOptions = [ANY, ...(options.categories || [])];
  const truckOptions = [ANY, ...(options.truck_types || [])];
  const originOptions = [
    ANY,
    ...(options.origins || []).map((o) => ({
      ...o,
      name: `${o.name} (${o.is_hub ? "hub" : o.is_supplier ? "supplier" : "customer"})`,
    })),
  ];
  // To: any, an area (all its outlets), or one exact outlet.
  const toOptions = [
    { key: "any", label: "Any" },
    ...(options.areas || []).map((area) => ({ key: `area:${area}`, label: `Area: ${area}`, area })),
    ...(options.destinations || []).map((d) => ({
      key: `store:${d.id}`,
      label: `${d.name}${d.area ? ` (${d.area})` : ""}${d.is_hub ? " · hub" : d.is_supplier ? " · supplier" : ""}`,
      storeId: d.id,
    })),
  ];
  const toValue = form.destination_store_id
    ? toOptions.find((o) => o.storeId === form.destination_store_id)
    : form.destination_area
      ? toOptions.find((o) => o.area === form.destination_area) || {
          key: `area:${form.destination_area}`,
          label: `Area: ${form.destination_area}`,
          area: form.destination_area,
        }
      : toOptions[0];
  const lane = (rule) =>
    rule.origin_store_id || rule.destination_area || rule.destination_store_id
      ? `${rule.origin_store || "Any"} → ${
          rule.destination_store || rule.destination_area || "Any"
        }`
      : "Any";

  return (
    <div className="space-y-4">
      <div className="rounded-xl border border-primary/20 bg-primary/5 px-4 py-3 text-sm text-fg-muted">
        <p className="font-semibold text-fg">How a trip gets its rate</p>
        <p className="mt-1">
          Each trip uses the most specific rate below that matches its category, truck and lane, on
          the trip date. Blank fields mean <em>any</em>. A rate left blank keeps the category&apos;s
          own rate. E.g. <strong>Core no helpers + Wingvan = ₱1,000</strong>, and{" "}
          <strong>Core no helpers from Oct 14 = ₱602</strong> for every other truck. Lanes use the
          store&apos;s <em>Area</em> (set it in Customers), or pick one exact outlet. From and To can be any
          location: hub, supplier or customer (e.g. supplier &rarr; customer, customer &rarr;
          supplier, supplier &rarr; supplier).
        </p>
        {lockedUntil && (
          <p className="mt-1 text-xs">
            <Lock size={12} className="mr-1 inline" />
            Payroll is locked up to {formatDate(lockedUntil)}. A lane&apos;s rate up to then stays as
            paid; editing it starts a new period from {formatDate(nextDay(lockedUntil))}, and trips
            from that date use it. Click <History size={12} className="inline" /> on a row to see
            every period of that lane.
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SearchInput value={search} onChange={setSearch} placeholder="Search rates..." />
        <div className="flex-1" />
        <button
          type="button"
          onClick={() => setHistory({ rule: null })}
          className="flex items-center gap-2 rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-fg hover:bg-surface-hover"
        >
          <History size={18} />
          History
        </button>
        <button
          type="button"
          disabled={!filtered.length}
          onClick={() =>
            exportDriverRates(filtered).catch(() => toast.error("Export failed."))
          }
          className="flex items-center gap-2 rounded-lg border border-border bg-surface px-4 py-2 text-sm font-medium text-fg hover:bg-surface-hover disabled:opacity-50"
        >
          <Download size={18} />
          Export
        </button>
        {canEdit && (
          <button
            type="button"
            onClick={openNew}
            className="flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-primary-foreground hover:bg-primary-hover"
          >
            <Plus size={18} />
            Add Rate
          </button>
        )}
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full text-sm text-fg">
          <thead className="bg-surface-hover text-left text-xs text-fg-muted">
            <tr>
              <th className="px-3 py-2">Category</th>
              <th className="px-3 py-2">Truck</th>
              <th className="px-3 py-2">Lane</th>
              {RATE_FIELDS.map(([key, label]) => (
                <th key={key} className="px-3 py-2 text-right">
                  {label}
                </th>
              ))}
              <th className="px-3 py-2">Effective</th>
              <th className="px-3 py-2">Notes</th>
              <th className="px-3 py-2" />
            </tr>
          </thead>
          <tbody>
            {lanes.length === 0 && (
              <tr>
                <td
                  colSpan={RATE_FIELDS.length + 6}
                  className="px-3 py-8 text-center text-fg-subtle"
                >
                  No driver rates yet -- trips use their category&apos;s rate.
                </td>
              </tr>
            )}
            {lanes.map(({ key, current: rule, periods, upcoming }) => {
              const locked = isLocked(rule);
              const isUpcoming = rule.effective_from > today();
              const next = upcoming.find((r) => r.id !== rule.id);
              return (
                <tr key={key} className="border-t border-border">
                  <td className="px-3 py-2">{rule.trip_rate_profile || "Any"}</td>
                  <td className="px-3 py-2">{rule.truck_type || "Any"}</td>
                  <td className="px-3 py-2">{lane(rule)}</td>
                  {RATE_FIELDS.map(([field]) => (
                    <td key={field} className="px-3 py-2 text-right font-semibold">
                      {peso(rule[field]) ?? <span className="font-normal text-fg-subtle">category</span>}
                    </td>
                  ))}
                  <td className="whitespace-nowrap px-3 py-2">
                    {formatDate(rule.effective_from)}
                    {isUpcoming && (
                      <span className="ml-2 rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">
                        Upcoming
                      </span>
                    )}
                    {locked && (
                      <span title="Paid up to the lock date" className="ml-1 inline-flex text-fg-subtle">
                        <Lock size={12} />
                      </span>
                    )}
                    {next && (
                      <div className="text-[11px] text-primary">
                        Next from {formatDate(next.effective_from)}
                      </div>
                    )}
                    {periods.length > 1 && (
                      <button
                        type="button"
                        onClick={() => setHistory({ rule, periods })}
                        className="block text-[11px] text-fg-muted underline hover:text-fg"
                      >
                        {periods.length} periods
                      </button>
                    )}
                  </td>
                  <td className="px-3 py-2 text-xs text-fg-muted">{rule.notes}</td>
                  <td className="whitespace-nowrap px-3 py-2 text-right">
                    <button
                      type="button"
                      title="Periods and history of this lane"
                      onClick={() => setHistory({ rule, periods })}
                      className="rounded-lg p-2 text-fg-muted hover:bg-surface-hover"
                    >
                      <History size={16} />
                    </button>
                    {canEdit && (
                      <button
                        type="button"
                        title={
                          locked
                            ? `Paid up to ${formatDate(lockedUntil)}. Edit to start a new period from ${formatDate(nextDay(lockedUntil))}`
                            : "Edit"
                        }
                        onClick={() => openEdit(rule)}
                        className="rounded-lg p-2 text-primary hover:bg-primary/10"
                      >
                        <Pencil size={16} />
                      </button>
                    )}
                    {canEdit && !locked && (
                      <button
                        type="button"
                        title="Delete"
                        onClick={() => remove(rule)}
                        className="rounded-lg p-2 text-danger hover:bg-danger/10"
                      >
                        <Trash2 size={16} />
                      </button>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      <MaintenanceModal
        isOpen={showModal}
        onClose={() => setShowModal(false)}
        title={editing ? "Edit Driver Rate" : newPeriodOf ? "New Rate Period" : "Add Driver Rate"}
        onSave={save}
        saveLabel={saving ? "Saving..." : "Save"}
      >
        <div className="space-y-4">
          {newPeriodOf ? (
            <p className="rounded-lg bg-primary/5 px-3 py-2 text-xs text-fg-muted">
              <Lock size={12} className="mr-1 inline" />
              This lane&apos;s rate is paid up to {formatDate(lockedUntil)} and stays as it was. The
              rates below start a new period from the date you pick (
              {formatDate(nextDay(lockedUntil))} or later).
            </p>
          ) : (
            <p className="text-xs text-fg-subtle">
              Leave a field on <em>Any</em> to match every trip. Pick only what makes this rate
              different.
            </p>
          )}
          <fieldset
            disabled={Boolean(newPeriodOf)}
            className={`grid grid-cols-1 gap-4 sm:grid-cols-2 ${newPeriodOf ? "pointer-events-none opacity-60" : ""}`}
          >
            <div>
              <label className="mb-1 block text-sm font-medium">Trip category</label>
              <SearchSelect
                value={pick(categoryOptions, form.trip_rate_profile_id)}
                options={categoryOptions}
                getOptionValue={(o) => o.id ?? "any"}
                onChange={(o) => setForm({ ...form, trip_rate_profile_id: o.id })}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Vehicle type</label>
              <SearchSelect
                value={pick(truckOptions, form.truck_type_id)}
                options={truckOptions}
                getOptionValue={(o) => o.id ?? "any"}
                onChange={(o) => setForm({ ...form, truck_type_id: o.id })}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">From (origin)</label>
              <SearchSelect
                value={pick(originOptions, form.origin_store_id)}
                options={originOptions}
                getOptionValue={(o) => o.id ?? "any"}
                onChange={(o) => setForm({ ...form, origin_store_id: o.id })}
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">To (area or outlet)</label>
              <SearchSelect
                value={toValue}
                options={toOptions}
                getOptionLabel={(o) => o?.label || ""}
                getOptionValue={(o) => o?.key}
                onChange={(o) =>
                  setForm({
                    ...form,
                    destination_area: o?.area || "",
                    destination_store_id: o?.storeId || null,
                  })
                }
              />
            </div>
          </fieldset>

          <div className="grid grid-cols-2 gap-4">
            {RATE_FIELDS.map(([key, label]) => (
              <div key={key}>
                <label className="mb-1 block text-sm font-medium">{label}</label>
                <input
                  type="number"
                  min="0"
                  value={form[key]}
                  onChange={(e) => setForm({ ...form, [key]: e.target.value })}
                  placeholder="Category rate"
                  className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-fg"
                />
              </div>
            ))}
          </div>
          <p className="-mt-2 text-xs text-fg-subtle">
            A first trip pays Driver 1st + allowance + other; the other trips pay their rate +
            its other. Blank keeps the category&apos;s, so for an all-in amount put 0 in the
            allowance and other parts. The &quot;1 helper&quot; rates are paid on a 2-helper
            category when only 1 helper goes.
          </p>

          <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block text-sm font-medium">Effective from</label>
              <DateInput
                value={form.effective_from}
                min={lockedUntil ? nextDay(lockedUntil) : undefined}
                onChange={(value) => setForm({ ...form, effective_from: value })}
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-fg"
              />
            </div>
            <div>
              <label className="mb-1 block text-sm font-medium">Notes</label>
              <input
                value={form.notes}
                onChange={(e) => setForm({ ...form, notes: e.target.value })}
                placeholder="e.g. Oct 14 wage increase"
                className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-fg"
              />
            </div>
          </div>
        </div>
      </MaintenanceModal>

      <RateHistoryModal
        isOpen={Boolean(history)}
        onClose={() => setHistory(null)}
        rule={history?.rule}
        labels={HISTORY_LABELS}
        formatValue={historyValue}
        periods={history?.periods || []}
        rateFields={RATE_FIELDS}
        canEdit={canEdit}
        formatDate={formatDate}
        onEditPeriod={(period) => {
          setHistory(null);
          openEdit(period);
        }}
        onDeletePeriod={(period) => {
          setHistory(null);
          remove(period);
        }}
      />
    </div>
  );
}
