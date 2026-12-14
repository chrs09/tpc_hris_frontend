import api from "../services/api";

// scope "dashboard": the Trip Dashboard's cards, only the hubs this
// person may see there (Org Chart -> Dashboard -> hubs).
// tripGroup: the Trip Dashboard's CDC / CPDC filter (blank = all they see).
export const getAdminTripSummary = (scope, tripGroup) =>
  api.get("/admin/trips/summary", {
    params: { scope: scope || undefined, trip_group: tripGroup || undefined },
  });

// params (optional): { cutoff } or { date_from, date_to } -- see
// TripPeriodFilter (components/adminTrips/TripPeriodFilter.jsx).
export const getPendingTrips = (params = {}) => api.get("/admin/trips/pending", { params });

// Live status per trip: current_step/current_step_label reflect
// whatever driver-triggered step the trip is on right now (Checkout,
// Arrived, Unloading, Delivered, Checkin) -- see CURRENT_STEP_LABELS
// in app/api/admin/trips.py.
export const getActiveTrips = (tripGroup) =>
  api.get("/admin/trips/active", { params: { trip_group: tripGroup || undefined } });

// Dispatched trips the driver hasn't checked out (started) yet.
// Each comes with is_overdue (not checked out 24h after dispatch).
export const getAssignedTrips = (tripGroup) =>
  api.get("/admin/trips/assigned", { params: { trip_group: tripGroup || undefined } });

// Undo a dispatch: cancels a trip the driver hasn't started yet and
// releases its vehicle/helpers. A reason is required.
export const cancelAssignedTrip = (tripId, reason) =>
  api.post(`/admin/trips/${tripId}/cancel`, { reason });

// Same endpoint for a trip on the road (Active Trips) -- also notifies the
// superadmins and the canceller's Org Chart head.
export const cancelActiveTrip = cancelAssignedTrip;

// Trip cancellations bell: active trips cancelled, for superadmins and
// the canceller's head.
export const getTripCancelAlerts = async () => (await api.get("/admin/trips/cancel-alerts")).data;

export const acknowledgeTripCancelAlert = async (id) =>
  (await api.post(`/admin/trips/cancel-alerts/${id}/acknowledge`)).data;

// Correct a dispatched trip the driver hasn't started yet (driver, vehicle,
// hub, shipment numbers, destinations in order, helpers).
export const updateAssignedTrip = (tripId, payload) =>
  api.put(`/admin/trips/${tripId}/assignment`, payload);

// Fix a trip's helpers while it's assigned or active (Trip Dashboard).
export const updateTripHelpers = (tripId, helperIds, reason) =>
  api.put(`/admin/trips/${tripId}/helpers`, { helper_ids: helperIds, reason: reason || null });

// CHANGED: now accepts remarks and sends it as the JSON body,
// matching the backend's approve_trip(remarks: str = Body(..., embed=True)).
export const approveTrip = (tripId, remarks) =>
  api.post(`/admin/trips/${tripId}/approve`, { remarks });

export const reviewTrip = (tripId) => api.get(`/admin/trips/${tripId}/review`);

// Superadmin: fix mistyped shipment number(s). Same count and order as the
// trip's current numbers; only the numbers change.
export const editShipmentNumbers = (tripId, shipmentNumbers, reason) =>
  api.post(`/admin/trips/${tripId}/shipment-numbers`, {
    shipment_numbers: shipmentNumbers,
    reason,
  });

// Remark on an approved trip (its photos are locked): text, an image,
// or both.
export const addTripRemark = (tripId, text, image) => {
  const formData = new FormData();
  if (text) formData.append("text", text);
  if (image) formData.append("image", image);
  return api.post(`/admin/trips/${tripId}/remarks`, formData);
};

// Replaces one uploaded trip document photo in place (same File row,
// new image) -- for when the driver photographed the wrong document or
// the shot is unreadable. Only while the trip awaits coordinator
// approval. See replace_trip_file in app/api/admin/trips.py.
export const replaceTripFile = (fileId, photo) => {
  const formData = new FormData();
  formData.append("photo", photo);
  return api.post(`/admin/trips/files/${fileId}/replace`, formData);
};

export const getCompletedTrips = (params = {}) =>
  api.get("/admin/trips/completed", { params });

