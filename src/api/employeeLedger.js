import api from "./services/api";

// Employee Transactions (superadmin). Backend: app/api/admin/employee_ledger.py.
export const searchLedgerPeople = async (q) =>
  (await api.get("/employee-ledger/search", { params: { q } })).data;

export const getEmployeeLedger = async (employeeId, { from, to } = {}) =>
  (
    await api.get(`/employee-ledger/${employeeId}`, {
      params: { ...(from ? { date_from: from } : {}), ...(to ? { date_to: to } : {}) },
    })
  ).data;
