import { Fragment, useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { ArrowDown, ArrowUp, Plus } from "lucide-react";
import { getTicketCategories, saveTicketCategory } from "../../api/tickets";
import SearchSelect from "../SearchSelect";
import StatusPill from "../ui/statusPill/StatusPill";
import { TABLE_HEAD, TABLE_ROW, TABLE_WRAP } from "../ui/table/tableStyles";

const EMPTY = {
  name: "",
  description: "",
  org_unit_id: null,
  is_public: false,
  is_active: true,
  sort_order: 0,
};

const errorText = (error) =>
  error.response?.data?.detail || error.message || "Something went wrong.";

const payloadOf = (c) => ({
  id: c.id,
  name: c.name.trim(),
  description: (c.description || "").trim() || null,
  org_unit_id: c.org_unit_id ?? null,
  is_public: !!c.is_public,
  is_active: !!c.is_active,
  sort_order: c.sort_order ?? 0,
});

// An on/off switch that saves straight away.
function Switch({ checked, onChange, disabled, label }) {
  return (
    <button
      type="button"
      role="switch"
      aria-checked={checked}
      aria-label={label}
      disabled={disabled}
      onClick={() => onChange(!checked)}
      className={`relative inline-flex h-5 w-9 shrink-0 items-center rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50 disabled:cursor-not-allowed disabled:opacity-50 ${
        checked ? "bg-primary" : "bg-surface-active"
      }`}
    >
      <span
        className={`inline-block h-4 w-4 rounded-full bg-white shadow transition-transform ${
          checked ? "translate-x-4.5" : "translate-x-0.5"
        }`}
      />
    </button>
  );
}

// Settings -> Tickets (also the Categories window on the Tickets page).
// Categories decide which Org Chart team gets a new ticket; public ones are
// offered on the customer support form. Order here is the order people see
// in the category pickers. Hidden categories stay on old tickets.
export default function TicketCategoriesSettings({ onSummary, onChanged }) {
  const [categories, setCategories] = useState([]);
  const [teams, setTeams] = useState([]);
  const [canManage, setCanManage] = useState(false);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState(false);
  const [editing, setEditing] = useState(null); // category draft, or null
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(async () => {
    try {
      const data = await getTicketCategories(true);
      const list = data.categories || [];
      setCategories(list);
      setTeams(data.teams || []);
      setCanManage(!!data.can_manage);
      setLoadError(false);
      const hidden = list.filter((c) => !c.is_active).length;
      onSummary?.(
        `${list.length} ${list.length === 1 ? "category" : "categories"}${
          hidden ? `, ${hidden} hidden` : ""
        }`,
      );
    } catch {
      setLoadError(true);
    } finally {
      setLoading(false);
    }
  }, [onSummary]);

  useEffect(() => {
    load();
  }, [load]);

  const afterSave = async () => {
    await load();
    onChanged?.();
  };

  const saveOne = async (category, message) => {
    try {
      setBusyId(category.id ?? "new");
      await saveTicketCategory(payloadOf(category));
      if (message) toast.success(message);
      return true;
    } catch (error) {
      toast.error(errorText(error));
      return false;
    } finally {
      setBusyId(null);
    }
  };

  const toggle = async (category, field, value) => {
    // Show it at once; reload puts it back if the save fails.
    setCategories((list) => list.map((c) => (c.id === category.id ? { ...c, [field]: value } : c)));
    await saveOne({ ...category, [field]: value });
    await afterSave();
  };

  // Swap with the neighbour; every row's position becomes its sort order.
  const move = async (index, delta) => {
    const target = index + delta;
    if (target < 0 || target >= categories.length) return;
    const next = [...categories];
    [next[index], next[target]] = [next[target], next[index]];
    const changed = next
      .map((c, i) => ({ ...c, sort_order: i }))
      .filter((c, i) => categories.find((o) => o.id === c.id)?.sort_order !== i);
    setCategories(next.map((c, i) => ({ ...c, sort_order: i })));
    try {
      setBusyId(next[target].id);
      for (const c of changed) await saveTicketCategory(payloadOf(c));
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setBusyId(null);
      await afterSave();
    }
  };

  const submitEdit = async (event) => {
    event.preventDefault();
    if (!editing.name.trim()) {
      toast.error("Give the category a name.");
      return;
    }
    const ok = await saveOne(editing, editing.id ? "Category saved." : "Category added.");
    if (ok) {
      setEditing(null);
      await afterSave();
    }
  };

  const startAdd = () =>
    setEditing({
      ...EMPTY,
      sort_order: categories.length ? Math.max(...categories.map((c) => c.sort_order ?? 0)) + 1 : 0,
    });

  if (loading) return <p className="text-sm text-fg-subtle">Loading categories...</p>;
  if (loadError) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-5 text-sm text-fg-muted">
        Couldn't load ticket categories.{" "}
        <button type="button" onClick={load} className="font-semibold text-primary hover:underline">
          Try again
        </button>
      </div>
    );
  }

  const editor = editing && (
    <form onSubmit={submitEdit} className="grid gap-3 p-4 sm:grid-cols-2">
      <label className="block">
        <span className="mb-1 block text-sm font-medium text-fg">Name</span>
        <input
          autoFocus
          value={editing.name}
          onChange={(e) => setEditing({ ...editing, name: e.target.value })}
          placeholder="e.g. Trip / Delivery"
          maxLength={100}
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
      </label>
      <div>
        <span className="mb-1 block text-sm font-medium text-fg">Handled by</span>
        <SearchSelect
          value={teams.find((t) => t.id === editing.org_unit_id) || null}
          options={teams}
          onChange={(t) => setEditing({ ...editing, org_unit_id: t?.id ?? null })}
          getOptionLabel={(t) => t?.name || ""}
          getOptionValue={(t) => t?.id}
          placeholder="Pick an Org Chart team"
        />
      </div>
      <label className="block sm:col-span-2">
        <span className="mb-1 block text-sm font-medium text-fg">Description</span>
        <input
          value={editing.description || ""}
          onChange={(e) => setEditing({ ...editing, description: e.target.value })}
          placeholder="What belongs here. Customers see this if the category is on the support form."
          maxLength={255}
          className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary/30"
        />
      </label>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-fg">
        <label className="flex items-center gap-2">
          <Switch
            checked={editing.is_public}
            onChange={(v) => setEditing({ ...editing, is_public: v })}
            label="On the customer support form"
          />
          On the customer support form
        </label>
        <label className="flex items-center gap-2">
          <Switch
            checked={editing.is_active}
            onChange={(v) => setEditing({ ...editing, is_active: v })}
            label="Active"
          />
          Active
        </label>
      </div>
      <div className="flex justify-end gap-2 sm:col-span-1 sm:self-end">
        <button
          type="button"
          onClick={() => setEditing(null)}
          className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-fg-muted hover:bg-surface-hover"
        >
          Cancel
        </button>
        <button
          type="submit"
          disabled={busyId !== null}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
        >
          {busyId !== null ? "Saving..." : editing.id ? "Save category" : "Add category"}
        </button>
      </div>
    </form>
  );

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <p className="max-w-[62ch] text-sm text-fg-muted">
          A new ticket goes to the team of its category, to whoever there has the fewest open
          tickets. The order below is the order people see when they pick a category.
        </p>
        {canManage && !editing && (
          <button
            type="button"
            onClick={startAdd}
            className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-3.5 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
          >
            <Plus size={16} />
            Add category
          </button>
        )}
      </div>

      {editing && !editing.id && (
        <div className="rounded-2xl border border-primary/40 bg-primary/5">
          <p className="border-b border-primary/20 px-4 pt-3 pb-2 text-sm font-semibold text-fg">
            New category
          </p>
          {editor}
        </div>
      )}

      {categories.length === 0 && !editing ? (
        <div className="rounded-2xl border border-dashed border-border p-8 text-center">
          <p className="text-sm font-medium text-fg">No ticket categories yet</p>
          <p className="mt-1 text-sm text-fg-muted">
            Add one so people can file tickets and they reach the right team.
          </p>
        </div>
      ) : (
        categories.length > 0 && (
          <div className={TABLE_WRAP}>
            <table className="w-full min-w-[760px] text-sm">
              <thead className={TABLE_HEAD}>
                <tr>
                  {canManage && <th className="w-20 px-3 py-3 text-left">Order</th>}
                  <th className="px-4 py-3 text-left">Category</th>
                  <th className="px-4 py-3 text-left">Handled by</th>
                  <th className="px-4 py-3 text-left">Support form</th>
                  <th className="px-4 py-3 text-right">Tickets</th>
                  <th className="px-4 py-3 text-left">Status</th>
                  {canManage && <th className="w-20 px-4 py-3" aria-label="Actions" />}
                </tr>
              </thead>
              <tbody>
                {categories.map((c, i) => {
                  const isEditing = editing?.id === c.id;
                  const busy = busyId === c.id;
                  return (
                    <Fragment key={c.id}>
                      <tr className={`${TABLE_ROW} ${c.is_active ? "" : "text-fg-muted"}`}>
                        {canManage && (
                          <td className="px-3 py-3">
                            <div className="flex items-center gap-0.5">
                              <button
                                type="button"
                                onClick={() => move(i, -1)}
                                disabled={i === 0 || busyId !== null}
                                aria-label={`Move ${c.name} up`}
                                className="rounded-md p-1.5 text-fg-muted hover:bg-surface-active hover:text-fg disabled:opacity-30"
                              >
                                <ArrowUp size={15} />
                              </button>
                              <button
                                type="button"
                                onClick={() => move(i, 1)}
                                disabled={i === categories.length - 1 || busyId !== null}
                                aria-label={`Move ${c.name} down`}
                                className="rounded-md p-1.5 text-fg-muted hover:bg-surface-active hover:text-fg disabled:opacity-30"
                              >
                                <ArrowDown size={15} />
                              </button>
                            </div>
                          </td>
                        )}
                        <td className="max-w-[320px] px-4 py-3">
                          <p className={`font-semibold ${c.is_active ? "text-fg" : "text-fg-muted"}`}>
                            {c.name}
                          </p>
                          {c.description && (
                            <p className="mt-0.5 line-clamp-2 text-xs text-fg-muted">{c.description}</p>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          {c.team_name ? (
                            <span className="text-fg">{c.team_name}</span>
                          ) : (
                            <span className="text-warning">No team: tickets stay unassigned</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            <Switch
                              checked={!!c.is_public}
                              disabled={!canManage || busy}
                              onChange={(v) => toggle(c, "is_public", v)}
                              label={`${c.name} on the customer support form`}
                            />
                            <span className="text-xs text-fg-muted">{c.is_public ? "Shown" : "Staff only"}</span>
                          </div>
                        </td>
                        <td className="px-4 py-3 text-right tabular-nums">
                          {c.ticket_count != null ? (
                            <span title={`${c.open_count} open of ${c.ticket_count} in total`}>
                              <span className="font-semibold text-fg">{c.open_count}</span>
                              <span className="text-fg-subtle"> open / {c.ticket_count}</span>
                            </span>
                          ) : (
                            <span className="text-fg-subtle">--</span>
                          )}
                        </td>
                        <td className="px-4 py-3">
                          <div className="flex items-center gap-2">
                            {canManage && (
                              <Switch
                                checked={!!c.is_active}
                                disabled={busy}
                                onChange={(v) => toggle(c, "is_active", v)}
                                label={`${c.name} active`}
                              />
                            )}
                            <StatusPill tone={c.is_active ? "success" : "neutral"}>
                              {c.is_active ? "Active" : "Hidden"}
                            </StatusPill>
                          </div>
                        </td>
                        {canManage && (
                          <td className="px-4 py-3 text-right">
                            {!isEditing && (
                              <button
                                type="button"
                                onClick={() =>
                                  setEditing({ ...EMPTY, ...c, description: c.description || "" })
                                }
                                disabled={busyId !== null}
                                className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-fg hover:bg-surface-hover disabled:opacity-50"
                              >
                                Edit
                              </button>
                            )}
                          </td>
                        )}
                      </tr>
                      {isEditing && (
                        <tr className="border-t border-primary/30 bg-primary/5">
                          <td colSpan={canManage ? 7 : 5}>{editor}</td>
                        </tr>
                      )}
                    </Fragment>
                  );
                })}
              </tbody>
            </table>
          </div>
        )
      )}

      <p className="text-xs text-fg-subtle">
        Hidden categories can't be picked for new tickets; tickets already in them keep it. Teams
        come from the Org Chart.
      </p>
    </div>
  );
}
