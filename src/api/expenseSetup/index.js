import api from "../services/api";

// Finance -> Expense Categories and Cost Centers
// (backend app/api/finance/expense_setup.py). Without includeInactive the
// categories are the active ones you may use (the expense form).

export const getExpenseCategories = async ({ includeInactive = false } = {}) => {
  const res = await api.get("/expense-setup/categories", {
    params: includeInactive ? { include_inactive: true } : undefined,
  });
  return res.data;
};

export const saveExpenseCategory = async ({ id, ...payload }) => {
  const res = id
    ? await api.patch(`/expense-setup/categories/${id}`, payload)
    : await api.post("/expense-setup/categories", payload);
  return res.data;
};

export const getCostCenters = async ({ includeInactive = false } = {}) => {
  const res = await api.get("/expense-setup/cost-centers", {
    params: includeInactive ? { include_inactive: true } : undefined,
  });
  return res.data;
};

export const saveCostCenter = async ({ id, ...payload }) => {
  const res = id
    ? await api.patch(`/expense-setup/cost-centers/${id}`, payload)
    : await api.post("/expense-setup/cost-centers", payload);
  return res.data;
};

// "Charged to" choices; trip and truck carry the cost themselves, so they
// have no cost center.
export const CHARGED_TO = [
  { value: "trip", label: "Trip" },
  { value: "truck", label: "Truck" },
  { value: "stock_item", label: "Stock item" },
  { value: "cost_center", label: "Cost center" },
];

export const chargedToLabel = (value) =>
  CHARGED_TO.find((c) => c.value === value)?.label || value || "";

export const hasCostCenter = (chargedTo) => chargedTo !== "trip" && chargedTo !== "truck";

// Finance -> Particulars: common items (unit, category, stock item). The
// expense form suggests the active ones.
export const getExpenseParticulars = async ({ includeInactive = false } = {}) => {
  const res = await api.get("/expense-setup/particulars", {
    params: includeInactive ? { include_inactive: true } : undefined,
  });
  return res.data;
};

export const saveExpenseParticular = async ({ id, ...payload }) => {
  const res = id
    ? await api.patch(`/expense-setup/particulars/${id}`, payload)
    : await api.post("/expense-setup/particulars", payload);
  return res.data;
};

// Active trucks (charging a line to a truck, issuing stock).
export const getExpenseVehicles = async () => {
  const res = await api.get("/expense-setup/vehicles");
  return res.data;
};

// Finance -> Stock Issuance (backend app/api/finance/stock_issuance.py).
export const getStockItems = async () => (await api.get("/stock/items")).data;

export const getStockItemHistory = async (particularId) =>
  (await api.get(`/stock/items/${particularId}/history`)).data;

export const getStockIssuances = async () => (await api.get("/stock/issuances")).data;

export const issueStock = async (payload) => (await api.post("/stock/issuances", payload)).data;

export const voidStockIssuance = async (issuanceId, reason) =>
  (await api.post(`/stock/issuances/${issuanceId}/void`, { reason })).data;

// { value_on_hand, issued_this_month, month_label, low_stock }
export const getStockSummary = async () => (await api.get("/stock/summary")).data;

// { number: "SI-0127" (likely next), reasons: [...] }
export const getNextStockIssue = async () => (await api.get("/stock/next-number")).data;

// Active employees for "Received by": [{ id, name, position }]
export const getStockReceivers = async () => (await api.get("/stock/receivers")).data;

export const setStockReorderLevel = async (particularId, reorderLevel) =>
  (await api.patch(`/stock/items/${particularId}/reorder-level`, { reorder_level: reorderLevel })).data;

// Finance -> Expense Summary (backend app/services/expense_summary.py):
// one month ("YYYY-MM"; default this month).
export const getExpenseSummary = async (month) => {
  const res = await api.get("/expense-summary", { params: month ? { month } : undefined });
  return res.data;
};
