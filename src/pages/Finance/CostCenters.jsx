import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { getCostCenters, saveCostCenter } from "../../api/expenseSetup";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import StatusPill from "../../components/ui/statusPill/StatusPill";
import Switch from "../../components/ui/switch/Switch";
import { TABLE_HEAD, TABLE_ROW, TABLE_WRAP } from "../../components/ui/table/tableStyles";

const errorText = (error) =>
  error.response?.data?.detail || error.message || "Something went wrong.";

const inputClass =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary/30";

const arrowBtn =
  "rounded-md p-1 text-fg-muted hover:bg-surface-hover hover:text-fg disabled:opacity-30 disabled:hover:bg-transparent";

// Name + description inputs with Save / Cancel; used for a new cost center
// (above the table) and when editing one (inside its row).
function CostCenterForm({ value, saving, onChange, onSave, onCancel }) {
  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        onSave();
      }}
      className="flex flex-col gap-2 md:flex-row md:items-center"
    >
      <input
        autoFocus
        value={value.name}
        onChange={(e) => onChange({ ...value, name: e.target.value })}
        placeholder="Cost center, e.g. Talisay Office"
        aria-label="Cost center name"
        maxLength={100}
        className={`${inputClass} md:w-64`}
      />
      <input
        value={value.description || ""}
        onChange={(e) => onChange({ ...value, description: e.target.value })}
        placeholder="Description (optional)"
        aria-label="Description"
        maxLength={255}
        className={`${inputClass} md:flex-1`}
      />
      <div className="flex shrink-0 gap-2">
        <button
          type="button"
          onClick={onCancel}
          className="rounded-lg border border-border px-3 py-2 text-sm font-medium text-fg-muted hover:bg-surface-hover"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={saving || !value.name.trim()}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
        >
          {saving ? "Saving..." : value.id ? "Save" : "Add cost center"}
        </button>
      </div>
    </form>
  );
}

