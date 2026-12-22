import React, { useState } from "react";
import TripUnitTags from "./TripUnitTags";
import toast from "react-hot-toast";
import { cancelAssignedTrip } from "../../api/adminTripManagement/trips";
import { promptDialog } from "../ui/dialog/dialogService";
import usePagination from "../../hooks/usePagination";
import Pagination from "../ui/pagination/Pagination";
import EditAssignedTripModal from "./EditAssignedTripModal";
import { EditHelpersModal, HelpersCell } from "./TripHelpers";
import { usePageCanEdit } from "../../hooks/usePageCanEdit";
import SearchInput from "../ui/searchInput/SearchInput";
import ViewModeSwitch from "../ui/viewModeSwitch/ViewModeSwitch";
import { ChevronRight } from "lucide-react";
import { matchesSearch } from "../../utils/search";
import { TABLE_HEAD, TABLE_ROW } from "../ui/table/tableStyles";
import SortFilterTh from "../ui/table/SortFilterTh";
import useTableControls from "../../hooks/useTableControls";
import { ASSIGNED_COLUMNS } from "./tripTableColumns";

// Renders a trip's planned route as an ordered stop-by-stop chain
// instead of a flat "Store A, Store B, Store C" string, so a
// coordinator can see the intended visiting order at a glance. These
// trips are still ASSIGNED (driver hasn't checked out yet), so every
// stop is shown as "pending" -- no per-store arrival/unload/POD
// status exists yet; that appears once the trip is active (see
// TripGpsLogsModal's Delivery Stops timeline).
const DestinationSteps = ({ destinations }) => {
  if (!destinations?.length) return "-";

  return (
    <ol className="flex flex-wrap items-center gap-1">
      {destinations.map((name, index) => (
        <li key={`${name}-${index}`} className="flex items-center gap-1">
          <span className="inline-flex items-center gap-1 rounded-full bg-surface-active px-2 py-0.5 text-xs font-medium text-fg-muted">
            <span className="text-[10px] text-fg-subtle">{index + 1}.</span>
            {name}
          </span>
          {index < destinations.length - 1 && (
            <span className="text-fg-subtle" aria-hidden="true">
              →
            </span>
          )}
        </li>
      ))}
    </ol>
  );
};

// Dispatch time, flagged Overdue when the driver still hasn't checked out
// 24 hours after dispatch (is_overdue, from the server).
const DispatchedAt = ({ trip }) => (
  <div>
    {trip.dispatched_at || "-"}
    {trip.is_overdue && (
      <span
        className="mt-1 block w-fit rounded-full bg-danger/10 px-2 py-0.5 text-[11px] font-semibold text-danger"
        title="Not checked out 24 hours after dispatch"
      >
        Overdue · {Math.floor(trip.hours_since_dispatch || 0)}h
      </span>
    )}
  </div>
);

const Detail = ({ label, children }) => (
  <div>
    <p className="text-xs font-medium text-fg-subtle">{label}</p>
    <div className="mt-0.5 text-sm text-fg">{children || "-"}</div>
  </div>
);

// View / Edit / Delete for one row. Edit only while the driver hasn't
// started the trip; Edit and Delete only for people who can edit.
const TripActions = ({ trip, canEditPage, deleting, onView, onEdit, onDelete }) => (
  <div className="inline-flex flex-wrap items-center gap-2">
    <button
      type="button"
      onClick={onView}
      className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-fg hover:bg-surface-hover"
    >
      View
    </button>
    {canEditPage && (
      <button
        type="button"
        onClick={onEdit}
        disabled={!trip.editable}
        title={trip.editable ? undefined : "The driver already started this trip"}
        className="rounded-lg bg-primary px-3 py-1.5 text-xs font-semibold text-primary-foreground hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-40"
      >
        Edit
      </button>
    )}
    {canEditPage && (
      <button
        type="button"
        onClick={onDelete}
        disabled={deleting}
        className="rounded-lg border border-danger/30 px-3 py-1.5 text-xs font-medium text-danger hover:bg-danger/10 disabled:opacity-50"
      >
        {deleting ? "Deleting..." : "Delete"}
      </button>
    )}
  </div>
);

