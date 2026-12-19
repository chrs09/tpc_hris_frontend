// Adjustment run statuses (Pay Runs list + AdjustmentRunModal).
export const ADJ_STATUS_STYLE = {
  DRAFT: "bg-surface-hover text-fg-muted",
  FOR_APPROVAL: "bg-warning/15 text-warning",
  APPROVED: "bg-success/15 text-success",
  PAID: "bg-success/20 text-success",
  CANCELLED: "bg-danger/10 text-danger",
};
export const adjStatusLabel = (s) =>
  ({ DRAFT: "Draft", FOR_APPROVAL: "For Approval", APPROVED: "Approved", PAID: "Paid", CANCELLED: "Cancelled" })[s] || s;
