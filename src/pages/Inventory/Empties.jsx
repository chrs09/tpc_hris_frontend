import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Undo2 } from "lucide-react";
import { getEmpties, returnEmpties } from "../../api/inventory";
import DateInput from "../../components/ui/datePicker/DateInput";
import SearchInput from "../../components/ui/searchInput/SearchInput";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import SortFilterTh from "../../components/ui/table/SortFilterTh";
import { TABLE_HEAD, TABLE_ROW, TABLE_WRAP } from "../../components/ui/table/tableStyles";
import useTableControls from "../../hooks/useTableControls";
import { matchesSearch } from "../../utils/search";
import { PageHeader, Panel } from "./InventoryUI";
import { btnGhost, btnPrimary, dateText, errorText, inputClass, labelClass, peso, today } from "./inventoryShared";

// Inventory -> Empties: crates and bottles that came with deliveries (with
// a deposit) and are owed back to the supplier. Received on confirmed
// receivings; returning them here brings the balance down.

const BAL_COLUMNS = {
  supplier: { value: (r) => r.supplier_name },
  item: { value: (r) => r.item_name },
  received: { filterable: false },
  returned: { filterable: false },
  net: { filterable: false },
  deposit: { value: (r) => r.deposit_value, filterable: false },
  actions: { sortable: false, filterable: false },
};

const LOG_COLUMNS = {
  date: { value: (r) => r.day, filter: (r) => dateText(r.day) },
  supplier: { value: (r) => r.supplier_name },
  item: { value: (r) => r.item_name },
  source: { value: (r) => SOURCE[r.source] || r.source },
  qty: { filterable: false },
  ref: { value: (r) => r.ref_no },
  by: {},
};

const SOURCE = { receiving: "Received", return: "Returned", void: "Receiving voided" };

function ReturnForm({ row, onDone, onCancel }) {
  const [f, setF] = useState({ qty: "", ref_no: "", day: today(), note: "" });
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  const save = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await returnEmpties({
        supplier_id: row.supplier_id,
        supplier_name: row.supplier_name,
        item_id: row.item_id,
        qty: Number(f.qty),
        ref_no: f.ref_no || null,
        day: f.day || null,
        note: f.note || null,
      });
      toast.success(`${f.qty} ${row.item_name} returned.`);
      onDone();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSaving(false);
    }
  };
  return (
    <form onSubmit={save} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-5">
      <div>
        <label className={labelClass}>Quantity (owed {row.net})</label>
        <input
          type="number"
          min="1"
          max={row.net}
          className={inputClass}
          value={f.qty}
          onChange={(e) => set("qty", e.target.value)}
          required
        />
      </div>
      <div>
        <label className={labelClass}>Date</label>
        <DateInput value={f.day} onChange={(v) => set("day", v)} max={today()} className={inputClass} />
      </div>
      <div>
        <label className={labelClass}>Reference no.</label>
        <input className={inputClass} value={f.ref_no} onChange={(e) => set("ref_no", e.target.value)} placeholder="e.g. DR with returns" />
      </div>
      <div>
        <label className={labelClass}>Note</label>
        <input className={inputClass} value={f.note} onChange={(e) => set("note", e.target.value)} />
      </div>
      <div className="flex items-end justify-end gap-2">
        <button type="button" className={btnGhost} onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className={btnPrimary} disabled={saving}>
          {saving ? "Saving..." : "Return"}
        </button>
      </div>
    </form>
  );
}

