import { useEffect, useState } from "react";
import { getDriverAvailability } from "../../api/adminTripManagement/driverMonitoring";
import TripDetailsModal from "../adminTrips/TripDetailsModal";

// Driver Availability: same layout as Truck Availability. Statuses (first
// match wins): Leave, Hold, Active, Assigned, Absent, Available -- see
// app/services/driver_availability.py. Refreshes every 30s.
const GROUP_STYLES = {
  available: "border-success/40 bg-success/10 text-success",
  assigned: "border-primary/40 bg-primary/10 text-primary",
  active: "border-primary/40 bg-primary/15 text-primary",
  hold: "border-danger/40 bg-danger/10 text-danger",
  absent: "border-warning/40 bg-warning/10 text-warning",
  leave: "border-border bg-surface-hover text-fg-muted",
};
const WHO_UPDATES = {
  available: "System",
  assigned: "System",
  active: "System",
  hold: "Operations + HR",
  absent: "System, confirmed by Operations + HR",
  leave: "System",
};

export default function DriverAvailabilityBoard() {
  const [openTrip, setOpenTrip] = useState(null);
  const [board, setBoard] = useState(null);
  const [group, setGroup] = useState("available");
  const [kind, setKind] = useState("");

  useEffect(() => {
    let cancelled = false;
    const load = async () => {
      try {
        const data = await getDriverAvailability();
        if (!cancelled) setBoard(data);
      } catch {
        if (!cancelled) setBoard((prev) => prev || { statuses: [], counts: {}, people: [], denied: true });
      }
    };
    load();
    const timer = setInterval(() => {
      if (document.visibilityState === "visible") load();
    }, 30000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, []);

  if (!board) {
    return (
      <div className="rounded-2xl border border-border bg-surface p-4 text-sm text-fg-subtle">
        Loading driver availability...
      </div>
    );
  }
  if (board.denied) return null;

  const people = kind ? board.people.filter((p) => p.kind === kind) : board.people;
  const counts = {};
  people.forEach((p) => {
    counts[p.status] = (counts[p.status] || 0) + 1;
  });
  const rows = people.filter((p) => p.status === group);
  const current = board.statuses.find((s) => s.key === group);

  return (
    <div className="space-y-3 rounded-2xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <div>
          <h2 className="text-base font-semibold text-fg">Driver Availability</h2>
          <p className="text-xs text-fg-subtle">
            Live from trips, leave, holds and Daily Driver Monitoring. People on Hold or Leave can't be dispatched.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {["", "Driver", "Helper"].map((k) => (
            <button
              key={k || "all"}
              type="button"
              onClick={() => setKind(k)}
              className={`rounded-full border px-3 py-1 text-xs font-semibold ${
                kind === k ? "border-primary bg-primary/10 text-primary" : "border-border text-fg-muted hover:bg-surface-hover"
              }`}
            >
              {k ? `${k}s` : "Drivers + helpers"}
            </button>
          ))}
        </div>
      </div>

      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        {board.statuses.map((s) => (
          <button
            key={s.key}
            type="button"
            onClick={() => setGroup(s.key)}
            title={s.meaning}
            className={`rounded-xl border p-3 text-left transition ${GROUP_STYLES[s.key]} ${
              group === s.key ? "ring-2 ring-offset-0 ring-current" : "opacity-90 hover:opacity-100"
            }`}
          >
            <p className="text-2xl font-bold tabular-nums">{counts[s.key] || 0}</p>
            <p className="text-xs font-semibold">{s.label}</p>
          </button>
        ))}
      </div>

      {current && (
        <p className="text-xs text-fg-subtle">
          <span className="font-semibold text-fg-muted">{current.label}:</span> {current.meaning} Updated by{" "}
          {WHO_UPDATES[current.key]}.
        </p>
      )}

      {rows.length === 0 ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-4 text-center text-sm text-fg-subtle">
          No one here.
        </p>
      ) : (
        <div className="max-h-64 overflow-auto rounded-xl border border-border">
          <table className="w-full min-w-[480px] text-sm">
            <thead className="sticky top-0 bg-surface-hover text-xs uppercase tracking-wide text-fg-subtle">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Name</th>
                <th className="px-3 py-2 text-left font-medium">Role</th>
                <th className="px-3 py-2 text-left font-medium">Department</th>
                <th className="px-3 py-2 text-left font-medium">Details</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((p) => (
                <tr key={p.employee_id} className="border-t border-border">
                  <td className="px-3 py-2 font-medium text-fg">{p.name}</td>
                  <td className="px-3 py-2 text-fg-muted">{p.kind}</td>
                  <td className="px-3 py-2 text-fg-muted">{p.department || "-"}</td>
                  <td className="px-3 py-2 text-xs text-fg-subtle">
                    {p.trip_id ? (
                      <button
                        type="button"
                        onClick={() => setOpenTrip({ id: p.trip_id, trip_code: p.trip_code })}
                        className="font-medium text-primary hover:underline"
                        title="Open this trip"
                      >
                        {p.note}
                      </button>
                    ) : (
                      p.note || "-"
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {openTrip && <TripDetailsModal trip={openTrip} onClose={() => setOpenTrip(null)} />}
    </div>
  );
}
