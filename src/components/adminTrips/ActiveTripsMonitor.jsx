import React, { useState } from "react";
import TripUnitTags from "./TripUnitTags";
import toast from "react-hot-toast";
import TripGpsLogsModal from "./TripGpsLogsModal";
import ChangeStoreModal from "./ChangeStoreModal";
import { EditHelpersModal, HelpersCell } from "./TripHelpers";
import { cancelActiveTrip } from "../../api/adminTripManagement/trips";
import { confirmDialog, promptDialog } from "../ui/dialog/dialogService";
import { usePageCanEdit } from "../../hooks/usePageCanEdit";
import usePagination from "../../hooks/usePagination";
import Pagination from "../ui/pagination/Pagination";
import SearchInput from "../ui/searchInput/SearchInput";
import ViewModeSwitch from "../ui/viewModeSwitch/ViewModeSwitch";
import { ChevronRight } from "lucide-react";
import { matchesSearch } from "../../utils/search";
import { TABLE_HEAD, TABLE_ROW } from "../ui/table/tableStyles";
import Pill from "../ui/statusPill/StatusPill";

// Badge color per current_step -- mirrors CURRENT_STEP_LABELS in
// app/api/admin/trips.py so the live status a driver's own button tap
// triggers (Checkout, Arrived, Unloading, Delivered, Checkin) reads at
// a glance here.
const STEP_BADGE_STYLES = {
  ASSIGNED: "bg-surface-active text-fg-muted",
  IN_TRANSIT: "bg-primary/15 text-primary",
  ARRIVED: "bg-warning/15 text-warning",
  UNLOADING: "bg-warning/15 text-warning",
  DELIVERED: "bg-success/15 text-success",
  RETURNING: "bg-primary/15 text-primary",
  CHECKIN: "bg-success/15 text-success",
};

const StepBadge = ({ step, label }) => (
  <Pill colors={STEP_BADGE_STYLES[step]}>{label || step || "-"}</Pill>
);

