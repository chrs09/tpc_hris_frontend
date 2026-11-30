import api from "../services/api";

export const getStores = () => api.get("/admin/stores");

export const createStore = (payload) => api.post("/admin/stores", payload);

export const updateStore = (id, payload) =>
  api.patch(`/admin/stores/${id}`, payload);

export const uploadStorePhoto = (id, file) => {
  const formData = new FormData();
  formData.append("photo", file);
  return api.post(`/admin/stores/${id}/photo`, formData);
};

export const removeStorePhoto = (id) => api.delete(`/admin/stores/${id}/photo`);

export const getTripRateProfilesAdmin = () =>
  api.get("/admin/stores/trip-rate-profiles");

// Coordinate changes, recent unloading GPS and the measured spot.
export const getStoreLocationHistory = (id) =>
  api.get(`/admin/stores/${id}/location-history`);

// Move the store to the spot measured from unloading photos.
// Put an earlier spot back (Location history).
export const useStoreLocation = (id, latitude, longitude, note) =>
  api.post(`/admin/stores/${id}/use-location`, { latitude, longitude, note: note || null });

export const applySuggestedStoreLocation = (id) =>
  api.post(`/admin/stores/${id}/use-suggested-location`);
