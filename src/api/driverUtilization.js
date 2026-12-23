import api from "./services/api";

// HRIS -> Driver Utilization (backend app/api/driver_utilization.py).
// kind: "" (both) | "Driver" | "Helper".
export const getDriverUtilization = async (dateFrom, dateTo, kind = "") =>
  (
    await api.get("/driver-utilization", {
      params: { date_from: dateFrom, date_to: dateTo, ...(kind ? { kind } : {}) },
    })
  ).data;
