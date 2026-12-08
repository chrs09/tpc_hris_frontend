import { useCallback, useEffect, useState } from "react";
import toast from "react-hot-toast";
import {
  approveTripCorrection,
  getHelperChangesForMe,
  rejectTripCorrection,
} from "../../api/tripCorrections";
import ApprovalProgress from "../../components/approvals/ApprovalProgress";
import ApprovedBy from "../../components/approvals/ApprovedBy";
import { promptDialog } from "../../components/ui/dialog/dialogService";

// Approvals -> Trip Helper Change: a change to the helpers of a trip on
// the road (filed from the Trip Dashboard or Trip Corrections), waiting
// on me -- Org Chart heads with "Trip Helper Change" ticked, from the
// driver's unit up; superadmin sees every pending one. Approving the last
// step changes the helpers (backend app/api/admin/trip_corrections.py).
export default function TripHelperChangeApprovals() {
  const [items, setItems] = useState(null);
  const [busyId, setBusyId] = useState(null);

  const load = useCallback(() => {
    getHelperChangesForMe()
      .then(setItems)
      .catch((error) => {
        toast.error(error.response?.data?.detail || "Could not load helper changes.");
        setItems([]);
      });
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const decide = async (item, approve) => {
    const note = await promptDialog(
      approve
        ? `Approve the helper change on ${item.trip_code || "this trip"}? Remarks (optional):`
        : `Reason for rejecting the helper change on ${item.trip_code || "this trip"}:`,
    );
    if (note === null) return;
    if (!approve && !note.trim()) {
      toast.error("Enter why it's rejected.");
      return;
    }
    try {
      setBusyId(item.id);
      const res = approve
        ? await approveTripCorrection(item.id, note)
        : await rejectTripCorrection(item.id, note);
      toast.success(res.message);
      load();
    } catch (error) {
      toast.error(error.response?.data?.detail || "Something went wrong.");
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div>
        <h1 className="text-xl font-semibold text-fg">Trip Helper Changes</h1>
        <p className="mt-1 text-sm text-fg-subtle">
          Helpers to change on a trip that&apos;s on the road. Once the last head approves, the
          trip&apos;s helpers change; the history stays in Trip Corrections.
        </p>
      </div>
      {items === null ? (
        <p className="text-sm text-fg-subtle">Loading...</p>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-border p-10 text-center text-sm text-fg-subtle">
          No helper changes waiting for you.
        </div>
      ) : (
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          {items.map((item) => {
            const change = item.changes.find((c) => c.field === "helper_ids");
            return (
              <div key={item.id} className="space-y-2 rounded-2xl border border-border bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-2">
                  <div>
                    <p className="font-semibold uppercase text-fg">{item.trip_code || `Trip #${item.trip_id}`}</p>
                    <p className="text-xs text-fg-muted">
                      {item.driver_name || "-"}
                      {item.ticket_no ? ` · ${item.ticket_no}` : ""}
                    </p>
                  </div>
                  <span className="rounded-full bg-surface-active px-2 py-0.5 text-[11px] font-semibold text-fg-muted">
                    {item.requested_at}
                  </span>
                </div>
                {change && (
                  <div className="space-y-0.5 text-sm">
                    <p className="text-fg-muted">
                      Now: <span className="text-fg">{change.from}</span>
                    </p>
                    <p className="text-fg-muted">
                      Change to: <strong className="text-fg">{change.to}</strong>
                    </p>
                  </div>
                )}
                <p className="text-xs text-fg-muted">
                  {item.requested_by || "Someone"}: “{item.reason}”
                </p>
                <ApprovalProgress steps={item.approval_steps} />
                <ApprovedBy log={item.approval_log} />
                {item.can_decide && (
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => decide(item, false)}
                      className="flex-1 rounded-lg border border-danger/40 py-2 text-sm font-semibold text-danger hover:bg-danger/10 disabled:opacity-50"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() => decide(item, true)}
                      className="flex-1 rounded-lg bg-success py-2 text-sm font-semibold text-success-foreground disabled:opacity-50"
                    >
                      Approve
                    </button>
                  </div>
                )}
              </div>
            );
          })}
        </div>
      )}
    </div>
  );
}
