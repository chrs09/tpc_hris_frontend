import { useCallback, useEffect, useMemo, useState } from "react";
import { urlQuery } from "../../utils/search";

import toast from "react-hot-toast";
import {
  createFinanceExpense,
  getExpenseStepPermissions,
  getFinanceExpenses,
  payExpense,
  receiveExpense,
  resubmitExpense,
  returnExpense,
  updateFinanceExpense,
} from "../../api/financeExpenses";
import { confirmDialog, promptDialog } from "../../components/ui/dialog/dialogService";

import ExpenseDrawer from "../../components/financeExpenses/ExpenseDrawer";
import usePagination from "../../hooks/usePagination";
import Pagination from "../../components/ui/pagination/Pagination";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import SearchSelect from "../../components/SearchSelect";
import { usePageCanEdit } from "../../hooks/usePageCanEdit";

const money = (value) =>
  new Intl.NumberFormat("en-PH", {
    style: "currency",
    currency: "PHP",
    maximumFractionDigits: 2,
  }).format(Number(value || 0));

const getExpenseAmount = (expense) => {
  if (Array.isArray(expense.items) && expense.items.length > 0) {
    return expense.items.reduce(
      (total, item) => total + Number(item.amount || 0),
      0,
    );
  }

  // Fallback for old expenses
  return Number(expense.amount || 0);
};

const dateOnly = (value) => {
  if (!value) return "—";

  const d = new Date(value);

  if (Number.isNaN(d.getTime())) {
    return value;
  }

  return d.toLocaleDateString("en-PH", {
    year: "numeric",
    month: "short",
    day: "2-digit",
  });
};

const unique = (items) => [...new Set(items.filter(Boolean))];

// Steps: Create -> Receive -> Pay (backend app/services/expense_steps.py).
const STEPS = [
  { key: "ALL", label: "All" },
  { key: "FOR_RECEIVING", label: "For receiving" },
  { key: "RETURNED", label: "Returned" },
  { key: "FOR_PAYMENT", label: "For payment" },
  { key: "PAID", label: "Paid" },
];

const STEP_STYLE = {
  FOR_RECEIVING: "bg-primary/15 text-primary border-primary/30",
  RETURNED: "bg-danger/15 text-danger border-danger/30",
  FOR_PAYMENT: "bg-warning/15 text-warning border-warning/30",
  PAID: "bg-success/15 text-success border-success/30",
  CANCELLED: "bg-surface-active text-fg-subtle border-border",
};

// What this person may change on an expense at its step.
const editRights = (row, perms) => {
  if (!row) return { details: perms.create, payment: perms.superadmin, charges: false };
  if (perms.superadmin) return { details: true, payment: true, charges: true };
  const receiving = row.step === "FOR_RECEIVING" || row.step === "RETURNED";
  return {
    details: receiving && (perms.create || perms.receive),
    payment: row.step === "FOR_PAYMENT" && perms.pay,
    // Finance may fix a line's category / charge at any step (logged).
    charges: Boolean(perms.receive || perms.pay),
  };
};

/*
 * Convert backend snake_case fields into the
 * camelCase fields already used by the UI.
 */
const mapExpenseFromApi = (expense) => ({
  ...expense,

  expenseNumber: expense.expense_number ?? "",

   paymentType: expense.payment_type ?? "PO",

  invoiceDate: expense.invoice_date ?? expense.date ?? "",

  // Who encoded it (Encoded By column).
  encodedBy: expense.created_by_name ?? "",

  poNumber: expense.po_number ?? "",

  supplier: expense.supplier ?? "",

  invoiceNumber: expense.invoice_number ?? expense.receipt_number ?? "",

  receiptImage: expense.receipt_image_url,

  items: Array.isArray(expense.items)
    ? expense.items.map((item) => ({
        id: item.id ?? null,
        particulars: item.particulars ?? "",
        qty: item.qty ?? 1,
        unit: item.unit ?? "Piece",
        unitPrice: item.unit_price ?? "",
        amount: item.amount ?? 0,
        // Per-line charge.
        particularId: item.particular_id ?? null,
        categoryId: item.category_id ?? null,
        categoryName: item.category_name ?? "",
        chargedTo: item.charged_to ?? null,
        costCenterId: item.cost_center_id ?? null,
        costCenterName: item.cost_center_name ?? "",
        vehicleId: item.vehicle_id ?? null,
        vehiclePlate: item.vehicle_plate ?? "",
        tripRef: item.trip_ref ?? "",
      }))
    : [],

  unitPrice: expense.unit_price,

  additionalDetails: expense.additional_details,

  requestedBy: expense.requested_by,

  receivedBy: expense.received_by,

  dateCountered: expense.date_countered,

  counterNumber: expense.counter_number,

  datePaid: expense.date_paid,

  checkNumber: expense.check_number,

  checkAmount: expense.check_amount,

  receiptNumber2: expense.receipt_number_2,
});

