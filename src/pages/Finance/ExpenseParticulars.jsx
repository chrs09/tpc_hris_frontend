import { useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { Plus } from "lucide-react";
import {
  chargedToLabel,
  getExpenseCategories,
  getExpenseParticulars,
  saveExpenseParticular,
} from "../../api/expenseSetup";
import SearchSelect from "../../components/SearchSelect";
import SearchInput from "../../components/ui/searchInput/SearchInput";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import StatusPill from "../../components/ui/statusPill/StatusPill";
import Switch from "../../components/ui/switch/Switch";
import { TABLE_HEAD, TABLE_ROW, TABLE_WRAP } from "../../components/ui/table/tableStyles";
import { matchesSearch } from "../../utils/search";

// Same units as the expense form's Unit column.
const UNITS = [
  "Piece", "Unit", "Set", "Box", "Pack", "Bottle", "Can", "Liter",
  "Meter", "Kilogram", "Gram", "Hour", "Day", "Trip", "Job", "Other",
];

const EMPTY = { id: null, name: "", default_unit: "Piece", category_id: null, is_stock_item: false, is_active: true };

const errorText = (error) =>
  error.response?.data?.detail || error.message || "Something went wrong.";

const inputClass =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary/30";

function ParticularForm({ value, categories, saving, onChange, onSave, onCancel }) {
  const set = (field, v) => onChange({ ...value, [field]: v });
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
      className="grid gap-3 md:grid-cols-[minmax(0,1.6fr)_minmax(0,0.8fr)_minmax(0,1.2fr)_auto] md:items-end"
    >
      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-fg-subtle">Item</span>
        <input
          autoFocus
          value={value.name}
          onChange={(e) => set("name", e.target.value)}
          placeholder="e.g. Tire 11R22.5"
          maxLength={150}
          className={inputClass}
        />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-fg-subtle">Unit</span>
        <select
          value={value.default_unit || ""}
          onChange={(e) => set("default_unit", e.target.value || null)}
          className={inputClass}
        >
          <option value="">None</option>
          {UNITS.map((u) => (
            <option key={u} value={u}>
              {u}
            </option>
          ))}
        </select>
      </label>
      <div>
        <span className="mb-1.5 block text-xs font-medium text-fg-subtle">Expense category</span>
        <SearchSelect
          value={categories.find((c) => c.id === value.category_id) || null}
          options={categories}
          getOptionLabel={(c) => (c ? c.name : "")}
          getOptionValue={(c) => c?.id}
          onChange={(c) => set("category_id", c?.id ?? null)}
          placeholder="Pick a category"
        />
      </div>
      <label className="inline-flex h-10 items-center gap-2 text-sm text-fg">
        <Switch
          checked={value.is_stock_item}
          onChange={(v) => set("is_stock_item", v)}
          label="Stock item"
        />
        Stock item
      </label>
      <div className="flex justify-end gap-2 md:col-span-4">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-fg-muted hover:bg-surface-hover"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving || !value.name.trim()}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
        >
          {saving ? "Saving..." : value.id ? "Save item" : "Add item"}
        </button>
      </div>
    </form>
  );
}

