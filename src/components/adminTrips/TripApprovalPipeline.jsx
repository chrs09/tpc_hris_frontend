import { useCallback, useEffect, useState } from "react";
import TripUnitTags from "./TripUnitTags";
import TripDetailsModal from "./TripDetailsModal";
import { getApprovalPipeline } from "../../api/adminTripManagement/trips";
import { getRouteRides } from "../../api/adminTripManagement/routeRides";
import { matchesSearch } from "../../utils/search";
import SearchSelect from "../SearchSelect";
import SearchInput from "../ui/searchInput/SearchInput";
import ViewModeSwitch from "../ui/viewModeSwitch/ViewModeSwitch";
import Pagination from "../ui/pagination/Pagination";
import { TABLE_HEAD, TABLE_ROW } from "../ui/table/tableStyles";
import SortFilterTh from "../ui/table/SortFilterTh";
import useTableControls from "../../hooks/useTableControls";
import { PIPELINE_COLUMNS } from "./tripTableColumns";
import { EditHelpersModal, HelpersCell } from "./TripHelpers";
import Pill from "../ui/statusPill/StatusPill";
import DateInput from "../ui/datePicker/DateInput";
import TripNowAt from "./TripNowAt";
import Highlight from "../ui/highlight/Highlight";

const PAGE_SIZES = [10, 20, 50, 100];

const STATUSES = [
  { value: "PENDING_MANUAL_APPROVAL", label: "Pending Superadmin (Manual Entry)", classes: "bg-primary/15 text-primary" },
  { value: "PENDING_APPROVAL", label: "Pending Approval", classes: "bg-warning/15 text-warning" },
  { value: "PENDING_OFFICE_REVIEW", label: "Pending Office Approval", classes: "bg-warning/15 text-warning" },
  { value: "PENDING_FINANCE_REVIEW", label: "Pending Finance Approval", classes: "bg-warning/15 text-warning" },
  { value: "COMPLETED", label: "Approved", classes: "bg-success/15 text-success" },
  // Not in "All statuses" -- pick it to see cancelled trips.
  { value: "CANCELLED", label: "Cancelled", classes: "bg-danger/15 text-danger" },
  // Route Ride Manual entries (no trip, so no approval chain) -- their own
  // filter; assigned route rides show on the trip they rode on.
  { value: "ROUTE_RIDE_MANUAL", label: "Route Ride (Manual)", classes: "bg-primary/15 text-primary" },
];

const MANUAL_ROUTE_RIDES = "ROUTE_RIDE_MANUAL";

const pad = (n) => String(n).padStart(2, "0");
const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
// Default period: the 1st of this month to today.
const firstOfMonth = () => {
  const d = new Date();
  return isoDate(new Date(d.getFullYear(), d.getMonth(), 1));
};
// A manual route ride's date inside the chosen period.
const inPeriod = (day, from, to) => {
  const d = String(day || "").slice(0, 10);
  return (!from || d >= from) && (!to || d <= to);
};

// Trip counter: 1st / 2nd / 3rd / 4th+ trip of the driver's day.
const COUNTER = [
  { key: "1", label: "1st trip" },
  { key: "2", label: "2nd trip" },
  { key: "3", label: "3rd trip" },
  { key: "4", label: "4th+ trip" },
];

// "Now at" for a pipeline row (manual route rides have no approval flow).
const NowAtCell = ({ trip }) =>
  trip.is_route_ride_manual ? (
    <span className="text-fg-subtle">-</span>
  ) : (
    <TripNowAt trip={{ trip_status: trip.status, trip_returned: trip.returned }} />
  );

// A manual route ride shaped like a pipeline row.
const manualRideRow = (ride) => ({
  id: `rr-${ride.id}`,
  trip_code: "Route Ride",
  is_route_ride_manual: true,
  driver_name: ride.rider_name,
  ticket_no: `${ride.quantity} ride${ride.quantity !== 1 ? "s" : ""}`,
  stores: [],
  trip_category: ride.trip_category,
  start_time: ride.ride_date,
  status: MANUAL_ROUTE_RIDES,
  status_label: "Route Ride (Manual)",
  status_since: ride.created_at ? ride.created_at.slice(0, 10) : null,
  notes: ride.notes,
});

