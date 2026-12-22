import { useEffect, useMemo, useState } from "react";
import { History as HistoryIcon, X } from "lucide-react";
import { getMovements, getStock } from "../../api/inventory";
import SearchInput from "../../components/ui/searchInput/SearchInput";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import StatusPill from "../../components/ui/statusPill/StatusPill";
import SortFilterTh from "../../components/ui/table/SortFilterTh";
import { TABLE_HEAD, TABLE_ROW, TABLE_WRAP } from "../../components/ui/table/tableStyles";
import useTableControls from "../../hooks/useTableControls";
import { matchesSearch } from "../../utils/search";
import { PageHeader, Panel } from "./InventoryUI";
import {
  PURPOSE_LABEL,
  btnGhost,
  dateText,
  errorText,
  inputClass,
  labelClass,
  ownerOptions,
  peso,
  useInventoryMeta,
} from "./inventoryShared";

// Inventory -> Stock on hand: what is where, per owner and purpose, at
// average cost per piece. Click a row for its movements.

const COLUMNS = {
  item: { value: (r) => r.item_name },
  category: {},
  location: { value: (r) => r.location_name },
  owner: { value: (r) => r.owner_name },
  purpose: { value: (r) => PURPOSE_LABEL[r.purpose] || r.purpose },
  qty: { value: (r) => r.qty, filterable: false },
  cost: { value: (r) => r.avg_cost, filterable: false },
  value: { value: (r) => r.value, filterable: false },
  low: { value: (r) => (r.low ? "Reorder" : "OK") },
};

const MOVE_LABEL = {
  receive: "Received",
  receive_void: "Receiving voided",
  transfer_out: "Transfer out",
  transfer_in: "Transfer in",
  release: "Released",
  return: "Returned to supplier",
  adjust: "Count adjustment",
};

