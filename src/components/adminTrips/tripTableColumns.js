import { tripStage } from "../../utils/trips/tripStage";

// Sort / filter columns (hooks/useTableControls) for the Trip Dashboard
// tables: Assigned, Active and Approval status. Module-level so the hook
// sees the same object every render.

// "2026-12-22 09:57 AM", "2026-12-22 09:57:21 AM" or an ISO string ->
// a number to sort by.
export function stampOf(v) {
  if (!v) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{1,2}):(\d{2})(?::(\d{2}))?\s*(AM|PM)?/i.exec(String(v));
  if (m && m[7]) {
    let h = Number(m[4]) % 12;
    if (m[7].toUpperCase() === "PM") h += 12;
    return Date.UTC(+m[1], +m[2] - 1, +m[3], h, +m[5], +(m[6] || 0));
  }
  const t = Date.parse(v);
  return Number.isNaN(t) ? null : t;
}

// The calendar day, for the filter list ("Dec 22, 2026").
export function dayOf(v) {
  if (!v) return null;
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(v));
  const d = m && !String(v).includes("T") ? new Date(+m[1], +m[2] - 1, +m[3]) : new Date(v);
  if (Number.isNaN(d.getTime())) return null;
  return d.toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" });
}

const helperNames = (t) => (t.helpers || []).map((h) => String(h.name || "").replace(" (Driver as Helper)", ""));
const helpersFilter = (t) => {
  const names = helperNames(t);
  return names.length ? names : "No helper";
};
const helpersSort = (t) => helperNames(t).join(", ") || null;
const NO_ACTIONS = { sortable: false, filterable: false };

export const ASSIGNED_COLUMNS = {
  driver: { value: (t) => t.driver_name },
  trip_code: { value: (t) => t.trip_code },
  ticket: { value: (t) => t.ticket_no },
  vehicle: { value: (t) => t.vehicle_unit },
  truck_type: { value: (t) => t.truck_type },
  destinations: {
    value: (t) => (t.destinations || []).join(", ") || null,
    filter: (t) => t.destinations || [],
  },
  helpers: { value: helpersSort, filter: helpersFilter },
  dispatched_by: { value: (t) => t.dispatched_by_name },
  dispatched_at: {
    value: (t) => stampOf(t.dispatched_at),
    filter: (t) => [dayOf(t.dispatched_at), ...(t.is_overdue ? ["Overdue"] : [])],
  },
  actions: NO_ACTIONS,
};

export const ACTIVE_COLUMNS = {
  driver: { value: (t) => t.username },
  dispatched_by: { value: (t) => t.dispatched_by_name },
  trip_code: { value: (t) => t.trip_code },
  ticket: { value: (t) => t.ticket_no },
  truck_type: { value: (t) => t.truck_type },
  started: { value: (t) => stampOf(t.start_time), filter: (t) => dayOf(t.start_time) },
  status: { value: (t) => t.current_step_label || t.current_step },
  helpers: { value: helpersSort, filter: helpersFilter },
  current_stop: { value: (t) => t.current_stop },
  actions: NO_ACTIONS,
};

export const PIPELINE_COLUMNS = {
  trip_code: { value: (t) => t.trip_code },
  driver: { value: (t) => t.driver_name || t.username },
  ticket: { value: (t) => t.ticket_no },
  truck_type: { value: (t) => t.truck_type },
  stores: { value: (t) => (t.stores || []).join(", ") || null, filter: (t) => t.stores || [] },
  helpers: { value: helpersSort, filter: helpersFilter },
  trip_date: { value: (t) => stampOf(t.start_time), filter: (t) => dayOf(t.start_time) },
  status: { value: (t) => t.status_label || t.status },
  now_at: {
    value: (t) => (t.is_route_ride_manual ? null : tripStage({ trip_status: t.status, trip_returned: t.returned }).label),
  },
  actions: NO_ACTIONS,
};