// Everything about one assigned trip, with Edit and Delete. Delete
// cancels the trip (vehicle and helpers released, shipment numbers
// freed); it stays in history as Cancelled.
const AssignedTripViewModal = ({
  trip,
  canEditPage,
  deleting,
  onEdit,
  onEditHelpers,
  onDelete,
  onClose,
}) => (
  <div
    className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
    onMouseDown={(e) => e.target === e.currentTarget && onClose()}
  >
    <div className="flex max-h-[92vh] w-full max-w-lg flex-col rounded-t-2xl border border-border bg-surface text-fg sm:rounded-2xl">
      <div className="flex items-center justify-between border-b border-border px-5 py-4">
        <div>
          <h2 className="text-lg font-bold">
            {trip.trip_code || `Trip #${trip.id}`}
          </h2>
          <p className="text-xs text-fg-subtle">
            {trip.current_step_label || "Assigned"}
          </p>
        </div>
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="rounded-lg px-2 py-1 text-xl leading-none text-fg-subtle hover:bg-surface-hover hover:text-fg"
        >
          &times;
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto px-5 py-4">
        <div className="grid grid-cols-2 gap-4">
          <Detail label="Driver">{trip.driver_name}</Detail>
          {trip.route_rider_names?.length > 0 && (
            <Detail label="Route Rider">{trip.route_rider_names.join(", ")}</Detail>
          )}
          <Detail label="Vehicle">{trip.vehicle_unit}</Detail>
          <Detail label="Truck Type">{trip.truck_type || "-"}</Detail>
          <Detail label="Trip Category">{trip.trip_profile}</Detail>
          <Detail label="Origin">{trip.origin_store}</Detail>
          <Detail label="Dispatched By">{trip.dispatched_by_name}</Detail>
          <Detail label="Dispatched At">
            <DispatchedAt trip={trip} />
          </Detail>
        </div>

        <Detail label="Shipment No.">
          {trip.shipment_numbers?.length ? (
            <div className="flex flex-wrap gap-1.5">
              {trip.shipment_numbers.map((number) => (
                <span
                  key={number}
                  className="rounded-full bg-surface-active px-2.5 py-0.5 text-xs font-medium"
                >
                  {number}
                </span>
              ))}
            </div>
          ) : (
            trip.ticket_no
          )}
        </Detail>

        <Detail label="Destination(s)">
          <DestinationSteps destinations={trip.destinations} />
        </Detail>

        <Detail label="Helpers">
          <HelpersCell trip={trip} canEdit={canEditPage} onEdit={onEditHelpers} />
        </Detail>

        {!trip.editable && (
          <p className="rounded-lg bg-warning/10 px-3 py-2 text-xs text-warning">
            The driver has already started this trip, so it can&apos;t be
            edited anymore.
          </p>
        )}
      </div>

      <div className="flex flex-wrap justify-end gap-2 border-t border-border px-5 py-3">
        {canEditPage && (
          <button
            type="button"
            onClick={onDelete}
            disabled={deleting}
            className="mr-auto rounded-xl border border-danger/40 px-4 py-2 text-sm font-medium text-danger hover:bg-danger/10 disabled:opacity-50"
          >
            {deleting ? "Deleting..." : "Delete"}
          </button>
        )}
        <button
          type="button"
          onClick={onClose}
          className="rounded-xl border border-border px-4 py-2 text-sm font-medium text-fg-muted hover:bg-surface-hover"
        >
          Close
        </button>
        {canEditPage && trip.editable && (
          <button
            type="button"
            onClick={onEdit}
            className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover"
          >
            Edit
          </button>
        )}
      </div>
    </div>
  </div>
);

