import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { Plus, X } from "lucide-react";
import {
  CHARGED_TO,
  chargedToLabel,
  getCostCenters,
  getExpenseCategories,
  hasCostCenter,
  saveExpenseCategory,
} from "../../api/expenseSetup";
import { getAssignableUsers } from "../../api/users";
import { ALL_ROLES, roleLabel } from "../../constants/roleAccess";
import SearchSelect from "../../components/SearchSelect";
import SearchInput from "../../components/ui/searchInput/SearchInput";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import StatusPill from "../../components/ui/statusPill/StatusPill";
import Switch from "../../components/ui/switch/Switch";
import { TABLE_HEAD, TABLE_ROW, TABLE_WRAP } from "../../components/ui/table/tableStyles";
import { matchesSearch } from "../../utils/search";

const EMPTY = {
  name: "",
  description: "",
  charged_to: "cost_center",
  cost_center_id: null,
  access_roles: [],
  access_users: [],
  requires_receipt: true,
  is_active: true,
};

const errorText = (error) =>
  error.response?.data?.detail || error.message || "Something went wrong.";

const payloadOf = (c) => ({
  id: c.id,
  name: c.name.trim(),
  description: (c.description || "").trim() || null,
  charged_to: c.charged_to,
  cost_center_id: hasCostCenter(c.charged_to) ? c.cost_center_id ?? null : null,
  access_roles: c.access_roles,
  access_user_ids: c.access_users.map((u) => u.id),
  requires_receipt: !!c.requires_receipt,
  is_active: !!c.is_active,
});

const userName = (u) => u.employee_name || u.username || `User #${u.id}`;

// "Everyone", or the roles and people who may use the category.
function AccessSummary({ category }) {
  const roles = category.access_roles || [];
  const people = category.access_users || [];
  if (!roles.length && !people.length) {
    return <span className="text-fg-subtle">Everyone</span>;
  }
  const parts = [...roles.map(roleLabel), ...people.map((p) => p.name)];
  const shown = parts.slice(0, 3);
  return (
    <span className="text-fg" title={parts.join(", ")}>
      {shown.join(", ")}
      {parts.length > shown.length && (
        <span className="text-fg-subtle"> +{parts.length - shown.length} more</span>
      )}
    </span>
  );
}

const inputClass =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary/30";

