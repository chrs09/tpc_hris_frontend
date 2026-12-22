import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Check, Plus, X } from "lucide-react";
import { approveMove, createMove, getMoves, getStock, rejectMove } from "../../api/inventory";
import DateInput from "../../components/ui/datePicker/DateInput";
import { promptDialog } from "../../components/ui/dialog/dialogService";
import SearchInput from "../../components/ui/searchInput/SearchInput";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import StatusPill from "../../components/ui/statusPill/StatusPill";
import SortFilterTh from "../../components/ui/table/SortFilterTh";
import { TABLE_HEAD, TABLE_ROW, TABLE_WRAP } from "../../components/ui/table/tableStyles";
import useTableControls from "../../hooks/useTableControls";
import { matchesSearch } from "../../utils/search";
import { CasePieceInput, PageHeader, Panel } from "./InventoryUI";
import {
  PURPOSE_LABEL,
  btnGhost,
  btnPrimary,
  dateText,
  errorText,
  inputClass,
  labelClass,
  ownerOptions,
  qtyText,
  today,
  useInventoryMeta,
} from "./inventoryShared";

// Inventory -> Stock moves: transfer between locations, release (another
// company's stock, or storage-only stock, leaving us), return to the
// supplier, and count adjustments. The first three post straight away;
// an adjustment waits for a superadmin.

const KINDS = [
  ["transfer", "Transfer", "Move stock from one location to another."],
  ["release", "Release", "Hand stock back to its owner. Only for another company's stock or storage-only stock."],
  ["return", "Return to supplier", "Bad or wrong items going back to the supplier."],
  ["adjust", "Count adjustment", "Fix the count after a physical count. Waits for a superadmin to approve."],
];
const KIND_LABEL = Object.fromEntries(KINDS.map(([k, l]) => [k, l]));
const STATUS_TONE = { posted: "success", pending: "warning", rejected: "danger" };
const STATUS_LABEL = { posted: "Posted", pending: "Waiting approval", rejected: "Rejected" };

const COLUMNS = {
  number: { value: (r) => r.id },
  date: { value: (r) => r.doc_date || r.created_at, filter: (r) => dateText(r.doc_date || r.created_at) },
  kind: { value: (r) => r.kind_label || KIND_LABEL[r.kind] },
  from: { value: (r) => r.from_location },
  to: { value: (r) => r.to_location },
  owner: { value: (r) => r.owner_name },
  items: { sortable: false, value: (r) => r.lines.map((l) => l.item_name).join(", "), filter: (r) => r.lines.map((l) => l.item_name) },
  status: { value: (r) => STATUS_LABEL[r.status] || r.status },
  by: { value: (r) => r.created_by },
  actions: { sortable: false, filterable: false },
};

const blankForm = () => ({
  kind: "transfer",
  from_location_id: "",
  to_location_id: "",
  owner_company_id: "",
  purpose: "sale",
  ref_no: "",
  doc_date: today(),
  note: "",
  lines: [{ item_id: "", qty: 0, sign: -1 }],
});

