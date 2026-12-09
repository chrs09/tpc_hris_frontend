import api from "../services/api";

// Cancelled trips: who cancelled each one, why, and which trip carries its
// shipment number now. See app/api/admin/cancelled_trips.py.
export const getCancelledTrips = async (params) =>
  (await api.get("/admin/cancelled-trips", { params })).data;

// Superadmin: undo a cancel (back to where the trip was when cancelled).
export const restoreCancelledTrip = async (tripId, reason) =>
  (await api.post(`/admin/cancelled-trips/${tripId}/restore`, { reason })).data;
