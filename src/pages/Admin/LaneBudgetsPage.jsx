import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Plus, Trash2, X } from "lucide-react";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import SearchInput from "../../components/ui/searchInput/SearchInput";
import { TABLE_HEAD, TABLE_ROW, TABLE_WRAP } from "../../components/ui/table/tableStyles";
import { confirmDialog } from "../../components/ui/dialog/dialogService";
import { matchesSearch } from "../../utils/search";
import {
  createLaneBudget,
  deleteLaneBudget,
  getLaneBudgetOptions,
  getLaneBudgets,
  saveLaneBudgetTolerance,
  searchLaneStores,
  updateLaneBudget,
} from "../../api/adminTripManagement/laneBudgets";
import DateInput from "../../components/ui/datePicker/DateInput";

// Trip Management -> Lane Budgets: the usual trip budget per lane (e.g.
// Wingvan · Coca Cola T1 · Cebu Plant -> Bohol offshore). Dispatch copies
// the matching row onto the trip; a trip budget within it (+ tolerance)
// needs no approval; the fuel request issuer sees its usual liters.
// Backend: app/api/admin/lane_budgets.py, app/services/lane_budgets.py.

const peso = (v) =>
  `₱${Number(v || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const todayPH = () => new Date(Date.now() + 8 * 3600 * 1000).toISOString().slice(0, 10);
const inputCls =
  "w-full rounded-lg border border-border bg-background px-2.5 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary/30";
const blankLine = (category = "") => ({ key: Math.random(), category, description: "", amount: "" });

function LaneForm({ row, options, categories, onClose, onSaved }) {
  const [form, setForm] = useState(() => ({
    name: row?.name || "",
    truck_type_id: row?.truck_type_id || "",
    customer_tier_id: row?.customer_tier_id || "",
    origin_store_id: row?.origin_store_id || "",
    destination_area: row?.destination_area || "",
    destination_store: row?.destination_store_id ? { id: row.destination_store_id, name: row.destination_store } : null,
    fuel_liters: row?.fuel_liters ?? "",
    effective_from: row?.effective_from || todayPH(),
    is_active: row ? row.is_active : true,
    notes: row?.notes || "",
  }));
  const [lines, setLines] = useState(() =>
    row?.lines?.length
      ? row.lines.map((l) => ({ key: Math.random(), category: l.category, description: l.description || "", amount: String(l.amount) }))
      : ["fuel", "toll", "food", "parking"].map(blankLine),
  );
  const [storeQ, setStoreQ] = useState("");
  const [storeHits, setStoreHits] = useState([]);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (storeQ.trim().length < 2) return undefined;
    let alive = true;
    const t = setTimeout(() => {
      searchLaneStores(storeQ.trim())
        .then((rows) => alive && setStoreHits(rows || []))
        .catch(() => alive && setStoreHits([]));
    }, 250);
    return () => {
      alive = false;
      clearTimeout(t);
    };
  }, [storeQ]);

  const set = (field, value) => setForm((f) => ({ ...f, [field]: value }));
  const setLine = (key, field, value) => setLines((prev) => prev.map((l) => (l.key === key ? { ...l, [field]: value } : l)));
  const total = lines.reduce((s, l) => s + Number(l.amount || 0), 0);

  const save = async () => {
    const filled = lines.filter((l) => l.category && l.amount !== "");
    if (!form.origin_store_id && !form.destination_area && !form.destination_store) {
      return toast.error("Set the lane: an origin, a destination area or a location.");
    }
    if (!filled.length) return toast.error("Add at least one budget line with an amount.");
    const payload = {
      name: form.name,
      truck_type_id: form.truck_type_id ? Number(form.truck_type_id) : null,
      customer_tier_id: form.customer_tier_id ? Number(form.customer_tier_id) : null,
      origin_store_id: form.origin_store_id ? Number(form.origin_store_id) : null,
      destination_area: form.destination_store ? null : form.destination_area || null,
      destination_store_id: form.destination_store?.id || null,
      fuel_liters: form.fuel_liters === "" ? null : Number(form.fuel_liters),
      lines: filled.map((l) => ({ category: l.category, description: l.description, amount: Number(l.amount) })),
      effective_from: form.effective_from,
      is_active: form.is_active,
      notes: form.notes,
    };
    try {
      setSaving(true);
      if (row) await updateLaneBudget(row.id, payload);
      else await createLaneBudget(payload);
      toast.success(row ? "Lane budget saved. Trips already dispatched keep theirs." : "Lane budget added.");
      await onSaved();
      onClose();
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Couldn't save the lane budget.");
    } finally {
      setSaving(false);
    }
  };

  const select = (field, list, placeholder) => (
    <select value={form[field]} onChange={(e) => set(field, e.target.value)} className={inputCls}>
      <option value="">{placeholder}</option>
      {list.map((o) => (
        <option key={o.id} value={o.id}>
          {o.name}
        </option>
      ))}
    </select>
  );

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 sm:items-center sm:p-4">
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-t-2xl border border-border bg-surface text-fg shadow-2xl sm:rounded-2xl">
        <div className="flex items-center justify-between border-b border-border px-5 py-4">
          <h2 className="text-base font-semibold">{row ? "Edit lane budget" : "New lane budget"}</h2>
          <button type="button" onClick={onClose} aria-label="Close" className="rounded-lg p-1.5 text-fg-muted hover:bg-surface-hover">
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4 text-sm">
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-fg-muted">Name (optional)</span>
            <input value={form.name} onChange={(e) => set("name", e.target.value)} placeholder="e.g. Wingvan T1 offshore -- Cebu Plant to Bohol" className={inputCls} />
          </label>

          <div>
            <p className="mb-1 text-xs font-semibold text-fg-muted">Lane (blank = any)</p>
            <div className="grid gap-2 sm:grid-cols-2">
              {select("truck_type_id", options.truck_types || [], "Any truck type")}
              {select("customer_tier_id", options.tiers || [], "Any customer tier")}
              {select("origin_store_id", options.origins || [], "Any origin")}
              <div>
                {form.destination_store ? (
                  <div className="flex items-center justify-between gap-2 rounded-lg border border-primary/40 bg-primary/5 px-2.5 py-2">
                    <span className="truncate">{form.destination_store.name}</span>
                    <button type="button" onClick={() => set("destination_store", null)} className="text-xs font-semibold text-primary hover:underline">
                      Change
                    </button>
                  </div>
                ) : (
                  <select value={form.destination_area} onChange={(e) => set("destination_area", e.target.value)} className={inputCls}>
                    <option value="">Any destination area</option>
                    {(options.areas || []).map((a) => (
                      <option key={a} value={a}>
                        {a}
                      </option>
                    ))}
                  </select>
                )}
              </div>
            </div>
            {!form.destination_store && (
              <div className="relative mt-2">
                <input
                  value={storeQ}
                  onChange={(e) => setStoreQ(e.target.value)}
                  placeholder="Or one exact location (search)"
                  className={inputCls}
                />
                {storeQ.trim().length >= 2 && storeHits.length > 0 && (
                  <div className="absolute z-10 mt-1 max-h-48 w-full overflow-y-auto rounded-lg border border-border bg-surface shadow-lg">
                    {storeHits.map((s) => (
                      <button
                        key={s.id}
                        type="button"
                        onClick={() => {
                          set("destination_store", s);
                          setStoreQ("");
                          setStoreHits([]);
                        }}
                        className="block w-full px-3 py-2 text-left text-sm hover:bg-surface-hover"
                      >
                        {s.name}
                        {s.area && <span className="ml-1 text-xs text-fg-subtle">· {s.area}</span>}
                      </button>
                    ))}
                  </div>
                )}
              </div>
            )}
          </div>

          <div>
            <p className="mb-1 text-xs font-semibold text-fg-muted">Budget lines</p>
            <div className="space-y-2">
              {lines.map((l) => (
                <div key={l.key} className="grid grid-cols-[1fr_auto] gap-2 sm:grid-cols-[150px_1fr_120px_auto]">
                  <select value={l.category} onChange={(e) => setLine(l.key, "category", e.target.value)} className={`${inputCls} col-span-2 sm:col-span-1`}>
                    <option value="">Category</option>
                    {categories.map((c) => (
                      <option key={c.value} value={c.value}>
                        {c.label}
                      </option>
                    ))}
                  </select>
                  <input value={l.description} onChange={(e) => setLine(l.key, "description", e.target.value)} placeholder="Basis (e.g. Round trip, vessel)" className={`${inputCls} col-span-2 sm:col-span-1`} />
                  <input type="number" min="0" step="0.01" value={l.amount} onChange={(e) => setLine(l.key, "amount", e.target.value)} placeholder="Amount" className={inputCls} />
                  <button type="button" onClick={() => setLines((p) => p.filter((x) => x.key !== l.key))} disabled={lines.length === 1} className="rounded-lg p-2 text-fg-muted hover:bg-danger/10 hover:text-danger disabled:opacity-30" aria-label="Remove line">
                    <Trash2 size={16} />
                  </button>
                </div>
              ))}
            </div>
            <div className="mt-2 flex items-center justify-between">
              <button type="button" onClick={() => setLines((p) => [...p, blankLine()])} className="flex items-center gap-1 text-sm font-medium text-primary hover:underline">
                <Plus size={15} /> Add line
              </button>
              <span className="font-semibold">Total {peso(total)}</span>
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-3">
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-fg-muted">Usual fuel (liters)</span>
              <input type="number" min="0" step="0.01" value={form.fuel_liters} onChange={(e) => set("fuel_liters", e.target.value)} placeholder="e.g. 110" className={inputCls} />
            </label>
            <label className="block">
              <span className="mb-1 block text-xs font-medium text-fg-muted">Effective from</span>
              <DateInput value={form.effective_from} onChange={(value) => set("effective_from", value)} className={inputCls} />
            </label>
            <label className="flex items-end gap-2 pb-2">
              <input type="checkbox" checked={form.is_active} onChange={(e) => set("is_active", e.target.checked)} />
              <span className="text-sm">Active</span>
            </label>
          </div>
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-fg-muted">Notes</span>
            <input value={form.notes} onChange={(e) => set("notes", e.target.value)} placeholder="e.g. Vessel rate as of Dec 2026" className={inputCls} />
          </label>
          {row?.trips_using > 0 && (
            <p className="rounded-lg bg-warning/10 px-3 py-2 text-xs text-warning">
              {row.trips_using} trip(s) already use this lane budget. They keep the budget they were dispatched with.
            </p>
          )}
        </div>
        <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
          <button type="button" onClick={onClose} className="rounded-xl border border-border px-4 py-2 text-sm font-medium text-fg-muted hover:bg-surface-hover">
            Cancel
          </button>
          <button type="button" onClick={save} disabled={saving} className="rounded-xl bg-primary px-5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50">
            {saving ? "Saving..." : "Save"}
          </button>
        </div>
      </div>
    </div>
  );
}

export default function LaneBudgetsPage() {
  const [data, setData] = useState(null);
  const [options, setOptions] = useState({});
  const [editing, setEditing] = useState(null); // row, or {} for new
  const [search, setSearch] = useState("");
  const [showOff, setShowOff] = useState(false);
  const [tolerance, setTolerance] = useState("");

  const load = async () => {
    try {
      const res = await getLaneBudgets();
      setData(res);
      setTolerance(String(res.tolerance_pct));
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Couldn't load lane budgets.");
    }
  };

  useEffect(() => {
    getLaneBudgets()
      .then((res) => {
        setData(res);
        setTolerance(String(res.tolerance_pct));
      })
      .catch((err) => toast.error(err?.response?.data?.detail || "Couldn't load lane budgets."));
    getLaneBudgetOptions().then(setOptions).catch(() => setOptions({}));
  }, []);

  const rows = useMemo(
    () =>
      (data?.rows || [])
        .filter((r) => showOff || r.is_active)
        .filter((r) => matchesSearch(search, r.name, r.lane, r.truck_type, r.customer_tier, r.origin, r.destination_area, r.destination_store)),
    [data, search, showOff],
  );

  const remove = async (row) => {
    if (!(await confirmDialog(`Remove the lane budget "${row.name || row.lane}"?`))) return;
    try {
      const res = await deleteLaneBudget(row.id);
      toast.success(res.message);
      load();
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Couldn't remove it.");
    }
  };

  const saveTolerance = async () => {
    try {
      const res = await saveLaneBudgetTolerance(Number(tolerance));
      toast.success(`Tolerance set to ${res.tolerance_pct}%.`);
      load();
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Couldn't save the tolerance.");
    }
  };

  return (
    <div className="space-y-5">
      <SectionTabs group="Trip Management" />

      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-fg">Lane Budgets</h1>
          <p className="mt-1 max-w-3xl text-sm text-fg-subtle">
            The usual trip budget per lane: fuel, tolls, meals, parking, shipping. Dispatch copies the matching lane onto
            the trip. A trip budget within it plus the tolerance goes straight to Finance; above it, or with no lane
            budget, the Org Chart heads approve. Fuel requests show the lane&apos;s usual liters to the issuer.
          </p>
        </div>
        {data?.can_edit && (
          <button type="button" onClick={() => setEditing({})} className="flex items-center gap-1.5 rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover">
            <Plus size={16} /> New lane budget
          </button>
        )}
      </div>

      {data && (
        <div className="flex flex-wrap items-center gap-3 rounded-xl border border-border bg-surface px-4 py-3 text-sm">
          <span className="text-fg-muted">Allowed above the lane budget without approval:</span>
          {data.can_set_tolerance ? (
            <>
              <input type="number" min="0" max="100" step="0.5" value={tolerance} onChange={(e) => setTolerance(e.target.value)} className="w-20 rounded-lg border border-border bg-background px-2 py-1 text-sm" aria-label="Tolerance percent" />
              <span>%</span>
              {Number(tolerance) !== data.tolerance_pct && (
                <button type="button" onClick={saveTolerance} className="rounded-lg bg-primary px-3 py-1 text-xs font-semibold text-primary-foreground">
                  Save
                </button>
              )}
            </>
          ) : (
            <b>{data.tolerance_pct}%</b>
          )}
        </div>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <SearchInput value={search} onChange={setSearch} placeholder="Search lane, truck type, tier" />
        <label className="flex items-center gap-2 text-sm text-fg-muted">
          <input type="checkbox" checked={showOff} onChange={(e) => setShowOff(e.target.checked)} /> Show inactive
        </label>
      </div>

      <div className={TABLE_WRAP}>
        <table className="w-full min-w-[860px] text-sm">
          <thead className={TABLE_HEAD}>
            <tr>
              <th className="px-4 py-3 text-left">Lane</th>
              <th className="px-4 py-3 text-left">Budget lines</th>
              <th className="px-4 py-3 text-right">Total</th>
              <th className="px-4 py-3 text-right">Usual fuel</th>
              <th className="px-4 py-3 text-left">From</th>
              <th className="px-4 py-3 text-right">Trips</th>
              {data?.can_edit && <th className="px-4 py-3" />}
            </tr>
          </thead>
          <tbody>
            {!data ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-fg-subtle">Loading...</td>
              </tr>
            ) : rows.length === 0 ? (
              <tr>
                <td colSpan={7} className="px-4 py-8 text-center text-fg-subtle">
                  No lane budgets yet. Add the first one, e.g. Wingvan · T1 · Cebu Plant → Bohol.
                </td>
              </tr>
            ) : (
              rows.map((r) => (
                <tr key={r.id} className={`${TABLE_ROW} ${r.is_active ? "" : "opacity-60"}`}>
                  <td className="px-4 py-3 align-top">
                    <p className="font-semibold text-fg">{r.name || r.lane}</p>
                    {r.name && <p className="text-xs text-fg-subtle">{r.lane}</p>}
                    {!r.is_active && <span className="mt-1 inline-block rounded-full bg-surface-active px-2 py-0.5 text-[11px]">Inactive</span>}
                    {r.notes && <p className="mt-0.5 text-xs text-fg-subtle">{r.notes}</p>}
                  </td>
                  <td className="px-4 py-3 align-top text-xs text-fg-muted">
                    {r.lines.map((l, i) => (
                      <p key={i}>
                        {l.category_label}
                        {l.description ? ` · ${l.description}` : ""}: <span className="tabular-nums text-fg">{peso(l.amount)}</span>
                      </p>
                    ))}
                  </td>
                  <td className="px-4 py-3 text-right align-top font-semibold tabular-nums">{peso(r.total)}</td>
                  <td className="px-4 py-3 text-right align-top tabular-nums">{r.fuel_liters != null ? `${r.fuel_liters} L` : "-"}</td>
                  <td className="px-4 py-3 align-top whitespace-nowrap">{r.effective_from}</td>
                  <td className="px-4 py-3 text-right align-top tabular-nums">{r.trips_using}</td>
                  {data.can_edit && (
                    <td className="px-4 py-3 text-right align-top whitespace-nowrap">
                      <button type="button" onClick={() => setEditing(r)} className="rounded-lg px-2 py-1 text-xs font-semibold text-primary hover:bg-primary/10">
                        Edit
                      </button>
                      <button type="button" onClick={() => remove(r)} className="rounded-lg px-2 py-1 text-xs font-semibold text-danger hover:bg-danger/10">
                        Remove
                      </button>
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {editing && (
        <LaneForm
          row={editing.id ? editing : null}
          options={options}
          categories={data?.categories || []}
          onClose={() => setEditing(null)}
          onSaved={load}
        />
      )}
    </div>
  );
}