function MoveForm({ meta, onDone, onCancel }) {
  const [f, setF] = useState(blankForm);
  const [stock, setStock] = useState([]);
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  const setLine = (i, k, v) => setF((p) => ({ ...p, lines: p.lines.map((ln, j) => (j === i ? { ...ln, [k]: v } : ln)) }));
  const itemById = useMemo(() => Object.fromEntries((meta?.items || []).map((i) => [String(i.id), i])), [meta]);

  // What's at the from-location for this owner and purpose.
  useEffect(() => {
    const run = async () => {
      if (!f.from_location_id) {
        setStock([]);
        return;
      }
      try {
        setStock(
          await getStock({
            location_id: f.from_location_id,
            purpose: f.purpose,
            owner: f.owner_company_id || "own",
          }),
        );
      } catch {
        setStock([]);
      }
    };
    run();
  }, [f.from_location_id, f.purpose, f.owner_company_id]);
  const have = Object.fromEntries(stock.map((s) => [String(s.item_id), s.qty]));
  const pickable = f.kind === "adjust" ? (meta?.items || []).filter((i) => i.is_active) : stock.map((s) => itemById[String(s.item_id)]).filter(Boolean);

  const save = async (e) => {
    e.preventDefault();
    const lines = f.lines
      .filter((ln) => ln.item_id && ln.qty > 0)
      .map((ln) => ({ item_id: Number(ln.item_id), qty: f.kind === "adjust" ? ln.qty * ln.sign : ln.qty }));
    if (!lines.length) {
      toast.error("Add at least one item with a quantity.");
      return;
    }
    setSaving(true);
    try {
      const d = await createMove({
        kind: f.kind,
        from_location_id: Number(f.from_location_id),
        to_location_id: f.kind === "transfer" ? Number(f.to_location_id) || null : null,
        owner_company_id: f.owner_company_id ? Number(f.owner_company_id) : null,
        purpose: f.purpose,
        ref_no: f.ref_no || null,
        doc_date: f.doc_date || null,
        note: f.note || null,
        lines,
      });
      toast.success(d.status === "pending" ? `${d.number} sent for approval.` : `${d.number} posted.`);
      onDone();
    } catch (err) {
      toast.error(errorText(err));
    } finally {
      setSaving(false);
    }
  };

  const locations = (meta?.locations || []).filter((l) => l.is_active);
  const kindInfo = KINDS.find(([k]) => k === f.kind);

  return (
    <form onSubmit={save} className="space-y-4">
      <div className="flex flex-wrap gap-2">
        {KINDS.map(([k, label]) => (
          <button
            key={k}
            type="button"
            onClick={() => set("kind", k)}
            className={`rounded-lg border px-3 py-1.5 text-sm font-medium ${
              f.kind === k ? "border-primary bg-primary/10 text-primary" : "border-border text-fg-subtle hover:text-fg"
            }`}
          >
            {label}
          </button>
        ))}
      </div>
      <p className="text-sm text-fg-subtle">{kindInfo?.[2]}</p>
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
        <div>
          <label className={labelClass}>{f.kind === "adjust" ? "Location" : "From"}</label>
          <select className={inputClass} value={f.from_location_id} onChange={(e) => set("from_location_id", e.target.value)} required>
            <option value="">Pick a location</option>
            {locations.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        </div>
        {f.kind === "transfer" && (
          <div>
            <label className={labelClass}>To</label>
            <select className={inputClass} value={f.to_location_id} onChange={(e) => set("to_location_id", e.target.value)} required>
              <option value="">Pick a location</option>
              {locations
                .filter((l) => String(l.id) !== f.from_location_id)
                .map((l) => (
                  <option key={l.id} value={l.id}>
                    {l.name}
                  </option>
                ))}
            </select>
          </div>
        )}
        <div>
          <label className={labelClass}>Owner</label>
          <select className={inputClass} value={f.owner_company_id} onChange={(e) => set("owner_company_id", e.target.value)}>
            {ownerOptions(meta).map((o) => (
              <option key={o.id} value={o.id}>
                {o.name}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label className={labelClass}>Purpose</label>
          <select className={inputClass} value={f.purpose} onChange={(e) => set("purpose", e.target.value)}>
            <option value="sale">For sale</option>
            <option value="storage">Storage only</option>
          </select>
        </div>
        <div>
          <label className={labelClass}>Date</label>
          <DateInput value={f.doc_date} onChange={(v) => set("doc_date", v)} max={today()} className={inputClass} />
        </div>
        <div>
          <label className={labelClass}>Reference no. (optional)</label>
          <input className={inputClass} value={f.ref_no} onChange={(e) => set("ref_no", e.target.value)} />
        </div>
        <div className="sm:col-span-2">
          <label className={labelClass}>{f.kind === "adjust" ? "Why (required)" : "Note"}</label>
          <input className={inputClass} value={f.note} onChange={(e) => set("note", e.target.value)} required={f.kind === "adjust"} />
        </div>
      </div>

      <div className="space-y-2">
        {f.lines.map((ln, i) => {
          const it = itemById[ln.item_id];
          const avail = have[ln.item_id] ?? 0;
          const over = f.kind !== "adjust" && ln.qty > avail;
          return (
            <div key={i} className="flex flex-wrap items-center gap-2 rounded-lg border border-border p-2">
              <select className={`${inputClass} w-64`} value={ln.item_id} onChange={(e) => setLine(i, "item_id", e.target.value)}>
                <option value="">{f.from_location_id ? "Pick an item" : "Pick a location first"}</option>
                {pickable.map((x) => (
                  <option key={x.id} value={x.id}>
                    {x.name}
                  </option>
                ))}
              </select>
              {f.kind === "adjust" && (
                <select className={`${inputClass} w-28`} value={ln.sign} onChange={(e) => setLine(i, "sign", Number(e.target.value))}>
                  <option value={-1}>Remove</option>
                  <option value={1}>Add</option>
                </select>
              )}
              <CasePieceInput item={it} pieces={ln.qty} onChange={(v) => setLine(i, "qty", v)} disabled={!it} />
              {it && (
                <span className={`text-xs ${over ? "text-danger" : "text-fg-subtle"}`}>
                  {qtyText(avail, it)} there{over ? ", not enough" : ""}
                </span>
              )}
              {f.lines.length > 1 && (
                <button
                  type="button"
                  className="ml-auto rounded-md p-2 text-fg-subtle hover:bg-danger/10 hover:text-danger"
                  onClick={() => setF((p) => ({ ...p, lines: p.lines.filter((_, j) => j !== i) }))}
                  aria-label="Remove item"
                >
                  <X size={15} />
                </button>
              )}
            </div>
          );
        })}
        <button
          type="button"
          className={btnGhost}
          onClick={() => setF((p) => ({ ...p, lines: [...p.lines, { item_id: "", qty: 0, sign: -1 }] }))}
        >
          <Plus size={14} /> Another item
        </button>
      </div>

      <div className="flex justify-end gap-2">
        <button type="button" className={btnGhost} onClick={onCancel}>
          Cancel
        </button>
        <button type="submit" className={btnPrimary} disabled={saving}>
          {saving ? "Saving..." : f.kind === "adjust" ? "Send for approval" : `Post ${KIND_LABEL[f.kind].toLowerCase()}`}
        </button>
      </div>
    </form>
  );
}

export default function StockMoves() {
  const { meta } = useInventoryMeta();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [adding, setAdding] = useState(false);
  const [busy, setBusy] = useState(null);
  const isSuper = !!meta?.is_superadmin;

  const load = useCallback(async () => {
    try {
      setRows(await getMoves());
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

  const shown = useMemo(
    () =>
      (rows || []).filter((r) =>
        matchesSearch(search, r.number, r.from_location, r.to_location, r.owner_name, r.ref_no, r.note, r.lines.map((l) => l.item_name)),
      ),
    [rows, search],
  );
  const tc = useTableControls(shown, COLUMNS, { initialSort: { key: "number", dir: "desc" } });
  const pending = (rows || []).filter((r) => r.status === "pending").length;

  const decide = async (row, approve) => {
    const note = await promptDialog(
      approve ? `Approve ${row.number}? The count changes now. Note (optional):` : `Reject ${row.number}? Why?`,
      "",
    );
    if (note === null) return;
    setBusy(row.id);
    try {
      if (approve) await approveMove(row.id, note || null);
      else await rejectMove(row.id, note || null);
      toast.success(approve ? `${row.number} approved.` : `${row.number} rejected.`);
      await load();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="space-y-5">
      <SectionTabs group="Inventory" />
      <PageHeader
        title="Stock moves"
        subtitle="Transfers, releases, returns to supplier and count adjustments. Quantities are in cases and pieces. Adjustments change the count only once a superadmin approves them."
        right={
          !adding && (
            <button type="button" className={btnPrimary} onClick={() => setAdding(true)} disabled={!meta}>
              <Plus size={15} /> New move
            </button>
          )
        }
      />
      {adding && meta && (
        <Panel title="New stock move">
          <MoveForm
            meta={meta}
            onCancel={() => setAdding(false)}
            onDone={async () => {
              setAdding(false);
              await load();
            }}
          />
        </Panel>
      )}

      <div className="flex flex-wrap items-center justify-between gap-3">
        <p className="text-sm text-fg-subtle">
          {pending ? `${pending} adjustment${pending > 1 ? "s" : ""} waiting for approval.` : "Nothing waiting for approval."}
        </p>
        <SearchInput value={search} onChange={setSearch} placeholder="Search no., location, item" />
      </div>
      {error && <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}

      <div className={TABLE_WRAP}>
        <table className="w-full text-sm">
          <thead className={TABLE_HEAD}>
            <tr>
              <SortFilterTh tc={tc} col="number">No.</SortFilterTh>
              <SortFilterTh tc={tc} col="date">Date</SortFilterTh>
              <SortFilterTh tc={tc} col="kind">Kind</SortFilterTh>
              <SortFilterTh tc={tc} col="from">From</SortFilterTh>
              <SortFilterTh tc={tc} col="to">To</SortFilterTh>
              <SortFilterTh tc={tc} col="owner">Owner</SortFilterTh>
              <SortFilterTh tc={tc} col="items">Items</SortFilterTh>
              <SortFilterTh tc={tc} col="status">Status</SortFilterTh>
              <SortFilterTh tc={tc} col="by">By</SortFilterTh>
              <SortFilterTh tc={tc} col="actions" />
            </tr>
          </thead>
          <tbody>
            {tc.rows.map((r) => (
              <tr key={r.id} className={TABLE_ROW}>
                <td className="px-4 py-3 font-medium text-fg">{r.number}</td>
                <td className="px-4 py-3 tabular-nums">{dateText(r.doc_date || r.created_at)}</td>
                <td className="px-4 py-3">{r.kind_label || KIND_LABEL[r.kind]}</td>
                <td className="px-4 py-3 text-fg-muted">{r.from_location || "--"}</td>
                <td className="px-4 py-3 text-fg-muted">{r.to_location || "--"}</td>
                <td className="px-4 py-3 text-fg-muted">
                  {r.owner_name}
                  {r.purpose === "storage" && <span className="ml-1 text-xs text-fg-subtle">({PURPOSE_LABEL.storage})</span>}
                </td>
                <td className="px-4 py-3">
                  {r.lines.map((l) => (
                    <div key={l.item_id} className="whitespace-nowrap">
                      {l.item_name}: <span className="tabular-nums">{l.qty > 0 && r.kind === "adjust" ? "+" : ""}{l.qty_text}</span>
                    </div>
                  ))}
                  {r.note && <div className="text-xs text-fg-subtle">{r.note}</div>}
                </td>
                <td className="px-4 py-3">
                  <StatusPill tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status] || r.status}</StatusPill>
                  {r.decided_by && r.status !== "pending" && r.kind === "adjust" && (
                    <div className="mt-1 text-xs text-fg-subtle">
                      {r.decided_by}
                      {r.decision_note ? `: ${r.decision_note}` : ""}
                    </div>
                  )}
                </td>
                <td className="px-4 py-3 text-fg-muted">{r.created_by || "--"}</td>
                <td className="px-4 py-3 text-right">
                  {r.status === "pending" && isSuper && (
                    <div className="flex justify-end gap-1.5">
                      <button type="button" className={btnGhost} disabled={busy === r.id} onClick={() => decide(r, true)}>
                        <Check size={14} /> Approve
                      </button>
                      <button type="button" className={btnGhost} disabled={busy === r.id} onClick={() => decide(r, false)}>
                        <X size={14} /> Reject
                      </button>
                    </div>
                  )}
                </td>
              </tr>
            ))}
            {!tc.rows.length && (
              <tr>
                <td colSpan={10} className="px-4 py-10 text-center text-sm text-fg-subtle">
                  {rows ? "No stock moves yet." : "Loading..."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
