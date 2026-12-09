import api from "../services/api";

// Cancelled trips: who cancelled each one, why, and which trip carries its
// shipment number now. See app/api/admin/cancelled_trips.py.
export const getCancelledTrips = async (params) =>
  (await api.get("/admin/cancelled-trips", { params })).data;