// Finance -> Particulars: the common items on expense lines (inventory,
// parts, supplies) with their usual unit and expense category. The expense
// form suggests these and fills a line's unit and charge from them; new
// items can still be typed there. Stock items are kept by the stock keeper
// and issued on Fleet Management -> Stock Issuance.
export default function ExpenseParticulars() {
  const [items, setItems] = useState(null);
  const [categories, setCategories] = useState([]);
  const [canManage, setCanManage] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [show, setShow] = useState("all");
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      setLoadError("");
      const [list, cats] = await Promise.all([
        getExpenseParticulars({ includeInactive: true }),
        getExpenseCategories({ includeInactive: true }),
      ]);
      setItems(list.items);
      setCanManage(list.can_manage);
      setCategories(cats.items.filter((c) => c.is_active));
    } catch (error) {
      setLoadError(errorText(error));
      setItems((prev) => prev || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    try {
      setSaving(true);
      await saveExpenseParticular({
        id: editing.id,
        name: editing.name.trim(),
        default_unit: editing.default_unit || null,
        category_id: editing.category_id ?? null,
        is_stock_item: !!editing.is_stock_item,
      });
      toast.success(editing.id ? "Item saved." : `${editing.name.trim()} added.`);
      setEditing(null);
      await load();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  const quickSave = async (item, changes, message) => {
    try {
      setBusyId(item.id);
      await saveExpenseParticular({ id: item.id, ...changes });
      toast.success(message);
      await load();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusyId(null);
    }
  };

  const visible = useMemo(
    () =>
      (items || []).filter(
        (p) =>
          (show === "all" ||
            (show === "stock" && p.is_stock_item) ||
            (show === "new" && p.from_expense)) &&
          matchesSearch(search, p.name, p.category_name),
      ),
    [items, search, show],
  );

  const fromExpense = (items || []).filter((p) => p.from_expense).length;
  const colSpan = canManage ? 6 : 5;
  const formProps = { categories, saving, onChange: setEditing, onSave: save, onCancel: () => setEditing(null) };

  return (
    <div className="space-y-5">
      <SectionTabs group="Finance" />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-fg">Particulars</h1>
          <p className="mt-1 max-w-[70ch] text-sm text-fg-subtle">
            Common items on expense lines, with their usual unit and category. The expense form
            suggests these and still takes new items. Stock items go to{" "}
            <Link to="/dashboard/admin/stock-issuance" className="font-medium text-primary hover:underline">
              Stock Issuance
            </Link>
            .
          </p>
        </div>
        {canManage && !editing && (
          <button
            type="button"
            onClick={() => setEditing({ ...EMPTY })}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
          >
            <Plus size={16} /> Add item
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <SearchInput value={search} onChange={setSearch} placeholder="Search item..." />
        <div className="inline-flex rounded-lg border border-border bg-background p-0.5">
          {[
            ["all", "All"],
            ["stock", "Stock items"],
            ["new", `Added from expenses${fromExpense ? ` (${fromExpense})` : ""}`],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              aria-pressed={show === key}
              onClick={() => setShow(key)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                show === key ? "bg-primary text-primary-foreground" : "text-fg-muted hover:text-fg"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {editing && !editing.id && (
        <div className="rounded-2xl border border-primary/40 bg-surface p-4">
          <ParticularForm value={editing} {...formProps} />
        </div>
      )}

      {loadError && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-danger/40 bg-danger/10 px-4 py-2.5 text-sm text-danger">
          {loadError}
          <button type="button" onClick={load} className="font-semibold underline">
            Try again
          </button>
        </div>
      )}

      {!items ? (
        <p className="py-10 text-center text-sm text-fg-subtle">Loading...</p>
      ) : (
        <div className={TABLE_WRAP}>
          <table className="w-full text-sm text-fg">
            <thead className={TABLE_HEAD}>
              <tr>
                <th className="px-4 py-3 text-left">Item</th>
                <th className="px-4 py-3 text-left">Unit</th>
                <th className="px-4 py-3 text-left">Category and charge</th>
                <th className="px-4 py-3 text-right">Lines</th>
                <th className="px-4 py-3 text-left">Status</th>
                {canManage && <th className="w-20 px-4 py-3" aria-label="Actions" />}
              </tr>
            </thead>
            <tbody>
              {visible.map((p) =>
                editing?.id === p.id ? (
                  <tr key={p.id} className="border-t border-border bg-surface-hover/40">
                    <td colSpan={colSpan} className="px-4 py-3">
                      <ParticularForm value={editing} {...formProps} />
                    </td>
                  </tr>
                ) : (
                  <tr key={p.id} className={`${TABLE_ROW} ${p.is_active ? "" : "opacity-60"}`}>
                    <td className="px-4 py-3">
                      <p className="font-semibold">{p.name}</p>
                      <p className="flex flex-wrap gap-1.5 pt-0.5">
                        {p.is_stock_item && <StatusPill tone="primary">Stock item</StatusPill>}
                        {p.from_expense && (
                          <StatusPill tone="warning" title="Typed on an expense and charged to stock. Check its unit and category.">
                            Added from an expense
                          </StatusPill>
                        )}
                      </p>
                    </td>
                    <td className="px-4 py-3 text-fg-muted">{p.default_unit || "--"}</td>
                    <td className="px-4 py-3">
                      {p.category_name ? (
                        <>
                          {p.category_name}
                          <span className="text-fg-subtle">
                            {" · "}
                            {p.is_stock_item ? "Stock item" : chargedToLabel(p.category_charged_to)}
                          </span>
                        </>
                      ) : (
                        <span className="text-fg-subtle">No category</span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-fg-muted">{p.line_count || "--"}</td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-2">
                        {canManage && (
                          <Switch
                            checked={p.is_active}
                            disabled={busyId === p.id}
                            label={`${p.name} active`}
                            onChange={(v) =>
                              quickSave(p, { is_active: v }, v ? `${p.name} is suggested again.` : `${p.name} no longer suggested.`)
                            }
                          />
                        )}
                        <StatusPill tone={p.is_active ? "success" : "neutral"}>
                          {p.is_active ? "Active" : "Hidden"}
                        </StatusPill>
                      </span>
                    </td>
                    {canManage && (
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={!!editing}
                          onClick={() => setEditing({ ...p })}
                          className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-fg hover:bg-surface-hover disabled:opacity-40"
                        >
                          Edit
                        </button>
                      </td>
                    )}
                  </tr>
                ),
              )}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={colSpan} className="px-4 py-10 text-center text-fg-subtle">
                    {items.length === 0
                      ? canManage
                        ? "No items yet. Add the common ones with Add item."
                        : "No items yet."
                      : "No items match."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs text-fg-subtle">
        Hidden items aren&apos;t suggested on the expense form; lines that already use them keep
        them. A new item charged to stock on an expense is added here on its own, marked
        &quot;Added from an expense&quot;.
      </p>
    </div>
  );
}
