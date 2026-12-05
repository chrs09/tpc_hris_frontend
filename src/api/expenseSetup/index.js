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
