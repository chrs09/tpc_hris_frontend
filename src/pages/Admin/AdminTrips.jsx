import React, { useEffect, useState } from "react";
import {
  getAdminTripSummary,
  getPendingTrips,
  getCompletedTrips,
} from "../../api/adminTripManagement/trips";

import SummaryCard from "../../components/adminTrips/SummaryCards";
import PendingTripsCard from "../../components/adminTrips/PendingTripsCard";
import ArchivedTripsList from "../../components/adminTrips/ArchivedTripsList";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";

// Trip Approvals -- the coordinator's pending/completed approval queue.
// Assigned/Active trip
// monitoring lives on the Trip Dashboard page instead (see
// TripDashboard.jsx).
const AdminTrips = () => {
  const [summary, setSummary] = useState({});
  const [pendingTrips, setPendingTrips] = useState([]);
  const [loading, setLoading] = useState(true);

  const [completedTrips, setCompletedTrips] = useState([]);
  const [activeTab, setActiveTab] = useState("pending");
  // Show archived trips (with Restore) instead of the queue.
  const [showArchived, setShowArchived] = useState(false);

  const [successMessage, setSuccessMessage] = useState("");

  // All dates -- the payroll group / period filter was removed so nothing
  // waiting is hidden; use the search and the Pending filters instead.
  const loadTrips = async () => {
    try {
      const [s, p, c] = await Promise.all([
        getAdminTripSummary(),
        getPendingTrips(),
        getCompletedTrips(),
      ]);

      setSummary(s.data);
      setPendingTrips(p.data);
      setCompletedTrips(c.data);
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

    // Silent background refresh -- loadTrips() doesn't touch `loading`
    // itself, so re-running it on a timer just swaps the underlying
    // arrays in place (React only re-renders what actually changed) with
    // no spinner/flicker, keeping "Outside Hub" badges and trip statuses
    // current without the admin needing to reload the page. Paused while
    // the tab isn't visible, and skipped if a previous tick is still
    // in flight, so a slow network can't stack up overlapping requests.
    let refreshing = false;
    const tick = async () => {
      if (refreshing || document.visibilityState !== "visible") return;
      refreshing = true;
      try {
        await loadTrips();
      } finally {
        refreshing = false;
      }
    };
    const interval = setInterval(tick, 20000);

    const handleVisibility = () => {
      if (document.visibilityState === "visible") tick();
    };
    document.addEventListener("visibilitychange", handleVisibility);

    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, []);

  const handleTripApproved = async () => {
    await loadTrips();
    // NOTE: approval now hands the trip to finance for review instead of
    // marking it complete, so the copy reflects that instead of "approved".
    setSuccessMessage("Trip approved and sent for finance review ✔");

    setTimeout(() => {
      setSuccessMessage("");
    }, 3000);
  };

  const handleTripArchived = async () => {
    await loadTrips();
    setSuccessMessage("Trip archived ✔");

    setTimeout(() => {
      setSuccessMessage("");
    }, 3000);
  };

  if (loading)
    return (
      <div className="flex items-center justify-center min-h-screen text-fg-subtle text-sm">
        Loading trip data...
      </div>
    );

  return (
    <div className="space-y-5">
      <SectionTabs group="Trip Management" />

      {/* SUCCESS MESSAGE */}
      {successMessage && (
        <div className="bg-success/15 border border-success text-success px-4 py-3 rounded-xl shadow-sm">
          {successMessage}
        </div>
      )}

      {/* SUMMARY */}
      <div className="grid grid-cols-2 gap-4 sm:gap-6">
        <SummaryCard label="Pending Trips" value={summary.pending_trips} />
        <SummaryCard label="Completed Today" value={summary.completed_today} />
      </div>

      {/* PENDING */}
      <div>
        <h2 className="text-lg sm:text-xl font-semibold text-fg mb-4">
          Pending Trip Approvals
        </h2>

        <div className="flex flex-wrap items-center gap-2 mb-4">
          {!showArchived && (
            <>
              <button
                onClick={() => setActiveTab("pending")}
                className={`px-4 py-2 rounded-lg ${
                  activeTab === "pending"
                    ? "bg-primary text-primary-foreground"
                    : "bg-surface-active text-fg-muted"
                }`}
              >
                Pending ({pendingTrips.length})
              </button>

              <button
                onClick={() => setActiveTab("completed")}
                className={`px-4 py-2 rounded-lg ${
                  activeTab === "completed"
                    ? "bg-primary text-primary-foreground"
                    : "bg-surface-active text-fg-muted"
                }`}
              >
                Completed ({completedTrips.length})
              </button>
            </>
          )}
          <label className="ml-auto flex cursor-pointer items-center gap-2 text-sm font-medium text-fg-muted">
            <span>Show archived</span>
            <button
              type="button"
              role="switch"
              aria-checked={showArchived}
              aria-label="Show archived trips"
              onClick={() => setShowArchived((v) => !v)}
              className={`relative h-6 w-11 rounded-full transition ${showArchived ? "bg-primary" : "bg-surface-active"}`}
            >
              <span
                className={`absolute top-0.5 h-5 w-5 rounded-full bg-white shadow transition-all ${
                  showArchived ? "left-[22px]" : "left-0.5"
                }`}
              />
            </button>
          </label>
        </div>

        {showArchived ? (
          <ArchivedTripsList onRestored={loadTrips} />
        ) : (
          <PendingTripsCard
            trips={activeTab === "pending" ? pendingTrips : completedTrips}
            refreshTrips={handleTripApproved}
            onArchived={handleTripArchived}
            mode={activeTab}
          />
        )}
      </div>
    </div>
  );
};

export default AdminTrips;
