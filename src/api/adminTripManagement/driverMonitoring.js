import api from "../services/api";

// Driver Availability + Daily Driver Monitoring (Trip Management / HR).
// Backend: app/api/admin/driver_monitoring.py, rules in
// app/services/driver_availability.py.
const BASE = "/admin/driver-monitoring";

export const getDriverAvailability = async () => (await api.get(`${BASE}/availability`)).data;
export const getDailyMonitoring = async (day) => (await api.get(`${BASE}/daily`, { params: day ? { day } : {} })).data;
export const submitOpsAction = async (employeeId, payload) => (await api.post(`${BASE}/daily/${employeeId}`, payload)).data;
export const submitHrDecision = async (checkId, payload) => (await api.post(`${BASE}/checks/${checkId}/hr`, payload)).data;
export const getDriverMonitoringWaiting = async () => (await api.get(`${BASE}/waiting`)).data;

export const getDriverHolds = async (active = true) => (await api.get(`${BASE}/holds`, { params: { active } })).data;
export const placeDriverHold = async (payload) => (await api.post(`${BASE}/holds`, payload)).data;
export const releaseDriverHold = async (holdId, note) => (await api.post(`${BASE}/holds/${holdId}/release`, { note })).data;

export const getDriverIncidents = async (status) =>
  (await api.get(`${BASE}/incidents`, { params: status ? { status } : {} })).data;
export const createDriverIncident = async (payload) => (await api.post(`${BASE}/incidents`, payload)).data;
export const updateDriverIncident = async (id, payload) => (await api.patch(`${BASE}/incidents/${id}`, payload)).data;
export const resolveDriverIncident = async (id, payload) => (await api.post(`${BASE}/incidents/${id}/resolve`, payload)).data;
export const routeIncidentToCharges = async (id) => (await api.post(`${BASE}/incidents/${id}/charge`)).data;
export const getRecentTrips = async (employeeId) => (await api.get(`${BASE}/recent-trips/${employeeId}`)).data;

export const setDriverMonitoringCutoff = async (cutoff) => (await api.put(`${BASE}/cutoff`, { cutoff })).data;
