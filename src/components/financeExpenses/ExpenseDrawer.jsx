import { Fragment, createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { shrinkPhoto } from "../../utils/shrinkPhoto";
import { Camera, Upload } from "lucide-react";
import toast from "react-hot-toast";
import {
  CHARGED_TO,
  chargedToLabel,
  getCostCenters,
  getExpenseCategories,
  getExpenseParticulars,
  getExpenseVehicles,
} from "../../api/expenseSetup";

import { extractFinanceExpenseReceipt, getFinanceExpenseDetail } from "../../api/financeExpenses";

import { parseReceiptText } from "../../utils/expenseReceiptParser";

import SearchSelect from "../SearchSelect";
import ReceiptCameraModal from "./ReceiptCameraModal";
import { getSuppliers } from "../../api/adminTripManagement/tripMaintenance";
import DateInput from "../ui/datePicker/DateInput";

const emptyExpense = {
  expenseNumber: "",
  paymentType: "PO",

  invoiceDate: "",
  poNumber: "",
  supplier: "",
  invoiceNumber: "",
  receiptImage: null,

  items: [
    {
      id: null,
      particulars: "",
      qty: 1,
      unit: "Piece",
      unitPrice: "",
      amount: 0,
    },
  ],

  qty: 1,
  unit: "Piece",
  particulars: "",
  unitPrice: "",
  amount: "",

  responsible: "",
  additionalDetails: "",
  requestedBy: "",
  receivedBy: "",

  category: "Others",
  account: "Tytan",
  notes: "",

  dateCountered: "",
  counterNumber: "",

  datePaid: "",
  bank: "",
  checkNumber: "",
  checkAmount: "",
  receiptNumber2: "",

  status: "Pending",
  ap: "",
  remarks: "",
};

const units = [
  "Piece",
  "Unit",
  "Set",
  "Box",
  "Pack",
  "Bottle",
  "Can",
  "Liter",
  "Meter",
  "Kilogram",
  "Gram",
  "Hour",
  "Day",
  "Trip",
  "Job",
  "Other",
];

const accounts = ["CST", "Tytan"];

const statuses = ["Pending", "Paid", "Cancelled"];

// Read from the receipt image: "Possible <label>" chips under the input;
// clicking one fills the field. `format` turns a value into its chip text.
function Suggestions({ label, values, current, onPick, disabled, format }) {
  if (!values?.length) return null;
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      <span className="text-[11px] text-fg-subtle">Possible {label.toLowerCase()}:</span>
      {values.map((v) => {
        const picked = String(current ?? "").slice(0, 10) === String(v) || current === v;
        return (
          <button
            key={v}
            type="button"
            disabled={disabled}
            onClick={() => onPick(v)}
            className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition disabled:cursor-default ${
              picked
                ? "border-primary bg-primary/10 text-primary"
                : "border-border bg-surface text-fg-muted hover:border-primary hover:bg-surface-hover"
            }`}
          >
            {format ? format(v) : v}
          </button>
        );
      })}
    </div>
  );
}

// Text read from the uploaded receipt, shared with every Field: its lines
// and the number-like pieces in them (invoice / PO / check numbers).
const ReceiptText = createContext({ lines: [], numbers: [] });

// Fields that usually hold a number pick from the number pieces first.
const NUMBERISH = /#|number|amount|ap$/i;

// The dropdown under a text field: the likely values first, then the
// receipt's text, narrowed by what's typed. Click one to fill the field;
// or just type the right value.
function ReceiptDropdown({ label, value, likely, onPick }) {
  const { lines, numbers } = useContext(ReceiptText);
  const typed = String(value ?? "").trim().toLowerCase();
  const pool = NUMBERISH.test(label) ? [...numbers, ...lines] : [...lines, ...numbers];
  const seen = new Set();
  const rows = [];
  for (const v of likely || []) {
    if (v && !seen.has(v)) {
      seen.add(v);
      rows.push({ v, likely: true });
    }
  }
  for (const v of pool) {
    if (!v || seen.has(v)) continue;
    // Narrow by what's typed, unless it's already exactly an option.
    if (typed && !v.toLowerCase().includes(typed) && !(likely || []).includes(value)) continue;
    seen.add(v);
    rows.push({ v, likely: false });
  }
  if (!rows.length) return null;
  return (
    <ul
      role="listbox"
      className="absolute left-0 right-0 top-full z-30 mt-1 max-h-56 overflow-y-auto rounded-lg border border-border bg-surface py-1 text-sm shadow-lg"
    >
      <li className="px-3 pb-1 pt-0.5 text-[11px] font-medium text-fg-subtle">From the receipt · click to use</li>
      {rows.slice(0, 40).map((row) => (
        <li key={row.v}>
          <button
            type="button"
            role="option"
            aria-selected={row.v === value}
            // mousedown so the input doesn't blur (and close the list) first
            onMouseDown={(e) => {
              e.preventDefault();
              onPick(row.v);
            }}
            className={`flex w-full items-center gap-2 px-3 py-1.5 text-left hover:bg-surface-hover ${
              row.v === value ? "text-primary" : "text-fg-muted"
            }`}
          >
            <span className="min-w-0 flex-1 truncate">{row.v}</span>
            {row.likely && (
              <span className="shrink-0 rounded-full bg-primary/10 px-2 py-0.5 text-[10px] font-semibold text-primary">
                likely
              </span>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

function Field({
  label,
  value,
  onChange,
  type = "text",
  disabled = false,
  placeholder = "",
  suggestions = null,
  formatSuggestion,
}) {
  const { lines } = useContext(ReceiptText);
  const [open, setOpen] = useState(false);
  // Text fields get the receipt dropdown; a date keeps its chips.
  const dropdown = type === "text" && !disabled && lines.length > 0;
  return (
    <div className="flex flex-col gap-1.5">
      <label className="flex flex-col gap-1.5">
        <span className="text-xs font-medium text-fg-subtle">
          {label}
        </span>

        <span className="relative">
          {type === "date" ? (
            <DateInput
              value={value ?? ""}
              disabled={disabled}
              onChange={(v) => onChange(v)}
              className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm text-fg-muted outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:bg-surface-hover"
            />
          ) : (
          <input
            type={type}
            value={value ?? ""}
            disabled={disabled}
            placeholder={dropdown && !placeholder ? "Type, or pick from the receipt" : placeholder}
            onChange={(e) => {
              onChange(e.target.value);
              setOpen(true);
            }}
            onFocus={() => setOpen(true)}
            onBlur={() => setOpen(false)}
            onKeyDown={(e) => e.key === "Escape" && setOpen(false)}
            autoComplete="off"
            className="h-10 w-full rounded-lg border border-border bg-surface px-3 text-sm text-fg-muted outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:bg-surface-hover"
          />
          )}
          {dropdown && open && (
            <ReceiptDropdown
              label={label}
              value={value}
              likely={suggestions}
              onPick={(v) => {
                onChange(v);
                setOpen(false);
              }}
            />
          )}
        </span>
      </label>
      {!dropdown && (
        <Suggestions
          label={label}
          values={suggestions}
          current={value}
          onPick={onChange}
          disabled={disabled}
          format={formatSuggestion}
        />
      )}
    </div>
  );
}

// The Supplier field's match in the Suppliers list: type, category, TIN, VAT.
function SupplierInfo({ name, suppliers }) {
  const text = (name || "").trim().toLowerCase();
  if (!text || !suppliers.length) return null;
  const match = suppliers.find((sup) => (sup.name || "").trim().toLowerCase() === text);
  if (!match) {
    return <p className="text-[11px] text-fg-subtle">Not in the Suppliers list.</p>;
  }
  const type = { INDIVIDUAL: "Individual", COMPANY: "Company" }[match.supplier_type];
  const parts = [
    type,
    match.category,
    match.tin ? `TIN ${match.tin}` : null,
    match.vat_registered == null ? null : match.vat_registered ? "VAT registered" : "Non-VAT",
  ].filter(Boolean);
  return (
    <p className="text-[11px] text-fg-muted">
      {parts.length ? parts.join(" · ") : "Type and category not set on the Suppliers page."}
    </p>
  );
}

const fmtDateChip = (iso) => {
  const d = new Date(`${iso}T00:00:00`);
  return Number.isNaN(d.getTime())
    ? iso
    : d.toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
};

function SelectField({
  label,
  value,
  options,
  onChange,
  disabled = false,
}) {
  return (
    <label className="flex flex-col gap-1.5">
      <span className="text-xs font-medium text-fg-subtle">
        {label}
      </span>

      <SearchSelect
        value={options.includes(value) ? value : null}
        options={options}
        disabled={disabled}
        onChange={(option) => onChange(option)}
        placeholder={`Select ${label}`}
      />
    </label>
  );
}

const chargeInput =
  "h-9 w-full rounded-lg border border-border bg-surface px-2 text-sm text-fg-muted outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:bg-surface-hover";

// Per-line charge: expense category, what it's charged to and the trip /
// truck / cost center. Defaults come from the item (Finance ->
// Particulars) and its category; the encoder can change them, and Finance
// can fix them later at any step (each change is logged).
function LineCharge({ item, readOnly, categories, costCenters, vehicles, onChange }) {
  const category = categories.find((c) => c.id === item.categoryId);
  const categoryOptions =
    item.categoryId && !category && item.categoryName
      ? [...categories, { id: item.categoryId, name: item.categoryName }]
      : categories;
  const centerOptions =
    item.costCenterId && !costCenters.some((c) => c.id === item.costCenterId) && item.costCenterName
      ? [...costCenters, { id: item.costCenterId, name: item.costCenterName }]
      : costCenters;

  const target = () => {
    if (item.chargedTo === "truck") return item.vehiclePlate || vehicles.find((v) => v.id === item.vehicleId)?.plate_number;
    if (item.chargedTo === "trip") return item.tripRef;
    return item.costCenterName || costCenters.find((c) => c.id === item.costCenterId)?.name;
  };

  if (readOnly) {
    const t = target();
    return (
      <p className="text-xs text-fg-subtle">
        <span className="font-medium text-fg-muted">{item.categoryName || category?.name || "No category"}</span>
        {item.chargedTo && (
          <>
            {" · Charged to "}
            {chargedToLabel(item.chargedTo).toLowerCase()}
            {t ? `: ${t}` : item.chargedTo === "stock_item" ? " (kept in stock)" : ""}
          </>
        )}
      </p>
    );
  }

  const pickCategory = (c) =>
    onChange({
      categoryId: c?.id ?? null,
      categoryName: c?.name ?? "",
      ...(c && c.charged_to
        ? {
            chargedTo: item.chargedTo === "stock_item" ? "stock_item" : c.charged_to,
            costCenterId: c.cost_center_id ?? null,
            costCenterName: c.cost_center_name ?? "",
          }
        : {}),
    });

  return (
    <div className="grid gap-2 sm:grid-cols-[minmax(0,1.2fr)_minmax(0,0.8fr)_minmax(0,1.2fr)]">
      <SearchSelect
        value={categoryOptions.find((c) => c.id === item.categoryId) || null}
        options={categoryOptions}
        getOptionLabel={(c) => (c ? c.name : "")}
        getOptionValue={(c) => c?.id}
        onChange={pickCategory}
        placeholder="Expense category"
      />
      <select
        aria-label="Charged to"
        value={item.chargedTo || ""}
        onChange={(e) => onChange({ chargedTo: e.target.value || null })}
        className={chargeInput}
      >
        <option value="">Charged to...</option>
        {CHARGED_TO.map((c) => (
          <option key={c.value} value={c.value}>
            {c.label}
          </option>
        ))}
      </select>
      {item.chargedTo === "truck" ? (
        <SearchSelect
          value={vehicles.find((v) => v.id === item.vehicleId) || null}
          options={vehicles}
          getOptionLabel={(v) => (v ? `${v.plate_number}${v.unit_code ? ` (${v.unit_code})` : ""}` : "")}
          getOptionValue={(v) => v?.id}
          onChange={(v) => onChange({ vehicleId: v?.id ?? null, vehiclePlate: v?.plate_number ?? "" })}
          placeholder="Which truck"
        />
      ) : item.chargedTo === "trip" ? (
        <input
          value={item.tripRef || ""}
          onChange={(e) => onChange({ tripRef: e.target.value })}
          placeholder="Trip / ticket no."
          maxLength={100}
          className={chargeInput}
        />
      ) : item.chargedTo === "cost_center" || item.chargedTo === "stock_item" ? (
        <SearchSelect
          value={centerOptions.find((c) => c.id === item.costCenterId) || null}
          options={centerOptions}
          getOptionLabel={(c) => (c ? c.name : "")}
          getOptionValue={(c) => c?.id}
          onChange={(c) => onChange({ costCenterId: c?.id ?? null, costCenterName: c?.name ?? "" })}
          placeholder={item.chargedTo === "stock_item" ? "Cost center (optional)" : "Cost center"}
        />
      ) : (
        <span />
      )}
    </div>
  );
}

// Who changed what on the lines after saving (Finance fixes included).
function LineChanges({ changes }) {
  if (!changes?.length) return null;
  return (
    <details className="mt-3 rounded-xl border border-border bg-surface px-3 py-2">
      <summary className="cursor-pointer text-xs font-medium text-fg-muted">
        Line changes ({changes.length})
      </summary>
      <ul className="mt-2 max-h-60 space-y-1.5 overflow-auto text-xs text-fg-muted">
        {changes.map((c) => (
          <li key={c.id}>
            <span className="font-medium text-fg">{c.item_label || "Line"}</span>
            {": "}
            {c.field === "Line"
              ? c.new_value === "Added"
                ? "line added"
                : "line removed"
              : `${c.field} ${c.old_value ?? "(blank)"} → ${c.new_value ?? "(blank)"}`}
            <span className="text-fg-subtle">
              {" "}
              by {c.changed_by_name || "someone"},{" "}
              {c.changed_at ? new Date(c.changed_at).toLocaleString() : ""}
            </span>
          </li>
        ))}
      </ul>
    </details>
  );
}

function Section({ title, children }) {
  return (
    <section className="rounded-xl border border-border bg-surface-hover p-4">
      <h3 className="mb-4 text-sm font-semibold text-fg-muted">
        {title}
      </h3>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
        {children}
      </div>
    </section>
  );
}

export default function ExpenseDrawer({
  open,
  expense,
  mode = "view",
  onClose,
  onSave,
  saving = false,
  // Steps (Create -> Receive -> Pay): which parts this person may change
  // now, a note at the top (step, returned reason...) and step buttons.
  canEditDetails = true,
  canEditPayment = true,
  // Finance (Receive / Pay): may fix each line's category and charge at
  // any step; logged.
  canFixCharges = false,
  showPayment = true,
  stepInfo = null,
  stepActions = null,
}) {
  // Suppliers list (Trip Management -> Suppliers): pick one for the
  // Supplier field and see its type, category, TIN and VAT status.
  const [supplierList, setSupplierList] = useState([]);
  // Categories from Finance -> Expense Categories (only the ones this
  // person may use): charged to, cost center, receipt required.
  const [categoryList, setCategoryList] = useState([]);
  // Per-line charge choices and the Particulars list (suggestions).
  const [costCenterList, setCostCenterList] = useState([]);
  const [vehicleList, setVehicleList] = useState([]);
  const [particularList, setParticularList] = useState([]);
  const [itemChanges, setItemChanges] = useState([]);
  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    const keep = (setter, pick) => (data) => !cancelled && setter(pick(data));
    const clear = (setter) => () => !cancelled && setter([]);
    getExpenseCategories()
      .then(keep(setCategoryList, (d) => d.items || []))
      .catch(clear(setCategoryList));
    getCostCenters()
      .then(keep(setCostCenterList, (d) => d.items || []))
      .catch(clear(setCostCenterList));
    getExpenseVehicles()
      .then(keep(setVehicleList, (d) => d || []))
      .catch(clear(setVehicleList));
    getExpenseParticulars()
      .then(keep(setParticularList, (d) => d.items || []))
      .catch(clear(setParticularList));
    if (expense?.id) {
      getFinanceExpenseDetail(expense.id)
        .then(keep(setItemChanges, (res) => res.data?.item_changes || []))
        .catch(clear(setItemChanges));
    }
    return () => {
      cancelled = true;
    };
  }, [open, expense?.id]);
  useEffect(() => {
    if (!open) return undefined;
    let cancelled = false;
    getSuppliers()
      .then((rows) => !cancelled && setSupplierList((rows || []).filter((x) => x.is_active)))
      .catch(() => !cancelled && setSupplierList([]));
    return () => {
      cancelled = true;
    };
  }, [open]);
  /*
   * The parent should give this component a key based on
   * mode + expense.id.
   *
   * That allows us to initialize the form directly from
   * the selected expense without useEffect.
   */
  const [form, setForm] = useState(() => {
    const initialExpense = {
      ...emptyExpense,
      ...(expense || {}),
      paymentType: expense?.paymentType ?? "PO",
    };

    if (Array.isArray(expense?.items) && expense.items.length > 0) {
      // New expense item structure
      // Items arrive camelCase from mapExpenseFromApi; keep their charge
      // fields (category, charged to, truck/trip/cost center) as well.
      initialExpense.items = expense.items.map((item) => ({
        ...item,
        id: item.id ?? null,
        particulars: item.particulars ?? "",
        qty: item.qty ?? 1,
        unit: item.unit ?? "Piece",
        unitPrice: item.unitPrice ?? item.unit_price ?? "",
        amount: item.amount ?? 0,
      }));
    } else if (
      expense?.particulars ||
      expense?.qty ||
      expense?.unit_price
    ) {
      // Legacy single-item structure
      initialExpense.items = [
        {
          id: null,
          particulars: expense.particulars ?? "",
          qty: expense.qty ?? 1,
          unit: expense.unit ?? "Piece",
          unitPrice: expense.unit_price ?? "",
          amount: expense.amount ?? 0,
        },
      ];
    }

    return initialExpense;
  });

  const [ocrLoading, setOcrLoading] = useState(false);
  const [ocrText, setOcrText] = useState("");
  const [ocrLines, setOcrLines] = useState([]);
  // Possible values per field read from the receipt (shown under each input).
  const [ocrSuggestions, setOcrSuggestions] = useState({});
  const [ocrEnhancedImage, setOcrEnhancedImage] = useState("");
  const [ocrError, setOcrError] = useState("");
  const [imageModalOpen, setImageModalOpen] = useState(false);
  const [enhancedModalOpen, setEnhancedModalOpen] = useState(false);

  const isView = mode === "view";
  // Create: the first box only. Each step locks the part it doesn't own.
  const detailsRO = isView || !canEditDetails;
  const payRO = isView || !canEditPayment;
  const chargesRO = isView || !(canEditDetails || canFixCharges);

  const update = (field, value) => {
    setForm((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  /*
   * Payment Type
   *
   * Cash does not use PO-specific workflow fields.
   * When switching from PO to Cash, clear those fields
   * so stale PO/payment information is not saved.
   */
  const handlePaymentTypeChange = (value) => {
    setForm((prev) => {
      if (value === "Cash") {
        return {
          ...prev,
          paymentType: "Cash",

          poNumber: "",

          dateCountered: "",
          counterNumber: "",

          datePaid: "",
          bank: "",
          checkNumber: "",
          checkAmount: "",
          receiptNumber2: "",

          ap: "",
        };
      }

      return {
        ...prev,
        paymentType: "PO",
      };
    });
  };

  const updateItem = (index, field, value) => {
    setForm((prev) => {
      const items = [...(prev.items || [])];

      const updatedItem = {
        ...items[index],
        [field]: value,
      };

      // A known item (Finance -> Particulars): its unit, category and
      // charge become the line's defaults.
      if (field === "particulars") {
        const key = String(value || "").trim().toLowerCase();
        const known = particularList.find((p) => p.name.toLowerCase() === key);
        if (known && known.id !== items[index].particularId) {
          updatedItem.particularId = known.id;
          if (known.default_unit && units.includes(known.default_unit)) {
            updatedItem.unit = known.default_unit;
          }
          if (known.category_id) {
            updatedItem.categoryId = known.category_id;
            updatedItem.categoryName = known.category_name || "";
            updatedItem.chargedTo = known.category_charged_to || updatedItem.chargedTo;
            updatedItem.costCenterId = known.category_cost_center_id ?? null;
            updatedItem.costCenterName = "";
          }
          if (known.is_stock_item) updatedItem.chargedTo = "stock_item";
        } else if (!known) {
          updatedItem.particularId = null;
        }
      }

      // Calculate amount automatically
      if (field === "qty" || field === "unitPrice") {
        const qty = Number(
          field === "qty" ? value : updatedItem.qty || 0,
        );

        const unitPrice = Number(
          field === "unitPrice"
            ? value
            : updatedItem.unitPrice || 0,
        );

        updatedItem.amount = qty * unitPrice;
      }

      items[index] = updatedItem;

      return {
        ...prev,
        items,
      };
    });
  };

  // Change several fields of one line (its charge).
  const patchItem = (index, patch) =>
    setForm((prev) => {
      const items = [...(prev.items || [])];
      items[index] = { ...items[index], ...patch };
      return { ...prev, items };
    });

  const addItem = () => {
    setForm((prev) => ({
      ...prev,
      items: [
        ...(prev.items || []),
        {
          id: null,
          particulars: "",
          qty: 1,
          unit: "Piece",
          unitPrice: "",
          amount: 0,
        },
      ],
    }));
  };

  const removeItem = (index) => {
    setForm((prev) => {
      const items = [...(prev.items || [])];

      // Don't allow the user to remove
      // the final remaining row.
      if (items.length <= 1) {
        return prev;
      }

      items.splice(index, 1);

      return {
        ...prev,
        items,
      };
    });
  };

  /*
   * Calculate amount automatically.
   */
  const calculatedAmount = useMemo(() => {
    const qty = Number(form.qty || 0);
    const unitPrice = Number(form.unitPrice || 0);

    return qty * unitPrice;
  }, [form.qty, form.unitPrice]);

  const calculatedItemsTotal = useMemo(() => {
    return (form.items || []).reduce((total, item) => {
      return total + Number(item.amount || 0);
    }, 0);
  }, [form.items]);

  /*
   * Image preview.
   *
   * If the backend gave us a URL, use it directly.
   *
   * If the user selected a new File, create an object URL.
   */
  const previewUrl = useMemo(() => {
    if (!form.receiptImage) {
      return null;
    }

    if (typeof form.receiptImage === "string") {
      return form.receiptImage;
    }

    if (form.receiptImage instanceof File) {
      return URL.createObjectURL(form.receiptImage);
    }

    return null;
  }, [form.receiptImage]);

  const applyParsedReceiptData = (parsed) => {
    if (!parsed) {
      return;
    }

    setForm((prev) => {
      const next = { ...prev };

      if (parsed.supplier) {
        next.supplier = parsed.supplier;
      }

      if (parsed.invoiceDate) {
        next.invoiceDate = parsed.invoiceDate;
      }

      const invoiceNumber = parsed.candidates?.invoiceNumber?.[0] ||
        (/\d/.test(parsed.invoiceNumber || "") ? parsed.invoiceNumber : "");
      if (invoiceNumber) {
        next.invoiceNumber = invoiceNumber;
      }

      const poNumber = parsed.candidates?.poNumber?.[0] ||
        (/\d/.test(parsed.poNumber || "") ? parsed.poNumber : "");
      if (poNumber) {
        next.poNumber = poNumber;
      }

      if (Array.isArray(parsed.items) && parsed.items.length > 0) {
        next.items = parsed.items.map((item) => ({
          id: item.id ?? null,
          particulars: item.particulars || "",
          qty: Number(item.qty || 1),
          unit: item.unit || "Piece",
          unitPrice: item.unitPrice ?? "",
          amount: Number(item.amount || 0),
        }));
      }

      return next;
    });
  };

  /*
   * Handle receipt image upload + OCR.
   *
   * The selected image is first stored in the form,
   * then sent to the OCR endpoint. Parsed fields are
   * applied back into the expense form so the user can
   * review and edit them before saving.
   */
  // Receipt photo taken live, not picked from files. Phones and tablets
  // open their own camera app (a full-quality still: sharper, focused,
  // reads better than a frame of the browser's video); computers use the
  // webcam window (ReceiptCameraModal).
  const [cameraOpen, setCameraOpen] = useState(false);
  const phoneCameraRef = useRef(null);
  const usePhoneCamera =
    typeof window !== "undefined" && window.matchMedia?.("(pointer: coarse)").matches;
  const takeReceiptPhoto = () =>
    usePhoneCamera ? phoneCameraRef.current?.click() : setCameraOpen(true);
  // Or a photo already saved on the phone / computer.
  const uploadRef = useRef(null);
  const onPhoneCameraPhoto = async (event) => {
    const file = event.target.files?.[0];
    event.target.value = "";
    if (file) handleImageChange(await shrinkPhoto(file));
  };

  const handleImageChange = async (event) => {
    const file = event?.target ? event.target.files?.[0] : event;

    if (!file) {
      return;
    }

    const allowedTypes = ["image/jpeg", "image/png", "image/webp"];

    if (
      !allowedTypes.includes(file.type) &&
      !/\.(jpe?g|png|webp)$/i.test(file.name)
    ) {
      setOcrError(
        "Unsupported receipt image format. Allowed formats: JPEG, PNG, WebP.",
      );
      return;
    }

    // Keep the original uploaded file for final save/upload.
    // OCR runs on a separate enhanced copy and does not replace the original image.
    update("receiptImage", file);

    setOcrLoading(true);
    setOcrText("");
    setOcrLines([]);
    setOcrSuggestions({});
    setOcrEnhancedImage("");
    setOcrError("");

    try {
      const response = await extractFinanceExpenseReceipt(file);
      const payload = response?.data?.data ?? response?.data ?? {};
      const rawText = payload.raw_text ?? "";
      const lines = Array.isArray(payload.lines)
        ? payload.lines.filter((line) => typeof line === "string" && line.trim())
        : rawText.split("\n").filter(Boolean);

      setOcrText(rawText);
      setOcrLines(lines);
      setOcrEnhancedImage(payload.enhanced_image || "");

      if (!rawText) {
        setOcrError("No text could be extracted from this receipt image.");
        return;
      }

      const parsed = parseReceiptText(rawText);
      const supplierCandidates = Array.isArray(payload.supplier_candidates)
        ? payload.supplier_candidates
        : parsed.supplierCandidates || [];

      setOcrSuggestions({
        ...(parsed.candidates || {}),
        supplier: supplierCandidates,
        total: parsed.total || "",
      });

      applyParsedReceiptData({
        ...parsed,
        supplier: supplierCandidates[0] || parsed.supplier,
      });
    } catch (error) {
      console.error("Receipt OCR failed:", error);

      setOcrError(
        error?.response?.data?.detail ||
          error?.message ||
          "Unable to extract text from the receipt.",
      );
    } finally {
      setOcrLoading(false);
    }
  };

  /*
   * Remove selected receipt.
   */
  const removeImage = () => {
    update("receiptImage", null);

    setOcrText("");
    setOcrLines([]);
    setOcrSuggestions({});
    setOcrEnhancedImage("");
    setOcrError("");
  };

  // Receipt text for the field dropdowns: each line, plus the number-like
  // pieces inside lines (e.g. "0228227" out of "INVOICE No. 0228227").
  // The Category choices; an older expense keeps its category even if it's
  // hidden now or not one this person may use.
  const categories = useMemo(() => {
    const names = categoryList.map((c) => c.name);
    return form.category && !names.includes(form.category) ? [...names, form.category] : names;
  }, [categoryList, form.category]);
  const pickedCategory = categoryList.find((c) => c.name === form.category) || null;

  const receiptText = useMemo(() => {
    const lines = (ocrLines.length > 0 ? ocrLines : ocrText.split("\n"))
      .map((l) => l.trim())
      .filter((l) => l.length > 1);
    const numbers = [];
    for (const line of lines) {
      for (const m of line.matchAll(/[A-Z]{0,3}-?\d[\d,./-]{2,}\d/gi)) {
        const n = m[0].replace(/[.,]$/, "");
        if (!numbers.includes(n)) numbers.push(n);
      }
    }
    return { lines: [...new Set(lines)], numbers };
  }, [ocrLines, ocrText]);

  /*
   * Save expense.
   */
  const save = () => {
    // New expenses only, so older ones can still be received / paid.
    if (!expense?.id && pickedCategory?.requires_receipt && !form.receiptImage) {
      toast.error(`${pickedCategory.name} needs a receipt. Take the receipt photo first.`);
      return;
    }
    const amount = Number.isFinite(calculatedAmount)
      ? calculatedAmount
      : 0;

    // A line with no category takes the expense's Category and its charge.
    const items = (form.items || []).map((item) =>
      item.categoryId || !pickedCategory
        ? item
        : {
            ...item,
            categoryId: pickedCategory.id,
            chargedTo: item.chargedTo || pickedCategory.charged_to,
            costCenterId: item.costCenterId ?? pickedCategory.cost_center_id ?? null,
          },
    );

    onSave({
      ...form,
      items,
      amount,
      id: expense?.id,
    });
  };

  if (!open) {
    return null;
  }

  return (
    <ReceiptText.Provider value={receiptText}>
    <div className="fixed inset-0 z-50">
      {/* Backdrop */}
      <button
        type="button"
        aria-label="Close expense drawer"
        onClick={onClose}
        className="absolute inset-0 bg-black/30"
      />

      {/* Drawer */}
      <aside className="absolute right-0 top-0 flex h-full w-full max-w-3xl flex-col bg-surface shadow-2xl">
        {/* Header */}
        <div className="flex items-start justify-between border-b border-border px-6 py-5">
          <div>
            <p className="text-xs font-medium uppercase tracking-wide text-fg-subtle">
              Finance / Expenses
            </p>

            <h2 className="mt-1 text-xl font-semibold text-fg">
              {mode === "create"
                ? "Add Expense"
                : form.receiptNumber ||
                  `Expense #${form.id}`}
            </h2>

            <p className="mt-1 text-sm text-fg-subtle">
              {mode === "create"
                ? "Create a new expense record."
                : isView
                  ? "Review the expense information."
                  : "Update the expense information."}
            </p>
          </div>

          <button
            type="button"
            onClick={onClose}
            disabled={saving || ocrLoading}
            className="rounded-lg px-3 py-2 text-xl text-fg-subtle hover:bg-surface-hover hover:text-fg-muted disabled:cursor-not-allowed disabled:opacity-50"
          >
            ×
          </button>
        </div>

        {/* Content */}
        <div className="flex-1 space-y-5 overflow-y-auto p-6">
          {stepInfo}
          {/* ==============================
              EXPENSE DETAILS
          ============================== */}

          <Section title="Receipt / Expense Image">
            {/* Receipt Image */}
            <div className="md:col-span-2">
              <div className="flex flex-col gap-1.5">
                {!detailsRO && (
                  <span className="text-xs text-fg-subtle">
                    Take or upload the receipt photo first: the fields below are filled from the receipt, with
                    other possible values under each field.
                  </span>
                )}

                {!detailsRO && (
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      type="button"
                      disabled={saving || ocrLoading}
                      onClick={takeReceiptPhoto}
                      className="inline-flex items-center justify-center gap-2 rounded-lg border border-primary bg-primary/10 px-3 py-2.5 text-sm font-semibold text-primary hover:bg-primary/15 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Camera size={16} />
                      {form.receiptImage ? "Retake photo" : "Take photo"}
                    </button>
                    <button
                      type="button"
                      disabled={saving || ocrLoading}
                      onClick={() => uploadRef.current?.click()}
                      className="inline-flex items-center justify-center gap-2 rounded-lg border border-primary bg-primary/10 px-3 py-2.5 text-sm font-semibold text-primary hover:bg-primary/15 disabled:cursor-not-allowed disabled:opacity-50"
                    >
                      <Upload size={16} />
                      Upload file
                    </button>
                  </div>
                )}
                <input
                  ref={uploadRef}
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  className="hidden"
                  onChange={onPhoneCameraPhoto}
                />
                <input
                  ref={phoneCameraRef}
                  type="file"
                  accept="image/*"
                  capture="environment"
                  className="hidden"
                  onChange={onPhoneCameraPhoto}
                />
                <ReceiptCameraModal
                  open={cameraOpen}
                  onClose={() => setCameraOpen(false)}
                  onCapture={(file) => handleImageChange(file)}
                />

                {ocrLoading && (
                  <div className="mt-2 rounded-lg border border-border bg-surface-hover px-3 py-2 text-sm text-fg-muted">
                    Extracting text from receipt...
                  </div>
                )}

                {ocrError && (
                  <div className="mt-2 rounded-lg border border-danger/30 bg-danger/10 px-3 py-2 text-sm text-danger">
                    {ocrError}
                  </div>
                )}

                {previewUrl ? (
                  <div className="relative mt-2 overflow-hidden rounded-xl border border-border bg-surface-hover">
                    <button
                      type="button"
                      onClick={() => setImageModalOpen(true)}
                      className={`block w-full ${
                        isView ? "cursor-zoom-in" : "cursor-zoom-in"
                      }`}
                      aria-label="View receipt image"
                    >
                      <img
                        src={previewUrl}
                        alt="Expense receipt"
                        className="max-h-72 w-full object-contain transition hover:opacity-90"
                      />
                    </button>

                    {!detailsRO && (
                      <button
                        type="button"
                        onClick={removeImage}
                        disabled={saving}
                        className="absolute right-2 top-2 rounded-lg bg-surface px-3 py-1.5 text-xs font-medium text-danger shadow hover:bg-danger/10 disabled:opacity-50"
                      >
                        Remove
                      </button>
                    )}

                    {detailsRO && (
                      <div className="pointer-events-none absolute bottom-2 left-1/2 -translate-x-1/2 rounded-lg bg-black/75 px-3 py-1.5 text-xs font-medium text-white">
                        Click image to enlarge
                      </div>
                    )}
                  </div>
                ) : (
                  <div className="mt-1 flex h-28 items-center justify-center rounded-xl border border-dashed border-border bg-surface-hover text-sm text-fg-subtle">
                    No receipt image uploaded.
                  </div>
                )}

                {/* Enhanced (contrast-adjusted) preview used for OCR */}
                {ocrEnhancedImage && (
                  <div className="mt-3">
                    <p className="mb-1.5 text-xs font-medium text-fg-subtle">
                      Enhanced version (for reading clarity)
                    </p>

                    <button
                      type="button"
                      onClick={() => setEnhancedModalOpen(true)}
                      className="block w-full cursor-zoom-in overflow-hidden rounded-xl border border-border bg-surface-hover"
                      aria-label="View enhanced receipt image"
                    >
                      <img
                        src={ocrEnhancedImage}
                        alt="Contrast-enhanced receipt used for text extraction"
                        className="max-h-40 w-full object-contain transition hover:opacity-90"
                      />
                    </button>

                    <p className="mt-1 text-[11px] text-fg-subtle">
                      This contrast-adjusted copy is only used to help read faint
                      text. The original uploaded image is what gets saved.
                    </p>
                  </div>
                )}

                {/* OCR Raw Text */}
                {ocrText && (
                  <details className="mt-3">
                    <summary className="mb-1.5 cursor-pointer text-xs font-medium text-fg-subtle">
                      Show all text read from the receipt
                    </summary>

                    <ol className="max-h-60 space-y-1 overflow-auto rounded-lg border border-border bg-surface-hover p-3 text-xs text-fg-muted">
                      {(ocrLines.length > 0 ? ocrLines : ocrText.split("\n")).map(
                        (line, index) => (
                          <li key={`${index}-${line}`} className="flex gap-2">
                            <span className="select-none text-fg-subtle">
                              {index + 1}.
                            </span>
                            <span className="whitespace-pre-wrap">{line}</span>
                          </li>
                        ),
                      )}
                    </ol>
                  </details>
                )}
              </div>
            </div>

          </Section>

          <Section title="Expense Details">
            {/* Invoice Date first so Payment Type sits beside PO #. */}
            <Field
              label="Invoice Date"
              type="date"
              disabled={detailsRO}
              value={form.invoiceDate?.slice(0, 10)}
              onChange={(v) => update("invoiceDate", v)}
              suggestions={ocrSuggestions.invoiceDate}
              formatSuggestion={fmtDateChip}
            />

            <Field
              label="Expense #"
              disabled
              value={form.expenseNumber}
              onChange={() => {}}
            />

            <SelectField
              label="Payment Type"
              disabled={detailsRO}
              value={form.paymentType || "PO"}
              options={["PO", "Cash"]}
              onChange={handlePaymentTypeChange}
            />

            {/* PO # only applies to PO expenses */}
            {form.paymentType === "PO" && (
              <Field
                label="PO #"
                disabled={detailsRO}
                value={form.poNumber}
                onChange={(v) => update("poNumber", v)}
                suggestions={ocrSuggestions.poNumber}
              />
            )}

            <div className="flex flex-col gap-1.5">
              <Field
                label="Supplier"
                disabled={detailsRO}
                value={form.supplier}
                onChange={(v) => update("supplier", v)}
                suggestions={ocrSuggestions.supplier}
              />
              {!detailsRO && supplierList.length > 0 && (
                <SearchSelect
                  value={null}
                  options={supplierList}
                  onChange={(sup) => sup && update("supplier", sup.name)}
                  placeholder="Pick from the Suppliers list..."
                  getOptionLabel={(sup) => (sup ? `${sup.name}${sup.category ? ` · ${sup.category}` : ""}` : "")}
                  getOptionValue={(sup) => sup?.id}
                />
              )}
              <SupplierInfo name={form.supplier} suppliers={supplierList} />
            </div>

            <Field
              label="Invoice Number"
              disabled={detailsRO}
              value={form.invoiceNumber}
              onChange={(v) => update("invoiceNumber", v)}
              suggestions={ocrSuggestions.invoiceNumber}
            />

            {/* ==============================
                PARTICULARS / EXPENSE ITEMS
            ============================== */}

            <div className="md:col-span-2">
              <div className="mb-3 flex items-center justify-between">
                <div>
                  <h4 className="text-sm font-semibold text-fg-muted">
                    Particulars
                  </h4>

                  <p className="mt-0.5 text-xs text-fg-subtle">
                    Add the items included in this invoice. Pick a common item to fill its unit and
                    charge, or type a new one. Each line has its own category and charge.
                  </p>
                </div>

                {!detailsRO && (
                  <button
                    type="button"
                    onClick={addItem}
                    disabled={saving}
                    className="rounded-lg border border-border bg-surface px-3 py-2 text-xs font-medium text-fg-muted hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    + Add Particular
                  </button>
                )}
              </div>

              <div className="overflow-x-auto rounded-xl border border-border bg-surface">
                <table className="w-full min-w-190 text-sm">
                  <thead className="bg-surface-hover">
                    <tr className="border-b border-border">
                      <th className="px-3 py-3 text-left text-xs font-semibold text-fg-subtle">
                        Particulars
                      </th>

                      <th className="w-24 px-3 py-3 text-left text-xs font-semibold text-fg-subtle">
                        Qty
                      </th>

                      <th className="w-32 px-3 py-3 text-left text-xs font-semibold text-fg-subtle">
                        Unit
                      </th>

                      <th className="w-36 px-3 py-3 text-left text-xs font-semibold text-fg-subtle">
                        Unit Price
                      </th>

                      <th className="w-36 px-3 py-3 text-right text-xs font-semibold text-fg-subtle">
                        Amount
                      </th>

                      {!detailsRO && (
                        <th className="w-16 px-3 py-3 text-center text-xs font-semibold text-fg-subtle">
                          Action
                        </th>
                      )}
                    </tr>
                  </thead>

                  <tbody>
                    {(form.items || []).map((item, index) => (
                      <Fragment key={item.id ?? `new-${index}`}>
                      <tr>
                        {/* Particulars */}
                        <td className="px-3 py-3">
                          {detailsRO ? (
                            <span className="text-sm text-fg-muted">
                              {item.particulars || "—"}
                            </span>
                          ) : (
                            <input
                              type="text"
                              list="expense-particulars"
                              value={item.particulars ?? ""}
                              disabled={saving}
                              placeholder="Pick or type an item"
                              onChange={(e) =>
                                updateItem(
                                  index,
                                  "particulars",
                                  e.target.value,
                                )
                              }
                              className="h-9 w-full rounded-lg border border-border bg-surface px-3 text-sm text-fg-muted outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:bg-surface-hover"
                            />
                          )}
                        </td>

                        {/* Quantity */}
                        <td className="px-3 py-3">
                          {detailsRO ? (
                            <span className="text-sm text-fg-muted">
                              {item.qty ?? "—"}
                            </span>
                          ) : (
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={item.qty ?? ""}
                              disabled={saving}
                              onChange={(e) =>
                                updateItem(
                                  index,
                                  "qty",
                                  e.target.value,
                                )
                              }
                              className="h-9 w-full rounded-lg border border-border bg-surface px-2 text-sm text-fg-muted outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:bg-surface-hover"
                            />
                          )}
                        </td>

                        {/* Unit */}
                        <td className="px-3 py-3">
                          {detailsRO ? (
                            <span className="text-sm text-fg-muted">
                              {item.unit || "—"}
                            </span>
                          ) : (
                            <SearchSelect
                              value={
                                units.includes(item.unit)
                                  ? item.unit
                                  : "Piece"
                              }
                              options={units}
                              disabled={saving}
                              onChange={(option) =>
                                updateItem(index, "unit", option)
                              }
                              placeholder="Select Unit"
                            />
                          )}
                        </td>

                        {/* Unit Price */}
                        <td className="px-3 py-3">
                          {detailsRO ? (
                            <span className="text-sm text-fg-muted">
                              {Number(
                                item.unitPrice || 0,
                              ).toLocaleString(undefined, {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}
                            </span>
                          ) : (
                            <input
                              type="number"
                              min="0"
                              step="0.01"
                              value={item.unitPrice ?? ""}
                              disabled={saving}
                              placeholder="0.00"
                              onChange={(e) =>
                                updateItem(
                                  index,
                                  "unitPrice",
                                  e.target.value,
                                )
                              }
                              className="h-9 w-full rounded-lg border border-border bg-surface px-2 text-sm text-fg-muted outline-none transition focus:border-primary focus:ring-2 focus:ring-primary/20 disabled:bg-surface-hover"
                            />
                          )}
                        </td>

                        {/* Amount */}
                        <td className="px-3 py-3 text-right">
                          <span className="font-medium text-fg-muted">
                            {Number(
                              item.amount || 0,
                            ).toLocaleString(undefined, {
                              minimumFractionDigits: 2,
                              maximumFractionDigits: 2,
                            })}
                          </span>
                        </td>

                        {/* Action */}
                        {!detailsRO && (
                          <td className="px-3 py-3 text-center">
                            <button
                              type="button"
                              onClick={() => removeItem(index)}
                              disabled={
                                saving ||
                                (form.items || []).length <= 1
                              }
                              title="Remove item"
                              className="rounded-lg px-2 py-1.5 text-sm text-danger hover:bg-danger/10 disabled:cursor-not-allowed disabled:opacity-30"
                            >
                              ×
                            </button>
                          </td>
                        )}
                      </tr>
                      <tr className="border-b border-border last:border-b-0">
                        <td colSpan={detailsRO ? 5 : 6} className="px-3 pb-3 pt-0">
                          <LineCharge
                            item={item}
                            readOnly={chargesRO}
                            categories={categoryList}
                            costCenters={costCenterList}
                            vehicles={vehicleList}
                            onChange={(patch) => patchItem(index, patch)}
                          />
                        </td>
                      </tr>
                      </Fragment>
                    ))}
                  </tbody>
                </table>
              </div>
              <datalist id="expense-particulars">
                {particularList.map((p) => (
                  <option key={p.id} value={p.name} />
                ))}
              </datalist>
              <LineChanges changes={itemChanges} />

              <div className="mt-3 flex flex-wrap items-center justify-end gap-x-4 gap-y-1">
                {ocrSuggestions.total && (
                  <span
                    className={`text-xs ${
                      Math.abs(Number(ocrSuggestions.total) - calculatedItemsTotal) < 0.01
                        ? "text-success"
                        : "text-warning"
                    }`}
                  >
                    Total on the receipt: ₱
                    {Number(ocrSuggestions.total).toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                    {Math.abs(Number(ocrSuggestions.total) - calculatedItemsTotal) < 0.01
                      ? " · matches"
                      : " · check the items"}
                  </span>
                )}
                <div className="flex items-center gap-3">
                  <span className="text-sm font-medium text-fg-subtle">
                    Total
                  </span>

                  <span className="text-lg font-semibold text-fg">
                    ₱
                    {calculatedItemsTotal.toLocaleString(undefined, {
                      minimumFractionDigits: 2,
                      maximumFractionDigits: 2,
                    })}
                  </span>
                </div>
              </div>
            </div>

            <Field
              label="Responsible"
              disabled={detailsRO}
              value={form.responsible}
              onChange={(value) => update("responsible", value)}
            />

            <Field
              label="Additional Details"
              disabled={detailsRO}
              value={form.additionalDetails}
              onChange={(value) => update("additionalDetails", value)}
            />

            <div className="flex flex-col gap-1.5">
              <SelectField
                label="Category"
                disabled={detailsRO}
                value={form.category}
                options={categories}
                onChange={(value) => update("category", value)}
              />
              {pickedCategory && (
                <p className="text-xs text-fg-subtle">
                  Charged to {chargedToLabel(pickedCategory.charged_to).toLowerCase()}
                  {pickedCategory.cost_center_name ? ` (${pickedCategory.cost_center_name})` : ""}
                  {pickedCategory.requires_receipt ? ". Receipt required." : ". Receipt optional."}
                </p>
              )}
            </div>

            <SelectField
              label="Account"
              disabled={detailsRO}
              value={form.account}
              options={accounts}
              onChange={(value) => update("account", value)}
            />
          </Section>

          {/* ==============================
              REQUEST / RECEIVING
          ============================== */}

          <Section title="Request / Receiving">
            <Field
              label="Requested By"
              disabled={detailsRO}
              value={form.requestedBy}
              onChange={(value) => update("requestedBy", value)}
            />

            <Field
              label="Received By"
              disabled={detailsRO}
              value={form.receivedBy}
              onChange={(value) => update("receivedBy", value)}
            />

            <div className="md:col-span-2">
              <Field
                label="Notes"
                disabled={detailsRO}
                value={form.notes}
                onChange={(value) => update("notes", value)}
              />
            </div>
          </Section>

          {/* ==============================
              COUNTERING
          ============================== */}

          {showPayment && form.paymentType === "PO" && (
            <Section title="Countering">
              <Field
                label="Date Countered"
                type="date"
                disabled={payRO}
                value={form.dateCountered?.slice(0, 10)}
                onChange={(value) =>
                  update("dateCountered", value)
                }
              />

              <Field
                label="Counter #"
                disabled={payRO}
                value={form.counterNumber}
                onChange={(value) =>
                  update("counterNumber", value)
                }
              />
            </Section>
          )}

          {/* ==============================
              PAYMENT
          ============================== */}

          {showPayment && form.paymentType === "PO" && (
            <Section title="Payment">
              <Field
                label="Date Paid"
                type="date"
                disabled={payRO}
                value={form.datePaid?.slice(0, 10)}
                onChange={(value) =>
                  update("datePaid", value)
                }
              />

              <Field
                label="Bank"
                disabled={payRO}
                value={form.bank}
                onChange={(value) =>
                  update("bank", value)
                }
              />

              <Field
                label="Check #"
                disabled={payRO}
                value={form.checkNumber}
                onChange={(value) =>
                  update("checkNumber", value)
                }
              />

              <Field
                label="Check Amount"
                type="number"
                disabled={payRO}
                value={form.checkAmount}
                onChange={(value) =>
                  update("checkAmount", value)
                }
              />

              <Field
                label="Receipt #2"
                disabled={payRO}
                value={form.receiptNumber2}
                onChange={(value) =>
                  update("receiptNumber2", value)
                }
              />
            </Section>
          )}

          {/* ==============================
              ACCOUNTS PAYABLE
          ============================== */}

          {showPayment && form.paymentType === "PO" && (
            <Section title="Accounts Payable">
              <SelectField
                label="Status"
                disabled={payRO}
                value={form.status || "Pending"}
                options={statuses}
                onChange={(value) =>
                  update("status", value)
                }
              />

              <Field
                label="AP"
                type="number"
                disabled={payRO}
                value={form.ap}
                onChange={(value) =>
                  update("ap", value)
                }
              />

              <div className="md:col-span-2">
                <Field
                  label="Remarks"
                  disabled={payRO}
                  value={form.remarks}
                  onChange={(value) =>
                    update("remarks", value)
                  }
                />
              </div>
            </Section>
          )}

          {/* ==============================
              CASH REMARKS
          ============================== */}

          {showPayment && form.paymentType === "Cash" && (
            <Section title="Remarks">
              <div className="md:col-span-2">
                <Field
                  label="Remarks"
                  disabled={payRO}
                  value={form.remarks}
                  onChange={(value) =>
                    update("remarks", value)
                  }
                />
              </div>
            </Section>
          )}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-end gap-3 border-t border-border bg-surface px-6 py-4">
          {stepActions && <div className="mr-auto flex flex-wrap gap-2">{stepActions}</div>}
          <button
            type="button"
            onClick={onClose}
            disabled={saving || ocrLoading}
            className="rounded-lg border border-border px-4 py-2 text-sm font-medium text-fg-muted hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-50"
          >
            {isView ? "Close" : "Cancel"}
          </button>

          {!isView && (canEditDetails || canEditPayment || canFixCharges) && (
            <button
              type="button"
              onClick={save}
              disabled={saving || ocrLoading}
              className="rounded-lg bg-primary px-4 py-2 text-sm font-medium text-primary-foreground hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-60"
            >
              {saving
                ? "Saving..."
                : mode === "create"
                  ? "Save Expense"
                  : "Save Changes"}
            </button>
          )}
        </div>
      </aside>
      {/* Receipt Image Modal */}
      {imageModalOpen && previewUrl && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/80 p-4">
          {/* Modal backdrop */}
          <button
            type="button"
            aria-label="Close receipt image"
            onClick={() => setImageModalOpen(false)}
            className="absolute inset-0 cursor-default"
          />

          {/* Image container */}
          <div className="relative z-10 flex max-h-[90vh] max-w-[95vw] items-center justify-center rounded-xl bg-surface p-3 shadow-2xl">
            <img
              src={previewUrl}
              alt="Expense receipt enlarged"
              className="max-h-[85vh] max-w-[90vw] rounded-lg object-contain"
            />

            <button
              type="button"
              onClick={() => setImageModalOpen(false)}
              className="absolute right-3 top-3 rounded-full bg-black/80 px-3 py-1.5 text-lg leading-none text-white shadow hover:bg-black"
              aria-label="Close receipt image"
            >
              ×
            </button>
          </div>
        </div>
      )}
      {/* Enhanced Preview Modal */}
      {enhancedModalOpen && ocrEnhancedImage && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/80 p-4">
          {/* Modal backdrop */}
          <button
            type="button"
            aria-label="Close enhanced receipt image"
            onClick={() => setEnhancedModalOpen(false)}
            className="absolute inset-0 cursor-default"
          />

          {/* Image container */}
          <div className="relative z-10 flex max-h-[90vh] max-w-[95vw] flex-col items-center gap-2 rounded-xl bg-surface p-3 shadow-2xl">
            <img
              src={ocrEnhancedImage}
              alt="Contrast-enhanced receipt enlarged"
              className="max-h-[80vh] max-w-[90vw] rounded-lg object-contain"
            />

            <p className="text-xs text-fg-subtle">
              For reading clarity only — the original image is what gets saved.
            </p>

            <button
              type="button"
              onClick={() => setEnhancedModalOpen(false)}
              className="absolute right-3 top-3 rounded-full bg-black/80 px-3 py-1.5 text-lg leading-none text-white shadow hover:bg-black"
              aria-label="Close enhanced receipt image"
            >
              ×
            </button>
          </div>
        </div>
      )}
    </div>
    </ReceiptText.Provider>
  );
}