// Trips the coordinator has dispatched but the driver hasn't checked
// out (started) yet -- see GET /admin/trips/assigned.
const AssignedTripsMonitor = ({ trips = [], onChanged, phoneView = "cards", onPhoneViewChange }) => {
  const canEditPage = usePageCanEdit();
  const [cancellingId, setCancellingId] = useState(null);
  const [editingTrip, setEditingTrip] = useState(null);
  const [viewingTrip, setViewingTrip] = useState(null);
  const [helpersTrip, setHelpersTrip] = useState(null);

  // Undoes a dispatch made by mistake -- only offered here because a trip
  // still in this list hasn't been started by the driver yet.
  const handleCancel = async (trip) => {
    const reason = await promptDialog(
      `Delete ${trip.driver_name || "this"}'s trip ${trip.trip_code || ""}? Its vehicle and helpers are released and it's kept in history as Cancelled. Reason (required):`,
    );
    if (reason === null) return;
    if (!reason.trim()) {
      toast.error("A reason is required to delete a trip.");
      return;
    }

    try {
      setCancellingId(trip.id);
      await cancelAssignedTrip(trip.id, reason.trim());
      toast.success("Trip deleted.");
      setViewingTrip(null);
      if (onChanged) await onChanged();
    } catch (error) {
      toast.error(error.response?.data?.detail || "Failed to delete trip.");
    } finally {
      setCancellingId(null);
    }
  };

  const [search, setSearch] = useState("");
  const filteredTrips = trips.filter((trip) =>
    matchesSearch(
      search,
      trip.driver_name,
      trip.trip_code,
      trip.ticket_no,
      trip.vehicle_unit,
      trip.origin_store,
      trip.destinations,
      trip.dispatched_by_name,
    ),
  );
  // Header sort + Excel-style column filters.
  const tc = useTableControls(filteredTrips, ASSIGNED_COLUMNS);
  const shownTrips = tc.rows;
  const emptyText = trips.length ? "No trips match the filters" : "No assigned trips";
  const { page, setPage, totalPages, paginatedItems } = usePagination(
    shownTrips,
    10,
  );

  return (
    <>
      <div className="mb-3 flex items-center justify-end gap-2">
        {onPhoneViewChange && (
          <ViewModeSwitch value={phoneView} onChange={onPhoneViewChange} className="md:hidden" />
        )}
        {tc.filtered && (
          <button type="button" onClick={tc.clear} className="text-xs font-medium text-primary hover:underline">
            Clear column filters
          </button>
        )}
        <SearchInput value={search} onChange={setSearch} placeholder="Search driver, trip, shipment, store..." />
      </div>
      {/* DESKTOP TABLE */}
      <div className="hidden md:block bg-surface border border-border rounded-xl overflow-hidden">
        <table className="w-full text-fg text-sm">
          <thead className={TABLE_HEAD}>
            <tr>
              <SortFilterTh tc={tc} col="driver">Driver</SortFilterTh>
              <SortFilterTh tc={tc} col="trip_code">Trip Code</SortFilterTh>
              <SortFilterTh tc={tc} col="ticket">Shipment No.</SortFilterTh>
              <SortFilterTh tc={tc} col="vehicle">Vehicle</SortFilterTh>
              <SortFilterTh tc={tc} col="truck_type">Truck Type</SortFilterTh>
              <SortFilterTh tc={tc} col="destinations">Destination(s)</SortFilterTh>
              <SortFilterTh tc={tc} col="helpers">Helpers</SortFilterTh>
              <SortFilterTh tc={tc} col="dispatched_by">Dispatched By</SortFilterTh>
              <SortFilterTh tc={tc} col="dispatched_at">Dispatched At</SortFilterTh>
              <th className="px-4 py-3" />
            </tr>
          </thead>

          <tbody>
            {shownTrips.length === 0 ? (
              <tr>
                <td colSpan="10" className="text-center py-6 text-fg-subtle">
                  {emptyText}
                </td>
              </tr>
            ) : (
              paginatedItems.map((trip) => (
                <tr
                  key={trip.id}
                  className={TABLE_ROW}
                >
                  <td className="px-4 py-4">
                    {trip.driver_name || "-"}
                    <div className="mt-1 flex flex-wrap gap-1">
                      <TripUnitTags trip={trip} />
                    </div>
                  </td>
                  <td className="px-4 py-4 uppercase">
                    {trip.trip_code || "-"}
                  </td>
                  <td className="px-4 py-4">{trip.ticket_no || "-"}</td>
                  <td className="px-4 py-4">{trip.vehicle_unit || "-"}</td>
                  <td className="px-4 py-4">{trip.truck_type || "-"}</td>
                  <td className="px-4 py-4">
                    <DestinationSteps destinations={trip.destinations} />
                  </td>
                  <td className="px-4 py-4">
                    <HelpersCell trip={trip} canEdit={canEditPage} onEdit={setHelpersTrip} />
                  </td>
                  <td className="px-4 py-4">
                    {trip.dispatched_by_name || "-"}
                  </td>
                  <td className="px-4 py-4">
                    <DispatchedAt trip={trip} />
                  </td>
                  <td className="px-4 py-4 text-right whitespace-nowrap">
                    <TripActions
                      trip={trip}
                      canEditPage={canEditPage}
                      deleting={cancellingId === trip.id}
                      onView={() => setViewingTrip(trip)}
                      onEdit={() => setEditingTrip(trip)}
                      onDelete={() => handleCancel(trip)}
                    />
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* MOBILE LIST -- one short row per trip, tap to view / edit / delete */}
      {phoneView === "list" && (
        <div className="md:hidden overflow-hidden rounded-xl border border-border bg-surface">
          {shownTrips.length === 0 ? (
            <div className="py-6 text-center text-fg-subtle">{emptyText}</div>
          ) : (
            paginatedItems.map((trip, index) => {
              const destinations = trip.destinations || [];
              return (
                <button
                  key={trip.id}
                  type="button"
                  onClick={() => setViewingTrip(trip)}
                  className={`flex w-full items-center gap-2 px-3 py-2.5 text-left ${index > 0 ? "border-t border-border" : ""}`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-fg">
                      {trip.driver_name || "-"}
                      {trip.is_urgent && <span className="ml-1 text-[10px] font-bold text-danger">URGENT</span>}
                      {trip.is_overdue && (
                        <span className="ml-1 text-[10px] font-bold text-danger">
                          OVERDUE {Math.floor(trip.hours_since_dispatch || 0)}h
                        </span>
                      )}
                    </p>
                    <p className="truncate text-xs text-fg-subtle">
                      <span className="uppercase">{trip.trip_code || "-"}</span> · {trip.ticket_no || "-"}
                      {trip.vehicle_unit ? ` · ${trip.vehicle_unit}` : ""}
                      {trip.truck_type ? ` · ${trip.truck_type}` : ""}
                    </p>
                    {destinations.length > 0 && (
                      <p className="truncate text-xs text-fg-muted">
                        → {destinations[0]}
                        {destinations.length > 1 ? ` +${destinations.length - 1} more` : ""}
                      </p>
                    )}
                  </div>
                  <ChevronRight size={16} className="shrink-0 text-fg-subtle" />
                </button>
              );
            })
          )}
        </div>
      )}

      {/* MOBILE CARDS */}
      <div className={`md:hidden flex flex-col gap-3 ${phoneView === "list" ? "hidden" : ""}`}>
        {shownTrips.length === 0 ? (
          <div className="text-center text-fg-subtle py-6">
            {emptyText}
          </div>
        ) : (
          paginatedItems.map((trip) => (
            <div
              key={trip.id}
              className="bg-surface border border-border text-fg p-4 rounded-xl"
            >
              <p className="font-semibold">{trip.driver_name || "-"}</p>
              <div className="mt-1 flex flex-wrap gap-1">
                <TripUnitTags trip={trip} />
              </div>

              <div className="mt-2 text-sm">
                <span className="text-fg-muted block">Trip Code</span>
                {trip.trip_code || "-"}
              </div>

              <div className="mt-2 text-sm">
                <span className="text-fg-muted block">Shipment No.</span>
                {trip.ticket_no || "-"}
              </div>

              <div className="mt-2 text-sm">
                <span className="text-fg-muted block">Vehicle</span>
                {trip.vehicle_unit || "-"}
                {trip.truck_type && (
                  <span className="text-fg-subtle"> · {trip.truck_type}</span>
                )}
              </div>

              <div className="mt-2 text-sm">
                <span className="text-fg-muted block mb-1">
                  Destination(s)
                </span>
                <DestinationSteps destinations={trip.destinations} />
              </div>

              <div className="mt-2 text-sm">
                <span className="text-fg-muted block">Dispatched By</span>
                {trip.dispatched_by_name || "-"}
              </div>

              <div className="mt-2 text-sm">
                <span className="text-fg-muted block">Dispatched At</span>
                <DispatchedAt trip={trip} />
              </div>

              <div className="mt-3">
                <TripActions
                  trip={trip}
                  canEditPage={canEditPage}
                  deleting={cancellingId === trip.id}
                  onView={() => setViewingTrip(trip)}
                  onEdit={() => setEditingTrip(trip)}
                  onDelete={() => handleCancel(trip)}
                />
              </div>
            </div>
          ))
        )}
      </div>

      <Pagination page={page} totalPages={totalPages} onChange={setPage} />

      {viewingTrip && (
        <AssignedTripViewModal
          trip={viewingTrip}
          canEditPage={canEditPage}
          deleting={cancellingId === viewingTrip.id}
          onEdit={() => {
            setEditingTrip(viewingTrip);
            setViewingTrip(null);
          }}
          onEditHelpers={(trip) => {
            setHelpersTrip(trip);
            setViewingTrip(null);
          }}
          onDelete={() => handleCancel(viewingTrip)}
          onClose={() => setViewingTrip(null)}
        />
      )}

      {editingTrip && (
        <EditAssignedTripModal
          trip={editingTrip}
          onClose={() => setEditingTrip(null)}
          onSaved={onChanged}
        />
      )}

      {helpersTrip && (
        <EditHelpersModal
          trip={helpersTrip}
          onClose={() => setHelpersTrip(null)}
          onSaved={onChanged}
        />
      )}
    </>
  );
};

export default AssignedTripsMonitor;
