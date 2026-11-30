import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import { RotateCcw } from "lucide-react";
import {
  getArchivedTrips,
  unarchiveTrip,
} from "../../api/adminTripManagement/trips";
import { confirmDialog } from "../ui/dialog/dialogService";
import SearchInput from "../ui/searchInput/SearchInput";
import { matchesSearch } from "../../utils/search";
import { TABLE_HEAD, TABLE_ROW } from "../ui/table/tableStyles";
import Pill from "../ui/statusPill/StatusPill";

// Trip Approvals -> Show archived: every archived trip, and Restore to put
// one back in the lists (in the status it had).

const STATUS_LABEL = {
  PENDING_APPROVAL: "Pending Approval",
  PENDING_MANUAL_APPROVAL: "Awaiting Superadmin",
  PENDING_OFFICE_REVIEW: "Pending Office",
  PENDING_FINANCE_REVIEW: "Pending Finance",
  COMPLETED: "Completed",
  CANCELLED: "Cancelled",
};

export default function ArchivedTripsList({ onRestored }) {
  const [trips, setTrips] = useState(null);
  const [search, setSearch] = useState("");
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(() => {
    getArchivedTrips()
      .then((res) => setTrips(res.data || []))
      .catch((error) => {
        toast.error(
          error.response?.data?.detail || "Couldn't load archived trips.",
        );
        setTrips([]);
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const restore = async (trip) => {
    if (
      !(await confirmDialog(
        `Restore ${trip.trip_code || `Trip #${trip.id}`}? It shows in Trip Approvals again.`,
      ))
    )
      return;
    try {
      setBusyId(trip.id);
      await unarchiveTrip(trip.id);
      toast.success("Trip restored.");
      load();
      onRestored?.();
    } catch (error) {
      toast.error(error.response?.data?.detail || "Couldn't restore the trip.");
    } finally {
      setBusyId(null);
    }
  };

  const shown = (trips || []).filter((t) =>
    matchesSearch(
      search,
      t.trip_code,
      t.ticket_no,
      t.driver_name,
      ...(t.stores || []),
    ),
  );

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-fg-muted">
          {trips
            ? `${shown.length} archived trip${shown.length === 1 ? "" : "s"}`
            : "Loading..."}
        </p>
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search trip, driver, shipment, store..."
        />
      </div>

      {trips && shown.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border p-8 text-center text-sm text-fg-subtle">
          No archived trips.
        </p>
      ) : (
        <div className="overflow-x-auto rounded-xl border border-border bg-surface">
          <table className="w-full min-w-[760px] text-sm text-fg">
            <thead className={TABLE_HEAD}>
              <tr>
                <th className="px-4 py-3 text-left font-semibold">Trip</th>
                <th className="px-4 py-3 text-left font-semibold">Driver</th>
                <th className="px-4 py-3 text-left font-semibold">Stores</th>
                <th className="px-4 py-3 text-left font-semibold">Trip date</th>
                <th className="px-4 py-3 text-left font-semibold">Status</th>
                <th className="px-4 py-3 text-left font-semibold">Archived</th>
                <th className="px-4 py-3 text-right font-semibold">Action</th>
              </tr>
            </thead>
            <tbody>
              {shown.map((t) => (
                <tr key={t.id} className={TABLE_ROW}>
                  <td className="px-4 py-3">
                    <span className="font-semibold">
                      {t.trip_code || `#${t.id}`}
                    </span>
                    <span className="block text-xs text-fg-subtle">
                      {t.ticket_no || "-"}
                    </span>
                  </td>
                  <td className="px-4 py-3">
                    {t.driver_name || "-"}
                    {t.helpers?.length > 0 && (
                      <span className="block text-xs text-fg-subtle">
                        Helper: {t.helpers.map((h) => h.name).join(", ")}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-xs text-fg-muted">
                    {t.stores?.join(" → ") || "-"}
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-fg-muted">
                    {t.start_time || "-"}
                  </td>
                  <td className="px-4 py-3">
                    <Pill tone="neutral">
                      {STATUS_LABEL[t.status] || t.status}
                    </Pill>
                  </td>
                  <td className="whitespace-nowrap px-4 py-3 text-xs text-fg-muted">
                    {t.archived_at || "-"}
                    {t.archived_by && (
                      <span className="block text-fg-subtle">
                        by {t.archived_by}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      disabled={busyId === t.id}
                      onClick={() => restore(t)}
                      className="inline-flex items-center gap-1.5 rounded-lg border border-primary px-3 py-1.5 text-xs font-semibold text-primary hover:bg-primary/10 disabled:opacity-50"
                    >
                      <RotateCcw size={13} />{" "}
                      {busyId === t.id ? "Restoring..." : "Restore"}
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
