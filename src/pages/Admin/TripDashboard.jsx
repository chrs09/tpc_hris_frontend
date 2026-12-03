import React, { useCallback, useEffect, useState } from "react";
import {
  getAdminTripSummary,
  getAssignedTrips,
  getActiveTrips,
} from "../../api/adminTripManagement/trips";

import AssignedTripsMonitor from "../../components/adminTrips/AssignedTripsMonitor";
import ActiveTripsMonitor from "../../components/adminTrips/ActiveTripsMonitor";
import TripApprovalPipeline from "../../components/adminTrips/TripApprovalPipeline";
import TripsToFixCard from "../../components/adminTrips/TripsToFixCard";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";

// Trip Dashboard -- a live look at every trip currently in motion:
// dispatched but not yet checked out ("Assigned"), and checked out and
// in progress ("Active", with the real driver-triggered step shown per
// trip -- Checkout, Arrived, Unloading, Delivered, Checkin). Trips
// waiting on coordinator/office/finance approval are reviewed on their
// own pages (Trip Approvals, Trip Confirmation, Finance); the Trip
// Approval Status list below only shows where each one is.
const TripDashboard = () => {
  const [summary, setSummary] = useState({});
  const [assignedTrips, setAssignedTrips] = useState([]);
  const [activeTrips, setActiveTrips] = useState([]);
  const [loading, setLoading] = useState(true);
  // Bumped by the background refresh so the approval list reloads too.
  const [pipelineRefreshKey, setPipelineRefreshKey] = useState(0);
  // Truck type filter (null = all), from the summary's truck_types.
  const [truckTypeId, setTruckTypeId] = useState(null);
  // One list at a time (the counts are the tabs) -- remembered here.
  const [tab, setTabState] = useState(() => {
    try {
      return localStorage.getItem("trip-dashboard-tab") || "assigned";
    } catch {
      return "assigned";
    }
  });
  const setTab = (key) => {
    setTabState(key);
    try {
      localStorage.setItem("trip-dashboard-tab", key);
    } catch {
      // not remembered
    }
  };
  const [toFixCount, setToFixCount] = useState(0);
  const onToFixCount = useCallback((n) => setToFixCount(n), []);
  // Phones: Assigned / Active trips as cards or a compact list --
  // remembered on this device.
  const [phoneView, setPhoneViewState] = useState(() => {
    try {
      return localStorage.getItem("trip-dashboard-phone-view") || "cards";
    } catch {
      return "cards";
    }
  });
  const setPhoneView = (mode) => {
    setPhoneViewState(mode);
    try {
      localStorage.setItem("trip-dashboard-phone-view", mode);
    } catch {
      // private mode -- just not remembered
    }
  };

  const loadTrips = async () => {
    try {
      const [s, a, act] = await Promise.all([
        getAdminTripSummary(),
        getAssignedTrips(),
        getActiveTrips(),
      ]);

      setSummary(s.data);
      setAssignedTrips(a.data);
      setActiveTrips(act.data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    const init = async () => {
      await loadTrips();
      setLoading(false);
    };
    init();

    // Silent background refresh, same pattern as Trip Approvals -- keeps
    // live status current without a spinner/flicker, paused while the
    // tab isn't visible.
    let refreshing = false;
    const tick = async () => {
      if (refreshing || document.visibilityState !== "visible") return;
      refreshing = true;
      try {
        await loadTrips();
        setPipelineRefreshKey((k) => k + 1);
      } finally {
        refreshing = false;
      }
    };
    const interval = setInterval(tick, 15000);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  // Truck type filter (10wwv, 6W Dropside ...) for all three tables.
  const truckTypes = summary?.truck_types || [];
  const byTruckType = (list) =>
    truckTypeId ? (list || []).filter((t) => t.truck_type_id === truckTypeId) : list;

  if (loading)
    return (
      <div className="flex items-center justify-center min-h-screen text-fg-subtle text-sm">
        Loading trip data...
      </div>
    );

  return (
    <div className="space-y-5">
      <SectionTabs group="Trip Management" />

      {/* TABS: the counts pick which list shows (one at a time). */}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {[
          { key: "assigned", label: "Assigned", hint: "Dispatched, not started", value: summary.assigned_trips },
          { key: "active", label: "Active", hint: "On the road now", value: summary.active_trips },
          { key: "approval", label: "Approval status", hint: "Finished, in approval", value: null },
          {
            key: "fix",
            label: "To fix",
            hint: "Returned by Office",
            value: toFixCount,
            warn: toFixCount > 0,
          },
        ].map((t) => {
          const on = tab === t.key;
          return (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`rounded-xl border px-4 py-3 text-left transition ${
                on
                  ? "border-primary bg-primary/10 ring-1 ring-primary"
                  : t.warn
                    ? "border-warning/50 bg-warning/5 hover:bg-warning/10"
                    : "border-border bg-surface hover:bg-surface-hover"
              }`}
            >
              <p className={`text-2xl font-bold tabular-nums ${on ? "text-primary" : t.warn ? "text-warning" : "text-fg"}`}>
                {t.value ?? "→"}
              </p>
              <p className="text-sm font-semibold text-fg">{t.label}</p>
              <p className="text-xs text-fg-subtle">{t.hint}</p>
            </button>
          );
        })}
      </div>

      {/* Small stats + truck type filter on one line */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 text-sm">
        <span className="text-fg-muted">
          Completed today <b className="tabular-nums text-fg">{summary.completed_today ?? 0}</b>
        </span>
        <span className="text-fg-muted">
          2nd+ trips today <b className="tabular-nums text-fg">{summary.succeeding_trips_today ?? 0}</b>
        </span>
        {truckTypes.length > 0 && tab !== "fix" && (
          <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
            {[{ id: null, name: "All" }, ...truckTypes].map((t) => (
              <button
                key={t.id ?? "all"}
                type="button"
                onClick={() => setTruckTypeId(t.id)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                  truckTypeId === t.id
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-fg-muted hover:bg-surface-hover"
                }`}
              >
                {t.name}
                {t.id && (
                  <span className="ml-1 font-normal tabular-nums">
                    {assignedTrips.filter((x) => x.truck_type_id === t.id).length +
                      activeTrips.filter((x) => x.truck_type_id === t.id).length}
                  </span>
                )}
              </button>
            ))}
          </div>
        )}
      </div>

      {/* THE PICKED LIST */}
      <section className="space-y-3">
        {tab === "assigned" && (
          <>
            <p className="text-sm text-fg-subtle">Dispatched to a driver, but not yet checked out (started).</p>
            <AssignedTripsMonitor
              trips={byTruckType(assignedTrips)}
              onChanged={loadTrips}
              phoneView={phoneView}
              onPhoneViewChange={setPhoneView}
            />
          </>
        )}
        {tab === "active" && (
          <>
            <p className="text-sm text-fg-subtle">
              Checked out and in progress. Status is the step the driver last did on their phone.
            </p>
            <ActiveTripsMonitor
              trips={byTruckType(activeTrips)}
              onChanged={loadTrips}
              phoneView={phoneView}
              onPhoneViewChange={setPhoneView}
            />
          </>
        )}
        {tab === "approval" && (
          <>
            <p className="text-sm text-fg-subtle">
              Finished trips and where they are in approval: coordinator, Office, Finance, or approved. Pick
              Cancelled in the filter for cancelled trips.
            </p>
            <TripApprovalPipeline
              refreshKey={pipelineRefreshKey}
              truckTypeId={truckTypeId}
              phoneView={phoneView}
              onPhoneViewChange={setPhoneView}
            />
          </>
        )}
        {/* Always mounted (it loads the "To fix" count); shown on its tab. */}
        <div hidden={tab !== "fix"}>
          <TripsToFixCard onCount={onToFixCount} />
          {tab === "fix" && toFixCount === 0 && (
            <p className="rounded-xl border border-dashed border-border px-4 py-8 text-center text-sm text-fg-subtle">
              Nothing to fix right now.
            </p>
          )}
        </div>
      </section>
    </div>
  );
};

export default TripDashboard;
