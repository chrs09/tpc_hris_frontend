import api from "../services/api";

// Driver fuel requests (coordinator admin side). Driver sends odometer
// photo + plate number + city from the mobile app -> coordinator admin
// issues a fuel code + liters -> driver uploads the receipt ->
// coordinator admin confirms it or sends it back. See
// app/api/fuel_requests.py.

// status: a single status, "open", "needs_action", "awaiting_approval",
// "unused" (expired or cancelled codes), or omitted for all.
export const getFuelRequests = async (status) => {
  const res = await api.get("/fuel-requests", {
    params: status ? { status } : {},
  });
  return res.data;
};

// Waiting for a fuel code or a receipt check (alert bell).
export const getFuelRequestAlerts = async () => {
  const res = await api.get("/fuel-requests/alerts");
  return res.data;
};

export const getFuelRequest = async (id) => {
  const res = await api.get(`/fuel-requests/${id}`);
  return res.data;
};

// codeExpiresAt: "YYYY-MM-DDTHH:MM" (Philippine time). Unused past it, the
// request becomes Expired and the driver can request a new code.
export const issueFuelCode = async (id, fuelCode, liters, codeExpiresAt) => {
  const res = await api.post(`/fuel-requests/${id}/issue`, {
    fuel_code: fuelCode,
    liters,
    code_expires_at: codeExpiresAt || null,
  });
  return res.data;
};

export const declineFuelRequest = async (id, reason) => {
  const res = await api.post(`/fuel-requests/${id}/decline`, { reason });
  return res.data;
};

export const completeFuelRequest = async (id) => {
  const res = await api.post(`/fuel-requests/${id}/complete`);
  return res.data;
};

// Superadmin: the driver failed to upload the receipt -- close the request
// without it so they can request again (liters / price optional).
export const overrideFuelReceipt = async (id, { reason, actualLiters, actualPrice }) => {
  const res = await api.post(`/fuel-requests/${id}/override-receipt`, {
    reason,
    actual_liters: actualLiters === "" || actualLiters == null ? null : Number(actualLiters),
    actual_price: actualPrice === "" || actualPrice == null ? null : Number(actualPrice),
  });
  return res.data;
};

export const returnFuelReceipt = async (id, reason) => {
  const res = await api.post(`/fuel-requests/${id}/return`, { reason });
  return res.data;
};

// Org Chart heads with "Fuel Request" ticked approve before the fuel code
// (superadmin sees every request still waiting).
export const getFuelForMyApproval = async () => {
  const res = await api.get("/fuel-requests/for-my-approval");
  return res.data;
};

export const approveFuelRequest = async (id, remarks) => {
  const res = await api.post(`/fuel-requests/${id}/approve`, { remarks });
  return res.data;
};

export const rejectFuelRequest = async (id, reason) => {
  const res = await api.post(`/fuel-requests/${id}/reject`, { reason });
  return res.data;
};

// =========================================================
// DRIVER SIDE (web Fuel page; the phone app uses the same endpoints)
// =========================================================

export const getMyFuelRequests = async () => (await api.get("/fuel-requests/mine")).data;

// mode: assigned / trip (locked unit) or pick (choose from `choices`);
// yard: { allowed, choices } for a yard head.
export const getFuelUnitOptions = async () => (await api.get("/fuel-requests/unit-options")).data;

export const createMyFuelRequest = async ({ vehicleUnitId, forYard, city, odometerReading, note, odoPhoto }) => {
  const form = new FormData();
  if (vehicleUnitId != null) form.append("vehicle_unit_id", String(vehicleUnitId));
  if (forYard) form.append("for_yard", "true");
  form.append("city", city);
  form.append("odometer_reading", odometerReading);
  if (note && note.trim()) form.append("note", note.trim());
  form.append("odo_photo", odoPhoto);
  return (await api.post("/fuel-requests", form, { headers: { "Content-Type": "multipart/form-data" } })).data;
};

export const submitMyFuelReceipt = async (id, { photo, actualLiters, actualPrice }) => {
  const form = new FormData();
  form.append("receipt_photo", photo);
  form.append("actual_liters", actualLiters);
  form.append("actual_price", actualPrice);
  return (
    await api.post(`/fuel-requests/${id}/receipt`, form, { headers: { "Content-Type": "multipart/form-data" } })
  ).data;
};

export const cancelMyFuelRequest = async (id) => (await api.post(`/fuel-requests/${id}/cancel`)).data;

// Drop an issued code that won't be used -- then a new one can be requested.
export const cancelMyFuelCode = async (id, reason) =>
  (await api.post(`/fuel-requests/${id}/cancel-code`, { reason })).data;


// Finance corrects the receipt's liters / total amount (original values
// are kept in `corrections`). Receipt waiting to be confirmed: applies at
// once. Completed: waits for someone else's approval (superadmin: applies).
export const correctFuelReceipt = async (id, { liters, amount, reason }) =>
  (await api.post(`/fuel-requests/${id}/correct`, { liters: Number(liters), amount: Number(amount), reason })).data;

export const decideFuelCorrection = async (id, correctionId, approve, note) =>
  (await api.post(`/fuel-requests/${id}/corrections/${correctionId}/decide`, { approve, note: note || null })).data;