// Opens the trip's details. Manual route rides have no trip behind them.
const ViewButton = ({ trip, onView }) =>
  trip.is_route_ride_manual ? null : (
    <button
      type="button"
      onClick={() => onView(trip)}
      className="rounded-lg border border-border px-3 py-1 text-xs font-medium text-fg hover:bg-surface-hover"
    >
      View
    </button>
  );

// "Route Rider: name" on a trip someone rode along on.
const RouteRiderTag = ({ trip, query = "" }) =>
  trip.route_rider_names?.length ? (
    <span className="mt-1 inline-flex whitespace-nowrap rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">
      Route Rider: <Highlight text={trip.route_rider_names.join(", ")} query={query} />
    </span>
  ) : null;

// Who cancelled it, when and why.
const CancelNote = ({ trip }) =>
  trip.cancel_reason ? (
    <div className="mt-1 max-w-xs text-[11px] text-danger">
      {trip.cancelled_by || "Someone"} cancelled it {trip.cancelled_while}
      {trip.cancelled_at ? ` (${trip.cancelled_at})` : ""}: “{trip.cancel_reason}”
    </div>
  ) : null;

const StatusBadge = ({ trip }) => {
  const meta = STATUSES.find((s) => s.value === trip.status);
  return <Pill colors={meta?.classes}>{trip.status_label || meta?.label || trip.status}</Pill>;
};

const SourceBadge = ({ manual, routeRide = false, source }) =>
  routeRide ? (
    <span className="inline-flex whitespace-nowrap rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary">
      Route Ride (Manual)
    </span>
  ) : manual ? (
    <span className="inline-flex whitespace-nowrap rounded-full bg-warning/15 px-2 py-0.5 text-[10px] font-semibold text-warning">
      Manual Entry
    </span>
  ) : source === "bypass" ? (
    <span
      title="One or more steps were done by the office for the driver (Trip Bypass)"
      className="inline-flex whitespace-nowrap rounded-full bg-danger/15 px-2 py-0.5 text-[10px] font-semibold text-danger"
    >
      Bypass
    </span>
  ) : (
    <span className="inline-flex whitespace-nowrap rounded-full bg-surface-active px-2 py-0.5 text-[10px] font-semibold text-fg-muted">
      Driver App
    </span>
  );