// The add / edit form (top of the page for a new category, inside the row
// for an existing one).
function CategoryForm({ value, costCenters, users, saving, onChange, onSave, onCancel }) {
  const set = (field, v) => onChange({ ...value, [field]: v });
  const withCostCenter = hasCostCenter(value.charged_to);
  const centerOptions = costCenters.filter((c) => c.is_active || c.id === value.cost_center_id);
  const pickedIds = new Set(value.access_users.map((u) => u.id));
  const userOptions = users.filter((u) => !pickedIds.has(u.id));

  const toggleRole = (role) =>
    set(
      "access_roles",
      value.access_roles.includes(role)
        ? value.access_roles.filter((r) => r !== role)
        : [...value.access_roles, role],
    );

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
      className="grid gap-5 p-4 md:grid-cols-2"
    >
      <div className="space-y-4">
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-fg-subtle">Category</span>
          <input
            autoFocus
            value={value.name}
            onChange={(e) => set("name", e.target.value)}
            placeholder="e.g. Tires"
            maxLength={100}
            className={inputClass}
          />
        </label>
        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-fg-subtle">Description (optional)</span>
          <input
            value={value.description || ""}
            onChange={(e) => set("description", e.target.value)}
            placeholder="What belongs here"
            maxLength={255}
            className={inputClass}
          />
        </label>

        <fieldset>
          <legend className="mb-1.5 text-xs font-medium text-fg-subtle">Charged to by default</legend>
          <div className="inline-flex flex-wrap rounded-lg border border-border bg-background p-0.5">
            {CHARGED_TO.map((c) => (
              <button
                key={c.value}
                type="button"
                aria-pressed={value.charged_to === c.value}
                onClick={() => set("charged_to", c.value)}
                className={`rounded-md px-3 py-1.5 text-sm font-medium transition-colors ${
                  value.charged_to === c.value
                    ? "bg-primary text-primary-foreground"
                    : "text-fg-muted hover:text-fg"
                }`}
              >
                {c.label}
              </button>
            ))}
          </div>
        </fieldset>

        <label className="block">
          <span className="mb-1.5 block text-xs font-medium text-fg-subtle">
            Cost center{value.charged_to === "stock_item" ? " (optional)" : ""}
          </span>
          {withCostCenter ? (
            <SearchSelect
              value={centerOptions.find((c) => c.id === value.cost_center_id) || null}
              options={centerOptions}
              getOptionLabel={(c) => (c ? c.name : "")}
              getOptionValue={(c) => c?.id}
              onChange={(c) => set("cost_center_id", c?.id ?? null)}
              placeholder="Pick a cost center"
            />
          ) : (
            <p className="rounded-lg border border-dashed border-border px-3 py-2 text-sm text-fg-subtle">
              Not needed: the {chargedToLabel(value.charged_to).toLowerCase()} carries the cost.
            </p>
          )}
        </label>
      </div>

      <div className="space-y-4">
        <fieldset>
          <legend className="text-xs font-medium text-fg-subtle">Who can use it</legend>
          <p className="mb-2 text-xs text-fg-subtle">
            Leave both empty for everyone who encodes expenses.
          </p>
          <div className="flex flex-wrap gap-1.5">
            {ALL_ROLES.map((role) => {
              const on = value.access_roles.includes(role);
              return (
                <button
                  key={role}
                  type="button"
                  aria-pressed={on}
                  onClick={() => toggleRole(role)}
                  className={`rounded-full border px-3 py-1 text-xs font-medium transition-colors ${
                    on
                      ? "border-primary bg-primary/10 text-primary"
                      : "border-border text-fg-muted hover:bg-surface-hover"
                  }`}
                >
                  {roleLabel(role)}
                </button>
              );
            })}
          </div>
        </fieldset>

        <div>
          <span className="mb-1.5 block text-xs font-medium text-fg-subtle">Specific people</span>
          <SearchSelect
            value={null}
            options={userOptions}
            getOptionLabel={(u) => (u ? `${userName(u)} (${roleLabel(String(u.role || ""))})` : "")}
            getOptionValue={(u) => u?.id}
            onChange={(u) =>
              u && set("access_users", [...value.access_users, { id: u.id, name: userName(u) }])
            }
            placeholder="Add a person"
          />
          {value.access_users.length > 0 && (
            <ul className="mt-2 flex flex-wrap gap-1.5">
              {value.access_users.map((u) => (
                <li
                  key={u.id}
                  className="inline-flex items-center gap-1 rounded-full bg-surface-active py-1 pl-3 pr-1 text-xs font-medium text-fg"
                >
                  {u.name}
                  <button
                    type="button"
                    aria-label={`Remove ${u.name}`}
                    onClick={() =>
                      set(
                        "access_users",
                        value.access_users.filter((p) => p.id !== u.id),
                      )
                    }
                    className="rounded-full p-0.5 text-fg-subtle hover:bg-surface-hover hover:text-fg"
                  >
                    <X size={12} />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>

        <div className="flex flex-wrap gap-x-6 gap-y-3">
          <label className="inline-flex items-center gap-2 text-sm text-fg">
            <Switch
              checked={value.requires_receipt}
              onChange={(v) => set("requires_receipt", v)}
              label="Requires receipt"
            />
            Requires receipt
          </label>
          <label className="inline-flex items-center gap-2 text-sm text-fg">
            <Switch checked={value.is_active} onChange={(v) => set("is_active", v)} label="Active" />
            Active
          </label>
        </div>
      </div>

      <div className="flex justify-end gap-2 md:col-span-2">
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
          {saving ? "Saving..." : value.id ? "Save category" : "Add category"}
        </button>
      </div>
    </form>
  );
}

// Finance -> Expense Categories: what each expense category is charged to
// by default (trip, truck, stock item or a cost center), who may use it and
// whether it needs a receipt. Finance -> Expenses offers these categories.
// Nothing is deleted: a hidden category stays on old expenses.
export default function ExpenseCategories() {
  const [categories, setCategories] = useState(null);
  const [costCenters, setCostCenters] = useState([]);
  const [users, setUsers] = useState([]);
  const [canManage, setCanManage] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [chargeFilter, setChargeFilter] = useState("");
  const [editing, setEditing] = useState(null); // form value; id null = new
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      setLoadError("");
      const [cats, centers] = await Promise.all([
        getExpenseCategories({ includeInactive: true }),
        getCostCenters({ includeInactive: true }),
      ]);
      setCategories(cats.items);
      setCanManage(cats.can_manage);
      setCostCenters(centers.items);
    } catch (error) {
      setLoadError(errorText(error));
      setCategories((prev) => prev || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  useEffect(() => {
    if (!canManage) return;
    getAssignableUsers()
      .then(setUsers)
      .catch(() => setUsers([]));
  }, [canManage]);

  const save = async () => {
    try {
      setSaving(true);
      await saveExpenseCategory(payloadOf(editing));
      toast.success(editing.id ? "Category saved." : `${editing.name.trim()} added.`);
      setEditing(null);
      await load();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  const quickSave = async (category, changes, message) => {
    try {
      setBusyId(category.id);
      await saveExpenseCategory({ id: category.id, ...changes });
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
      (categories || []).filter(
        (c) =>
          (!chargeFilter || c.charged_to === chargeFilter) &&
          matchesSearch(search, c.name, c.description, c.cost_center_name),
      ),
    [categories, chargeFilter, search],
  );

  const hidden = (categories || []).filter((c) => !c.is_active).length;
  const needsCenter = (categories || []).filter(
    (c) => c.is_active && c.charged_to === "cost_center" && !c.cost_center_id,
  ).length;
  const colSpan = canManage ? 8 : 7;

  const formProps = {
    costCenters,
    users,
    saving,
    onChange: setEditing,
    onSave: save,
    onCancel: () => setEditing(null),
  };

  return (
    <div className="space-y-5">
      <SectionTabs group="Finance" />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-fg">Expense Categories</h1>
          <p className="mt-1 max-w-[70ch] text-sm text-fg-subtle">
            What each category is charged to by default, who can use it and whether it needs a
            receipt. Cost centers come from{" "}
            <Link to="/dashboard/finance/cost-centers" className="font-medium text-primary hover:underline">
              Cost Centers
            </Link>
            .
          </p>
        </div>
        {canManage && !editing && (
          <button
            type="button"
            onClick={() => setEditing({ ...EMPTY, id: null })}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
          >
            <Plus size={16} /> Add category
          </button>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <SearchInput value={search} onChange={setSearch} placeholder="Search category..." />
        <select
          value={chargeFilter}
          onChange={(e) => setChargeFilter(e.target.value)}
          aria-label="Charged to"
          className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-fg"
        >
          <option value="">Charged to: any</option>
          {CHARGED_TO.map((c) => (
            <option key={c.value} value={c.value}>
              {c.label}
            </option>
          ))}
        </select>
        {categories && (
          <p className="text-sm text-fg-subtle">
            {categories.length} categories{hidden ? `, ${hidden} hidden` : ""}
          </p>
        )}
      </div>

      {needsCenter > 0 && (
        <p className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-2.5 text-sm text-warning">
          {needsCenter === 1 ? "1 category is" : `${needsCenter} categories are`} charged to a cost
          center but none is picked yet. Edit {needsCenter === 1 ? "it" : "them"} to choose one.
        </p>
      )}

      {editing && !editing.id && (
        <div className="rounded-2xl border border-primary/40 bg-surface">
          <h2 className="border-b border-border px-4 py-3 text-sm font-semibold text-fg">New category</h2>
          <CategoryForm value={editing} {...formProps} />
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

      {!categories ? (
        <p className="py-10 text-center text-sm text-fg-subtle">Loading...</p>
      ) : (
        <div className={TABLE_WRAP}>
          <table className="w-full text-sm text-fg">
            <thead className={TABLE_HEAD}>
              <tr>
                <th className="px-4 py-3 text-left">Category</th>
                <th className="px-4 py-3 text-left">Charged to</th>
                <th className="px-4 py-3 text-left">Cost center</th>
                <th className="px-4 py-3 text-left">Who can use it</th>
                <th className="px-4 py-3 text-left">Receipt</th>
                <th className="px-4 py-3 text-right">Expenses</th>
                <th className="px-4 py-3 text-left">Status</th>
                {canManage && <th className="w-20 px-4 py-3" aria-label="Actions" />}
              </tr>
            </thead>
            <tbody>
              {visible.map((c) => {
                const busy = busyId === c.id;
                const isEditing = editing?.id === c.id;
                return (
                  <Fragment key={c.id}>
                    <tr className={`${TABLE_ROW} ${c.is_active ? "" : "opacity-60"}`}>
                      <td className="px-4 py-3">
                        <p className="font-semibold">{c.name}</p>
                        {c.description && <p className="text-xs text-fg-subtle">{c.description}</p>}
                      </td>
                      <td className="whitespace-nowrap px-4 py-3">{chargedToLabel(c.charged_to)}</td>
                      <td className="px-4 py-3">
                        {!hasCostCenter(c.charged_to) ? (
                          <span className="text-fg-subtle">N/A</span>
                        ) : c.cost_center_name ? (
                          <span>
                            {c.cost_center_name}
                            {c.cost_center_active === false && (
                              <span className="ml-1 text-xs text-fg-subtle">(hidden)</span>
                            )}
                          </span>
                        ) : c.charged_to === "cost_center" ? (
                          <span className="text-warning">Not picked</span>
                        ) : (
                          <span className="text-fg-subtle">None</span>
                        )}
                      </td>
                      <td className="max-w-56 px-4 py-3">
                        <AccessSummary category={c} />
                      </td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-2">
                          <Switch
                            checked={c.requires_receipt}
                            disabled={!canManage || busy}
                            label={`${c.name} requires receipt`}
                            onChange={(v) =>
                              quickSave(
                                c,
                                { requires_receipt: v },
                                v ? `${c.name} now needs a receipt.` : `${c.name} no longer needs a receipt.`,
                              )
                            }
                          />
                          <span className="text-xs text-fg-muted">{c.requires_receipt ? "Required" : "Optional"}</span>
                        </span>
                      </td>
                      <td className="px-4 py-3 text-right tabular-nums text-fg-muted">{c.expense_count || "--"}</td>
                      <td className="px-4 py-3">
                        <span className="inline-flex items-center gap-2">
                          {canManage && (
                            <Switch
                              checked={c.is_active}
                              disabled={busy}
                              label={`${c.name} active`}
                              onChange={(v) =>
                                quickSave(
                                  c,
                                  { is_active: v },
                                  v ? `${c.name} is active.` : `${c.name} hidden from the expense form.`,
                                )
                              }
                            />
                          )}
                          <StatusPill tone={c.is_active ? "success" : "neutral"}>
                            {c.is_active ? "Active" : "Hidden"}
                          </StatusPill>
                        </span>
                      </td>
                      {canManage && (
                        <td className="px-4 py-3 text-right">
                          <button
                            type="button"
                            disabled={!!editing}
                            onClick={() =>
                              setEditing({
                                ...EMPTY,
                                ...c,
                                access_roles: [...(c.access_roles || [])],
                                access_users: [...(c.access_users || [])],
                              })
                            }
                            className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-fg hover:bg-surface-hover disabled:opacity-40"
                          >
                            Edit
                          </button>
                        </td>
                      )}
                    </tr>
                    {isEditing && (
                      <tr className="border-t border-border bg-surface-hover/40">
                        <td colSpan={colSpan}>
                          <CategoryForm value={editing} {...formProps} />
                        </td>
                      </tr>
                    )}
                  </Fragment>
                );
              })}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={colSpan} className="px-4 py-10 text-center text-fg-subtle">
                    {categories.length === 0
                      ? canManage
                        ? "No categories yet. Add the first one with Add category."
                        : "No categories yet."
                      : "No categories match."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs text-fg-subtle">
        Hidden categories can&apos;t be picked for new expenses; expenses already in them keep it.
        Renaming a category renames it on its old expenses too.
      </p>
    </div>
  );
}