const ActiveTripsMonitor = ({ trips = [], onChanged, phoneView = "cards", onPhoneViewChange }) => {
  const canEditPage = usePageCanEdit();
  // On the road only a superadmin changes helpers straight away; everyone
  // else sends a helper change request (Trip Corrections, Org Chart chain).
  const isSuperAdmin = localStorage.getItem("role") === "superadmin";
  const helperEditTitle = isSuperAdmin ? "Edit helpers" : "Request helper change";
  const [selectedTripId, setSelectedTripId] = useState(null);
  const [cancellingId, setCancellingId] = useState(null);

  // Cancel a trip on the road -- reason required; the superadmins and the
  // canceller's Org Chart head are notified.
  const handleCancel = async (trip) => {
    const reason = await promptDialog(
      `Cancel ${trip.username}'s trip ${trip.trip_code || ""} (${trip.current_step_label || "in progress"})? The vehicle and helpers are released and the shipment numbers freed. The superadmin and your head are notified. Reason (required):`,
    );
    if (reason === null) return;
    if (!reason.trim()) {
      toast.error("A reason is required to cancel a trip.");
      return;
    }
    if (!(await confirmDialog(`Cancel trip ${trip.trip_code || ""} now? This can't be undone.`))) {
      return;
    }
    try {
      setCancellingId(trip.id);
      const res = await cancelActiveTrip(trip.id, reason.trim());
      toast.success(res.data?.message || "Trip cancelled.");
      if (onChanged) await onChanged();
    } catch (error) {
      toast.error(error.response?.data?.detail || "Failed to cancel the trip.");
    } finally {
      setCancellingId(null);
    }
  };

  // Wrong store on the dispatch: swap a stop not delivered yet.
  const [changingTrip, setChangingTrip] = useState(null);
  const [helpersTrip, setHelpersTrip] = useState(null);

  const renderCancel = (trip) =>
    canEditPage ? (
      <>
      {(trip.stops || []).some((s) => !s.delivered) && (
        <button
          type="button"
          onClick={() => setChangingTrip(trip)}
          className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-fg-muted transition hover:bg-surface-hover hover:text-fg"
        >
          Change store
        </button>
      )}
      <button
        onClick={() => handleCancel(trip)}
        disabled={cancellingId === trip.id}
        className="rounded-lg border border-danger/40 px-3 py-1.5 text-xs font-medium text-danger transition hover:bg-danger/10 disabled:opacity-50"
      >
        {cancellingId === trip.id ? "Cancelling..." : "Cancel"}
      </button>
      </>
    ) : null;
  const [search, setSearch] = useState("");
  const filteredTrips = trips.filter((trip) =>
    matchesSearch(
      search,
      trip.username,
      trip.trip_code,
      trip.ticket_no,
      trip.current_step_label,
      trip.current_stop,
    ),
  );
  const { page, setPage, totalPages, paginatedItems } = usePagination(
    filteredTrips,
    10,
  );

  return (
    <>
      <div className="mb-3 flex items-center justify-end gap-2">
        {onPhoneViewChange && (
          <ViewModeSwitch value={phoneView} onChange={onPhoneViewChange} className="md:hidden" />
        )}
        <SearchInput value={search} onChange={setSearch} placeholder="Search driver, trip, shipment..." />
      </div>
      {/* DESKTOP TABLE */}
      <div className="hidden md:block bg-surface border border-border rounded-xl overflow-hidden">
        <table className="w-full text-fg text-sm">
          <thead className={TABLE_HEAD}>
            <tr>
              <th className="px-4 py-3 text-left font-semibold">Driver</th>
              <th className="px-4 py-3 text-left font-semibold">Dispatched By</th>
              <th className="px-4 py-3 text-left font-semibold">Trip Code</th>
              <th className="px-4 py-3 text-left font-semibold">Ticket</th>
              <th className="px-4 py-3 text-left font-semibold">Truck Type</th>
              <th className="px-4 py-3 text-left font-semibold">Started</th>
              <th className="px-4 py-3 text-left font-semibold">Status</th>
              <th className="px-4 py-3 text-left font-semibold">Helpers</th>
              <th className="px-4 py-3 text-left font-semibold">Current Stop</th>
              <th className="px-4 py-3 text-right font-semibold">Actions</th>
            </tr>
          </thead>

          <tbody>
            {trips.length === 0 ? (
              <tr>
                <td colSpan="10" className="text-center py-6 text-fg-subtle">
                  No active trips
                </td>
              </tr>
            ) : (
              paginatedItems.map((trip) => (
                <tr
                  key={trip.id}
                  className={TABLE_ROW}
                >
                  <td className="px-4 py-4 capitalize">
                    {trip.username}
                    <div className="mt-1 flex flex-wrap gap-1">
                      <TripUnitTags trip={trip} />
                    </div>
                    {trip.started_outside_hub_range && (
                      <span
                        title="Started outside any hub's GPS range"
                        className="ml-2 rounded-full bg-warning/15 px-2 py-0.5 text-[10px] font-semibold normal-case text-warning"
                      >
                        ⚠ Outside Hub
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-4">{trip.dispatched_by_name || "-"}</td>
                  <td className="px-4 py-4 uppercase">{trip.trip_code || "-"}</td>
                  <td className="px-4 py-4 capitalize">{trip.ticket_no}</td>
                  <td className="px-4 py-4">{trip.truck_type || "-"}</td>
                  <td className="px-4 py-4">
                    {new Date(trip.start_time).toLocaleString()}
                  </td>
                  <td className="px-4 py-4">
                    <StepBadge
                      step={trip.current_step}
                      label={trip.current_step_label}
                    />
                    {trip.total_stops != null && (
                      <span className="ml-2 text-xs text-fg-subtle">
                        {trip.completed_stops ?? 0}/{trip.total_stops} stops
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-4">
                    <HelpersCell trip={trip} canEdit={canEditPage} onEdit={setHelpersTrip} editTitle={helperEditTitle} />
                  </td>
                  <td className="px-4 py-4">{trip.current_stop || "-"}</td>
                  <td className="px-4 py-4 text-right">
                    <div className="flex justify-end gap-2">
                      <button
                        onClick={() => setSelectedTripId(trip.id)}
                        className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-fg-muted transition hover:bg-surface-hover"
                      >
                        View
                      </button>
                      {renderCancel(trip)}
                    </div>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      {/* MOBILE LIST -- one short row per trip, tap for the details */}
      {phoneView === "list" && (
        <div className="md:hidden overflow-hidden rounded-xl border border-border bg-surface">
          {trips.length === 0 ? (
            <div className="py-6 text-center text-fg-subtle">No active trips</div>
          ) : (
            paginatedItems.map((trip, index) => (
              <button
                key={trip.id}
                type="button"
                onClick={() => setSelectedTripId(trip.id)}
                className={`flex w-full items-center gap-2 px-3 py-2.5 text-left ${index > 0 ? "border-t border-border" : ""}`}
              >
                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-semibold capitalize text-fg">
                    {trip.username}
                    {trip.started_outside_hub_range && (
                      <span className="ml-1 text-warning" title="Started outside any hub's GPS range">
                        ⚠
                      </span>
                    )}
                  </p>
                  <p className="truncate text-xs text-fg-subtle">
                    <span className="uppercase">{trip.trip_code || "-"}</span> · {trip.ticket_no || "-"}
                    {trip.current_stop ? ` · ${trip.current_stop}` : ""}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col items-end gap-0.5">
                  <StepBadge step={trip.current_step} label={trip.current_step_label} />
                  {trip.total_stops != null && (
                    <span className="text-[10px] text-fg-subtle">
                      {trip.completed_stops ?? 0}/{trip.total_stops} stops
                    </span>
                  )}
                </div>
                <ChevronRight size={16} className="shrink-0 text-fg-subtle" />
              </button>
            ))
          )}
        </div>
      )}

      {/* MOBILE CARDS */}
      <div className={`md:hidden flex flex-col gap-3 ${phoneView === "list" ? "hidden" : ""}`}>
        {trips.length === 0 ? (
          <div className="text-center text-fg-subtle py-6">No active trips</div>
        ) : (
          paginatedItems.map((trip) => (
            <div
              key={trip.id}
              className="bg-surface border border-border text-fg p-4 rounded-xl"
            >
              <div className="flex items-start justify-between gap-3">
                <p className="font-semibold capitalize">
                  {trip.username}
                  {trip.started_outside_hub_range && (
                    <span
                      title="Started outside any hub's GPS range"
                      className="ml-2 rounded-full bg-warning/15 px-2 py-0.5 text-[10px] font-semibold normal-case text-warning"
                    >
                      ⚠ Outside Hub
                    </span>
                  )}
                </p>
                <button
                  onClick={() => setSelectedTripId(trip.id)}
                  className="shrink-0 rounded-lg border border-border px-3 py-1 text-xs font-medium text-fg-muted transition hover:bg-surface-hover"
                >
                  View
                </button>
              </div>

              <div className="text-sm mt-2">
                <span className="text-fg-muted block">Trip Code</span>
                {trip.trip_code || "-"}
              </div>

              <div className="text-sm mt-2">
                <span className="text-fg-muted block capitalize">Ticket</span>
                {trip.ticket_no}
              </div>

              <div className="text-sm mt-2">
                <span className="text-fg-muted block">Truck Type</span>
                {trip.truck_type || "-"}
              </div>

              <div className="mt-2 text-sm">
                <span className="text-fg-muted block">Started</span>
                {new Date(trip.start_time).toLocaleString()}
              </div>

              <div className="mt-2 flex items-center gap-2 text-sm">
                <StepBadge
                  step={trip.current_step}
                  label={trip.current_step_label}
                />
                {trip.total_stops != null && (
                  <span className="text-xs text-fg-subtle">
                    {trip.completed_stops ?? 0}/{trip.total_stops} stops
                  </span>
                )}
              </div>

              <div className="mt-2 text-sm">
                <span className="text-fg-muted block">Current Stop</span>
                {trip.current_stop || "-"}
              </div>

              <div className="mt-2 text-sm">
                <span className="text-fg-muted block">Dispatched By</span>
                {trip.dispatched_by_name || "-"}
              </div>

              <div className="mt-2 text-sm">
                <span className="text-fg-muted block">Helpers</span>
                <HelpersCell trip={trip} canEdit={canEditPage} onEdit={setHelpersTrip} editTitle={helperEditTitle} />
              </div>

              <div className="mt-3 flex justify-end gap-2">
                {renderCancel(trip)}
              </div>
            </div>
          ))
        )}
      </div>

      <Pagination page={page} totalPages={totalPages} onChange={setPage} />

      {helpersTrip && (
        <EditHelpersModal
          trip={{ ...helpersTrip, driver_name: helpersTrip.username }}
          onClose={() => setHelpersTrip(null)}
          onSaved={onChanged}
          request={!isSuperAdmin}
        />
      )}

      {changingTrip && (
        <ChangeStoreModal
          trip={changingTrip}
          onClose={() => setChangingTrip(null)}
          onChanged={onChanged}
        />
      )}

      {selectedTripId && (
        <TripGpsLogsModal
          tripId={selectedTripId}
          onClose={() => setSelectedTripId(null)}
        />
      )}
    </>
  );
};

export default ActiveTripsMonitor;