// Trip Dashboard list: every finished trip and where it is in the
// approval chain (coordinator -> office -> finance -> approved), with a
// status filter and search. Filtering and paging run on the server.
// truckTypeId: the dashboard's truck type filter (server-side; manual
// route rides have no unit, so they're hidden while it's set).
// tripGroup: the dashboard's CDC / CPDC filter (route rides hidden while set).
const TripApprovalPipeline = ({
  refreshKey = 0,
  phoneView = "cards",
  onPhoneViewChange,
  truckTypeId = null,
  tripGroup = "",
}) => {
  const [status, setStatus] = useState("");
  const [viewingTrip, setViewingTrip] = useState(null);
  const [search, setSearch] = useState("");
  const [debouncedSearch, setDebouncedSearch] = useState("");
  // Trip date period (PH), both inclusive.
  const [dateFrom, setDateFrom] = useState(firstOfMonth);
  const [dateTo, setDateTo] = useState(() => isoDate(new Date()));
  const [page, setPage] = useState(1);
  const [pageSize, setPageSize] = useState(10);
  const [data, setData] = useState({ items: [], total: 0, counts: {} });
  // All statuses: manual route rides matching the search, shown on top of
  // page 1 (they have no approval chain, so they aren't server-paged).
  const [manualRides, setManualRides] = useState([]);
  const [loading, setLoading] = useState(true);
  // Trip approvers: add a forgotten helper on a finished trip.
  const [canEditHelpers, setCanEditHelpers] = useState(false);
  const [editingHelpers, setEditingHelpers] = useState(null);

  // Search a moment after typing stops, starting again from page 1.
  useEffect(() => {
    const t = setTimeout(() => {
      setDebouncedSearch(search);
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const load = useCallback(async () => {
    try {
      if (status === MANUAL_ROUTE_RIDES) {
        setManualRides([]);
        // Manual route rides: listed and paged here (no approval chain).
        const rides = (await getRouteRides()).filter(
          (ride) =>
            ride.source === "manual" &&
            inPeriod(ride.ride_date, dateFrom, dateTo) &&
            matchesSearch(debouncedSearch, ride.rider_name, ride.trip_category, ride.notes),
        );
        setData((prev) => ({
          items: rides.slice((page - 1) * pageSize, page * pageSize).map(manualRideRow),
          total: rides.length,
          counts: prev.counts,
        }));
        return;
      }
      const [res, rides] = await Promise.all([
        getApprovalPipeline({
          status,
          search: debouncedSearch,
          truckTypeId,
          tripGroup,
          dateFrom,
          dateTo,
          limit: pageSize,
          offset: (page - 1) * pageSize,
        }),
        status || truckTypeId || tripGroup ? Promise.resolve([]) : getRouteRides().catch(() => []),
      ]);
      setData(res.data);
      setCanEditHelpers(Boolean(res.data?.can_edit_helpers));
      setManualRides(
        rides
          .filter(
            (ride) =>
              ride.source === "manual" &&
              inPeriod(ride.ride_date, dateFrom, dateTo) &&
              matchesSearch(debouncedSearch, ride.rider_name, ride.trip_category, ride.notes),
          )
          .map(manualRideRow),
      );
    } catch (err) {
      console.error(err);
    } finally {
      setLoading(false);
    }
  }, [status, debouncedSearch, page, pageSize, truckTypeId, tripGroup, dateFrom, dateTo]);

  // A new truck type / CDC-CPDC filter starts again from page 1.
  const filterKey = `${truckTypeId ?? ""}|${tripGroup}`;
  const [lastFilterKey, setLastFilterKey] = useState(filterKey);
  if (lastFilterKey !== filterKey) {
    setLastFilterKey(filterKey);
    setPage(1);
  }

  // refreshKey: the dashboard's background refresh.
  useEffect(() => {
    load();
  }, [load, refreshKey]);

  const counts = data.counts || {};
  const tripCounts = data.trip_counts || {};
  const statusOptions = [
    { value: "", label: "All statuses" },
    ...STATUSES.filter(
      // The manual-entry stage only shows up when something is in it.
      (s) => s.value !== "PENDING_MANUAL_APPROVAL" || counts[s.value],
    ).map((s) => ({ value: s.value, label: s.label })),
  ];
  const totalPages = Math.max(1, Math.ceil(data.total / pageSize));
  const pageRows =
    !status && page === 1 ? [...manualRides, ...data.items] : data.items;
  // Header sort + Excel-style column filters -- on the trips of this page
  // (the list is paged by the server; raise "per page" to cover more).
  const tc = useTableControls(pageRows, PIPELINE_COLUMNS);
  const rows = tc.rows;

  return (
    <div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <div className="w-full sm:w-72">
          <SearchSelect
            value={statusOptions.find((o) => o.value === status) || statusOptions[0]}
            options={statusOptions}
            onChange={(option) => {
              setStatus(option?.value || "");
              setPage(1);
            }}
            placeholder="Filter by status"
          />
        </div>
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search trip, shipment, driver, helper, store..."
        />
        <div className="flex items-center gap-1.5">
          <div className="w-36">
            <DateInput
              value={dateFrom}
              max={dateTo || undefined}
              onChange={(value) => {
                setDateFrom(value);
                setPage(1);
              }}
              aria-label="Trip date from"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
          <span className="text-xs text-fg-subtle">to</span>
          <div className="w-36">
            <DateInput
              value={dateTo}
              min={dateFrom || undefined}
              onChange={(value) => {
                setDateTo(value);
                setPage(1);
              }}
              aria-label="Trip date to"
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary/30"
            />
          </div>
        </div>
        <label className="flex items-center gap-2 text-xs text-fg-muted">
          Show
          <select
            value={pageSize}
            onChange={(e) => {
              setPageSize(Number(e.target.value));
              setPage(1);
            }}
            className="rounded-lg border border-border bg-background px-2 py-1.5 text-sm text-fg"
            aria-label="Trips per page"
          >
            {PAGE_SIZES.map((n) => (
              <option key={n} value={n}>
                {n}
              </option>
            ))}
          </select>
          per page
        </label>
        {onPhoneViewChange && (
          <ViewModeSwitch value={phoneView} onChange={onPhoneViewChange} className="ml-auto md:hidden" />
        )}
      </div>

      {/* TRIP COUNTER: 1st / 2nd / 3rd / 4th+ trip of the day */}
      {!loading && status !== MANUAL_ROUTE_RIDES && (
        <div className="mb-4 flex flex-wrap items-stretch gap-2">
          {COUNTER.map((c) => (
            <div
              key={c.key}
              className="min-w-[96px] rounded-xl border border-border bg-surface px-3 py-2"
              title={`Matching trips that were the driver's ${c.label} of the day`}
            >
              <p className="text-[11px] font-semibold uppercase tracking-wider text-fg-subtle">{c.label}</p>
              <p className="text-lg font-bold tabular-nums text-fg">{tripCounts[c.key] || 0}</p>
            </div>
          ))}
          <p className="self-center text-xs text-fg-subtle">
            Which trip of the day it was for each driver{status ? ", in the chosen status" : ""}.
          </p>
        </div>
      )}

      {loading ? (
        <p className="py-8 text-center text-sm text-fg-subtle">Loading...</p>
      ) : pageRows.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-fg-subtle">
          {debouncedSearch || status ? "No trips match your filters." : "No trips in approval yet."}
        </div>
      ) : (
        <>
          {(tc.filtered || tc.sort) && (
            <div className="mb-2 flex flex-wrap items-center gap-3 text-xs text-fg-subtle">
              <span>
                Sort and column filters apply to the {pageRows.length} trips on this page. Showing {rows.length}.
              </span>
              {tc.filtered && (
                <button type="button" onClick={tc.clear} className="font-medium text-primary hover:underline">
                  Clear column filters
                </button>
              )}
            </div>
          )}
          {/* DESKTOP */}
          <div className="hidden overflow-x-auto rounded-xl border border-border bg-surface md:block">
            <table className="w-full text-sm text-fg">
              <thead className={TABLE_HEAD}>
                <tr>
                  <SortFilterTh tc={tc} col="trip_code">Trip Code</SortFilterTh>
                  <SortFilterTh tc={tc} col="driver">Driver</SortFilterTh>
                  <SortFilterTh tc={tc} col="ticket">Shipment No.</SortFilterTh>
                  <SortFilterTh tc={tc} col="truck_type">Truck Type</SortFilterTh>
                  <SortFilterTh tc={tc} col="stores">Stores</SortFilterTh>
                  <SortFilterTh tc={tc} col="helpers">Helpers</SortFilterTh>
                  <SortFilterTh tc={tc} col="trip_date">Trip Date</SortFilterTh>
                  <SortFilterTh tc={tc} col="status">Status</SortFilterTh>
                  <SortFilterTh tc={tc} col="now_at">Now at</SortFilterTh>
                  <th className="px-4 py-3 text-right font-semibold">Actions</th>
                </tr>
              </thead>
              <tbody>
                {rows.length === 0 && (
                  <tr>
                    <td colSpan={10} className="px-4 py-6 text-center text-fg-subtle">
                      No trips on this page match the column filters.
                    </td>
                  </tr>
                )}
                {rows.map((trip) => (
                  <tr key={trip.id} className={TABLE_ROW}>
                    <td className="px-4 py-3">
                      <div className="font-medium uppercase">
                        <Highlight text={trip.trip_code || `#${trip.id}`} query={debouncedSearch} />
                      </div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        <SourceBadge manual={trip.is_manual_entry} routeRide={trip.is_route_ride_manual} source={trip.source} />
                        {trip.is_corrected && (
                          <span
                            title="Changed by an approved correction -- see Correction History"
                            className="inline-flex whitespace-nowrap rounded-full bg-primary/15 px-2 py-0.5 text-[10px] font-semibold text-primary"
                          >
                            Corrected
                          </span>
                        )}
                        <TripUnitTags trip={trip} />
                      </div>
                    </td>
                    <td className="px-4 py-3">
                      <div>
                        <Highlight text={trip.driver_name || "-"} query={debouncedSearch} />
                      </div>
                      {trip.username && trip.driver_name !== trip.username && (
                        <div className="text-xs text-fg-subtle">
                          <Highlight text={trip.username} query={debouncedSearch} />
                        </div>
                      )}
                      <RouteRiderTag trip={trip} query={debouncedSearch} />
                      {trip.is_route_ride_manual && trip.trip_category && (
                        <div className="text-xs text-fg-subtle">{trip.trip_category}</div>
                      )}
                    </td>
                    <td className="px-4 py-3 uppercase">
                      <Highlight text={trip.ticket_no || "-"} query={debouncedSearch} />
                    </td>
                    <td className="px-4 py-3">{trip.truck_type || "-"}</td>
                    <td className="px-4 py-3">
                      {trip.stores?.length ? (
                        <ol className="space-y-0.5">
                          {trip.stores.map((name, index) => (
                            <li key={`${name}-${index}`}>
                              <span className="text-xs text-fg-subtle">{index + 1}.</span>{" "}
                              <Highlight text={name} query={debouncedSearch} />
                            </li>
                          ))}
                        </ol>
                      ) : (
                        "-"
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <HelpersCell
                        trip={trip}
                        canEdit={canEditHelpers && !trip.is_route_ride_manual && trip.status !== "CANCELLED"}
                        onEdit={setEditingHelpers}
                        query={debouncedSearch}
                      />
                    </td>
                    <td className="px-4 py-3 text-fg-muted">
                      <div>{trip.start_time || "-"}</div>
                      {trip.end_time && (
                        <div className="text-xs text-fg-subtle">to {trip.end_time}</div>
                      )}
                    </td>
                    <td className="px-4 py-3">
                      <StatusBadge trip={trip} />
                      {trip.returned && (
                        <div className="mt-1 text-[11px] font-semibold text-danger">
                          Sent back by Office
                        </div>
                      )}
                      {trip.status_since && (
                        <div className="mt-1 text-[11px] text-fg-subtle">since {trip.status_since}</div>
                      )}
                      <CancelNote trip={trip} />
                    </td>
                    <td className="px-4 py-3">
                      <NowAtCell trip={trip} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <ViewButton trip={trip} onView={setViewingTrip} />
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>

          {/* MOBILE LIST -- one short row per trip */}
          {phoneView === "list" && (
            <div className="overflow-hidden rounded-xl border border-border bg-surface md:hidden">
              {rows.map((trip, index) => (
                <div
                  key={trip.id}
                  className={`flex items-center gap-2 px-3 py-2.5 ${index > 0 ? "border-t border-border" : ""}`}
                >
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-semibold text-fg">
                      <span className="uppercase">{trip.trip_code || `#${trip.id}`}</span>
                      <span className="font-normal text-fg-muted"> · {trip.driver_name || trip.username}</span>
                    </p>
                    <p className="truncate text-xs text-fg-subtle">
                      {trip.ticket_no || "-"}
                      {trip.truck_type ? ` · ${trip.truck_type}` : ""}
                      {trip.stores?.length ? ` · ${trip.stores.join(" → ")}` : ""}
                    </p>
                    {trip.route_rider_names?.length > 0 && (
                      <p className="truncate text-[11px] font-semibold text-primary">
                        Route Rider: {trip.route_rider_names.join(", ")}
                      </p>
                    )}
                    {(trip.returned || trip.is_manual_entry || trip.cancel_reason) && (
                      <p className="truncate text-[11px]">
                        {trip.returned && <span className="font-semibold text-danger">Sent back by Office </span>}
                        {trip.is_manual_entry && <span className="font-semibold text-warning">Manual Entry </span>}
                        {trip.cancel_reason && <span className="text-danger">“{trip.cancel_reason}”</span>}
                      </p>
                    )}
                  </div>
                  <div className="flex shrink-0 flex-col items-end gap-0.5">
                    <StatusBadge trip={trip} />
                    {trip.status_since && (
                      <span className="text-[10px] text-fg-subtle">since {trip.status_since}</span>
                    )}
                    <ViewButton trip={trip} onView={setViewingTrip} />
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* MOBILE CARDS */}
          <div className={`flex flex-col gap-3 md:hidden ${phoneView === "list" ? "hidden" : ""}`}>
            {rows.map((trip) => (
              <div key={trip.id} className="rounded-xl border border-border bg-surface p-4 text-sm text-fg">
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold uppercase">
                      <Highlight text={trip.trip_code || `#${trip.id}`} query={debouncedSearch} />
                    </p>
                    <p className="text-xs text-fg-subtle">
                      <Highlight text={trip.driver_name || trip.username} query={debouncedSearch} />
                    </p>
                  </div>
                  <StatusBadge trip={trip} />
                </div>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  <SourceBadge manual={trip.is_manual_entry} routeRide={trip.is_route_ride_manual} source={trip.source} />
                  <RouteRiderTag trip={trip} query={debouncedSearch} />
                  <TripUnitTags trip={trip} />
                  {trip.returned && (
                    <span className="rounded-full bg-danger/15 px-2 py-0.5 text-[10px] font-semibold text-danger">
                      Sent back by Office
                    </span>
                  )}
                </div>
                <p className="mt-2 text-xs text-fg-muted">
                  Shipment: <Highlight text={trip.ticket_no || "-"} query={debouncedSearch} />
                  {trip.truck_type ? ` · ${trip.truck_type}` : ""}
                </p>
                <p className="mt-1 text-xs text-fg-muted">
                  <Highlight text={trip.stores?.length ? trip.stores.join(" → ") : "-"} query={debouncedSearch} />
                </p>
                {trip.helpers?.length > 0 && (
                  <p className="mt-1 text-xs text-fg-muted">
                    Helpers: <Highlight text={trip.helpers.map((h) => h.name).join(", ")} query={debouncedSearch} />
                  </p>
                )}
                <p className="mt-1 text-xs text-fg-subtle">
                  {trip.start_time}
                  {trip.status_since && ` · status since ${trip.status_since}`}
                </p>
                <CancelNote trip={trip} />
                {!trip.is_route_ride_manual && (
                  <div className="mt-2 flex items-center gap-2 text-xs text-fg-muted">
                    Now at <NowAtCell trip={trip} />
                  </div>
                )}
                {!trip.is_route_ride_manual && (
                  <div className="mt-3 flex justify-end gap-2">
                    {canEditHelpers && trip.status !== "CANCELLED" && (
                      <button
                        type="button"
                        onClick={() => setEditingHelpers(trip)}
                        className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-fg hover:bg-surface-hover"
                      >
                        {trip.helpers?.length ? "Edit helpers" : "Add helper"}
                      </button>
                    )}
                    <ViewButton trip={trip} onView={setViewingTrip} />
                  </div>
                )}
              </div>
            ))}
          </div>

          <p className="mt-3 text-xs text-fg-subtle">
            {data.total > 0
              ? `Showing ${(page - 1) * pageSize + 1}–${Math.min(page * pageSize, data.total)} of ${data.total} ${
                  status === MANUAL_ROUTE_RIDES ? "route ride entries" : "trips"
                }`
              : "No trips"}
            {!status && manualRides.length > 0 &&
              ` · ${manualRides.length} manual route ride${manualRides.length !== 1 ? "s" : ""} (on page 1)`}
          </p>
          <Pagination page={page} totalPages={totalPages} onChange={setPage} />
        </>
      )}

      {editingHelpers && (
        <EditHelpersModal
          trip={editingHelpers}
          finished
          onClose={() => setEditingHelpers(null)}
          onSaved={load}
        />
      )}

      {viewingTrip && (
        <TripDetailsModal trip={viewingTrip} onClose={() => setViewingTrip(null)} onUpdated={load} />
      )}
    </div>
  );
};

export default TripApprovalPipeline;
