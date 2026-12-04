import api from "../services/api";

// Trip Management -> Lane Budgets: preset trip budget per lane
// (backend app/api/admin/lane_budgets.py, app/services/lane_budgets.py).

export const getLaneBudgets = async () => (await api.get("/admin/lane-budgets")).data;

export const getLaneBudgetOptions = async () => (await api.get("/admin/lane-budgets/options")).data;

export const searchLaneStores = async (q) =>
  (await api.get("/admin/lane-budgets/stores", { params: { q } })).data;

export const createLaneBudget = async (payload) => (await api.post("/admin/lane-budgets", payload)).data;

export const updateLaneBudget = async (id, payload) =>
  (await api.put(`/admin/lane-budgets/${id}`, payload)).data;

export const deleteLaneBudget = async (id) => (await api.delete(`/admin/lane-budgets/${id}`)).data;

export const saveLaneBudgetTolerance = async (tolerancePct) =>
  (await api.put("/admin/lane-budgets/settings/tolerance", { tolerance_pct: tolerancePct })).data;
