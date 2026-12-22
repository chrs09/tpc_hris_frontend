import { useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Pencil, Plus } from "lucide-react";
import { createInvItem, createInvLocation, updateInvItem, updateInvLocation } from "../../api/inventory";
import SearchInput from "../../components/ui/searchInput/SearchInput";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import StatusPill from "../../components/ui/statusPill/StatusPill";
import SortFilterTh from "../../components/ui/table/SortFilterTh";
import { TABLE_HEAD, TABLE_ROW, TABLE_WRAP } from "../../components/ui/table/tableStyles";
import useTableControls from "../../hooks/useTableControls";
import { matchesSearch } from "../../utils/search";
import { PageHeader, Panel } from "./InventoryUI";
import { btnGhost, btnPrimary, errorText, inputClass, labelClass, peso, useInventoryMeta } from "./inventoryShared";

// Inventory -> Items & locations: what is stocked (with its pack size and
// the supplier's article no. that a scanned receipt is matched on) and
// where stock is kept (warehouse, branch, store or a truck).

const ITEM_COLUMNS = {
  name: {},
  category: {},
  supplier: { value: (r) => r.supplier_name },
  article: { value: (r) => r.supplier_article_no },
  pack: { value: (r) => r.pack_size },
  price: { value: (r) => r.selling_price, filterable: false },
  reorder: { value: (r) => r.reorder_level, filterable: false },
  status: { value: (r) => (r.is_active ? "Active" : "Inactive") },
  actions: { sortable: false, filterable: false },
};

const LOC_COLUMNS = {
  name: {},
  kind: {},
  truck: { value: (r) => r.plate_number },
  address: {},
  status: { value: (r) => (r.is_active ? "Active" : "Inactive") },
  actions: { sortable: false, filterable: false },
};

const BLANK_ITEM = {
  code: "",
  name: "",
  category: "",
  supplier_id: "",
  supplier_article_no: "",
  pack_size: 1,
  case_label: "case",
  piece_label: "pc",
  is_container: false,
  deposit_amount: "",
  container_item_id: "",
  selling_price: "",
  reorder_level: "",
  is_active: true,
};

const BLANK_LOC = { name: "", kind: "warehouse", vehicle_unit_id: "", address: "", is_active: true };

const num = (v) => (v === "" || v === null || v === undefined ? null : Number(v));
const id = (v) => (v === "" || v === null || v === undefined ? null : Number(v));

