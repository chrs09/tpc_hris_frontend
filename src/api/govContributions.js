import api from "./services/api";

// HRIS -> Government Contributions (backend: app/api/gov_contributions.py):
// every employee's SSS / PhilHealth / Pag-IBIG / TIN and which
// contributions payroll deducts (has_sss, has_philhealth, has_pagibig,
// has_tax).

export const getGovContributions = async (includeInactive = false) => {
  const res = await api.get("/government-contributions", {
    params: { include_inactive: includeInactive },
  });
  return res.data;
};

// SSS basis per payroll type: { Monthly, Daily, Weekly } -> "basic" | "gross".
export const getSssBasis = async () => (await api.get("/government-contributions/settings/sss-basis")).data;

export const saveSssBasis = async (payload) =>
  (await api.put("/government-contributions/settings/sss-basis", payload)).data;

// PhilHealth table: { rate, floor, ceiling, factor, min_wage }.
export const getPhilhealthSettings = async () =>
  (await api.get("/government-contributions/settings/philhealth")).data;

export const savePhilhealthSettings = async (payload) =>
  (await api.put("/government-contributions/settings/philhealth", payload)).data;

// Partial: any of the numbers and has_* ticks.
export const updateGovContribution = async (employeeId, payload) => {
  const res = await api.put(`/government-contributions/${employeeId}`, payload);
  return res.data;
};

// Who encoded / changed this employee's numbers, newest first:
// [{label, old_value, new_value, source, by, at}].
export const getGovNumberHistory = async (employeeId) =>
  (await api.get(`/government-contributions/${employeeId}/history`)).data;

// One tick for many employees: flag = has_sss | has_philhealth | ...
export const bulkUpdateGovContributions = async (employeeIds, flag, value) => {
  const res = await api.put("/government-contributions", {
    employee_ids: employeeIds,
    flag,
    value,
  });
  return res.data;
};

// The numbers are encrypted and shown masked, so searching by number is
// done on the server: ids of employees whose SSS / PhilHealth / Pag-IBIG /
// TIN contains these digits (4 or more).
export const searchGovNumbers = async (digits, includeInactive = false) =>
  (
    await api.get("/government-contributions/search-numbers", {
      params: { q: digits, include_inactive: includeInactive },
    })
  ).data.employee_ids;