// Correcting documents like the driver uploads them: add Invoice / LM
// pages, or a missing single photo (stopId for a stop's unloading / POD).
export const addTripFiles = (tripId, documentType, photos, stopId = null) => {
  const formData = new FormData();
  formData.append("document_type", documentType);
  photos.forEach((p) => formData.append("photos", p));
  if (stopId) formData.append("stop_id", stopId);
  return api.post(`/admin/trips/${tripId}/files`, formData);
};

// Removes an extra Invoice / LM page (at least one stays).
export const removeTripFile = (fileId) => api.delete(`/admin/trips/files/${fileId}`);

// A store left off the dispatch: add it as the last stop, with its own
// shipment number if it has one (see add_trip_store in app/api/admin/trips.py).
export const addTripStore = (tripId, storeId, shipmentNumber, reason) =>
  api.post(`/admin/trips/${tripId}/add-store`, {
    store_id: storeId,
    shipment_number: shipmentNumber,
    reason,
  });

// A wrong store on a trip in progress: swap a stop that isn't delivered
// yet for the right store (see change_trip_store in app/api/admin/trips.py).
export const changeTripStore = (tripId, oldStoreId, newStoreId, reason) =>
  api.post(`/admin/trips/${tripId}/change-store`, {
    old_store_id: oldStoreId,
    new_store_id: newStoreId,
    reason,
  });

// A trip Office returned: the coordinator admin hands it to a coordinator
// to fix (upload the corrected document), who marks it fixed -- back to
// Trip Approvals. See send_to_coordinator in app/api/admin/trips.py.
export const getTripCoordinators = () => api.get("/admin/trips/coordinators");

export const sendTripToCoordinator = (tripId, coordinatorUserId, note) =>
  api.post(`/admin/trips/${tripId}/send-to-coordinator`, {
    coordinator_user_id: coordinatorUserId,
    note,
  });

export const takeTripBack = (tripId) => api.post(`/admin/trips/${tripId}/take-back`);

export const getTripsToFix = () => api.get("/admin/trips/to-fix");

export const markTripFixed = (tripId, note) =>
  api.post(`/admin/trips/${tripId}/mark-fixed`, { note });

// Soft delete: hides a pending or completed trip from those lists
// without deleting the row or its related stops/GPS logs/files. See
// app/models/trips.py Trip.is_archived and archive_trip() in
// app/api/admin/trips.py.
export const archiveTrip = (tripId) =>
  api.post(`/admin/trips/${tripId}/archive`);

// Trip Approvals -> Show archived, and Restore.
export const getArchivedTrips = () => api.get("/admin/trips/archived");
export const unarchiveTrip = (tripId) => api.post(`/admin/trips/${tripId}/unarchive`);

// Drivers with no trip currently in progress -- for the trip manager's
// "Start Trip for Driver" bypass (see POST /driver/trips/start driver_id).
export const getAvailableDrivers = () => api.get("/admin/trips/available-drivers");

// Pending "trip started outside any hub's GPS range" alerts -- powers
// the notification bell for coordinator_admin/superadmin (see
// HubAlertsBell.jsx) and could also back a page-level warning list.
export const getHubAlerts = () => api.get("/admin/trips/hub-alerts");

export const acknowledgeHubAlert = (notificationId) =>
  api.post(`/admin/trips/hub-alerts/${notificationId}/acknowledge`);

// Trip Dashboard: every finished trip and its approval stage
// (coordinator -> office -> finance -> approved). Server-side filter,
// search and paging; also returns per-status counts.
// dateFrom / dateTo: trip date (PH) "YYYY-MM-DD", both inclusive. Also
// returns trip_counts: how many were the driver's 1st / 2nd / 3rd / 4th+
// trip of the day.
export const getApprovalPipeline = ({ status, search, truckTypeId, tripGroup, dateFrom, dateTo, limit = 20, offset = 0 } = {}) =>
  api.get("/admin/trips/approval-pipeline", {
    params: {
      status: status || undefined,
      search: search?.trim() || undefined,
      truck_type_id: truckTypeId || undefined,
      trip_group: tripGroup || undefined,
      date_from: dateFrom || undefined,
      date_to: dateTo || undefined,
      limit,
      offset,
    },
  });