function ItemForm({ meta, initial, onDone, onCancel }) {
  const [f, setF] = useState(initial);
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  const containers = (meta.items || []).filter((i) => i.is_container && i.id !== f.id);

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const body = {
        ...f,
        code: f.code || null,
        supplier_id: id(f.supplier_id),
        container_item_id: f.is_container ? null : id(f.container_item_id),
        deposit_amount: f.is_container ? num(f.deposit_amount) : null,
        selling_price: num(f.selling_price),
        reorder_level: num(f.reorder_level),
        pack_size: Number(f.pack_size) || 1,
      };
      delete body.id;
      if (f.id) await updateInvItem(f.id, body);
      else await createInvItem(body);
      toast.success(f.id ? "Item saved." : "Item added.");
      onDone();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div className="sm:col-span-2">
        <label className={labelClass}>Name</label>
        <input className={inputClass} value={f.name} onChange={(e) => set("name", e.target.value)} required />
      </div>
      <div>
        <label className={labelClass}>Code (optional)</label>
        <input className={inputClass} value={f.code || ""} onChange={(e) => set("code", e.target.value)} />
      </div>
      <div>
        <label className={labelClass}>Category</label>
        <input
          className={inputClass}
          value={f.category || ""}
          onChange={(e) => set("category", e.target.value)}
          placeholder="e.g. Softdrinks"
        />
      </div>
      <div>
        <label className={labelClass}>Supplier</label>
        <select className={inputClass} value={f.supplier_id ?? ""} onChange={(e) => set("supplier_id", e.target.value)}>
          <option value="">--</option>
          {(meta.suppliers || []).map((s) => (
            <option key={s.id} value={s.id}>
              {s.name}
            </option>
          ))}
        </select>
      </div>
      <div>
        <label className={labelClass}>Supplier&apos;s article no.</label>
        <input
          className={inputClass}
          value={f.supplier_article_no || ""}
          onChange={(e) => set("supplier_article_no", e.target.value)}
          placeholder="Matches scanned receipts"
        />
      </div>
      <div>
        <label className={labelClass}>Pieces per {f.case_label || "case"}</label>
        <input
          type="number"
          min="1"
          className={inputClass}
          value={f.pack_size}
          onChange={(e) => set("pack_size", e.target.value)}
          title="Can't be changed once the item has stock movements"
        />
      </div>
      <div className="grid grid-cols-2 gap-2">
        <div>
          <label className={labelClass}>Case word</label>
          <input className={inputClass} value={f.case_label} onChange={(e) => set("case_label", e.target.value)} />
        </div>
        <div>
          <label className={labelClass}>Piece word</label>
          <input className={inputClass} value={f.piece_label} onChange={(e) => set("piece_label", e.target.value)} />
        </div>
      </div>
      <div>
        <label className={labelClass}>Selling price per piece</label>
        <input
          type="number"
          step="0.01"
          min="0"
          className={inputClass}
          value={f.selling_price ?? ""}
          onChange={(e) => set("selling_price", e.target.value)}
        />
      </div>
      <div>
        <label className={labelClass}>Reorder at (pieces, for sale)</label>
        <input
          type="number"
          min="0"
          className={inputClass}
          value={f.reorder_level ?? ""}
          onChange={(e) => set("reorder_level", e.target.value)}
        />
      </div>
      <label className="flex items-center gap-2 self-end pb-2 text-sm text-fg">
        <input type="checkbox" checked={f.is_container} onChange={(e) => set("is_container", e.target.checked)} />
        Empty / container (crate, bottle)
      </label>
      {f.is_container ? (
        <div>
          <label className={labelClass}>Deposit each</label>
          <input
            type="number"
            step="0.01"
            min="0"
            className={inputClass}
            value={f.deposit_amount ?? ""}
            onChange={(e) => set("deposit_amount", e.target.value)}
          />
        </div>
      ) : (
        <div>
          <label className={labelClass}>Comes in (container)</label>
          <select
            className={inputClass}
            value={f.container_item_id ?? ""}
            onChange={(e) => set("container_item_id", e.target.value)}
          >
            <option value="">None</option>
            {containers.map((c) => (
              <option key={c.id} value={c.id}>
                {c.name}
              </option>
            ))}
          </select>
        </div>
      )}
      <label className="flex items-center gap-2 self-end pb-2 text-sm text-fg">
        <input type="checkbox" checked={f.is_active} onChange={(e) => set("is_active", e.target.checked)} />
        Active
      </label>
      <div className="flex items-end justify-end gap-2 sm:col-span-2 lg:col-span-4">
        <button type="button" className={btnGhost} onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className={btnPrimary} disabled={saving}>
          {saving ? "Saving..." : f.id ? "Save item" : "Add item"}
        </button>
      </div>
    </form>
  );
}

function LocationForm({ meta, initial, onDone, onCancel }) {
  const [f, setF] = useState(initial);
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));

  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      const body = {
        name: f.name,
        kind: f.kind,
        vehicle_unit_id: f.kind === "truck" ? id(f.vehicle_unit_id) : null,
        address: f.address || null,
        is_active: f.is_active,
      };
      if (f.id) await updateInvLocation(f.id, body);
      else await createInvLocation(body);
      toast.success(f.id ? "Location saved." : "Location added.");
      onDone();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={save} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
      <div>
        <label className={labelClass}>Name</label>
        <input className={inputClass} value={f.name} onChange={(e) => set("name", e.target.value)} required />
      </div>
      <div>
        <label className={labelClass}>Kind</label>
        <select className={inputClass} value={f.kind} onChange={(e) => set("kind", e.target.value)}>
          {(meta.location_kinds || []).map((k) => (
            <option key={k} value={k}>
              {k[0].toUpperCase() + k.slice(1)}
            </option>
          ))}
        </select>
      </div>
      {f.kind === "truck" ? (
        <div>
          <label className={labelClass}>Truck</label>
          <select
            className={inputClass}
            value={f.vehicle_unit_id ?? ""}
            onChange={(e) => set("vehicle_unit_id", e.target.value)}
            required
          >
            <option value="">Pick a truck</option>
            {(meta.vehicles || []).map((v) => (
              <option key={v.id} value={v.id}>
                {v.plate_number}
              </option>
            ))}
          </select>
        </div>
      ) : (
        <div>
          <label className={labelClass}>Address</label>
          <input className={inputClass} value={f.address || ""} onChange={(e) => set("address", e.target.value)} />
        </div>
      )}
      <label className="flex items-center gap-2 self-end pb-2 text-sm text-fg">
        <input type="checkbox" checked={f.is_active} onChange={(e) => set("is_active", e.target.checked)} />
        Active
      </label>
      <div className="flex justify-end gap-2 sm:col-span-2 lg:col-span-4">
        <button type="button" className={btnGhost} onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className={btnPrimary} disabled={saving}>
          {saving ? "Saving..." : f.id ? "Save location" : "Add location"}
        </button>
      </div>
    </form>
  );
}

