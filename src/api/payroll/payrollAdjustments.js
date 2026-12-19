import api from "../services/api";

// Adjustment runs on paid pay runs: late items paid right away
// (backend: app/api/payroll/payroll_adjustments.py).
// DRAFT -> FOR_APPROVAL -> APPROVED -> PAID (CANCELLED from Draft).

export const listAdjustmentRuns = async () => (await api.get("/payroll-adjustments")).data;

export const createAdjustmentRun = async (department, cutoffPeriod, payDate, note) =>
  (
    await api.post("/payroll-adjustments", {
      department,
      cutoff_period: cutoffPeriod,
      pay_date: payDate || null,
      note: note || null,
    })
  ).data;

export const getAdjustmentRun = async (id) => (await api.get(`/payroll-adjustments/${id}`)).data;

export const editAdjustmentRun = async (id, payDate, note) =>
  (await api.patch(`/payroll-adjustments/${id}`, { pay_date: payDate || null, note: note || null })).data;

// line: { employee_id, kind: "ADD" | "DEDUCT", description, amount }
export const addAdjustmentLine = async (id, line) =>
  (await api.post(`/payroll-adjustments/${id}/lines`, line)).data;

export const deleteAdjustmentLine = async (id, lineId) =>
  (await api.delete(`/payroll-adjustments/${id}/lines/${lineId}`)).data;

// action: submit | return | approve | mark_paid | cancel
export const transitionAdjustmentRun = async (id, action, note) =>
  (await api.post(`/payroll-adjustments/${id}/transition`, { action, note: note || null })).data;

// The logged-in employee's paid adjustments (My Payslips).
export const getMyAdjustments = async () => (await api.get("/payroll-adjustments/mine")).data;
