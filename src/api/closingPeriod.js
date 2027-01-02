import api from "./services/api";

// Finance -> Closing Period (backend app/services/closing_period.py).

// { closed_through, can_close, due } -- due = last month's end when this
// person can close it and it isn't closed yet.
export const getClosingStatus = async () => (await api.get("/closing-period")).data;

// What's still unfinished up to the end of `month` ("YYYY-MM").
export const getClosingChecklist = async (month) =>
  (await api.get("/closing-period/checklist", { params: { month } })).data;

export const getClosingLog = async () => (await api.get("/closing-period/log")).data;

export const closeMonth = async (month, note) =>
  (await api.post("/closing-period/close", { month, note })).data;

export const reopenMonth = async (month, reason) =>
  (await api.post("/closing-period/reopen", { month, reason })).data;