function Movements({ row, onClose }) {
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  useEffect(() => {
    const run = async () => {
      try {
        const all = await getMovements({ item_id: row.item_id, location_id: row.location_id, limit: 500 });
        setRows(all.filter((m) => m.owner_name === row.owner_name && m.purpose === row.purpose));
      } catch (e) {
        setError(errorText(e));
      }
    };
    run();
  }, [row]);

  return (
    <Panel
      title={`${row.item_name} at ${row.location_name}`}
      right={
        <button type="button" className={btnGhost} onClick={onClose} aria-label="Close movements">
          <X size={14} /> Close
        </button>
      }
    >
      <p className="mb-3 text-sm text-fg-subtle">
        {row.owner_name}, {PURPOSE_LABEL[row.purpose]}. Now {row.qty_text}.
      </p>
      {error && <p className="text-sm text-danger">{error}</p>}
      {!rows && !error && <p className="text-sm text-fg-subtle">Loading...</p>}
      {rows && (
        <div className={TABLE_WRAP}>
          <table className="w-full text-sm">
            <thead className={TABLE_HEAD}>
              <tr>
                <th className="px-4 py-3 text-left">Date</th>
                <th className="px-4 py-3 text-left">What</th>
                <th className="px-4 py-3 text-left">Ref</th>
                <th className="px-4 py-3 text-right">Qty</th>
                <th className="px-4 py-3 text-right">Cost / pc</th>
                <th className="px-4 py-3 text-left">By</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((m) => (
                <tr key={m.id} className={TABLE_ROW}>
                  <td className="px-4 py-2.5 tabular-nums">{dateText(m.day)}</td>
                  <td className="px-4 py-2.5">{MOVE_LABEL[m.kind] || m.kind}</td>
                  <td className="px-4 py-2.5 tabular-nums text-fg-muted">{m.ref_no || "--"}</td>
                  <td className={`px-4 py-2.5 text-right tabular-nums ${m.qty < 0 ? "text-danger" : "text-success"}`}>
                    {m.qty > 0 ? "+" : ""}
                    {m.qty_text}
                  </td>
                  <td className="px-4 py-2.5 text-right tabular-nums">{m.unit_cost != null ? peso(m.unit_cost, 4) : "--"}</td>
                  <td className="px-4 py-2.5 text-fg-muted">{m.by || "--"}</td>
                </tr>
              ))}
              {!rows.length && (
                <tr>
                  <td colSpan={6} className="px-4 py-6 text-center text-fg-subtle">
                    No movements.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}
    </Panel>
  );
}

export default function StockOnHand() {
  const { meta } = useInventoryMeta();
  const [filters, setFilters] = useState({ location_id: "", purpose: "", owner: "" });
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [open, setOpen] = useState(null);

  useEffect(() => {
    const run = async () => {
      try {
        const params = {};
        if (filters.location_id) params.location_id = filters.location_id;
        if (filters.purpose) params.purpose = filters.purpose;
        if (filters.owner) params.owner = filters.owner;
        setRows(await getStock(params));
        setError("");
      } catch (e) {
        setError(errorText(e));
      }
    };
    run();
  }, [filters]);

  const shown = useMemo(
    () =>
      (rows || []).filter((r) =>
        matchesSearch(search, r.item_name, r.code, r.category, r.location_name, r.owner_name),
      ),
    [rows, search],
  );
  const tc = useTableControls(shown, COLUMNS, { initialSort: { key: "item", dir: "asc" } });
  const totalValue = tc.rows.reduce((s, r) => s + (r.value || 0), 0);
  const lowItems = new Set((rows || []).filter((r) => r.low).map((r) => r.item_id)).size;
  const set = (k, v) => setFilters((p) => ({ ...p, [k]: v }));
  const owners = [{ id: "own", name: "TPC (own)" }, ...ownerOptions(meta).slice(1)];

  return (
    <div className="space-y-5">
      <SectionTabs group="Inventory" />
      <PageHeader
        title="Stock on hand"
        subtitle="Stock per location, owner and purpose. Cost is the average per piece paid on receiving, net of discounts. Reorder shows when all for-sale pieces of an item, across every location, are at or below its reorder level."
      />

      <div className="grid gap-3 sm:grid-cols-3">
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-sm text-fg-muted">Rows shown</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-fg">{tc.rows.length}</p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-sm text-fg-muted">Value at average cost</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-fg">{peso(totalValue)}</p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-sm text-fg-muted">Items to reorder</p>
          <p className={`mt-1 text-2xl font-semibold tabular-nums ${lowItems ? "text-warning" : "text-fg"}`}>{lowItems}</p>
        </div>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <div className="w-48">
          <label className={labelClass}>Location</label>
          <select className={inputClass} value={filters.location_id} onChange={(e) => set("location_id", e.target.value)}>
            <option value="">All locations</option>
            {(meta?.locations || []).map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
        <div className="w-40">
          <label className={labelClass}>Purpose</label>
          <select className={inputClass} value={filters.purpose} onChange={(e) => set("purpose", e.target.value)}>
            <option value="">Both</option>
            <option value="sale">For sale</option>
            <option value="storage">Storage only</option>
          </select>
        </div>
        <div className="w-48">
          <label className={labelClass}>Owner</label>
          <select className={inputClass} value={filters.owner} onChange={(e) => set("owner", e.target.value)}>
            <option value="">All owners</option>
            {owners.map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </div>
        <SearchInput value={search} onChange={setSearch} placeholder="Search item, location, owner" className="sm:ml-auto" />
      </div>

      {error && <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}

      {open && <Movements row={open} onClose={() => setOpen(null)} />}

      <div className={TABLE_WRAP}>
        <table className="w-full text-sm">
          <thead className={TABLE_HEAD}>
            <tr>
              <SortFilterTh tc={tc} col="item">Item</SortFilterTh>
              <SortFilterTh tc={tc} col="category">Category</SortFilterTh>
              <SortFilterTh tc={tc} col="location">Location</SortFilterTh>
              <SortFilterTh tc={tc} col="owner">Owner</SortFilterTh>
              <SortFilterTh tc={tc} col="purpose">Purpose</SortFilterTh>
              <SortFilterTh tc={tc} col="qty" align="right">On hand</SortFilterTh>
              <SortFilterTh tc={tc} col="cost" align="right">Avg cost / pc</SortFilterTh>
              <SortFilterTh tc={tc} col="value" align="right">Value</SortFilterTh>
              <SortFilterTh tc={tc} col="low">Status</SortFilterTh>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {tc.rows.map((r) => (
              <tr key={`${r.item_id}-${r.location_id}-${r.owner_company_id}-${r.purpose}`} className={TABLE_ROW}>
                <td className="px-4 py-3">
                  <div className="font-medium text-fg">{r.item_name}</div>
                  {r.code && <div className="text-xs text-fg-subtle">{r.code}</div>}
                </td>
                <td className="px-4 py-3 text-fg-muted">{r.category || "--"}</td>
                <td className="px-4 py-3 text-fg-muted">{r.location_name}</td>
                <td className="px-4 py-3 text-fg-muted">{r.owner_name}</td>
                <td className="px-4 py-3 text-fg-muted">{PURPOSE_LABEL[r.purpose] || r.purpose}</td>
                <td className="px-4 py-3 text-right font-medium tabular-nums">{r.qty_text}</td>
                <td className="px-4 py-3 text-right tabular-nums">{r.avg_cost != null ? peso(r.avg_cost, 4) : "--"}</td>
                <td className="px-4 py-3 text-right tabular-nums">{peso(r.value)}</td>
                <td className="px-4 py-3">
                  {r.purpose === "sale" ? (
                    <StatusPill tone={r.low ? "warning" : "success"}>{r.low ? "Reorder" : "OK"}</StatusPill>
                  ) : (
                    <span className="text-fg-subtle">--</span>
                  )}
                </td>
                <td className="px-4 py-3 text-right">
                  <button type="button" className={btnGhost} onClick={() => setOpen(r)} title="Movements">
                    <HistoryIcon size={14} />
                  </button>
                </td>
              </tr>
            ))}
            {!tc.rows.length && (
              <tr>
                <td colSpan={10} className="px-4 py-10 text-center text-sm text-fg-subtle">
                  {rows ? "No stock here yet. Confirm a receiving to bring stock in." : "Loading..."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
