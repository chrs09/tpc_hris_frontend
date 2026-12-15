import api from "../services/api";

// Payroll -> Blocked shipments (superadmin only). A blocked shipment
// number's whole trip is left out of pay runs and incentives.
export const getBlockedShipments = () => api.get("/payroll/blocked-shipments").then((r) => r.data);

// Trips matching a shipment no. or trip code, with crew, other shipments,
// active blocks and the pay runs already holding each.
export const lookupShipment = (q) =>
  api.get("/payroll/blocked-shipments/lookup", { params: { q } }).then((r) => r.data);

export const getTripBlockStatus = (tripId) =>
  api.get(`/payroll/blocked-shipments/trip/${tripId}`).then((r) => r.data);

export const blockShipment = (shipmentNo, reason) =>
  api.post("/payroll/blocked-shipments", { shipment_no: shipmentNo, reason }).then((r) => r.data);

export const unblockShipment = (blockId, reason) =>
  api.post(`/payroll/blocked-shipments/${blockId}/unblock`, { reason }).then((r) => r.data);