export default function InventorySetup() {
  const { meta, error, reload } = useInventoryMeta();
  const [tab, setTab] = useState("items");
  const [search, setSearch] = useState("");
  const [editing, setEditing] = useState(null); // item / location being edited, or a blank one

  const items = useMemo(
    () =>
      (meta?.items || []).filter((i) =>
        matchesSearch(search, i.name, i.code, i.category, i.supplier_name, i.supplier_article_no),
      ),
    [meta, search],
  );
  const locations = useMemo(
    () => (meta?.locations || []).filter((l) => matchesSearch(search, l.name, l.kind, l.plate_number, l.address)),
    [meta, search],
  );
  const itc = useTableControls(items, ITEM_COLUMNS, { initialSort: { key: "name", dir: "asc" } });
  const ltc = useTableControls(locations, LOC_COLUMNS, { initialSort: { key: "name", dir: "asc" } });

  const done = async () => {
    setEditing(null);
    await reload();
  };
  const switchTab = (t) => {
    setTab(t);
    setEditing(null);
  };

  return (
    <div className="space-y-5">
      <SectionTabs group="Inventory" />
      <PageHeader
        title="Items & locations"
        subtitle="Items are counted in pieces; the pack size turns cases into pieces. The supplier's article no. is how a scanned delivery receipt finds the item. Locations are where stock is kept: a warehouse, branch, store or truck."
      />
      {error && <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex rounded-lg border border-border bg-surface p-0.5">
          {[
            ["items", `Items (${meta?.items?.length ?? 0})`],
            ["locations", `Locations (${meta?.locations?.length ?? 0})`],
          ].map(([k, label]) => (
            <button
              key={k}
              type="button"
              onClick={() => switchTab(k)}
              className={`rounded-md px-3 py-1.5 text-sm font-medium ${
                tab === k ? "bg-primary text-white" : "text-fg-subtle hover:text-fg"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <SearchInput value={search} onChange={setSearch} placeholder={tab === "items" ? "Search items" : "Search locations"} />
          <button
            type="button"
            className={btnPrimary}
            disabled={!meta}
            onClick={() => setEditing(tab === "items" ? { ...BLANK_ITEM } : { ...BLANK_LOC })}
          >
            <Plus size={15} /> {tab === "items" ? "Add item" : "Add location"}
          </button>
        </div>
      </div>

      {editing && meta && (
        <Panel title={editing.id ? `Edit ${editing.name}` : tab === "items" ? "New item" : "New location"}>
          {tab === "items" ? (
            <ItemForm key={editing.id || "new"} meta={meta} initial={editing} onDone={done} onCancel={() => setEditing(null)} />
          ) : (
            <LocationForm
              key={editing.id || "new"}
              meta={meta}
              initial={editing}
              onDone={done}
              onCancel={() => setEditing(null)}
            />
          )}
        </Panel>
      )}

      {tab === "items" ? (
        <div className={TABLE_WRAP}>
          <table className="w-full text-sm">
            <thead className={TABLE_HEAD}>
              <tr>
                <SortFilterTh tc={itc} col="name">Item</SortFilterTh>
                <SortFilterTh tc={itc} col="category">Category</SortFilterTh>
                <SortFilterTh tc={itc} col="supplier">Supplier</SortFilterTh>
                <SortFilterTh tc={itc} col="article">Article no.</SortFilterTh>
                <SortFilterTh tc={itc} col="pack" align="right">Pack</SortFilterTh>
                <SortFilterTh tc={itc} col="price" align="right">Price / pc</SortFilterTh>
                <SortFilterTh tc={itc} col="reorder" align="right">Reorder at</SortFilterTh>
                <SortFilterTh tc={itc} col="status">Status</SortFilterTh>
                <SortFilterTh tc={itc} col="actions" />
              </tr>
            </thead>
            <tbody>
              {itc.rows.map((i) => (
                <tr key={i.id} className={TABLE_ROW}>
                  <td className="px-4 py-3">
                    <div className="font-medium text-fg">{i.name}</div>
                    <div className="text-xs text-fg-subtle">
                      {[i.code, i.is_container ? `Container, deposit ${peso(i.deposit_amount)}` : null]
                        .filter(Boolean)
                        .join(", ")}
                    </div>
                  </td>
                  <td className="px-4 py-3 text-fg-muted">{i.category || "--"}</td>
                  <td className="px-4 py-3 text-fg-muted">{i.supplier_name || "--"}</td>
                  <td className="px-4 py-3 tabular-nums text-fg-muted">{i.supplier_article_no || "--"}</td>
                  <td className="px-4 py-3 text-right tabular-nums">
                    {i.pack_size > 1 ? `${i.pack_size} ${i.piece_label}/${i.case_label}` : i.piece_label}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{peso(i.selling_price)}</td>
                  <td className="px-4 py-3 text-right tabular-nums">{i.reorder_level ?? "--"}</td>
                  <td className="px-4 py-3">
                    <StatusPill tone={i.is_active ? "success" : "neutral"}>{i.is_active ? "Active" : "Inactive"}</StatusPill>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button type="button" className={btnGhost} onClick={() => setEditing({ ...BLANK_ITEM, ...i })}>
                      <Pencil size={14} /> Edit
                    </button>
                  </td>
                </tr>
              ))}
              {!itc.rows.length && (
                <tr>
                  <td colSpan={9} className="px-4 py-10 text-center text-sm text-fg-subtle">
                    {meta ? "No items yet. Add the first one to start receiving stock." : "Loading..."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      ) : (
        <div className={TABLE_WRAP}>
          <table className="w-full text-sm">
            <thead className={TABLE_HEAD}>
              <tr>
                <SortFilterTh tc={ltc} col="name">Location</SortFilterTh>
                <SortFilterTh tc={ltc} col="kind">Kind</SortFilterTh>
                <SortFilterTh tc={ltc} col="truck">Truck</SortFilterTh>
                <SortFilterTh tc={ltc} col="address">Address</SortFilterTh>
                <SortFilterTh tc={ltc} col="status">Status</SortFilterTh>
                <SortFilterTh tc={ltc} col="actions" />
              </tr>
            </thead>
            <tbody>
              {ltc.rows.map((l) => (
                <tr key={l.id} className={TABLE_ROW}>
                  <td className="px-4 py-3 font-medium text-fg">{l.name}</td>
                  <td className="px-4 py-3 capitalize text-fg-muted">{l.kind}</td>
                  <td className="px-4 py-3 text-fg-muted">{l.plate_number || "--"}</td>
                  <td className="px-4 py-3 text-fg-muted">{l.address || "--"}</td>
                  <td className="px-4 py-3">
                    <StatusPill tone={l.is_active ? "success" : "neutral"}>{l.is_active ? "Active" : "Inactive"}</StatusPill>
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button type="button" className={btnGhost} onClick={() => setEditing({ ...BLANK_LOC, ...l })}>
                      <Pencil size={14} /> Edit
                    </button>
                  </td>
                </tr>
              ))}
              {!ltc.rows.length && (
                <tr>
                  <td colSpan={6} className="px-4 py-10 text-center text-sm text-fg-subtle">
                    {meta ? "No locations yet. Add a warehouse, branch, store or truck." : "Loading..."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