export default function Empties() {
  const [data, setData] = useState(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [returning, setReturning] = useState(null);

  const load = useCallback(async () => {
    try {
      setData(await getEmpties());
      setError("");
    } catch (e) {
      setError(errorText(e));
    }
  }, []);
  useEffect(() => {
    const run = async () => {
      await load();
    };
    run();
  }, [load]);

  const balances = useMemo(
    () => (data?.balances || []).filter((b) => matchesSearch(search, b.supplier_name, b.item_name)),
    [data, search],
  );
  const log = useMemo(
    () => (data?.log || []).filter((l) => matchesSearch(search, l.supplier_name, l.item_name, l.ref_no, l.note)),
    [data, search],
  );
  const btc = useTableControls(balances, BAL_COLUMNS, { initialSort: { key: "supplier", dir: "asc" } });
  const ltc = useTableControls(log, LOG_COLUMNS, { initialSort: { key: "date", dir: "desc" } });
  const totalDeposit = btc.rows.reduce((s, b) => s + (b.deposit_value || 0), 0);
  const totalOwed = btc.rows.reduce((s, b) => s + (b.net || 0), 0);

  return (
    <div className="space-y-5">
      <SectionTabs group="Inventory" />
      <PageHeader
        title="Empties"
        subtitle="Crates and bottles that came with deliveries and are owed back to the supplier, with their deposit. They come in with confirmed receivings; record what goes back here."
        right={<SearchInput value={search} onChange={setSearch} placeholder="Search supplier, item" />}
      />
      {error && <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}

      <div className="grid gap-3 sm:grid-cols-2">
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-sm text-fg-muted">Empties still owed</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-fg">{totalOwed.toLocaleString()}</p>
        </div>
        <div className="rounded-xl border border-border bg-surface p-4">
          <p className="text-sm text-fg-muted">Deposit value</p>
          <p className="mt-1 text-2xl font-semibold tabular-nums text-fg">{peso(totalDeposit)}</p>
        </div>
      </div>

      {returning && (
        <Panel title={`Return ${returning.item_name} to ${returning.supplier_name}`}>
          <ReturnForm
            key={`${returning.supplier_id}-${returning.item_id}`}
            row={returning}
            onCancel={() => setReturning(null)}
            onDone={async () => {
              setReturning(null);
              await load();
            }}
          />
        </Panel>
      )}

      <div className={TABLE_WRAP}>
        <table className="w-full text-sm">
          <thead className={TABLE_HEAD}>
            <tr>
              <SortFilterTh tc={btc} col="supplier">Supplier</SortFilterTh>
              <SortFilterTh tc={btc} col="item">Empty</SortFilterTh>
              <SortFilterTh tc={btc} col="received" align="right">Received</SortFilterTh>
              <SortFilterTh tc={btc} col="returned" align="right">Returned</SortFilterTh>
              <SortFilterTh tc={btc} col="net" align="right">Owed</SortFilterTh>
              <SortFilterTh tc={btc} col="deposit" align="right">Deposit</SortFilterTh>
              <SortFilterTh tc={btc} col="actions" />
            </tr>
          </thead>
          <tbody>
            {btc.rows.map((b) => (
              <tr key={`${b.supplier_id || b.supplier_name}-${b.item_id}`} className={TABLE_ROW}>
                <td className="px-4 py-3">{b.supplier_name || "--"}</td>
                <td className="px-4 py-3 font-medium text-fg">{b.item_name}</td>
                <td className="px-4 py-3 text-right tabular-nums">{b.received.toLocaleString()}</td>
                <td className="px-4 py-3 text-right tabular-nums">{b.returned.toLocaleString()}</td>
                <td className="px-4 py-3 text-right font-semibold tabular-nums">{b.net.toLocaleString()}</td>
                <td className="px-4 py-3 text-right tabular-nums">
                  {peso(b.deposit_value)}
                  {b.deposit_each != null && <div className="text-xs text-fg-subtle">{peso(b.deposit_each)} each</div>}
                </td>
                <td className="px-4 py-3 text-right">
                  {b.net > 0 && (
                    <button type="button" className={btnGhost} onClick={() => setReturning(b)}>
                      <Undo2 size={14} /> Return
                    </button>
                  )}
                </td>
              </tr>
            ))}
            {!btc.rows.length && (
              <tr>
                <td colSpan={7} className="px-4 py-10 text-center text-sm text-fg-subtle">
                  {data ? "No empties yet. They come in on receivings with an Empties line." : "Loading..."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>

      <Panel title="History">
        <div className={TABLE_WRAP}>
          <table className="w-full text-sm">
            <thead className={TABLE_HEAD}>
              <tr>
                <SortFilterTh tc={ltc} col="date">Date</SortFilterTh>
                <SortFilterTh tc={ltc} col="supplier">Supplier</SortFilterTh>
                <SortFilterTh tc={ltc} col="item">Empty</SortFilterTh>
                <SortFilterTh tc={ltc} col="source">What</SortFilterTh>
                <SortFilterTh tc={ltc} col="qty" align="right">Qty</SortFilterTh>
                <SortFilterTh tc={ltc} col="ref">Ref</SortFilterTh>
                <SortFilterTh tc={ltc} col="by">By</SortFilterTh>
              </tr>
            </thead>
            <tbody>
              {ltc.rows.map((l) => (
                <tr key={l.id} className={TABLE_ROW}>
                  <td className="px-4 py-2.5 tabular-nums">{dateText(l.day)}</td>
                  <td className="px-4 py-2.5">{l.supplier_name || "--"}</td>
                  <td className="px-4 py-2.5">{l.item_name}</td>
                  <td className="px-4 py-2.5">{SOURCE[l.source] || l.source}</td>
                  <td className={`px-4 py-2.5 text-right tabular-nums ${l.qty < 0 ? "text-danger" : "text-success"}`}>
                    {l.qty > 0 ? "+" : ""}
                    {l.qty}
                  </td>
                  <td className="px-4 py-2.5 tabular-nums text-fg-muted">
                    {l.ref_no || "--"}
                    {l.note && <div className="text-xs text-fg-subtle">{l.note}</div>}
                  </td>
                  <td className="px-4 py-2.5 text-fg-muted">{l.by || "--"}</td>
                </tr>
              ))}
              {!ltc.rows.length && (
                <tr>
                  <td colSpan={7} className="px-4 py-6 text-center text-fg-subtle">
                    Nothing yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </Panel>
    </div>
  );
}