// Finance -> Cost Centers: where costs land when they aren't charged to a
// trip, truck or stock item (Fleet Operations, Motorpool, Mandaue Office,
// ...). Expense Categories pick from this list. Nothing is deleted: a
// hidden cost center stays on the categories that use it.
export default function CostCenters() {
  const [centers, setCenters] = useState(null);
  const [canManage, setCanManage] = useState(false);
  const [loadError, setLoadError] = useState("");
  const [editing, setEditing] = useState(null);
  const [saving, setSaving] = useState(false);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      setLoadError("");
      const data = await getCostCenters({ includeInactive: true });
      setCenters(data.items);
      setCanManage(data.can_manage);
    } catch (error) {
      setLoadError(errorText(error));
      setCenters((prev) => prev || []);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const save = async () => {
    try {
      setSaving(true);
      await saveCostCenter({
        id: editing.id,
        name: editing.name.trim(),
        description: (editing.description || "").trim() || null,
      });
      toast.success(editing.id ? "Cost center saved." : `${editing.name.trim()} added.`);
      setEditing(null);
      await load();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  const toggle = async (cc, isActive) => {
    try {
      setBusyId(cc.id);
      await saveCostCenter({ id: cc.id, is_active: isActive });
      toast.success(isActive ? `${cc.name} is active.` : `${cc.name} hidden from new categories.`);
      await load();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusyId(null);
    }
  };

  // Swap with the neighbour, then renumber everything in list order.
  const move = async (index, delta) => {
    const next = [...centers];
    const target = index + delta;
    if (target < 0 || target >= next.length) return;
    [next[index], next[target]] = [next[target], next[index]];
    const changed = next
      .map((cc, i) => ({ cc, order: i + 1 }))
      .filter(({ cc, order }) => cc.sort_order !== order);
    setCenters(next.map((cc, i) => ({ ...cc, sort_order: i + 1 })));
    try {
      setBusyId("order");
      await Promise.all(changed.map(({ cc, order }) => saveCostCenter({ id: cc.id, sort_order: order })));
    } catch (error) {
      toast.error(errorText(error));
      await load();
    } finally {
      setBusyId(null);
    }
  };

  const hidden = (centers || []).filter((c) => !c.is_active).length;
  const colSpan = canManage ? 5 : 3;

  return (
    <div className="space-y-5">
      <SectionTabs group="Finance" />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-fg">Cost Centers</h1>
          <p className="mt-1 max-w-[70ch] text-sm text-fg-subtle">
            Where a cost lands when it isn&apos;t charged to a trip, truck or stock item.{" "}
            <Link to="/dashboard/finance/expense-categories" className="font-medium text-primary hover:underline">
              Expense Categories
            </Link>{" "}
            pick from this list.
          </p>
        </div>
        {canManage && !editing && (
          <button
            type="button"
            onClick={() => setEditing({ id: null, name: "", description: "" })}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
          >
            <Plus size={16} /> Add cost center
          </button>
        )}
      </div>

      {editing && !editing.id && (
        <div className="rounded-2xl border border-primary/40 bg-surface p-4">
          <CostCenterForm
            value={editing}
            saving={saving}
            onChange={setEditing}
            onSave={save}
            onCancel={() => setEditing(null)}
          />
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

      {!centers ? (
        <p className="py-10 text-center text-sm text-fg-subtle">Loading...</p>
      ) : (
        <div className={TABLE_WRAP}>
          <table className="w-full text-sm text-fg">
            <thead className={TABLE_HEAD}>
              <tr>
                {canManage && <th className="w-20 px-3 py-3 text-left">Order</th>}
                <th className="px-4 py-3 text-left">Cost center</th>
                <th className="px-4 py-3 text-right">Categories</th>
                <th className="px-4 py-3 text-left">Status</th>
                {canManage && <th className="w-20 px-4 py-3" aria-label="Actions" />}
              </tr>
            </thead>
            <tbody>
              {centers.map((cc, index) =>
                editing?.id === cc.id ? (
                  <tr key={cc.id} className="border-t border-border bg-surface-hover/40">
                    <td colSpan={colSpan} className="px-4 py-3">
                      <CostCenterForm
                        value={editing}
                        saving={saving}
                        onChange={setEditing}
                        onSave={save}
                        onCancel={() => setEditing(null)}
                      />
                    </td>
                  </tr>
                ) : (
                  <tr key={cc.id} className={`${TABLE_ROW} ${cc.is_active ? "" : "opacity-60"}`}>
                    {canManage && (
                      <td className="px-3 py-3">
                        <button
                          type="button"
                          aria-label={`Move ${cc.name} up`}
                          disabled={index === 0 || busyId === "order"}
                          onClick={() => move(index, -1)}
                          className={arrowBtn}
                        >
                          <ArrowUp size={15} />
                        </button>
                        <button
                          type="button"
                          aria-label={`Move ${cc.name} down`}
                          disabled={index === centers.length - 1 || busyId === "order"}
                          onClick={() => move(index, 1)}
                          className={arrowBtn}
                        >
                          <ArrowDown size={15} />
                        </button>
                      </td>
                    )}
                    <td className="px-4 py-3">
                      <p className="font-semibold">{cc.name}</p>
                      {cc.description && <p className="text-xs text-fg-subtle">{cc.description}</p>}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-fg-muted">
                      {cc.category_count || "--"}
                    </td>
                    <td className="px-4 py-3">
                      <span className="inline-flex items-center gap-2">
                        {canManage && (
                          <Switch
                            checked={cc.is_active}
                            disabled={busyId === cc.id}
                            label={`${cc.name} active`}
                            onChange={(v) => toggle(cc, v)}
                          />
                        )}
                        <StatusPill tone={cc.is_active ? "success" : "neutral"}>
                          {cc.is_active ? "Active" : "Hidden"}
                        </StatusPill>
                      </span>
                    </td>
                    {canManage && (
                      <td className="px-4 py-3 text-right">
                        <button
                          type="button"
                          disabled={!!editing}
                          onClick={() => setEditing({ ...cc })}
                          className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-fg hover:bg-surface-hover disabled:opacity-40"
                        >
                          Edit
                        </button>
                      </td>
                    )}
                  </tr>
                ),
              )}
              {centers.length === 0 && (
                <tr>
                  <td colSpan={colSpan} className="px-4 py-10 text-center text-fg-subtle">
                    {canManage ? "No cost centers yet. Add the first one with Add cost center." : "No cost centers yet."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <p className="text-xs text-fg-subtle">
        {centers ? `${centers.length} cost centers${hidden ? `, ${hidden} hidden` : ""}. ` : ""}
        Hidden cost centers can&apos;t be picked for categories; categories already using one keep it.
      </p>
    </div>
  );
}
