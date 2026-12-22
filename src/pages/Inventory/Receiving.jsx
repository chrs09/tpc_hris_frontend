import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { ArrowLeft, Camera, CheckCircle2, Plus, Save, Trash2, X } from "lucide-react";
import {
  confirmReceiving,
  createReceiving,
  deleteReceiving,
  getReceiving,
  getReceivings,
  scanReceiving,
  updateReceiving,
  voidReceiving,
} from "../../api/inventory";
import ImageViewer from "../../components/ui/ImageViewer";
import DateInput from "../../components/ui/datePicker/DateInput";
import { confirmDialog, promptDialog } from "../../components/ui/dialog/dialogService";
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
  btnDanger,
  btnGhost,
  btnPrimary,
  dateText,
  errorText,
  inputClass,
  labelClass,
  ownerOptions,
  peso,
  today,
  useInventoryMeta,
} from "./inventoryShared";

// Inventory -> Receiving: a supplier's delivery receipt becomes stock.
// Scan the photo (optional) to fill the form; anything the scan wasn't
// sure of is marked yellow. The encoder checks it against the paper and
// presses Confirm, which posts the stock at the price net of discount.
// Item lines add stock; container lines (empties with a deposit) add to
// what is owed to the supplier; return lines are kept on record only.

const STATUS_TONE = { draft: "warning", confirmed: "success", voided: "danger" };
const STATUS_LABEL = { draft: "Draft", confirmed: "Confirmed", voided: "Voided" };
const LINE_KINDS = [
  ["item", "Item"],
  ["container", "Empties (deposit)"],
  ["return", "Return (record only)"],
];

const COLUMNS = {
  number: { value: (r) => r.id },
  date: { value: (r) => r.doc_date, filter: (r) => dateText(r.doc_date) },
  supplier: { value: (r) => r.supplier_name },
  dr: { value: (r) => r.dr_no },
  location: { value: (r) => r.location_name },
  owner: { value: (r) => r.owner_name },
  total: { value: (r) => r.total, filterable: false },
  status: { value: (r) => STATUS_LABEL[r.status] || r.status },
  by: { value: (r) => r.created_by },
};

const blankLine = (kind = "item") => ({
  kind,
  item_id: "",
  article_no: "",
  description: "",
  qty: "",
  uom: kind === "container" ? "pc" : "case",
  unit_price: "",
  discount: "",
  note: "",
  flagged: false,
});

const blankForm = () => ({
  supplier_id: "",
  supplier_name: "",
  dr_no: "",
  order_no: "",
  po_no: "",
  load_no: "",
  sales_route: "",
  doc_date: today(),
  payment_terms: "",
  location_id: "",
  owner_company_id: "",
  purpose: "sale",
  receipt_total: "",
  photo_url: null,
  scan_text: null,
  flagged: [],
  notes: "",
  lines: [blankLine()],
});

const str = (v) => (v === null || v === undefined ? "" : String(v));
const numOrNull = (v) => (v === "" || v === null || v === undefined ? null : Number(v));

const lineAmount = (ln) =>
  ln.kind === "return" || ln.unit_price === "" || ln.unit_price === null
    ? null
    : Number(ln.qty || 0) * (Number(ln.unit_price || 0) - Number(ln.discount || 0));

// Server record / scan result -> form state (all inputs as strings).
const toForm = (r) => ({
  ...blankForm(),
  ...Object.fromEntries(
    ["supplier_name", "dr_no", "order_no", "po_no", "load_no", "sales_route", "payment_terms", "notes"].map((k) => [
      k,
      str(r[k]),
    ]),
  ),
  id: r.id,
  number: r.number,
  status: r.status || "draft",
  supplier_id: str(r.supplier_id),
  doc_date: r.doc_date || today(),
  location_id: str(r.location_id),
  owner_company_id: str(r.owner_company_id),
  purpose: r.purpose || "sale",
  receipt_total: str(r.receipt_total),
  photo_url: r.photo_url || null,
  scan_text: r.scan_text || null,
  flagged: r.flagged || [],
  confirmed_by: r.confirmed_by,
  confirmed_at: r.confirmed_at,
  voided_by: r.voided_by,
  void_reason: r.void_reason,
  lines: (r.lines || []).map((ln) => ({
    kind: ln.kind || "item",
    item_id: str(ln.item_id),
    article_no: str(ln.article_no),
    description: str(ln.description),
    qty: str(ln.qty),
    uom: ln.uom || "case",
    unit_price: str(ln.unit_price),
    discount: str(ln.discount),
    note: str(ln.note),
    flagged: !!ln.flagged,
  })),
});

