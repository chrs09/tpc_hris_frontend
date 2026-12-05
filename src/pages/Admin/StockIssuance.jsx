import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import {
  getExpenseVehicles,
  getStockIssuances,
  getStockItemHistory,
  getStockItems,
  issueStock,
  voidStockIssuance,
} from "../../api/expenseSetup";
import SearchSelect from "../../components/SearchSelect";
import { promptDialog } from "../../components/ui/dialog/dialogService";
import SearchInput from "../../components/ui/searchInput/SearchInput";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import StatusPill from "../../components/ui/statusPill/StatusPill";
import { TABLE_HEAD, TABLE_ROW, TABLE_WRAP } from "../../components/ui/table/tableStyles";
import { matchesSearch } from "../../utils/search";
import DateInput from "../../components/ui/datePicker/DateInput";

const errorText = (error) =>
  error.response?.data?.detail || error.message || "Something went wrong.";

const qtyText = (n) => Number(n || 0).toLocaleString(undefined, { maximumFractionDigits: 2 });
const money = (n) =>
  n === null || n === undefined
    ? "--"
    : `₱${Number(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const dateText = (d) => (d ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString() : "--");

// Local date (not UTC) for the date input.
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const inputClass =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary/30";

function IssueForm({ item, vehicles, saving, onIssue, onCancel }) {
  const [qty, setQty] = useState("1");
  const [toTruck, setToTruck] = useState(true);
  const [vehicle, setVehicle] = useState(null);
  const [issuedTo, setIssuedTo] = useState("");
  const [issuedOn, setIssuedOn] = useState(today());
  const [notes, setNotes] = useState("");
  const n = Number(qty);
  const tooMany = n > item.on_hand;
  const ready = n > 0 && !tooMany && (toTruck ? vehicle : issuedTo.trim()) && issuedOn;

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        if (!ready) return;
        onIssue({
          particular_id: item.id,
          qty: n,
          vehicle_id: toTruck ? vehicle.id : null,
          issued_to: toTruck ? null : issuedTo.trim(),
          issued_on: issuedOn,
          notes: notes.trim() || null,
        });
      }}
      className="grid gap-3 md:grid-cols-[minmax(0,0.6fr)_minmax(0,1.6fr)_minmax(0,0.8fr)_minmax(0,1.4fr)]"
    >
      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-fg-subtle">
          Qty ({qtyText(item.on_hand)} on hand)
        </span>
        <input
          type="number"
          min="0"
          step="0.01"
          value={qty}
          onChange={(e) => setQty(e.target.value)}
          className={`${inputClass} ${tooMany ? "border-danger" : ""}`}
        />
        {tooMany && <span className="mt-1 block text-xs text-danger">More than on hand.</span>}
      </label>
      <div>
        <span className="mb-1.5 flex items-center gap-3 text-xs font-medium text-fg-subtle">
          Issued to
          <span className="inline-flex rounded-md border border-border p-0.5">
            {[
              [true, "Truck"],
              [false, "Other"],
            ].map(([value, label]) => (
              <button
                key={label}
                type="button"
                aria-pressed={toTruck === value}
                onClick={() => setToTruck(value)}
                className={`rounded px-2 py-0.5 ${toTruck === value ? "bg-primary text-primary-foreground" : "text-fg-muted"}`}
              >
                {label}
              </button>
            ))}
          </span>
        </span>
        {toTruck ? (
          <SearchSelect
            value={vehicle}
            options={vehicles}
            getOptionLabel={(v) => (v ? `${v.plate_number}${v.unit_code ? ` (${v.unit_code})` : ""}` : "")}
            getOptionValue={(v) => v?.id}
            onChange={setVehicle}
            placeholder="Which truck"
          />
        ) : (
          <input
            value={issuedTo}
            onChange={(e) => setIssuedTo(e.target.value)}
            placeholder="Person, shop or place"
            maxLength={150}
            className={inputClass}
          />
        )}
      </div>
      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-fg-subtle">Date issued</span>
        <DateInput max={today()} value={issuedOn} onChange={(value) => setIssuedOn(value)} className={inputClass} />
      </label>
      <label className="block">
        <span className="mb-1.5 block text-xs font-medium text-fg-subtle">Notes (optional)</span>
        <input
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="e.g. replaced front left tire"
          maxLength={255}
          className={inputClass}
        />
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
          disabled={saving || !ready}
          className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
        >
          {saving ? "Issuing..." : `Issue ${item.name}`}
        </button>
      </div>
    </form>
  );
}

function History({ itemId }) {
  const [data, setData] = useState(null);
  useEffect(() => {
    let cancelled = false;
    getStockItemHistory(itemId)
      .then((d) => !cancelled && setData(d))
      .catch((error) => !cancelled && setData({ error: errorText(error) }));
    return () => {
      cancelled = true;
    };
  }, [itemId]);
  if (!data) return <p className="text-sm text-fg-subtle">Loading...</p>;
  if (data.error) return <p className="text-sm text-danger">{data.error}</p>;
  if (!data.rows.length) return <p className="text-sm text-fg-subtle">Nothing in or out yet.</p>;
  return (
    <ul className="space-y-1 text-sm">
      {data.rows.map((r, i) => (
        <li key={`${r.kind}-${r.id ?? r.expense_id}-${i}`} className={`flex flex-wrap gap-x-3 ${r.voided_at ? "line-through opacity-60" : ""}`}>
          <span className="w-24 shrink-0 text-fg-subtle">{dateText(r.date)}</span>
          <span className={`w-16 shrink-0 font-semibold tabular-nums ${r.kind === "in" ? "text-success" : "text-fg"}`}>
            {r.kind === "in" ? "+" : "−"}
            {qtyText(r.qty)}
          </span>
          <span className="text-fg-muted">
            {r.kind === "in"
              ? `Bought on ${r.expense_number || "an expense"}${r.supplier ? ` from ${r.supplier}` : ""}${r.unit_price != null ? ` at ${money(r.unit_price)}` : ""}`
              : `Issued to ${r.vehicle_plate || r.issued_to}${r.issued_by_name ? ` by ${r.issued_by_name}` : ""}${r.notes ? `: ${r.notes}` : ""}`}
          </span>
        </li>
      ))}
    </ul>
  );
}

// Fleet Management -> Stock Issuance: auto parts and other stock items the
// stock keeper holds instead of fitting them to a truck straight away. Stock
// comes in from Finance -> Expenses lines charged to "stock item" and goes
// out here. A wrong issuance is voided (the items go back into stock).
export default function StockIssuance() {
  const [items, setItems] = useState(null);
  const [issuances, setIssuances] = useState([]);
  const [vehicles, setVehicles] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [inStockOnly, setInStockOnly] = useState(false);
  const [issuing, setIssuing] = useState(null);
  const [historyId, setHistoryId] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoadError("");
      const [list, recent] = await Promise.all([getStockItems(), getStockIssuances()]);
      setItems(list);
      setIssuances(recent);
    } catch (error) {
      setLoadError(errorText(error));
      setItems((prev) => prev || []);
    }
  }, []);

  useEffect(() => {
    load();
    getExpenseVehicles()
      .then(setVehicles)
      .catch(() => setVehicles([]));
  }, [load]);

  const issue = async (payload) => {
    try {
      setSaving(true);
      await issueStock(payload);
      toast.success("Issued.");
      setIssuing(null);
      await load();
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  const voidIt = async (row) => {
    const reason = await promptDialog(
      `Void issuing ${qtyText(row.qty)} ${row.item_name} to ${row.vehicle_plate || row.issued_to}? They go back into stock. Why?`,
      "",
    );
    if (reason === null) return;
    if (!reason.trim()) {
      toast.error("Say why it's being voided.");
      return;
    }
    try {
      await voidStockIssuance(row.id, reason.trim());
      toast.success("Voided. The items are back in stock.");
      await load();
    } catch (error) {
      toast.error(errorText(error));
    }
  };

  const visible = useMemo(
    () => (items || []).filter((i) => (!inStockOnly || i.on_hand > 0) && matchesSearch(search, i.name)),
    [items, inStockOnly, search],
  );
  const stockValue = (items || []).reduce((sum, i) => sum + Math.max(i.on_hand, 0) * (i.last_unit_price || 0), 0);
  const inStock = (items || []).filter((i) => i.on_hand > 0).length;

  return (
    <div className="space-y-5">
      <SectionTabs group="Fleet Management" />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-fg">Stock Issuance</h1>
          <p className="mt-1 max-w-[70ch] text-sm text-fg-subtle">
            Parts and supplies kept in stock instead of going straight to a truck. They come in from
            expense lines charged to &quot;Stock item&quot; and go out here. Items are set up on{" "}
            <Link to="/dashboard/finance/particulars" className="font-medium text-primary hover:underline">
              Particulars
            </Link>
            .
          </p>
        </div>
        {items && (
          <p className="text-sm text-fg-muted">
            {inStock} items in stock, worth about <span className="font-semibold text-fg">{money(stockValue)}</span>
          </p>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-3">
        <SearchInput value={search} onChange={setSearch} placeholder="Search item..." />
        <label className="inline-flex items-center gap-2 text-sm text-fg-muted">
          <input type="checkbox" checked={inStockOnly} onChange={(e) => setInStockOnly(e.target.checked)} />
          In stock only
        </label>
      </div>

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
                <th className="px-4 py-3 text-right">Bought</th>
                <th className="px-4 py-3 text-right">Issued</th>
                <th className="px-4 py-3 text-right">On hand</th>
                <th className="px-4 py-3 text-right">Last price</th>
                <th className="px-4 py-3 text-left">Last bought</th>
                <th className="px-4 py-3" aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {visible.map((item) => (
                <Fragment key={item.id}>
                  <tr className={TABLE_ROW}>
                    <td className="px-4 py-3">
                      <p className="font-semibold">{item.name}</p>
                      {item.unit && <p className="text-xs text-fg-subtle">per {item.unit.toLowerCase()}</p>}
                    </td>
                    <td className="px-4 py-3 text-right tabular-nums text-fg-muted">{qtyText(item.received)}</td>
                    <td className="px-4 py-3 text-right tabular-nums text-fg-muted">{qtyText(item.issued)}</td>
                    <td className="px-4 py-3 text-right">
                      <span className={`font-semibold tabular-nums ${item.on_hand > 0 ? "text-fg" : "text-fg-subtle"}`}>
                        {qtyText(item.on_hand)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 text-right tabular-nums text-fg-muted">{money(item.last_unit_price)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-fg-muted">{dateText(item.last_received_on)}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-right">
                      <div className="inline-flex gap-2">
                        <button
                          type="button"
                          onClick={() => setHistoryId(historyId === item.id ? null : item.id)}
                          aria-expanded={historyId === item.id}
                          className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-fg-muted hover:bg-surface-hover"
                        >
                          History
                        </button>
                        <button
                          type="button"
                          disabled={item.on_hand <= 0 || !!issuing}
                          onClick={() => setIssuing(item)}
                          className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-40"
                        >
                          Issue
                        </button>
                      </div>
                    </td>
                  </tr>
                  {issuing?.id === item.id && (
                    <tr className="border-t border-border bg-surface-hover/40">
                      <td colSpan={7} className="px-4 py-4">
                        <IssueForm item={item} vehicles={vehicles} saving={saving} onIssue={issue} onCancel={() => setIssuing(null)} />
                      </td>
                    </tr>
                  )}
                  {historyId === item.id && (
                    <tr className="border-t border-border bg-surface-hover/40">
                      <td colSpan={7} className="px-4 py-4">
                        <History itemId={item.id} />
                      </td>
                    </tr>
                  )}
                </Fragment>
              ))}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-10 text-center text-fg-subtle">
                    {items.length === 0
                      ? "Nothing in stock yet. Charge an expense line to \"Stock item\" to add it here."
                      : "No items match."}
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      )}

      <section className="space-y-3">
        <h2 className="text-base font-semibold text-fg">Recent issuances</h2>
        <div className={TABLE_WRAP}>
          <table className="w-full text-sm text-fg">
            <thead className={TABLE_HEAD}>
              <tr>
                <th className="px-4 py-3 text-left">Date</th>
                <th className="px-4 py-3 text-left">Item</th>
                <th className="px-4 py-3 text-right">Qty</th>
                <th className="px-4 py-3 text-left">Issued to</th>
                <th className="px-4 py-3 text-left">By</th>
                <th className="px-4 py-3 text-left">Status</th>
                <th className="px-4 py-3" aria-label="Actions" />
              </tr>
            </thead>
            <tbody>
              {issuances.map((r) => (
                <tr key={r.id} className={`${TABLE_ROW} ${r.voided_at ? "opacity-60" : ""}`}>
                  <td className="whitespace-nowrap px-4 py-3 text-fg-muted">{dateText(r.issued_on)}</td>
                  <td className="px-4 py-3">
                    <p className="font-medium">{r.item_name}</p>
                    {r.notes && <p className="text-xs text-fg-subtle">{r.notes}</p>}
                  </td>
                  <td className="px-4 py-3 text-right tabular-nums">{qtyText(r.qty)}</td>
                  <td className="px-4 py-3">{r.vehicle_plate || r.issued_to}</td>
                  <td className="px-4 py-3 text-fg-muted">{r.issued_by_name || "--"}</td>
                  <td className="px-4 py-3">
                    {r.voided_at ? (
                      <StatusPill tone="neutral" title={`${r.void_reason || ""}${r.voided_by_name ? ` (${r.voided_by_name})` : ""}`}>
                        Voided
                      </StatusPill>
                    ) : (
                      <StatusPill tone="success">Issued</StatusPill>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    {!r.voided_at && (
                      <button
                        type="button"
                        onClick={() => voidIt(r)}
                        className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-fg-muted hover:bg-surface-hover"
                      >
                        Void
                      </button>
                    )}
                  </td>
                </tr>
              ))}
              {issuances.length === 0 && (
                <tr>
                  <td colSpan={7} className="px-4 py-8 text-center text-fg-subtle">
                    Nothing issued yet.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
}