/*
 * Convert the drawer's camelCase form into
 * FormData expected by FastAPI.
 */
const buildExpenseFormData = (expense) => {
  const formData = new FormData();

  formData.append(
    "payment_type",
    expense.paymentType || "PO",
  );

  formData.append("date", expense.invoiceDate || "");

  formData.append("po_number", expense.poNumber || "");

  formData.append("supplier", expense.supplier || "");

  formData.append("invoice_number", expense.invoiceNumber || "");

  formData.append("qty", expense.qty ?? 1);

  formData.append("unit", expense.unit || "Piece");

  formData.append("particulars", expense.particulars || "");

  formData.append("unit_price", expense.unitPrice ?? "");

  formData.append(
    "items",
    JSON.stringify(
      (expense.items || []).map((item) => ({
        id: item.id ?? null,
        particulars: item.particulars || "",
        qty: Number(item.qty || 1),
        unit: item.unit || "Piece",
        unit_price: item.unitPrice === "" ? null : Number(item.unitPrice),
        amount: Number(item.amount || 0),
        particular_id: item.particularId ?? null,
        category_id: item.categoryId ?? null,
        charged_to: item.chargedTo || null,
        cost_center_id: item.costCenterId ?? null,
        vehicle_id: item.vehicleId ?? null,
        trip_ref: item.tripRef || null,
      })),
    ),
  );

  formData.append("responsible", expense.responsible || "");

  formData.append("additional_details", expense.additionalDetails || "");

  formData.append("requested_by", expense.requestedBy || "");

  formData.append("received_by", expense.receivedBy || "");

  formData.append("category", expense.category || "");

  formData.append("account", expense.account || "");

  formData.append("notes", expense.notes || "");

  formData.append("date_countered", expense.dateCountered || "");

  formData.append("counter_number", expense.counterNumber || "");

  formData.append("date_paid", expense.datePaid || "");

  formData.append("bank", expense.bank || "");

  formData.append("check_number", expense.checkNumber || "");

  formData.append("check_amount", expense.checkAmount ?? "");

  formData.append("receipt_number_2", expense.receiptNumber2 || "");

  formData.append("status", expense.status || "Pending");

  formData.append("ap", expense.ap ?? "");

  formData.append("remarks", expense.remarks || "");

  /*
   * Only append the image when the user selected
   * a new file.
   *
   * Existing receipt_image_url is already stored
   * in the database, so we don't send it back.
   */
  if (expense.receiptImage instanceof File) {
    formData.append("receipt_image", expense.receiptImage);
  }

  return formData;
};

