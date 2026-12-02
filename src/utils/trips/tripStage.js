// Where a trip is waiting right now in the approval flow, by its trip
// status -- the page that has it (Trip Document -> All Trips "Now at").
// Backend: trip_status / trip_archived / trip_returned on /office/trips/documents.

export const tripStage = (t) => {
  if (t.trip_archived) {
    return { label: "Archived", hint: "Trip Approvals · Show archived", path: "/dashboard/admin/trips", tone: "muted" };
  }
  switch (t.trip_status) {
    case "ASSIGNED":
      return { label: "Trip Dispatch", hint: "Not started yet", path: "/dashboard/admin/trip-assignment", tone: "info" };
    case "ACTIVE":
      return { label: "Trip Dashboard", hint: "On the road", path: "/dashboard/admin/trip-dashboard", tone: "info" };
    case "PENDING_MANUAL_APPROVAL":
      return { label: "Trip Manual Entries", hint: "Awaiting superadmin", path: "/dashboard/admin/trip-manual-entries", tone: "warning" };
    case "PENDING_APPROVAL":
      return t.trip_returned
        ? { label: "Trip Approvals", hint: "Correction requested", path: "/dashboard/admin/trips", tone: "danger" }
        : { label: "Trip Approvals", hint: "Waiting for the coordinator", path: "/dashboard/admin/trips", tone: "warning" };
    case "PENDING_OFFICE_REVIEW":
      return { label: "Trip Document", hint: "Waiting for Office", path: "/dashboard/office/trips", tone: "warning" };
    case "PENDING_FINANCE_REVIEW":
      return { label: "Finance Trip Review", hint: "Waiting for Finance", path: "/dashboard/finance/trips", tone: "warning" };
    case "COMPLETED":
      return { label: "Completed", hint: "Cleared for payroll", path: null, tone: "success" };
    case "CANCELLED":
      return { label: "Cancelled", hint: null, path: null, tone: "muted" };
    default:
      return { label: t.trip_status || "-", hint: null, path: null, tone: "muted" };
  }
};

export const tripStageText = (t) => {
  const s = tripStage(t);
  return s.hint ? `${s.label} (${s.hint})` : s.label;
};
