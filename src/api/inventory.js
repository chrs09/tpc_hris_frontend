import api from "./services/api";

// Inventory (phase 1: stock in). Backend: app/api/inventory.py.
// Quantities on moves / stock / empties are in pieces; an item's
// pack_size turns cases into pieces.

const data = (p) => p.then((r) => r.data);

export const getInventoryMeta = () => data(api.get("/inventory/meta"));

// Setup
export const createInvItem = (body) => data(api.post("/inventory/items", body));
export const updateInvItem = (id, body) => data(api.put(`/inventory/items/${id}`, body));
export const createInvLocation = (body) => data(api.post("/inventory/locations", body));
export const updateInvLocation = (id, body) => data(api.put(`/inventory/locations/${id}`, body));

// Receiving
export const getReceivings = (status) =>
  data(api.get("/inventory/receivings", { params: status ? { status } : {} }));
export const getReceiving = (id) => data(api.get(`/inventory/receivings/${id}`));
export const createReceiving = (body) => data(api.post("/inventory/receivings", body));
export const updateReceiving = (id, body) => data(api.put(`/inventory/receivings/${id}`, body));
export const deleteReceiving = (id) => data(api.delete(`/inventory/receivings/${id}`));
export const confirmReceiving = (id) => data(api.post(`/inventory/receivings/${id}/confirm`));
export const voidReceiving = (id, reason) => data(api.post(`/inventory/receivings/${id}/void`, { reason }));
export const scanReceiving = (file) => {
  const form = new FormData();
  form.append("photo", file);
  return data(api.post("/inventory/receivings/scan", form, { headers: { "Content-Type": "multipart/form-data" } }));
};

// Stock moves (transfer / release / return / adjust)
export const getMoves = (params = {}) => data(api.get("/inventory/moves", { params }));
export const createMove = (body) => data(api.post("/inventory/moves", body));
export const approveMove = (id, reason) => data(api.post(`/inventory/moves/${id}/approve`, { reason }));
export const rejectMove = (id, reason) => data(api.post(`/inventory/moves/${id}/reject`, { reason }));

// Stock on hand + ledger
export const getStock = (params = {}) => data(api.get("/inventory/stock", { params }));
export const getMovements = (params = {}) => data(api.get("/inventory/movements", { params }));

// Empties (crates / bottles owed to suppliers)
export const getEmpties = () => data(api.get("/inventory/empties"));
export const returnEmpties = (body) => data(api.post("/inventory/empties/return", body));
