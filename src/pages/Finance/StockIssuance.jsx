import { Fragment, useCallback, useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { History as HistoryIcon, Pencil, Printer } from "lucide-react";
import {
  getExpenseVehicles,
  getNextStockIssue,
  getStockIssuances,
  getStockItemHistory,
  getStockItems,
  getStockReceivers,
  getStockSummary,
  issueStock,
  setStockReorderLevel,
  voidStockIssuance,
} from "../../api/expenseSetup";
import SearchSelect from "../../components/SearchSelect";
import { promptDialog } from "../../components/ui/dialog/dialogService";
import DateInput from "../../components/ui/datePicker/DateInput";
import SearchInput from "../../components/ui/searchInput/SearchInput";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import StatusPill from "../../components/ui/statusPill/StatusPill";
import { TABLE_HEAD, TABLE_ROW, TABLE_WRAP } from "../../components/ui/table/tableStyles";
import { matchesSearch } from "../../utils/search";

// Finance -> Stock Issuance: parts and supplies the stock keeper holds
// instead of fitting them to a truck straight away. Stock comes in from
// Finance -> Expenses lines charged to "Stock item" and goes out here, at
// the item's average cost. Each issue posts as an expense to the truck on
// the day it's released (its category and cost center; see Expense
// Summary). A wrong issue is voided and the items go back into stock.

const errorText = (error) =>
  error.response?.data?.detail || error.message || "Something went wrong.";

const qtyText = (n) => Number(n || 0).toLocaleString("en-PH", { maximumFractionDigits: 2 });
const peso = (n) =>
  n === null || n === undefined
    ? "--"
    : `₱${Number(n).toLocaleString("en-PH", { minimumFractionDigits: 0, maximumFractionDigits: 2 })}`;
const dateText = (d) =>
  d
    ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString("en-US", { month: "short", day: "numeric" })
    : "--";
const longDate = (d) =>
  d
    ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString("en-US", {
        month: "long",
        day: "numeric",
        year: "numeric",
      })
    : "";

// Local date (not UTC) for the date input.
const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const inputClass =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary/30";
const labelClass = "mb-1.5 block text-xs font-medium text-fg-subtle";

const STATUS = {
  ok: ["success", "OK"],
  reorder: ["warning", "Reorder"],
  out: ["danger", "Out"],
};

const esc = (v) =>
  String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

// The issue slip, printed from a hidden frame (no pop-up to block).
function printSlip(issue) {
  const rows = [
    ["Item", issue.item_name],
    ["Quantity", `${qtyText(issue.qty)}${issue.unit ? ` ${issue.unit}` : ""}`],
    ["Cost each", peso(issue.unit_cost)],
    ["Cost of this issue", peso(issue.cost)],
    ["Truck", issue.vehicle_plate || "--"],
    ["Reason", issue.reason || "--"],
    ["Work order no.", issue.work_order_no || "--"],
    ["Posts to", [issue.category_name, issue.cost_center_name].filter(Boolean).join(", ") || "--"],
  ];
  const html = `<!doctype html><html><head><meta charset="utf-8"><title>${esc(issue.number)}</title>
<style>
  body{font:13px/1.5 system-ui,sans-serif;color:#111;margin:32px}
  h1{font-size:20px;margin:0}
  .top{display:flex;justify-content:space-between;align-items:flex-end;border-bottom:2px solid #111;padding-bottom:8px;margin-bottom:16px}
  table{width:100%;border-collapse:collapse}
  td{padding:7px 4px;border-bottom:1px solid #ddd;vertical-align:top}
  td:first-child{color:#555;width:38%}
  .sign{display:grid;grid-template-columns:1fr 1fr;gap:40px;margin-top:56px}
  .sign div{border-top:1px solid #111;padding-top:4px;color:#555}
</style></head><body>
<div class="top"><div><h1>Stock issue slip</h1><div>${esc(longDate(issue.issued_on))}</div></div><strong style="font-size:18px">${esc(issue.number)}</strong></div>
<table>${rows.map(([k, v]) => `<tr><td>${esc(k)}</td><td>${esc(v)}</td></tr>`).join("")}</table>
<div class="sign"><div>Issued by: ${esc(issue.issued_by_name || "")}</div><div>Received by: ${esc(issue.received_by_name || "")}${
    issue.received_by_position ? ` (${esc(issue.received_by_position)})` : ""
  }</div></div>
</body></html>`;
  const frame = document.createElement("iframe");
  frame.setAttribute("aria-hidden", "true");
  frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
  document.body.appendChild(frame);
  const doc = frame.contentWindow.document;
  doc.open();
  doc.write(html);
  doc.close();
  setTimeout(() => {
    frame.contentWindow.focus();
    frame.contentWindow.print();
    setTimeout(() => frame.remove(), 1000);
  }, 100);
}

function StatCard({ label, value, valueClass = "text-fg", note }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <p className="text-sm text-fg-muted">{label}</p>
      <p className={`mt-1 text-2xl font-semibold tabular-nums ${valueClass}`}>{value}</p>
      {note && <p className="mt-0.5 text-xs text-fg-subtle">{note}</p>}
    </div>
  );
}

