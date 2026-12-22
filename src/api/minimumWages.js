import api from "./services/api";

// Administrator -> Minimum Wage: [{ id, effective_date, daily_wage, area, note, updated_by, updated_at }], newest first.
export const getMinimumWages = async () => (await api.get("/minimum-wages")).data;

export const addMinimumWage = async (payload) => (await api.post("/minimum-wages", payload)).data;

export const updateMinimumWage = async (id, payload) => (await api.put(`/minimum-wages/${id}`, payload)).data;

export const deleteMinimumWage = async (id) => (await api.delete(`/minimum-wages/${id}`)).data;

// The wage in effect on `day` (YYYY-MM-DD): latest effective date on or before it.
export const wageOn = (wages, day) => {
  if (!day) return null;
  const hit = (wages || [])
    .filter((w) => w.effective_date <= day)
    .sort((a, b) => (a.effective_date < b.effective_date ? 1 : -1))[0];
  return hit || null;
};
