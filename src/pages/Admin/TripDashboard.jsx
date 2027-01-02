import React, { useCallback, useEffect, useRef, useState } from "react";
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
  // CDC / CPDC filter ("" = all) -- only offered to people who see both
  // (Org Chart -> Trip Management -> Dashboard). Remembered on this device.
  const [tripGroup, setTripGroupState] = useState(() => {
    try {
      return localStorage.getItem("trip-dashboard-group") || "";
    } catch {
      return "";
    }
  });
  const tripGroupRef = useRef(tripGroup);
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
    const group = tripGroupRef.current;
    try {
      const [s, a, act] = await Promise.all([
        getAdminTripSummary("dashboard", group),
        getAssignedTrips(group),
        getActiveTrips(group),
      ]);
      if (group !== tripGroupRef.current) return; // filter changed meanwhile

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

  const setTripGroup = (group) => {
    tripGroupRef.current = group;
    setTripGroupState(group);
    try {
      localStorage.setItem("trip-dashboard-group", group);
    } catch {
      // not remembered
    }
    loadTrips();
  };
  const tripGroups = summary?.trip_groups || [];
  // A remembered group this person can't filter by anymore counts as all.
  const activeGroup = tripGroups.length > 1 && tripGroups.includes(tripGroup) ? tripGroup : "";

  // Assigned trips on time / overdue (not checked out 24h after dispatch).
  const assignedCount = summary.assigned_trips || 0;
  const overduePct = assignedCount
    ? Math.round(((summary.assigned_overdue || 0) / assignedCount) * 100)
    : 0;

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

      {/* SUMMARY: four cards, counts only (the tabs below open the lists) */}
      <div className="grid grid-cols-2 gap-4 sm:gap-6 lg:grid-cols-4">
        {[
          {
            label: "Assigned Trips",
            value: summary.assigned_trips,
            extra: assignedCount > 0 && (
              <p
                className="mt-2 text-xs tabular-nums sm:text-sm"
                title={`Overdue: not checked out ${summary.overdue_hours ?? 24} hours after dispatch`}
              >
                <span className="font-semibold text-success">{100 - overduePct}% on time</span>
                <span className="text-fg-subtle"> · </span>
                <span className={`font-semibold ${overduePct > 0 ? "text-danger" : "text-fg-muted"}`}>
                  {overduePct}% overdue
                </span>
              </p>
            ),
          },
          { label: "Active Trips Today", value: summary.active_today },
          { label: "Completed Today", value: summary.completed_today },
          { label: "2nd+ Trips Today", value: summary.succeeding_trips_today },
        ].map((c) => (
          <div
            key={c.label}
            className="rounded-xl border border-border bg-surface px-4 py-4 shadow-sm sm:px-5 sm:py-5 md:px-6 md:py-6"
          >
            <p className="text-xl font-bold text-fg sm:text-2xl md:text-3xl">{c.value ?? 0}</p>
            <p className="mt-1 text-xs text-fg-muted sm:text-sm">{c.label}</p>
            {c.extra}
          </div>
        ))}
      </div>

      {/* TABS (one list at a time) + truck type filter */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex flex-wrap gap-1 rounded-xl border border-border bg-surface p-1">
          {[
            { key: "assigned", label: "Assigned", count: summary.assigned_trips },
            { key: "active", label: "Active", count: summary.active_trips },
            { key: "approval", label: "Approval status" },
            { key: "fix", label: "To fix", count: toFixCount, warn: toFixCount > 0 },
          ].map((t) => (
            <button
              key={t.key}
              type="button"
              onClick={() => setTab(t.key)}
              className={`rounded-lg px-3 py-1.5 text-sm font-semibold ${
                tab === t.key ? "bg-primary text-primary-foreground" : "text-fg-muted hover:bg-surface-hover"
              }`}
            >
              {t.label}
              {t.count != null && (
                <span
                  className={`ml-1.5 rounded-full px-1.5 text-xs tabular-nums ${
                    tab === t.key
                      ? "bg-white/20"
                      : t.warn
                        ? "bg-warning/20 text-warning"
                        : "bg-surface-hover"
                  }`}
                >
                  {t.count ?? 0}
                </span>
              )}
            </button>
          ))}
        </div>
        {tripGroups.length > 1 && tab !== "fix" && (
          <div className="flex flex-wrap items-center gap-1.5 sm:ml-auto">
            <span className="text-xs font-medium text-fg-muted">Location</span>
            {[{ key: "", name: "All" }, ...tripGroups.map((g) => ({ key: g, name: g === "WINGVAN" ? "Wing van" : g }))].map((g) => (
              <button
                key={g.key || "all"}
                type="button"
                onClick={() => setTripGroup(g.key)}
                className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                  activeGroup === g.key
                    ? "border-primary bg-primary/10 text-primary"
                    : "border-border text-fg-muted hover:bg-surface-hover"
                }`}
              >
                {g.name}
              </button>
            ))}
          </div>
        )}
        {truckTypes.length > 0 && tab !== "fix" && (
          <div
            className={`flex flex-wrap items-center gap-1.5 ${tripGroups.length > 1 ? "" : "sm:ml-auto"}`}
          >
            <span className="text-xs font-medium text-fg-muted">Truck type</span>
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
              tripGroup={activeGroup}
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