function Panel({ title, children, right }) {
  return (
    <section className="rounded-xl border border-border bg-surface p-4 sm:p-5">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-base font-semibold text-fg">{title}</h2>
        {right}
      </div>
      {children}
    </section>
  );
}

function IssueForm({ number, items, vehicles, receivers, reasons, selectedId, onSelect, saving, onIssue }) {
  const item = items.find((i) => i.id === selectedId) || null;
  const [qty, setQty] = useState("1");
  const [vehicle, setVehicle] = useState(null);
  const [reason, setReason] = useState(reasons[0] || "");
  const [workOrder, setWorkOrder] = useState("");
  const [receiver, setReceiver] = useState(null);
  const [issuedOn, setIssuedOn] = useState(today());

  const n = Number(qty);
  const tooMany = item && n > item.on_hand;
  const cost = item && n > 0 && item.average_cost != null ? n * item.average_cost : null;
  const ready = item && n > 0 && !tooMany && (vehicle || receiver) && issuedOn;
  const issuable = items.filter((i) => i.on_hand > 0 && i.is_active);

  const submit = (e) => {
    e.preventDefault();
    if (!ready) return;
    onIssue({
      particular_id: item.id,
      qty: n,
      vehicle_id: vehicle?.id || null,
      reason: reason || null,
      work_order_no: workOrder.trim() || null,
      received_by_employee_id: receiver?.id || null,
      issued_on: issuedOn,
    }).then((ok) => {
      if (!ok) return;
      setQty("1");
      setWorkOrder("");
    });
  };

  const posting = item
    ? [item.category_name, vehicle ? `Truck ${vehicle.plate_number}` : null, item.cost_center_name].filter(Boolean)
    : [];

  return (
    <form onSubmit={submit} className="space-y-4">
      <label className="block">
        <span className={labelClass}>Item</span>
        <SearchSelect
          value={item}
          options={issuable}
          getOptionLabel={(i) => i?.name || ""}
          getOptionValue={(i) => i?.id}
          onChange={(i) => onSelect(i?.id ?? null)}
          placeholder={issuable.length ? "Pick an item in stock" : "Nothing in stock"}
        />
      </label>

      <div className="grid grid-cols-3 gap-3">
        <div>
          <span className={labelClass}>On hand</span>
          <p className="text-xl font-semibold tabular-nums text-fg">{item ? qtyText(item.on_hand) : "--"}</p>
        </div>
        <div>
          <span className={labelClass}>Average cost each</span>
          <p className="text-xl font-semibold tabular-nums text-fg">{item ? peso(item.average_cost) : "--"}</p>
        </div>
        <label className="block">
          <span className={labelClass}>Quantity to issue</span>
          <input
            type="number"
            min="0"
            step="0.01"
            value={qty}
            onChange={(e) => setQty(e.target.value)}
            aria-invalid={tooMany || undefined}
            className={`${inputClass} ${tooMany ? "border-danger" : ""}`}
          />
          {tooMany && <span className="mt-1 block text-xs text-danger">More than on hand.</span>}
        </label>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block">
          <span className={labelClass}>Issue to truck</span>
          <SearchSelect
            value={vehicle}
            options={vehicles}
            getOptionLabel={(v) => (v ? `${v.plate_number}${v.unit_code ? ` (${v.unit_code})` : ""}` : "")}
            getOptionValue={(v) => v?.id}
            onChange={setVehicle}
            placeholder="Which truck"
          />
        </label>
        <label className="block">
          <span className={labelClass}>Reason</span>
          <select value={reason} onChange={(e) => setReason(e.target.value)} className={inputClass}>
            {reasons.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </label>
        <label className="block">
          <span className={labelClass}>Work order no.</span>
          <input
            value={workOrder}
            onChange={(e) => setWorkOrder(e.target.value)}
            placeholder="e.g. WO-0315"
            maxLength={50}
            className={inputClass}
          />
        </label>
        <label className="block">
          <span className={labelClass}>Received by</span>
          <SearchSelect
            value={receiver}
            options={receivers}
            getOptionLabel={(r) => (r ? `${r.name}${r.position ? ` (${r.position.toLowerCase()})` : ""}` : "")}
            getOptionValue={(r) => r?.id}
            onChange={setReceiver}
            placeholder="Who takes it"
          />
        </label>
        <label className="block">
          <span className={labelClass}>Date issued</span>
          <DateInput max={today()} value={issuedOn} onChange={setIssuedOn} className={inputClass} />
        </label>
      </div>

      <div className="space-y-1 rounded-lg bg-surface-hover/60 p-3 text-sm">
        <div className="flex justify-between gap-3">
          <span className="text-fg-muted">Cost of this issue</span>
          <span className="font-semibold tabular-nums text-fg">{peso(cost)}</span>
        </div>
        <div className="flex justify-between gap-3">
          <span className="text-fg-muted">On hand after issue</span>
          <span className="font-semibold tabular-nums text-fg">
            {item && n > 0 && !tooMany ? qtyText(item.on_hand - n) : "--"}
          </span>
        </div>
        <p className="pt-1 text-xs text-fg-muted">
          {item ? (
            <>
              On release, this posts to <span className="font-semibold text-fg">{posting.join(", ") || "no category yet"}</span>{" "}
              and reduces inventory.
              {!item.category_name && (
                <>
                  {" "}
                  Give the item a category on{" "}
                  <Link to="/dashboard/finance/particulars" className="font-medium text-primary hover:underline">
                    Particulars
                  </Link>
                  .
                </>
              )}
            </>
          ) : (
            "Pick an item to see what the issue costs and where it posts."
          )}
        </p>
        {item && !vehicle && !receiver && (
          <p className="text-xs text-warning">Pick the truck, or who receives it if it isn't for a truck.</p>
        )}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3">
        <span className="text-xs text-fg-subtle">New issue {number}</span>
        <button
          type="submit"
          disabled={saving || !ready}
          className="inline-flex items-center gap-2 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
        >
          <Printer className="h-4 w-4" aria-hidden="true" />
          {saving ? "Issuing..." : "Issue stock and print slip"}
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
    <ul className="space-y-1 text-xs">
      {data.rows.map((r, i) => (
        <li
          key={`${r.kind}-${r.id ?? r.expense_id}-${i}`}
          className={`flex flex-wrap gap-x-3 ${r.voided_at ? "line-through opacity-60" : ""}`}
        >
          <span className="w-14 shrink-0 text-fg-subtle">{dateText(r.date)}</span>
          <span className={`w-12 shrink-0 font-semibold tabular-nums ${r.kind === "in" ? "text-success" : "text-fg"}`}>
            {r.kind === "in" ? "+" : "−"}
            {qtyText(r.qty)}
          </span>
          <span className="min-w-0 flex-1 text-fg-muted">
            {r.kind === "in"
              ? `Bought on ${r.expense_number || "an expense"}${r.supplier ? ` from ${r.supplier}` : ""}${
                  r.unit_price != null ? ` at ${peso(r.unit_price)}` : ""
                }`
              : `${r.number}: ${r.vehicle_plate || r.received_by_name || r.issued_to}${
                  r.issued_by_name ? `, by ${r.issued_by_name}` : ""
                }`}
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function StockIssuance() {
  const [items, setItems] = useState(null);
  const [issuances, setIssuances] = useState([]);
  const [summary, setSummary] = useState(null);
  const [next, setNext] = useState({ number: "", reasons: [] });
  const [vehicles, setVehicles] = useState([]);
  const [receivers, setReceivers] = useState([]);
  const [loadError, setLoadError] = useState("");
  const [search, setSearch] = useState("");
  const [selectedId, setSelectedId] = useState(null);
  const [historyId, setHistoryId] = useState(null);
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      setLoadError("");
      const [list, recent, sum, nextIssue] = await Promise.all([
        getStockItems(),
        getStockIssuances(),
        getStockSummary(),
        getNextStockIssue(),
      ]);
      setItems(list);
      setIssuances(recent);
      setSummary(sum);
      setNext(nextIssue);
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
    getStockReceivers()
      .then(setReceivers)
      .catch(() => setReceivers([]));
  }, [load]);

  const issue = async (payload) => {
    try {
      setSaving(true);
      const saved = await issueStock(payload);
      toast.success(`${saved.number} issued.`);
      printSlip(saved);
      await load();
      return true;
    } catch (error) {
      toast.error(errorText(error));
      return false;
    } finally {
      setSaving(false);
    }
  };

  const voidIt = async (row) => {
    const reason = await promptDialog(
      `Void ${row.number} (${qtyText(row.qty)} ${row.item_name})? The items go back into stock. Why?`,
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

  const editReorder = async (item) => {
    const value = await promptDialog(
      `Reorder ${item.name} when stock is at or below how many? Leave blank for no reorder level.`,
      item.reorder_level != null ? String(item.reorder_level) : "",
    );
    if (value === null) return;
    const trimmed = value.trim();
    const level = trimmed === "" ? null : Number(trimmed);
    if (level !== null && (!Number.isFinite(level) || level < 0)) {
      toast.error("Enter a number, 0 or more.");
      return;
    }
    try {
      await setStockReorderLevel(item.id, level);
      toast.success("Reorder level saved.");
      await load();
    } catch (error) {
      toast.error(errorText(error));
    }
  };

  const stockRows = useMemo(
    () => (items || []).filter((i) => (i.received > 0 || i.on_hand !== 0) && matchesSearch(search, i.name)),
    [items, search],
  );

  return (
    <div className="space-y-5">
      <SectionTabs group="Finance" />

      <div>
        <h1 className="text-xl font-semibold text-fg">Issue stock</h1>
        <p className="mt-1 max-w-[75ch] text-sm text-fg-subtle">
          Parts and supplies kept in stock instead of going straight to a truck. They come in from expense lines
          charged to &quot;Stock item&quot; and go out here at their average cost. Items are set up on{" "}
          <Link to="/dashboard/finance/particulars" className="font-medium text-primary hover:underline">
            Particulars
          </Link>
          .
        </p>
      </div>

      {loadError && (
        <div className="flex items-center justify-between gap-3 rounded-xl border border-danger/40 bg-danger/10 px-4 py-2.5 text-sm text-danger">
          {loadError}
          <button type="button" onClick={load} className="font-semibold underline">
            Try again
          </button>
        </div>
      )}

      <div className="grid gap-4 sm:grid-cols-3">
        <StatCard label="Stock value on hand" value={summary ? peso(Math.round(summary.value_on_hand)) : "--"} note="At average cost" />
        <StatCard
          label="Issued this month"
          value={summary ? peso(Math.round(summary.issued_this_month)) : "--"}
          note={summary?.month_label}
        />
        <StatCard
          label="Items at or below reorder level"
          value={summary ? summary.low_stock : "--"}
          valueClass={summary?.low_stock ? "text-warning" : "text-fg"}
          note="Including items that ran out"
        />
      </div>

      {!items ? (
        <p className="py-10 text-center text-sm text-fg-subtle">Loading...</p>
      ) : (
        <div className="grid items-start gap-5 lg:grid-cols-[minmax(0,5fr)_minmax(0,6fr)]">
          <Panel title={`New issue ${next.number || ""}`}>
            <IssueForm
              number={next.number}
              items={items}
              vehicles={vehicles}
              receivers={receivers}
              reasons={next.reasons.length ? next.reasons : ["Repair job"]}
              selectedId={selectedId}
              onSelect={setSelectedId}
              saving={saving}
              onIssue={issue}
            />
          </Panel>

          <div className="space-y-5">
            <Panel
              title="Stock on hand"
              right={<SearchInput value={search} onChange={setSearch} placeholder="Search item..." />}
            >
              <div className={`${TABLE_WRAP} max-h-[420px] overflow-y-auto`}>
                <table className="w-full text-sm text-fg">
                  <thead className={`${TABLE_HEAD} sticky top-0`}>
                    <tr>
                      <th className="px-3 py-2.5 text-left">Item</th>
                      <th className="px-3 py-2.5 text-right">On hand</th>
                      <th className="px-3 py-2.5 text-right">Reorder at</th>
                      <th className="px-3 py-2.5 text-left">Status</th>
                      <th className="px-3 py-2.5" aria-label="History" />
                    </tr>
                  </thead>
                  <tbody>
                    {stockRows.map((item) => {
                      const [tone, label] = STATUS[item.status] || STATUS.ok;
                      return (
                        <Fragment key={item.id}>
                          <tr
                            className={`${TABLE_ROW} cursor-pointer ${selectedId === item.id ? "bg-primary/5" : ""}`}
                            onClick={() => item.on_hand > 0 && setSelectedId(item.id)}
                            title={item.on_hand > 0 ? "Issue this item" : undefined}
                          >
                            <td className="px-3 py-2.5">
                              <p className="font-medium">{item.name}</p>
                              {item.average_cost != null && (
                                <p className="text-xs text-fg-subtle">
                                  {peso(item.average_cost)} each{item.unit ? ` per ${item.unit.toLowerCase()}` : ""}
                                </p>
                              )}
                            </td>
                            <td className="px-3 py-2.5 text-right font-semibold tabular-nums">{qtyText(item.on_hand)}</td>
                            <td className="px-3 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  editReorder(item);
                                }}
                                className="inline-flex items-center gap-1 rounded px-1 tabular-nums text-fg-muted hover:bg-surface-hover hover:text-fg"
                                aria-label={`Change reorder level of ${item.name}`}
                              >
                                {item.reorder_level != null ? qtyText(item.reorder_level) : "Set"}
                                <Pencil className="h-3 w-3" aria-hidden="true" />
                              </button>
                            </td>
                            <td className="px-3 py-2.5">
                              <StatusPill tone={tone}>{label}</StatusPill>
                            </td>
                            <td className="px-3 py-2.5 text-right">
                              <button
                                type="button"
                                onClick={(e) => {
                                  e.stopPropagation();
                                  setHistoryId(historyId === item.id ? null : item.id);
                                }}
                                aria-expanded={historyId === item.id}
                                aria-label={`History of ${item.name}`}
                                className="rounded p-1 text-fg-subtle hover:bg-surface-hover hover:text-fg"
                              >
                                <HistoryIcon className="h-4 w-4" aria-hidden="true" />
                              </button>
                            </td>
                          </tr>
                          {historyId === item.id && (
                            <tr className="border-t border-border bg-surface-hover/40">
                              <td colSpan={5} className="px-3 py-3">
                                <History itemId={item.id} />
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                    {stockRows.length === 0 && (
                      <tr>
                        <td colSpan={5} className="px-3 py-8 text-center text-fg-subtle">
                          {items.length === 0
                            ? 'Nothing in stock yet. Charge an expense line to "Stock item" to add it here.'
                            : "No items match."}
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
            </Panel>

            <Panel title="Recent issues">
              <div className={TABLE_WRAP}>
                <table className="w-full text-sm text-fg">
                  <thead className={TABLE_HEAD}>
                    <tr>
                      <th className="px-3 py-2.5 text-left">No.</th>
                      <th className="px-3 py-2.5 text-left">Date</th>
                      <th className="px-3 py-2.5 text-left">Item</th>
                      <th className="px-3 py-2.5 text-right">Qty</th>
                      <th className="px-3 py-2.5 text-left">Truck</th>
                      <th className="px-3 py-2.5 text-right">Cost</th>
                      <th className="px-3 py-2.5" aria-label="Actions" />
                    </tr>
                  </thead>
                  <tbody>
                    {issuances.slice(0, 20).map((r) => (
                      <tr key={r.id} className={`${TABLE_ROW} ${r.voided_at ? "opacity-60" : ""}`}>
                        <td className="whitespace-nowrap px-3 py-2.5 font-medium">{r.number}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-fg-muted">{dateText(r.issued_on)}</td>
                        <td className="px-3 py-2.5">
                          <p>{r.item_name}</p>
                          {(r.reason || r.work_order_no || r.received_by_name) && (
                            <p className="text-xs text-fg-subtle">
                              {[r.reason, r.work_order_no, r.received_by_name].filter(Boolean).join(", ")}
                            </p>
                          )}
                          {r.voided_at && (
                            <StatusPill
                              tone="neutral"
                              title={`${r.void_reason || ""}${r.voided_by_name ? ` (${r.voided_by_name})` : ""}`}
                              className="mt-1"
                            >
                              Voided
                            </StatusPill>
                          )}
                        </td>
                        <td className="px-3 py-2.5 text-right tabular-nums">{qtyText(r.qty)}</td>
                        <td className="whitespace-nowrap px-3 py-2.5">{r.vehicle_plate || "--"}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right tabular-nums">{peso(r.cost)}</td>
                        <td className="whitespace-nowrap px-3 py-2.5 text-right">
                          <div className="inline-flex gap-1">
                            <button
                              type="button"
                              onClick={() => printSlip(r)}
                              aria-label={`Print slip ${r.number}`}
                              className="rounded p-1 text-fg-subtle hover:bg-surface-hover hover:text-fg"
                            >
                              <Printer className="h-4 w-4" aria-hidden="true" />
                            </button>
                            {!r.voided_at && (
                              <button
                                type="button"
                                onClick={() => voidIt(r)}
                                className="rounded-lg border border-border px-2 py-1 text-xs font-medium text-fg-muted hover:bg-surface-hover"
                              >
                                Void
                              </button>
                            )}
                          </div>
                        </td>
                      </tr>
                    ))}
                    {issuances.length === 0 && (
                      <tr>
                        <td colSpan={7} className="px-3 py-8 text-center text-fg-subtle">
                          Nothing issued yet.
                        </td>
                      </tr>
                    )}
                  </tbody>
                </table>
              </div>
              <p className="mt-3 text-center text-xs text-fg-subtle">
                Each issue is posted as an expense to the truck the day it is released.
              </p>
            </Panel>
          </div>
        </div>
      )}
    </div>
  );
}