const toBody = (f) => ({
  supplier_id: numOrNull(f.supplier_id),
  supplier_name: f.supplier_name || null,
  dr_no: f.dr_no,
  order_no: f.order_no,
  po_no: f.po_no,
  load_no: f.load_no,
  sales_route: f.sales_route,
  doc_date: f.doc_date || null,
  payment_terms: f.payment_terms,
  location_id: numOrNull(f.location_id),
  owner_company_id: numOrNull(f.owner_company_id),
  purpose: f.purpose,
  receipt_total: numOrNull(f.receipt_total),
  photo_url: f.photo_url,
  scan_text: f.scan_text,
  flagged: f.flagged,
  notes: f.notes,
  lines: f.lines
    .filter((ln) => ln.item_id || ln.description || ln.article_no || Number(ln.qty))
    .map((ln) => ({
      kind: ln.kind,
      item_id: numOrNull(ln.item_id),
      article_no: ln.article_no,
      description: ln.description,
      qty: Number(ln.qty || 0),
      uom: ln.uom,
      unit_price: numOrNull(ln.unit_price),
      discount: numOrNull(ln.discount),
      note: ln.note,
      flagged: ln.flagged,
    })),
});

const FLAG_RING = "ring-2 ring-warning/70 bg-warning/5";

function Editor({ meta, initial, onBack, onSaved }) {
  const [f, setF] = useState(initial);
  const [busy, setBusy] = useState("");
  const [viewer, setViewer] = useState(false);
  const [showText, setShowText] = useState(false);
  const fileRef = useRef(null);
  const locked = f.status !== "draft";
  const isSuper = !!meta?.is_superadmin;

  const flagged = (k) => f.flagged.includes(k);
  // Editing a field the scan flagged counts as checking it.
  const set = (k, v) =>
    setF((p) => ({ ...p, [k]: v, flagged: p.flagged.filter((x) => x !== k && !(k === "supplier_name" && x === "supplier_id")) }));
  const setLine = (i, k, v) =>
    setF((p) => ({
      ...p,
      lines: p.lines.map((ln, j) => {
        if (j !== i) return ln;
        const next = { ...ln, [k]: v, flagged: false };
        if (k === "kind") next.uom = v === "container" ? "pc" : ln.uom;
        return next;
      }),
      flagged: p.flagged.filter((x) => x !== "lines"),
    }));
  const addLine = (kind) => setF((p) => ({ ...p, lines: [...p.lines, blankLine(kind)] }));
  const removeLine = (i) => setF((p) => ({ ...p, lines: p.lines.filter((_, j) => j !== i) }));

  const items = useMemo(() => (meta?.items || []).filter((i) => i.is_active || f.lines.some((ln) => ln.item_id === String(i.id))), [meta, f.lines]);
  const itemById = useMemo(() => Object.fromEntries((meta?.items || []).map((i) => [String(i.id), i])), [meta]);

  const total = f.lines.reduce((s, ln) => s + (lineAmount(ln) || 0), 0);
  const receipt = f.receipt_total === "" ? null : Number(f.receipt_total);
  const diff = receipt === null ? null : Math.round((total - receipt) * 100) / 100;
  const flaggedLines = f.lines.filter((ln) => ln.flagged).length;

  const scan = async (file) => {
    if (!file) return;
    setBusy("scan");
    try {
      const r = await scanReceiving(file);
      const next = toForm({ ...r, doc_date: r.doc_date || today() });
      setF((p) => ({
        ...next,
        id: p.id,
        number: p.number,
        status: p.status,
        location_id: p.location_id,
        owner_company_id: p.owner_company_id,
        purpose: p.purpose,
        lines: next.lines.length ? next.lines : p.lines,
      }));
      const n = (r.flagged || []).length + (r.lines || []).filter((ln) => ln.flagged).length;
      toast.success(n ? `Receipt read. Check the ${n} yellow field${n > 1 ? "s" : ""}.` : "Receipt read. Check it against the paper.");
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy("");
      if (fileRef.current) fileRef.current.value = "";
    }
  };

  const save = async () => {
    const body = toBody(f);
    const r = f.id ? await updateReceiving(f.id, body) : await createReceiving(body);
    setF(toForm(r));
    return r;
  };

  const onSave = async () => {
    setBusy("save");
    try {
      const r = await save();
      toast.success(`${r.number} saved as draft.`);
      onSaved();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy("");
    }
  };

  const onConfirm = async () => {
    const left = f.flagged.length + flaggedLines;
    const msg = left
      ? `${left} yellow field${left > 1 ? "s are" : " is"} not checked yet. Confirm anyway? The stock posts now.`
      : "Confirm this receiving? The stock posts now.";
    if (!(await confirmDialog(msg))) return;
    setBusy("confirm");
    try {
      const r = await save();
      const done = await confirmReceiving(r.id);
      setF(toForm(done));
      toast.success(`${done.number} confirmed. Stock is in.`);
      onSaved();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy("");
    }
  };

  const onDelete = async () => {
    if (!(await confirmDialog(`Delete draft ${f.number}?`))) return;
    setBusy("delete");
    try {
      await deleteReceiving(f.id);
      toast.success("Draft deleted.");
      onSaved();
      onBack();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy("");
    }
  };

  const onVoid = async () => {
    const reason = await promptDialog(`Void ${f.number}? Its stock and empties come back out. Why?`, "");
    if (reason === null) return;
    if (!reason.trim()) {
      toast.error("A reason is required to void.");
      return;
    }
    setBusy("void");
    try {
      const r = await voidReceiving(f.id, reason.trim());
      setF(toForm(r));
      toast.success(`${r.number} voided.`);
      onSaved();
    } catch (e) {
      toast.error(errorText(e));
    } finally {
      setBusy("");
    }
  };

  const field = (k, label, props = {}) => (
    <div className={props.wide ? "sm:col-span-2" : ""}>
      <label className={labelClass}>{label}</label>
      <input
        className={`${inputClass} ${flagged(k) ? FLAG_RING : ""}`}
        value={f[k]}
        disabled={locked}
        onChange={(e) => set(k, e.target.value)}
        type={props.type || "text"}
        step={props.step}
      />
    </div>
  );

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <button type="button" className={btnGhost} onClick={onBack}>
            <ArrowLeft size={15} /> All receivings
          </button>
          <h1 className="text-xl font-semibold text-fg">{f.number || "New receiving"}</h1>
          <StatusPill tone={STATUS_TONE[f.status]}>{STATUS_LABEL[f.status]}</StatusPill>
        </div>
        {!locked && (
          <div className="flex flex-wrap gap-2">
            <input
              ref={fileRef}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              capture="environment"
              className="hidden"
              onChange={(e) => scan(e.target.files?.[0])}
            />
            <button type="button" className={btnGhost} disabled={!!busy} onClick={() => fileRef.current?.click()}>
              <Camera size={15} /> {busy === "scan" ? "Reading receipt..." : "Scan receipt photo"}
            </button>
          </div>
        )}
      </div>

      {f.status === "confirmed" && (
        <p className="rounded-lg bg-success/10 px-3 py-2 text-sm text-success">
          Confirmed by {f.confirmed_by || "--"} {f.confirmed_at ? `on ${dateText(f.confirmed_at)}` : ""}. Stock is posted.
        </p>
      )}
      {f.status === "voided" && (
        <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">
          Voided by {f.voided_by || "--"}: {f.void_reason || "no reason"}.
        </p>
      )}
      {!locked && (f.flagged.length > 0 || flaggedLines > 0) && (
        <p className="rounded-lg bg-warning/10 px-3 py-2 text-sm text-fg">
          Yellow fields are ones the scan wasn&apos;t sure of. Check each against the paper receipt; editing a field marks
          it checked.
        </p>
      )}

      <div className="grid gap-5 lg:grid-cols-[1fr_260px]">
        <Panel title="Delivery receipt">
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
            <div className="sm:col-span-2">
              <label className={labelClass}>Supplier</label>
              <select
                className={`${inputClass} ${flagged("supplier_id") ? FLAG_RING : ""}`}
                value={f.supplier_id}
                disabled={locked}
                onChange={(e) => set("supplier_id", e.target.value)}
              >
                <option value="">{f.supplier_name ? `Not on the list: ${f.supplier_name}` : "Pick a supplier"}</option>
                {(meta?.suppliers || []).map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
            {field("dr_no", "DR no.")}
            <div>
              <label className={labelClass}>Date on receipt</label>
              <DateInput
                value={f.doc_date}
                onChange={(v) => set("doc_date", v)}
                disabled={locked}
                className={`${inputClass} ${flagged("doc_date") ? FLAG_RING : ""}`}
              />
            </div>
            {field("order_no", "Order no.")}
            {field("po_no", "PO no.")}
            {field("load_no", "Load no.")}
            {field("sales_route", "Sales route")}
            {field("payment_terms", "Payment terms", { wide: true })}
            {field("receipt_total", "Total on receipt", { type: "number", step: "0.01" })}
          </div>
          <div className="mt-4 grid gap-3 border-t border-border pt-4 sm:grid-cols-3">
            <div>
              <label className={labelClass}>Receive into</label>
              <select className={inputClass} value={f.location_id} disabled={locked} onChange={(e) => set("location_id", e.target.value)}>
                <option value="">Pick a location</option>
                {(meta?.locations || [])
                  .filter((l) => l.is_active || String(l.id) === f.location_id)
                  .map((l) => (
                    <option key={l.id} value={l.id}>
                      {l.name}
                    </option>
                  ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Owner of the stock</label>
              <select
                className={inputClass}
                value={f.owner_company_id}
                disabled={locked}
                onChange={(e) => set("owner_company_id", e.target.value)}
              >
                {ownerOptions(meta).map((o) => (
                  <option key={o.id} value={o.id}>
                    {o.name}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={labelClass}>Purpose</label>
              <select className={inputClass} value={f.purpose} disabled={locked} onChange={(e) => set("purpose", e.target.value)}>
                <option value="sale">For sale</option>
                <option value="storage">Storage only</option>
              </select>
            </div>
          </div>
        </Panel>

        <Panel title="Photo">
          {f.photo_url ? (
            <button type="button" onClick={() => setViewer(true)} className="block w-full overflow-hidden rounded-lg border border-border">
              <img src={f.photo_url} alt="Delivery receipt" className="max-h-72 w-full object-contain" />
            </button>
          ) : (
            <p className="text-sm text-fg-subtle">
              {locked ? "No photo." : "No photo yet. Scan the receipt to read it and keep the photo with this receiving."}
            </p>
          )}
          {f.scan_text && (
            <button type="button" className="mt-2 text-xs font-medium text-primary hover:underline" onClick={() => setShowText((v) => !v)}>
              {showText ? "Hide text read from photo" : "Show text read from photo"}
            </button>
          )}
          {showText && (
            <pre className="mt-2 max-h-64 overflow-auto whitespace-pre-wrap rounded-lg bg-surface-hover p-2 text-[11px] text-fg-muted">
              {f.scan_text}
            </pre>
          )}
        </Panel>
      </div>

      <Panel
        title="Lines"
        right={
          !locked && (
            <div className="flex flex-wrap gap-2">
              <button type="button" className={btnGhost} onClick={() => addLine("item")}>
                <Plus size={14} /> Item
              </button>
              <button type="button" className={btnGhost} onClick={() => addLine("container")}>
                <Plus size={14} /> Empties
              </button>
              <button type="button" className={btnGhost} onClick={() => addLine("return")}>
                <Plus size={14} /> Return
              </button>
            </div>
          )
        }
      >
        <div className={`${TABLE_WRAP} ${flagged("lines") ? FLAG_RING : ""}`}>
          <table className="w-full min-w-[1000px] text-sm">
            <thead className={TABLE_HEAD}>
              <tr>
                <th className="px-3 py-3 text-left">Kind</th>
                <th className="px-3 py-3 text-left">Article no. / description on receipt</th>
                <th className="px-3 py-3 text-left">Our item</th>
                <th className="px-3 py-3 text-right">Qty</th>
                <th className="px-3 py-3 text-left">Unit</th>
                <th className="px-3 py-3 text-right">Price</th>
                <th className="px-3 py-3 text-right">Discount</th>
                <th className="px-3 py-3 text-right">Amount</th>
                {!locked && <th className="px-3 py-3" />}
              </tr>
            </thead>
            <tbody>
              {f.lines.map((ln, i) => {
                const it = itemById[ln.item_id];
                const choices = items.filter((x) => (ln.kind === "container" ? x.is_container : !x.is_container));
                const amt = lineAmount(ln);
                return (
                  <tr key={i} className={`${TABLE_ROW} ${ln.flagged ? "bg-warning/10" : ""}`}>
                    <td className="px-3 py-2 align-top">
                      <select className={`${inputClass} w-36`} value={ln.kind} disabled={locked} onChange={(e) => setLine(i, "kind", e.target.value)}>
                        {LINE_KINDS.map(([k, l]) => (
                          <option key={k} value={k}>
                            {l}
                          </option>
                        ))}
                      </select>
                    </td>
                    <td className="px-3 py-2 align-top">
                      <div className="flex gap-1.5">
                        <input
                          className={`${inputClass} w-24`}
                          placeholder="Article"
                          value={ln.article_no}
                          disabled={locked}
                          onChange={(e) => setLine(i, "article_no", e.target.value)}
                        />
                        <input
                          className={`${inputClass} min-w-40`}
                          placeholder="Description"
                          value={ln.description}
                          disabled={locked}
                          onChange={(e) => setLine(i, "description", e.target.value)}
                        />
                      </div>
                      {ln.note && <p className="mt-1 text-xs text-fg-subtle">{ln.note}</p>}
                    </td>
                    <td className="px-3 py-2 align-top">
                      <select
                        className={`${inputClass} min-w-44 ${!ln.item_id && ln.kind !== "return" ? "ring-1 ring-danger/40" : ""}`}
                        value={ln.item_id}
                        disabled={locked}
                        onChange={(e) => setLine(i, "item_id", e.target.value)}
                      >
                        <option value="">{ln.kind === "return" ? "--" : "Pick our item"}</option>
                        {choices.map((x) => (
                          <option key={x.id} value={x.id}>
                            {x.name}
                          </option>
                        ))}
                      </select>
                      {it && it.pack_size > 1 && ln.uom === "case" && Number(ln.qty) > 0 && (
                        <p className="mt-1 text-xs text-fg-subtle">
                          = {(Number(ln.qty) * it.pack_size).toLocaleString()} {it.piece_label}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-2 align-top">
                      <input
                        type="number"
                        min="0"
                        step="any"
                        className={`${inputClass} w-20 text-right`}
                        value={ln.qty}
                        disabled={locked}
                        onChange={(e) => setLine(i, "qty", e.target.value)}
                      />
                    </td>
                    <td className="px-3 py-2 align-top">
                      <select className={`${inputClass} w-24`} value={ln.uom} disabled={locked} onChange={(e) => setLine(i, "uom", e.target.value)}>
                        <option value="case">{it?.case_label || "case"}</option>
                        <option value="pc">{it?.piece_label || "pc"}</option>
                      </select>
                    </td>
                    <td className="px-3 py-2 align-top">
                      <input
                        type="number"
                        step="0.01"
                        className={`${inputClass} w-28 text-right`}
                        value={ln.unit_price}
                        disabled={locked || ln.kind === "return"}
                        onChange={(e) => setLine(i, "unit_price", e.target.value)}
                      />
                    </td>
                    <td className="px-3 py-2 align-top">
                      <input
                        type="number"
                        step="0.01"
                        className={`${inputClass} w-24 text-right`}
                        value={ln.discount}
                        disabled={locked || ln.kind !== "item"}
                        onChange={(e) => setLine(i, "discount", e.target.value)}
                        title="Discount per unit"
                      />
                    </td>
                    <td className="px-3 py-2 pt-4 text-right align-top font-medium tabular-nums">
                      {amt === null ? <span className="text-fg-subtle">--</span> : peso(amt)}
                    </td>
                    {!locked && (
                      <td className="px-3 py-2 align-top">
                        <button
                          type="button"
                          className="rounded-md p-2 text-fg-subtle hover:bg-danger/10 hover:text-danger"
                          onClick={() => removeLine(i)}
                          aria-label="Remove line"
                        >
                          <X size={15} />
                        </button>
                      </td>
                    )}
                  </tr>
                );
              })}
              {!f.lines.length && (
                <tr>
                  <td colSpan={9} className="px-4 py-6 text-center text-fg-subtle">
                    No lines. Add an item, or scan the receipt.
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>

        <div className="mt-4 flex flex-wrap items-start justify-between gap-4">
          <div className="w-full max-w-md">
            <label className={labelClass}>Notes</label>
            <textarea className={inputClass} rows={2} value={f.notes} disabled={locked} onChange={(e) => set("notes", e.target.value)} />
          </div>
          <dl className="min-w-64 space-y-1 text-sm">
            <div className="flex justify-between gap-6">
              <dt className="text-fg-muted">Lines total</dt>
              <dd className="font-semibold tabular-nums">{peso(total)}</dd>
            </div>
            <div className="flex justify-between gap-6">
              <dt className="text-fg-muted">Total on receipt</dt>
              <dd className="tabular-nums">{receipt === null ? "--" : peso(receipt)}</dd>
            </div>
            {diff !== null && (
              <div className={`flex justify-between gap-6 font-medium ${Math.abs(diff) <= 1 ? "text-success" : "text-danger"}`}>
                <dt>{Math.abs(diff) <= 1 ? "Matches the receipt" : "Difference"}</dt>
                <dd className="tabular-nums">{Math.abs(diff) <= 1 ? "" : peso(diff)}</dd>
              </div>
            )}
          </dl>
        </div>
      </Panel>

      <div className="flex flex-wrap justify-end gap-2">
        {f.status === "draft" && f.id && (
          <button type="button" className={btnDanger} disabled={!!busy} onClick={onDelete}>
            <Trash2 size={15} /> Delete draft
          </button>
        )}
        {f.status === "confirmed" && isSuper && (
          <button type="button" className={btnDanger} disabled={!!busy} onClick={onVoid}>
            {busy === "void" ? "Voiding..." : "Void receiving"}
          </button>
        )}
        {!locked && (
          <>
            <button type="button" className={btnGhost} disabled={!!busy} onClick={onSave}>
              <Save size={15} /> {busy === "save" ? "Saving..." : "Save draft"}
            </button>
            <button type="button" className={btnPrimary} disabled={!!busy} onClick={onConfirm}>
              <CheckCircle2 size={15} /> {busy === "confirm" ? "Confirming..." : "Confirm and post stock"}
            </button>
          </>
        )}
      </div>

      {viewer && f.photo_url && (
        <ImageViewer src={f.photo_url} alt="Delivery receipt" title={f.dr_no ? `DR ${f.dr_no}` : "Delivery receipt"} onClose={() => setViewer(false)} />
      )}
    </div>
  );
}

export default function Receiving() {
  const { meta } = useInventoryMeta();
  const [params, setParams] = useSearchParams();
  const openId = params.get("id");
  const [rows, setRows] = useState(null);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [current, setCurrent] = useState(null); // form state for the editor

  const load = useCallback(async () => {
    try {
      setRows(await getReceivings());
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

  useEffect(() => {
    const run = async () => {
      if (!openId) {
        setCurrent(null);
        return;
      }
      if (openId === "new") {
        setCurrent(blankForm());
        return;
      }
      try {
        setCurrent(toForm(await getReceiving(openId)));
      } catch (e) {
        toast.error(errorText(e));
        setParams({});
      }
    };
    run();
  }, [openId, setParams]);

  const shown = useMemo(
    () =>
      (rows || []).filter((r) =>
        matchesSearch(search, r.number, r.supplier_name, r.dr_no, r.order_no, r.location_name, r.owner_name),
      ),
    [rows, search],
  );
  const tc = useTableControls(shown, COLUMNS, { initialSort: { key: "number", dir: "desc" } });

  if (openId && current) {
    return (
      <div className="space-y-5">
        <SectionTabs group="Inventory" />
        <Editor
          key={`${openId}-${current.id || "new"}`}
          meta={meta}
          initial={current}
          onBack={() => setParams({})}
          onSaved={load}
        />
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SectionTabs group="Inventory" />
      <PageHeader
        title="Receiving"
        subtitle="Deliveries from suppliers. Scan the receipt photo to fill the form, check the yellow fields against the paper, then confirm to post the stock."
        right={
          <button type="button" className={btnPrimary} onClick={() => setParams({ id: "new" })}>
            <Plus size={15} /> New receiving
          </button>
        }
      />
      <div className="flex justify-end">
        <SearchInput value={search} onChange={setSearch} placeholder="Search supplier, DR no., location" />
      </div>
      {error && <p className="rounded-lg bg-danger/10 px-3 py-2 text-sm text-danger">{error}</p>}
      <div className={TABLE_WRAP}>
        <table className="w-full text-sm">
          <thead className={TABLE_HEAD}>
            <tr>
              <SortFilterTh tc={tc} col="number">No.</SortFilterTh>
              <SortFilterTh tc={tc} col="date">Date</SortFilterTh>
              <SortFilterTh tc={tc} col="supplier">Supplier</SortFilterTh>
              <SortFilterTh tc={tc} col="dr">DR no.</SortFilterTh>
              <SortFilterTh tc={tc} col="location">Into</SortFilterTh>
              <SortFilterTh tc={tc} col="owner">Owner</SortFilterTh>
              <SortFilterTh tc={tc} col="total" align="right">Total</SortFilterTh>
              <SortFilterTh tc={tc} col="status">Status</SortFilterTh>
              <SortFilterTh tc={tc} col="by">Encoded by</SortFilterTh>
            </tr>
          </thead>
          <tbody>
            {tc.rows.map((r) => (
              <tr key={r.id} className={`${TABLE_ROW} cursor-pointer`} onClick={() => setParams({ id: String(r.id) })}>
                <td className="px-4 py-3 font-medium text-primary">{r.number}</td>
                <td className="px-4 py-3 tabular-nums">{dateText(r.doc_date)}</td>
                <td className="px-4 py-3">{r.supplier_name || "--"}</td>
                <td className="px-4 py-3 tabular-nums text-fg-muted">{r.dr_no || "--"}</td>
                <td className="px-4 py-3 text-fg-muted">{r.location_name || "--"}</td>
                <td className="px-4 py-3 text-fg-muted">
                  {r.owner_name}
                  {r.purpose === "storage" && <span className="ml-1 text-xs text-fg-subtle">({PURPOSE_LABEL.storage})</span>}
                </td>
                <td className="px-4 py-3 text-right tabular-nums">{peso(r.total)}</td>
                <td className="px-4 py-3">
                  <StatusPill tone={STATUS_TONE[r.status]}>{STATUS_LABEL[r.status] || r.status}</StatusPill>
                  {r.status === "draft" && r.flagged?.length > 0 && (
                    <span className="ml-1 text-xs text-warning">{r.flagged.length} to check</span>
                  )}
                </td>
                <td className="px-4 py-3 text-fg-muted">{r.created_by || "--"}</td>
              </tr>
            ))}
            {!tc.rows.length && (
              <tr>
                <td colSpan={9} className="px-4 py-10 text-center text-sm text-fg-subtle">
                  {rows ? "No receivings yet. Press New receiving and scan a delivery receipt." : "Loading..."}
                </td>
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </div>
  );
}
