import api from "./services/api";

// Administrator -> Transactions (superadmin): one search across modules,
// then the timeline of whatever was picked (employee, trip, customer,
// supplier, vehicle, cash advance, expense, ticket).
// Backend: app/api/admin/transactions.py (+ employee_ledger.py).
export const searchTransactions = async (q) => (await api.get("/transactions/search", { params: { q } })).data;

export const getTimeline = async (kind, id, { from, to } = {}) =>
  (
    await api.get(`/transactions/${kind}/${id}`, {
      params: { ...(from ? { date_from: from } : {}), ...(to ? { date_to: to } : {}) },
    })
  ).data;