export default function FinanceExpenses() {
  const canEditPage = usePageCanEdit();
  const [rows, setRows] = useState([]);

  const [loading, setLoading] = useState(true);

  const [saving, setSaving] = useState(false);

  const [error, setError] = useState("");

  const [search, setSearch] = useState(urlQuery);

  const [supplier, setSupplier] = useState("All Suppliers");

  const [category, setCategory] = useState("All Categories");

  const [status, setStatus] = useState("All Status");

  const [month, setMonth] = useState("All Months");

  const [selected, setSelected] = useState(null);

  const [drawerMode, setDrawerMode] = useState("view");

  // Steps: who can create / receive / pay, and the step tab.
  const [perms, setPerms] = useState({ create: false, receive: false, pay: false, superadmin: false });
  const [stepTab, setStepTab] = useState("ALL");
  const [acting, setActing] = useState(false);
  useEffect(() => {
    getExpenseStepPermissions()
      .then((res) => setPerms(res?.data?.data ?? res?.data ?? {}))
      .catch(() => {});
  }, []);

  /*
   * ==========================================
   * LOAD EXPENSES
   * ==========================================
   */

  const loadExpenses = useCallback(async () => {
    try {
      setLoading(true);
      setError("");

      const response = await getFinanceExpenses();

      /*
       * Supports both:
       *
       * response.data
       *
       * and:
       *
       * response.data.data
       *
       * depending on your api_response format.
       */
      const data = response?.data?.data ?? response?.data ?? [];

      const mapped = Array.isArray(data) ? data.map(mapExpenseFromApi) : [];

      setRows(mapped);
    } catch (err) {
      console.error("Failed to load finance expenses:", err);

      setError(err?.response?.data?.detail || "Failed to load expenses.");
    } finally {
      setLoading(false);
    }
  }, []);

  /*
   * Load when page opens.
   */
  useEffect(() => {
    loadExpenses();
  }, [loadExpenses]);

  /*
   * ==========================================
   * FILTER OPTIONS
   * ==========================================
   */

  const suppliers = useMemo(() => unique(rows.map((r) => r.supplier)), [rows]);

  const categories = useMemo(() => unique(rows.map((r) => r.category)), [rows]);

  const statuses = useMemo(
    () => unique(rows.map((r) => r.status || "Pending")),
    [rows],
  );

  const months = useMemo(() => {
    return unique(
      rows.map((r) => {
        if (!r.invoiceDate) {
          return null;
        }

        const d = new Date(r.invoiceDate);

        if (Number.isNaN(d.getTime())) {
          return null;
        }

        return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
          2,
          "0",
        )}`;
      }),
    )
      .sort()
      .reverse();
  }, [rows]);

  /*
   * ==========================================
   * FILTERED ROWS
   * ==========================================
   */

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();

    return rows.filter((row) => {
      const haystack = [
        row.expenseNumber,

        row.invoiceNumber,

        row.receiptNumber2,

        row.poNumber,

        row.supplier,

        row.particulars,

        row.responsible,

        row.account,

        row.category,

        row.remarks,
      ]
        .filter(Boolean)
        .join(" ")
        .toLowerCase();

      const rowMonth = row.invoiceDate
        ? (() => {
            const d = new Date(row.invoiceDate);

            return Number.isNaN(d.getTime())
              ? ""
              : `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(
                  2,
                  "0",
                )}`;
          })()
        : "";

      return (
        (!q || haystack.includes(q)) &&
        (supplier === "All Suppliers" || row.supplier === supplier) &&
        (category === "All Categories" || row.category === category) &&
        (status === "All Status" || (row.status || "Pending") === status) &&
        (month === "All Months" || rowMonth === month) &&
        (stepTab === "ALL" || row.step === stepTab)
      );
    });
  }, [rows, search, supplier, category, status, month, stepTab]);

  const stepCount = (key) =>
    key === "ALL" ? rows.length : rows.filter((r) => r.step === key).length;

  /*
   * ==========================================
   * STEP ACTIONS (receive / return / send again / pay)
   * ==========================================
   */

  const runStep = async (fn, done) => {
    try {
      setActing(true);
      await fn();
      toast.success(done);
      await loadExpenses();
      setSelected(null);
      setDrawerMode("view");
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Couldn't update the expense.");
    } finally {
      setActing(false);
    }
  };

  const onReceive = async (row) => {
    if (!(await confirmDialog("Confirm this expense as received? It goes to Finance for payment."))) return;
    runStep(() => receiveExpense(row.id), "Expense received -- now for payment.");
  };
  const onReturn = async (row) => {
    const reason = await promptDialog("What needs to be fixed? (sent back to the encoder)", "");
    if (!reason || !reason.trim()) return;
    runStep(() => returnExpense(row.id, reason.trim()), "Expense returned to the encoder.");
  };
  const onResubmit = (row) =>
    runStep(() => resubmitExpense(row.id), "Sent again for receiving.");
  const onPay = async (row) => {
    if (!(await confirmDialog("Mark this expense as paid? Save the payment details first."))) return;
    runStep(() => payExpense(row.id), "Expense paid.");
  };

  // Step buttons for the drawer footer.
  const stepActions = (row) => {
    if (!row) return null;
    const btn = "rounded-lg px-3 py-2 text-sm font-semibold disabled:opacity-50";
    const out = [];
    if (row.step === "FOR_RECEIVING" && perms.receive) {
      out.push(
        <button key="rcv" type="button" disabled={acting} onClick={() => onReceive(row)}
          className={`${btn} bg-success text-white hover:opacity-90`}>Receive</button>,
        <button key="ret" type="button" disabled={acting} onClick={() => onReturn(row)}
          className={`${btn} border border-danger/50 text-danger hover:bg-danger/10`}>Return</button>,
      );
    }
    if (row.step === "RETURNED" && perms.create) {
      out.push(
        <button key="re" type="button" disabled={acting} onClick={() => onResubmit(row)}
          className={`${btn} bg-primary text-primary-foreground hover:bg-primary-hover`}>Send again</button>,
      );
    }
    if (row.step === "FOR_PAYMENT" && perms.pay) {
      out.push(
        <button key="pay" type="button" disabled={acting} onClick={() => onPay(row)}
          className={`${btn} bg-success text-white hover:opacity-90`}>Mark as paid</button>,
      );
    }
    return out.length ? out : null;
  };

  // Where the expense stands, at the top of the drawer.
  const stepInfo = (row) =>
    row ? (
      <div className={`rounded-xl border p-3 text-sm ${STEP_STYLE[row.step] || STEP_STYLE.FOR_RECEIVING}`}>
        <p className="font-semibold">
          Step: {row.step_label || row.step}
          <span className="ml-2 font-normal text-fg-muted">Create → Receive → Pay</span>
        </p>
        {row.step === "RETURNED" && row.returned_reason && (
          <p className="mt-1 text-fg">
            Returned{row.returned_by_name ? ` by ${row.returned_by_name}` : ""}: {row.returned_reason}
          </p>
        )}
        <p className="mt-1 text-xs text-fg-muted">
          {[
            row.encodedBy && `Created by ${row.encodedBy}`,
            row.received_by_name && `Received by ${row.received_by_name}`,
            row.paid_by_name && `Paid by ${row.paid_by_name}`,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
      </div>
    ) : null;

  const { page, setPage, totalPages, paginatedItems } = usePagination(
    filtered,
    15,
  );

  /*
   * ==========================================
   * SUMMARY
   * ==========================================
   */

  const total = filtered.reduce((sum, row) => sum + getExpenseAmount(row), 0);

  const paid = filtered
    .filter((row) => row.status === "Paid" || row.datePaid)
    .reduce((sum, row) => sum + getExpenseAmount(row), 0);

  const pending = filtered
    .filter((row) => row.status === "Pending")
    .reduce((sum, row) => sum + Number(row.ap || 0), 0);

  /*
   * ==========================================
   * DRAWER
   * ==========================================
   */

  const openCreate = () => {
    setSelected(null);
    setDrawerMode("create");
    setError("");
  };

  const openView = (row) => {
    setSelected(row);
    setDrawerMode("view");
    setError("");
  };

  const openEdit = (row) => {
    setSelected(row);
    setDrawerMode("edit");
    setError("");
  };

  /*
   * ==========================================
   * SAVE EXPENSE
   * ==========================================
   */

  const handleSave = async (expense) => {
    try {
      setSaving(true);
      setError("");

      const formData = buildExpenseFormData(expense);

      /*
       * CREATE
       */
      if (!expense.id) {
        await createFinanceExpense(formData);
      } else {

      /*
       * UPDATE
       */
        await updateFinanceExpense(expense.id, formData);
      }

      /*
       * Reload from database.
       *
       * This is important because the database
       * generates the ID, timestamps and
       * receipt_image_url.
       */
      await loadExpenses();

      setSelected(null);
      setDrawerMode("view");
    } catch (err) {
      console.error("Failed to save finance expense:", err);

      setError(
        err?.response?.data?.detail ||
          err?.response?.data?.message ||
          "Failed to save expense.",
      );
    } finally {
      setSaving(false);
    }
  };

  /*
   * ==========================================
   * RENDER
   * ==========================================
   */

  return (
    <div>
      <div className="space-y-5">
        <SectionTabs group="Finance" />

        {/* ======================================
            HEADER
        ====================================== */}

        <div className="mb-6 flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <div>
            <p className="text-sm font-medium text-fg-subtle">Finance</p>

            <h1 className="mt-1 text-2xl font-semibold text-fg">
              Expenses
            </h1>

            <p className="mt-1 text-sm text-fg-subtle">
              Track expense entries, countering, payments, and accounts payable.
            </p>
          </div>

          {canEditPage && perms.create && (
            <button
            type="button"
            onClick={openCreate}
            className="rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground shadow-sm hover:bg-primary-hover"
          >
            + Add Expense
          </button>
          )}
        </div>

        {/* ======================================
            ERROR
        ====================================== */}

        {error && (
          <div className="mb-5 flex items-center justify-between rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
            <span>{error}</span>

            <button
              type="button"
              onClick={() => setError("")}
              className="ml-4 font-semibold text-danger hover:opacity-80"
            >
              ×
            </button>
          </div>
        )}

        {/* ======================================
            SUMMARY
        ====================================== */}

        <div className="mb-5 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          <SummaryCard label="Total Expenses" value={money(total)} />

          <SummaryCard label="Paid" value={money(paid)} />

          <SummaryCard label="Pending AP" value={money(pending)} />
        </div>

        {/* Step tabs: Create -> Receive -> Pay */}
        <div className="mb-3 flex flex-wrap gap-2">
          {STEPS.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => setStepTab(s.key)}
              className={`rounded-full border px-3 py-1.5 text-xs font-semibold ${
                stepTab === s.key
                  ? "border-primary bg-primary text-primary-foreground"
                  : "border-border text-fg-muted hover:bg-surface-hover"
              }`}
            >
              {s.label} ({stepCount(s.key)})
            </button>
          ))}
        </div>

        {/* ======================================
            TABLE CARD
        ====================================== */}

        <div className="rounded-xl border border-border bg-surface shadow-sm">
          {/* Filters */}
          <div className="border-b border-border p-4">
            <div className="grid grid-cols-1 gap-3 md:grid-cols-2 lg:grid-cols-5">
              <input
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search receipt, supplier, particulars..."
                className="h-10 rounded-lg border border-border px-3 text-sm outline-none focus:border-primary focus:ring-2 focus:ring-primary/20 lg:col-span-2"
              />

              <Filter
                value={supplier}
                onChange={setSupplier}
                options={["All Suppliers", ...suppliers]}
              />

              <Filter
                value={category}
                onChange={setCategory}
                options={["All Categories", ...categories]}
              />

              <Filter
                value={status}
                onChange={setStatus}
                options={["All Status", ...statuses]}
              />
            </div>

            <div className="mt-3 flex flex-wrap items-center gap-2">
              <span className="text-xs font-medium text-fg-subtle">
                Posting month:
              </span>

              <Filter
                value={month}
                onChange={setMonth}
                options={["All Months", ...months]}
              />

              <span className="ml-auto text-xs text-fg-subtle">
                Showing {filtered.length} of {rows.length} expenses
              </span>
            </div>
          </div>

          {/* Loading */}
          {loading && (
            <div className="border-b border-border px-4 py-3 text-sm text-fg-subtle">
              Loading expenses...
            </div>
          )}

          {/* MOBILE: card list */}
          <div className="space-y-3 p-4 md:hidden">
            {!loading && filtered.length === 0 && (
              <div className="rounded-xl border border-dashed border-border bg-surface-hover p-6 text-center">
                <p className="text-sm font-medium text-fg-muted">
                  {rows.length === 0 ? "No expenses yet" : "No expenses found"}
                </p>

                <p className="mt-1 text-xs text-fg-subtle">
                  {rows.length === 0
                    ? "Click Add Expense to create your first expense."
                    : "Try changing your filters or search term."}
                </p>
              </div>
            )}

            {!loading &&
              paginatedItems.map((row) => (
                <div
                  key={row.id}
                  className="rounded-xl border border-border bg-surface p-4 shadow-sm"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div>
                      <p className="text-xs text-fg-subtle">
                        {dateOnly(row.invoiceDate)}
                      </p>
                      <p className="font-medium text-fg-muted">
                        {row.invoiceNumber || "—"}
                      </p>
                      <p className="text-sm text-fg-muted">
                        {row.supplier || "—"}
                      </p>
                    </div>

                    <div className="flex flex-col items-end gap-1">
                      <StepBadge row={row} />
                      <StatusBadge status={row.status || "Pending"} />
                    </div>
                  </div>

                  <p
                    className="mt-2 truncate text-sm text-fg-muted"
                    title={row.particulars || ""}
                  >
                    {row.particulars || "—"}
                  </p>

                  <div className="mt-3 grid grid-cols-2 gap-2 text-sm">
                    <div>
                      <span className="text-xs text-fg-subtle">
                        Category
                      </span>
                      <p className="text-fg-muted">{row.category || "—"}</p>
                    </div>

                    <div>
                      <span className="text-xs text-fg-subtle">Account</span>
                      <p className="text-fg-muted">{row.account || "—"}</p>
                    </div>

                    <div>
                      <span className="text-xs text-fg-subtle">Qty.</span>
                      <p className="text-fg-muted">{row.qty ?? "—"}</p>
                    </div>

                    <div>
                      <span className="text-xs text-fg-subtle">
                        Unit Price
                      </span>
                      <p className="text-fg-muted">
                        {money(row.unitPrice)}
                      </p>
                    </div>
                  </div>

                  <div className="mt-3 flex items-center justify-between border-t border-border pt-3">
                    <span className="font-semibold text-fg-muted">
                      {money(getExpenseAmount(row))}
                    </span>

                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={() => openView(row)}
                        className="rounded-md px-2.5 py-1.5 text-xs font-medium text-fg-muted hover:bg-surface-hover"
                      >
                        View
                      </button>

                      {canEditPage && (editRights(row, perms).details || editRights(row, perms).payment || editRights(row, perms).charges) && (
                        <button
                        type="button"
                        onClick={() => openEdit(row)}
                        className="rounded-md px-2.5 py-1.5 text-xs font-medium text-fg-muted hover:bg-surface-hover"
                      >
                        Edit
                      </button>
                      )}
                    </div>
                  </div>
                </div>
              ))}
          </div>

          {/* DESKTOP: table */}
          <div className="hidden overflow-x-auto md:block">
            <table className="w-full min-w-275 text-left">
              <thead className="bg-surface-hover text-xs font-semibold uppercase tracking-wide text-fg-subtle">
                <tr>
                  <th className="px-4 py-3">Invoice Date</th>

                  <th className="px-4 py-3">Invoice Number</th>

                  <th className="px-4 py-3">Supplier</th>

                  <th className="px-4 py-3">Particulars</th>

                  <th className="px-4 py-3">Category</th>

                  <th className="px-4 py-3">Account</th>

                  <th className="px-4 py-3 text-right">Qty.</th>

                  <th className="px-4 py-3 text-right">Unit Price</th>

                  <th className="px-4 py-3 text-right">Amount</th>

                  <th className="px-4 py-3">Step</th>

                  <th className="px-4 py-3">Status</th>

                  <th className="px-4 py-3">Encoded By</th>

                  <th className="px-4 py-3" />
                </tr>
              </thead>

              <tbody className="divide-y divide-border">
                {!loading &&
                  paginatedItems.map((row) => (
                    <tr key={row.id} className="hover:bg-surface-hover">
                      <td className="whitespace-nowrap px-4 py-3 text-sm text-fg-muted">
                        {dateOnly(row.invoiceDate)}
                      </td>

                      <td className="whitespace-nowrap px-4 py-3 text-sm font-medium text-fg-muted">
                        {row.invoiceNumber || "—"}
                      </td>

                      <td className="px-4 py-3 text-sm text-fg-muted">
                        {row.supplier || "—"}
                      </td>

                      <td className="max-w-70 px-4 py-3 text-sm text-fg-muted">
                        <div className="truncate" title={row.particulars || ""}>
                          {row.particulars || "—"}
                        </div>
                      </td>

                      <td className="px-4 py-3 text-sm text-fg-muted">
                        {row.category || "—"}
                      </td>

                      <td className="px-4 py-3 text-sm text-fg-muted">
                        {row.account || "—"}
                      </td>

                      <td className="px-4 py-3 text-right text-sm text-fg-muted">
                        {row.qty ?? "—"}
                      </td>

                      <td className="px-4 py-3 text-right text-sm text-fg-muted">
                        {money(row.unitPrice)}
                      </td>

                      <td className="px-4 py-3 text-right text-sm font-semibold text-fg-muted">
                        {money(getExpenseAmount(row))}
                      </td>

                      <td className="px-4 py-3">
                        <StepBadge row={row} />
                      </td>

                      <td className="px-4 py-3">
                        <StatusBadge status={row.status || "Pending"} />
                      </td>

                      <td className="whitespace-nowrap px-4 py-3 text-sm text-fg-muted">
                        {row.encodedBy || "—"}
                      </td>

                      <td className="px-4 py-3">
                        <div className="flex justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => openView(row)}
                            className="rounded-md px-2.5 py-1.5 text-xs font-medium text-fg-muted hover:bg-surface-hover"
                          >
                            View
                          </button>

                          {canEditPage && (editRights(row, perms).details || editRights(row, perms).payment || editRights(row, perms).charges) && (
                            <button
                            type="button"
                            onClick={() => openEdit(row)}
                            className="rounded-md px-2.5 py-1.5 text-xs font-medium text-fg-muted hover:bg-surface-hover"
                          >
                            Edit
                          </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  ))}

                {!loading && filtered.length === 0 && (
                  <tr>
                    <td colSpan={13} className="px-4 py-16 text-center">
                      <p className="text-sm font-medium text-fg-muted">
                        {rows.length === 0
                          ? "No expenses yet"
                          : "No expenses found"}
                      </p>

                      <p className="mt-1 text-xs text-fg-subtle">
                        {rows.length === 0
                          ? "Click Add Expense to create your first expense."
                          : "Try changing your filters or search term."}
                      </p>
                    </td>
                  </tr>
                )}
              </tbody>
            </table>
          </div>
        </div>

        <Pagination page={page} totalPages={totalPages} onChange={setPage} />
      </div>

      {/* ========================================
          DRAWER
      ======================================== */}

      <ExpenseDrawer
        key={`${drawerMode}-${selected?.id ?? "new"}`}
        open={drawerMode !== "view" || Boolean(selected)}
        expense={selected}
        mode={drawerMode}
        onClose={() => {
          setSelected(null);
          setDrawerMode("view");
        }}
        onSave={handleSave}
        saving={saving || acting}
        canEditDetails={drawerMode === "create" ? perms.create : editRights(selected, perms).details}
        canEditPayment={drawerMode === "create" ? perms.superadmin : editRights(selected, perms).payment}
        canFixCharges={drawerMode !== "create" && editRights(selected, perms).charges}
        showPayment={drawerMode !== "create" || perms.superadmin}
        stepInfo={stepInfo(selected)}
        stepActions={canEditPage ? stepActions(selected) : null}
      />
    </div>
  );
}

/*
 * ============================================
 * SUMMARY CARD
 * ============================================
 */

function SummaryCard({ label, value }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-5 shadow-sm">
      <p className="text-xs font-medium uppercase tracking-wide text-fg-subtle">
        {label}
      </p>

      <p className="mt-2 text-2xl font-semibold text-fg">{value}</p>
    </div>
  );
}

/*
 * ============================================
 * FILTER
 * ============================================
 */

function Filter({ value, onChange, options }) {
  return (
    <SearchSelect
      value={options.includes(value) ? value : null}
      options={options}
      onChange={(option) => onChange(option)}
      placeholder="Select..."
    />
  );
}

/*
 * ============================================
 * STATUS BADGE
 * ============================================
 */

function StepBadge({ row }) {
  if (!row.step) return null;
  return (
    <span
      className={`inline-flex whitespace-nowrap rounded-full border px-2.5 py-1 text-xs font-medium ${
        STEP_STYLE[row.step] || STEP_STYLE.FOR_RECEIVING
      }`}
      title={row.step === "RETURNED" && row.returned_reason ? `Returned: ${row.returned_reason}` : undefined}
    >
      {row.step_label || row.step}
    </span>
  );
}

function StatusBadge({ status }) {
  const styles = {
    Paid: "bg-success/15 text-success border-success/30",

    Pending: "bg-warning/15 text-warning border-warning/30",

    Cancelled: "bg-danger/15 text-danger border-danger/30",
  };

  return (
    <span
      className={`inline-flex rounded-full border px-2.5 py-1 text-xs font-medium ${
        styles[status] || styles.Pending
      }`}
    >
      {status}
    </span>
  );
}
