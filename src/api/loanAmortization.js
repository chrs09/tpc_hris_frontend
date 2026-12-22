import api from "./services/api";

// Finance -> Loan Amortization (backend: app/api/loan_amortization.py):
// SSS and Pag-IBIG loans that payroll pays down every cutoff.

export const getLoans = async () => (await api.get("/loan-amortization")).data;

// Active employees for the Add loan picker: [{ id, name, department }].
export const getLoanEmployees = async () => (await api.get("/loan-amortization/employees")).data;

// { employee_id, loan_type: SSS | PAGIBIG, reference_no, loan_amount,
//   monthly_amortization, terms_months, start_date (YYYY-MM-01),
//   deduct_schedule: SPLIT | FIRST | SECOND, opening_paid, notes }
export const createLoan = async (payload) => (await api.post("/loan-amortization", payload)).data;

export const updateLoan = async (id, payload) => (await api.put(`/loan-amortization/${id}`, payload)).data;

// ACTIVE | CANCELLED
export const setLoanStatus = async (id, status) =>
  (await api.post(`/loan-amortization/${id}/status`, { status })).data;

export const deleteLoan = async (id) => (await api.delete(`/loan-amortization/${id}`)).data;

// { loan, payments: [{ amount, cutoff_period, note, recorded_by, created_at }] }
export const getLoanPayments = async (id) => (await api.get(`/loan-amortization/${id}/payments`)).data;

// Documents on a loan (application, statement ...):
// [{ id, file_url, extension, uploaded_by, created_at }].
// Who added / edited / approved / cancelled ... newest first.
export const getLoanHistory = async (id) => (await api.get(`/loan-amortization/${id}/history`)).data;

export const getLoanDocuments = async (id) => (await api.get(`/loan-amortization/${id}/documents`)).data;

// files: File[] (PDF, photo, Word, Excel; up to 10 MB each, 10 at a time).
// Returns the loan's documents.
export const uploadLoanDocuments = async (id, files) => {
  const form = new FormData();
  files.forEach((f) => form.append("files", f));
  return (await api.post(`/loan-amortization/${id}/documents`, form)).data;
};

export const deleteLoanDocument = async (id, fileId) =>
  (await api.delete(`/loan-amortization/${id}/documents/${fileId}`)).data;

// A payment made outside payroll.
export const addLoanPayment = async (id, amount, note) =>
  (await api.post(`/loan-amortization/${id}/payments`, { amount, note })).data;

// Org Chart approval: loans (and changes to loans) waiting for the heads
// with Loan Amortization ticked, plus new loans that were turned down.
// [{ ...loan row, request: new | change, changes: [{ label, from, to }],
//    requested_by, approval_steps, approval_log, waiting_on,
//    can_decide, can_withdraw }]
export const getLoanApprovals = async () => (await api.get("/loan-amortization/approvals")).data;

export const approveLoan = async (id, note) =>
  (await api.post(`/loan-amortization/${id}/approve`, { note })).data;

export const rejectLoan = async (id, note) =>
  (await api.post(`/loan-amortization/${id}/reject`, { note })).data;

// Takes back a change waiting for approval (the loan keeps its values).
export const withdrawLoanChange = async (id) =>
  (await api.post(`/loan-amortization/${id}/withdraw`)).data;

// Bell: [{ id, message, loan_id, created_at }] for me.
export const getLoanAlerts = async () => (await api.get("/loan-amortization/alerts")).data;

export const acknowledgeLoanAlert = async (id) =>
  (await api.post(`/loan-amortization/alerts/${id}/acknowledge`)).data;
