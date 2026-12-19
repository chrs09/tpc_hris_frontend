import api from "./services/api";

// HR Approvals: new hires sent from Applicants and Work History changes
// waiting for the HR approver (Org Chart "Approve new hires and Work
// History changes" -- Fritzie -- or a superadmin). Backend:
// app/api/hr_approvals.py, rules in app/services/hr_approvals.py.

export const getHrApprovals = async () => (await api.get("/hr-approvals")).data;

export const getHrApprovalsWaiting = async () => (await api.get("/hr-approvals/waiting")).data;

// payload: department, position, start_date, employment_type, payroll_type,
// schedule_template_id, daily_rate, monthly_basic, monthly_allow.
// Returns the new employee + login (shown once).
export const convertNewHire = async (requestId, payload) =>
  (await api.post(`/hr-approvals/new-hires/${requestId}/convert`, payload)).data;

export const rejectNewHire = async (requestId, note) =>
  (await api.post(`/hr-approvals/new-hires/${requestId}/reject`, { note })).data;

// rates: { daily_rate, monthly_basic, monthly_allow } (blank = unchanged).
export const approveJobChange = async (changeId, rates) =>
  (await api.post(`/hr-approvals/job-changes/${changeId}/approve`, rates)).data;

export const rejectJobChange = async (changeId, note) =>
  (await api.post(`/hr-approvals/job-changes/${changeId}/reject`, { note })).data;
