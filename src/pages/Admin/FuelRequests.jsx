import React, { useCallback, useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { X } from "lucide-react";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import ApprovalProgress from "../../components/approvals/ApprovalProgress";
import ApprovedBy from "../../components/approvals/ApprovedBy";
import FuelCorrections from "../../components/fleet/FuelCorrections";
import { confirmDialog, promptDialog } from "../../components/ui/dialog/dialogService";
import usePagination from "../../hooks/usePagination";
import Pagination from "../../components/ui/pagination/Pagination";
import {
  approveFuelRequest,
  completeFuelRequest,
  declineFuelRequest,
  rejectFuelRequest,
  getFuelRequest,
  getFuelRequests,
  issueFuelCode,
  returnFuelReceipt,
  overrideFuelReceipt,
} from "../../api/fuelRequests";
import { usePageCanEdit } from "../../hooks/usePageCanEdit";
import SearchInput from "../../components/ui/searchInput/SearchInput";
import { matchesSearch } from "../../utils/search";
import { TABLE_HEAD, TABLE_ROW } from "../../components/ui/table/tableStyles";
import Pill from "../../components/ui/statusPill/StatusPill";
import DateInput from "../../components/ui/datePicker/DateInput";

const getErrorMessage = (error) =>
  error.response?.data?.detail || error.message || "Something went wrong.";

const inputStyles =
  "w-full rounded-xl border border-border bg-background p-3 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary/30";

const FUEL_STATUS = {
  // Pending but still with the Org Chart heads (no fuel code yet).
  awaiting: ["Awaiting Approval", "bg-surface-active text-fg-muted"],
  // Waiting on the person looking at it (their Org Chart approval).
  mine: ["Your Approval", "bg-warning/15 text-warning"],
  pending: ["Waiting for Fuel Code", "bg-warning/15 text-warning"],
  issued: ["Fuel Code Issued", "bg-primary/15 text-primary"],
  returned: ["Receipt Sent Back", "bg-danger/15 text-danger"],
  receipt_submitted: ["Receipt Submitted", "bg-warning/15 text-warning"],
  completed: ["Completed", "bg-success/15 text-success"],
  declined: ["Declined", "bg-danger/15 text-danger"],
  cancelled: ["Cancelled", "bg-surface-active text-fg-muted"],
  // Past its expiry but still open: the driver must upload the receipt
  // (or mark the code not used) before requesting a new one.
  receipt_overdue: ["Receipt Overdue", "bg-danger/15 text-danger"],
  // Older rows: closed automatically at expiry (before receipts were required).
  expired: ["Code Expired", "bg-surface-active text-fg-muted"],
  code_cancelled: ["Code Cancelled", "bg-surface-active text-fg-muted"],
};

// Default expiry for a new code: end of today.
const endOfToday = () => {
  const d = new Date();
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T23:59`;
};

const nowLocal = () => {
  const d = new Date();
  d.setMinutes(d.getMinutes() - d.getTimezoneOffset());
  return d.toISOString().slice(0, 16);
};

const FILTERS = [
  { key: "needs_action", label: "Needs Action" },
  { key: "awaiting_approval", label: "Awaiting Approval" },
  { key: "open", label: "In Progress" },
  { key: "completed", label: "Completed" },
  { key: "correction_pending", label: "Corrections to Approve" },
  { key: "declined", label: "Declined" },
  { key: "unused", label: "Expired / Cancelled" },
  { key: "", label: "All" },
];

// The Org Chart approval is with the viewer now (or they're superadmin,
// who can approve at any step) -- they can approve right here, then issue
// the code in the same window.
const isMyTurn = (req) =>
  req.status === "pending" &&
  req.awaiting_approval &&
  (localStorage.getItem("role") === "superadmin" ||
    Number(req.current_approver_id) === Number(localStorage.getItem("user_id")));

const statusKey = (req) =>
  isMyTurn(req) ? "mine" :
  req.status === "pending" && req.awaiting_approval ? "awaiting" :
  req.code_expired ? "receipt_overdue" : req.status;

const StatusPill = ({ status }) => {
  const [label, classes] = FUEL_STATUS[status] || [
    status,
    "bg-surface-active text-fg-muted",
  ];
  return <Pill colors={classes}>{label}</Pill>;
};

// Coordinator admin's side of driver fuel requests: issue a fuel code +
// liters for a new request, then confirm (or send back) the receipt the
// driver uploads after fueling.
export default function FuelRequests({ embedded = false }) {
  const [filter, setFilter] = useState("needs_action");
  const [requests, setRequests] = useState([]);
  const [loading, setLoading] = useState(true);
  const [openId, setOpenId] = useState(null);
  const [searchParams, setSearchParams] = useSearchParams();

  const load = useCallback(async () => {
    try {
      setRequests(await getFuelRequests(filter));
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setLoading(false);
    }
  }, [filter]);

  useEffect(() => {
    load();
  }, [load]);

  // ?view=<id> from the alert bell opens that request.
  useEffect(() => {
    const fromLink = Number(searchParams.get("view"));
    if (fromLink) {
      setOpenId(fromLink);
      // Drop only ?view (keep Approvals' ?tab).
      const next = new URLSearchParams(searchParams);
      next.delete("view");
      setSearchParams(next, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  const [search, setSearch] = useState("");
  const filteredRequests = requests.filter((req) =>
    matchesSearch(
      search,
      req.driver_name,
      req.plate_number,
      req.city,
      req.fuel_code,
      req.created_at,
    ),
  );
  const { page, setPage, totalPages, paginatedItems } = usePagination(
    filteredRequests,
    15,
  );

  const afterChange = async () => {
    await load();
    window.dispatchEvent(new Event("fuel-requests-changed"));
  };

  return (
    <div className="space-y-5">
      {!embedded && <SectionTabs group="Fleet Management" />}

      <div>
        <h1 className="text-lg font-semibold text-fg sm:text-xl">
          Fuel Requests
        </h1>
        <p className="mt-1 text-sm text-fg-subtle">
          Drivers request fuel from the mobile app with an odometer photo,
          plate number and city. Issue a fuel code and liters, then confirm
          the receipt they send after fueling.
        </p>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search driver, plate, city, code..."
          className="sm:order-last sm:ml-auto"
        />
        {FILTERS.map((f) => (
          <button
            key={f.key || "all"}
            type="button"
            onClick={() => {
              setLoading(true);
              setFilter(f.key);
            }}
            className={`rounded-lg px-4 py-2 text-sm font-medium ${
              filter === f.key
                ? "bg-primary text-primary-foreground"
                : "bg-surface-active text-fg-muted hover:text-fg"
            }`}
          >
            {f.label}
          </button>
        ))}
      </div>

      <div className="overflow-x-auto rounded-xl border border-border bg-surface">
        <table className="w-full min-w-180 text-sm text-fg">
          <thead className={TABLE_HEAD}>
            <tr>
              <th className="px-4 py-3 text-left font-semibold">Driver</th>
              <th className="px-4 py-3 text-left font-semibold">Plate No.</th>
              <th className="px-4 py-3 text-left font-semibold">Odometer</th>
              <th className="px-4 py-3 text-left font-semibold">City</th>
              <th className="px-4 py-3 text-left font-semibold">Requested</th>
              <th className="px-4 py-3 text-left font-semibold">Fuel Code</th>
              <th className="px-4 py-3 text-left font-semibold">Liters</th>
              <th className="px-4 py-3 text-left font-semibold">Status</th>
              <th className="px-4 py-3" />
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan="9" className="py-8 text-center text-fg-subtle">
                  Loading...
                </td>
              </tr>
            ) : paginatedItems.length === 0 ? (
              <tr>
                <td colSpan="9" className="py-8 text-center text-fg-subtle">
                  No fuel requests here.
                </td>
              </tr>
            ) : (
              paginatedItems.map((req) => (
                <tr
                  key={req.id}
                  className={TABLE_ROW}
                >
                  <td className="px-4 py-3 font-medium">
                    {req.driver_name || "-"}
                  </td>
                  <td className="px-4 py-3">
                    {req.plate_number}
                    {req.for_yard && (
                      <span
                        title="Filed by the yard head for a unit with no assigned driver"
                        className="ml-1.5 rounded-full bg-primary/15 px-1.5 py-0.5 text-[10px] font-semibold text-primary"
                      >
                        Yard
                      </span>
                    )}
                    {req.unit_reason && !req.for_yard && (
                      <span
                        title={req.unit_reason}
                        className="ml-1.5 rounded-full bg-warning/15 px-1.5 py-0.5 text-[10px] font-semibold text-warning"
                      >
                        Not own unit
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-fg-muted">
                    {req.odometer_reading != null
                      ? `${Number(req.odometer_reading).toLocaleString()} km`
                      : "-"}
                    {req.driver_note && (
                      <p className="mt-1 max-w-[14rem] truncate text-xs text-primary" title={req.driver_note}>
                        Note: {req.driver_note}
                      </p>
                    )}
                  </td>
                  <td className="px-4 py-3 text-fg-muted">{req.city}</td>
                  <td className="px-4 py-3 text-fg-muted">{req.created_at}</td>
                  <td className="px-4 py-3">{req.fuel_code || "-"}</td>
                  <td className="px-4 py-3">
                    {req.liters != null ? `${req.liters} L` : "-"}
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill status={statusKey(req)} />
                    {(req.correction_pending || req.corrections?.some((c) => c.status === "applied")) && (
                      <span
                        className={`mt-1 block text-xs font-medium ${req.correction_pending ? "text-warning" : "text-fg-subtle"}`}
                      >
                        {req.correction_pending ? "Correction to approve" : "Corrected by Finance"}
                      </span>
                    )}
                  </td>
                  <td className="px-4 py-3 text-right">
                    <button
                      type="button"
                      onClick={() => setOpenId(req.id)}
                      className={`rounded-lg px-3 py-1.5 text-xs font-semibold ${
                        ["pending", "receipt_submitted", "mine"].includes(statusKey(req))
                          ? "bg-primary text-primary-foreground hover:bg-primary-hover"
                          : "border border-border text-fg hover:bg-surface-hover"
                      }`}
                    >
                      {statusKey(req) === "mine"
                        ? "Approve"
                        : statusKey(req) === "pending"
                        ? "Issue Code"
                        : req.status === "receipt_submitted"
                          ? "Check Receipt"
                          : "View"}
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <Pagination page={page} totalPages={totalPages} onChange={setPage} />

      {openId && (
        <FuelRequestModal
          requestId={openId}
          onClose={() => setOpenId(null)}
          onChanged={afterChange}
        />
      )}
    </div>
  );
}

// Also opened from Approvals -> Fuel Request -> For My Approval: the head
// approves here, then issues the fuel code in the same window.
export function FuelRequestModal({ requestId, onClose, onChanged }) {
  const canEditPage = usePageCanEdit();
  const [req, setReq] = useState(null);
  const [fuelCode, setFuelCode] = useState("");
  const [liters, setLiters] = useState("");
  const [codeExpiresAt, setCodeExpiresAt] = useState(endOfToday);
  const [busy, setBusy] = useState(false);
  const [zoomUrl, setZoomUrl] = useState(null);

  const [loadError, setLoadError] = useState(null);

  useEffect(() => {
    let cancelled = false;
    getFuelRequest(requestId)
      .then((data) => {
        if (cancelled) return;
        setReq(data);
        // Start from the lane's usual fuel (Lane Budgets).
        if (data?.status === "pending" && data?.lane_fuel?.liters) {
          setLiters((prev) => prev || String(data.lane_fuel.liters));
        }
      })
      .catch((error) => {
        if (cancelled) return;
        setLoadError(getErrorMessage(error));
        toast.error(getErrorMessage(error));
      });
    return () => {
      cancelled = true;
    };
  }, [requestId]);

  const run = async (action, successMessage) => {
    try {
      setBusy(true);
      const updated = await action();
      toast.success(successMessage);
      if (updated?.id) setReq(updated);
      await onChanged();
      return true;
    } catch (error) {
      toast.error(getErrorMessage(error));
      return false;
    } finally {
      setBusy(false);
    }
  };

  const handleIssue = () => {
    const value = Number(liters);
    if (!fuelCode.trim()) {
      toast.error("Enter the fuel code.");
      return;
    }
    if (!value || value <= 0) {
      toast.error("Enter the liters.");
      return;
    }
    if (!codeExpiresAt) {
      toast.error("Set when the code expires.");
      return;
    }
    if (new Date(codeExpiresAt) <= new Date()) {
      toast.error("The expiry must be later than now.");
      return;
    }
    run(
      () => issueFuelCode(req.id, fuelCode.trim(), value, codeExpiresAt),
      "Fuel code sent to the driver.",
    );
  };

  // Org Chart approval from this window (the approver whose turn it is).
  const handleApprove = () =>
    run(
      () => approveFuelRequest(req.id),
      "Approved.",
    );

  const handleReject = async () => {
    const reason = await promptDialog(
      "Reject this fuel request? The driver will see your reason. Reason (required):",
    );
    if (reason === null) return;
    if (!reason.trim()) {
      toast.error("A reason is required.");
      return;
    }
    run(() => rejectFuelRequest(req.id, reason.trim()), "Fuel request rejected.");
  };

  const handleDecline = async () => {
    const reason = await promptDialog(
      "Decline this fuel request? The driver will see your reason. Reason (required):",
    );
    if (reason === null) return;
    if (!reason.trim()) {
      toast.error("A reason is required.");
      return;
    }
    run(() => declineFuelRequest(req.id, reason.trim()), "Request declined.");
  };

  const isSuperAdmin = localStorage.getItem("role") === "superadmin";
  const [override, setOverride] = useState(null); // { reason, liters, price }
  const handleOverride = async () => {
    if (!override.reason.trim()) {
      toast.error("A reason is required.");
      return;
    }
    if (
      !(await confirmDialog(
        `Close ${req.driver_name || "this driver"}'s fuel request without their receipt? They can request fuel again right away.`,
      ))
    )
      return;
    await run(
      () =>
        overrideFuelReceipt(req.id, {
          reason: override.reason.trim(),
          actualLiters: override.liters,
          actualPrice: override.price,
        }),
      "Receipt overridden. The driver can request again.",
    );
    setOverride(null);
  };

  const handleReturn = async () => {
    const reason = await promptDialog(
      "Send the receipt back? The driver will upload a new one. Reason (required):",
    );
    if (reason === null) return;
    if (!reason.trim()) {
      toast.error("A reason is required.");
      return;
    }
    run(() => returnFuelReceipt(req.id, reason.trim()), "Receipt sent back.");
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="flex max-h-[92vh] w-full max-w-2xl flex-col rounded-t-2xl border border-border bg-surface text-fg sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <p className="text-xs font-semibold uppercase tracking-wide text-fg-subtle">
              Fuel Request
            </p>
            <h2 className="text-lg font-bold">
              {req ? req.driver_name || "-" : "Loading..."}
            </h2>
          </div>
          <div className="flex items-center gap-2">
            {req && <StatusPill status={statusKey(req)} />}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close"
              className="rounded-lg p-1.5 text-fg-muted hover:bg-surface-hover hover:text-fg"
            >
              <X size={18} />
            </button>
          </div>
        </div>

        {!req ? (
          <p className="py-10 text-center text-sm text-fg-subtle">
            {loadError || "Loading..."}
          </p>
        ) : (
          <div className="flex-1 space-y-5 overflow-y-auto px-5 py-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-[180px_1fr]">
              <PhotoThumb
                url={req.odo_photo_url}
                label="Odometer"
                onOpen={setZoomUrl}
              />
              <dl className="grid grid-cols-2 gap-3 text-sm">
                <Info label="Plate number" value={req.plate_number} />
                <Info
                  label="Odometer"
                  value={
                    req.odometer_reading != null
                      ? `${Number(req.odometer_reading).toLocaleString()} km`
                      : "-"
                  }
                />
                <Info label="City" value={req.city} />
                <Info label="Driver" value={req.driver_name} />
                <Info label="Requested" value={req.created_at} />
                {req.driver_note && (
                  <div className="col-span-2 rounded-lg bg-primary/10 px-3 py-2">
                    <dt className="text-xs font-semibold text-primary">Note from {req.driver_name || "the requester"}</dt>
                    <dd className="mt-0.5 whitespace-pre-line text-sm">{req.driver_note}</dd>
                  </div>
                )}
                {req.unit_reason && (
                  <div className="col-span-2 rounded-lg bg-warning/10 px-3 py-2">
                    <dt className="text-xs font-semibold text-warning">Not the driver's assigned unit</dt>
                    <dd className="mt-0.5 text-sm">{req.unit_reason}</dd>
                  </div>
                )}
              </dl>
            </div>

            {req.status === "pending" && req.awaiting_approval ? (
              <section className="space-y-2 rounded-xl border border-border p-4">
                <h3 className="text-sm font-semibold">
                  {isMyTurn(req) ? "Waiting for your approval" : "Waiting for Org Chart approval"}
                </h3>
                <p className="text-sm text-fg-muted">
                  {isMyTurn(req)
                    ? "Approve it to pass it on -- if you're the last approver, the fuel code form opens right here."
                    : "The heads above this driver approve it first (Approvals → Fuel Request). You can issue the fuel code once the last one approves."}
                </p>
                <ApprovalProgress steps={req.approval_steps} />
                <ApprovedBy log={req.approval_log} />
                {isMyTurn(req) && canEditPage && (
                  <div className="flex gap-2 pt-1">
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleReject}
                      className="rounded-xl border border-danger/30 px-4 py-2.5 text-sm font-medium text-danger hover:bg-danger/10 disabled:opacity-50"
                    >
                      Reject
                    </button>
                    <button
                      type="button"
                      disabled={busy}
                      onClick={handleApprove}
                      className="flex-1 rounded-xl bg-success py-2.5 text-sm font-semibold text-success-foreground disabled:opacity-50"
                    >
                      {busy ? "Saving..." : "Approve"}
                    </button>
                  </div>
                )}
              </section>
            ) : req.status === "pending" ? (
              <section className="space-y-3 rounded-xl border border-border p-4">
                <h3 className="text-sm font-semibold">Issue fuel code</h3>
                <div className="grid grid-cols-1 gap-3 sm:grid-cols-3">
                  <div className="sm:col-span-1">
                    <label className="mb-1 block text-xs font-medium text-fg-subtle">
                      Plate number
                    </label>
                    <input
                      value={req.plate_number}
                      readOnly
                      className={`${inputStyles} cursor-not-allowed opacity-70`}
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-fg-subtle">
                      Fuel code
                    </label>
                    <input
                      value={fuelCode}
                      onChange={(e) => setFuelCode(e.target.value)}
                      className={inputStyles}
                      placeholder="e.g. FC-7781"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-fg-subtle">
                      Volume (liters)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="0.01"
                      value={liters}
                      onChange={(e) => setLiters(e.target.value)}
                      className={inputStyles}
                      placeholder="e.g. 45"
                    />
                  </div>
                  {req.lane_fuel && (
                    <div className="rounded-xl border border-border bg-surface-hover/60 px-3 py-2 text-xs sm:col-span-3">
                      <p className="font-semibold text-fg">
                        Trip {req.lane_fuel.shipment || req.lane_fuel.trip_code}
                        {req.lane_fuel.lane ? ` · ${req.lane_fuel.lane}` : ""}
                      </p>
                      {req.lane_fuel.has_budget ? (
                        <p className="mt-0.5 text-fg-muted">
                          Usual fuel for this lane:{" "}
                          <b className="text-fg">
                            {req.lane_fuel.liters != null ? `${req.lane_fuel.liters} L` : "no liters set"}
                          </b>
                          {req.lane_fuel.amount != null
                            ? ` · ₱${Number(req.lane_fuel.amount).toLocaleString("en-PH", { minimumFractionDigits: 2 })}`
                            : ""}
                          {req.lane_fuel.liters != null && String(req.lane_fuel.liters) !== liters && (
                            <button
                              type="button"
                              onClick={() => setLiters(String(req.lane_fuel.liters))}
                              className="ml-2 font-semibold text-primary hover:underline"
                            >
                              Use {req.lane_fuel.liters} L
                            </button>
                          )}
                        </p>
                      ) : (
                        <p className="mt-0.5 text-warning">This trip&apos;s lane has no budget yet (Lane Budgets).</p>
                      )}
                    </div>
                  )}
                  <div className="sm:col-span-3">
                    <label className="mb-1 block text-xs font-medium text-fg-subtle">
                      Code expires
                    </label>
                    <DateInput
                      mode="datetime"
                      value={codeExpiresAt}
                      min={nowLocal()}
                      onChange={(value) => setCodeExpiresAt(value)}
                      className={inputStyles}
                    />
                    <p className="mt-1 text-xs text-fg-subtle">
                      If the driver hasn&apos;t used it by then, it expires and they
                      can request a new code.
                    </p>
                  </div>
                </div>
                <div className="flex gap-2">
                  {canEditPage && (
                    <button
                    type="button"
                    disabled={busy}
                    onClick={handleDecline}
                    className="rounded-xl border border-danger/30 px-4 py-2.5 text-sm font-medium text-danger hover:bg-danger/10 disabled:opacity-50"
                  >
                    Decline
                  </button>
                  )}
                  {canEditPage && (
                    <button
                    type="button"
                    disabled={busy || !fuelCode.trim() || !liters || !codeExpiresAt}
                    onClick={handleIssue}
                    className="flex-1 rounded-xl bg-primary py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
                  >
                    {busy ? "Sending..." : "Send to Driver"}
                  </button>
                  )}
                </div>
              </section>
            ) : (
              req.fuel_code && (
                <section className="grid grid-cols-2 gap-3 rounded-xl bg-surface-hover p-4 text-sm">
                  <Info label="Fuel code" value={req.fuel_code} />
                  <Info
                    label="Liters"
                    value={req.liters != null ? `${req.liters} L` : null}
                  />
                  <Info
                    label="Issued"
                    value={
                      req.issued_by ? `${req.issued_by} · ${req.issued_at}` : null
                    }
                  />
                  <Info
                    label={
                      req.status === "expired" || req.code_expired
                        ? "Expired"
                        : "Code expires"
                    }
                    value={req.code_expires_at}
                  />
                </section>
              )
            )}

            {req.receipt_photo_url && (
              <section className="space-y-3">
                <h3 className="text-sm font-semibold">Receipt</h3>
                <div className="flex items-start gap-4">
                  <PhotoThumb
                    url={req.receipt_photo_url}
                    label="Receipt"
                    onOpen={setZoomUrl}
                  />
                  <div className="space-y-3 text-sm">
                    <div className="grid grid-cols-2 gap-x-6 gap-y-3">
                      <Info
                        label="Actual liters"
                        value={req.actual_liters != null ? `${req.actual_liters} L` : null}
                      />
                      <Info
                        label="Actual price"
                        value={
                          req.actual_price != null
                            ? `₱${Number(req.actual_price).toLocaleString(undefined, {
                                minimumFractionDigits: 2,
                                maximumFractionDigits: 2,
                              })}`
                            : null
                        }
                      />
                      <Info
                        label="Price per liter"
                        value={req.price_per_liter != null ? `₱${Number(req.price_per_liter).toFixed(2)}` : null}
                      />
                    </div>
                    {req.actual_liters != null &&
                      req.liters != null &&
                      Number(req.actual_liters) > Number(req.liters) && (
                        <p className="text-xs font-medium text-danger">
                          {(Number(req.actual_liters) - Number(req.liters)).toFixed(2)} L more
                          than the {req.liters} L issued.
                        </p>
                      )}
                    <p className="text-xs text-fg-subtle">
                      Sent {req.receipt_submitted_at}
                    </p>
                  </div>
                </div>
                {req.status === "receipt_submitted" && (
                  <div className="flex gap-2">
                    {canEditPage && (
                      <button
                      type="button"
                      disabled={busy}
                      onClick={handleReturn}
                      className="rounded-xl border border-danger/30 px-4 py-2.5 text-sm font-medium text-danger hover:bg-danger/10 disabled:opacity-50"
                    >
                      Send Back
                    </button>
                    )}
                    {canEditPage && (
                      <button
                      type="button"
                      disabled={busy}
                      onClick={() =>
                        run(
                          () => completeFuelRequest(req.id),
                          "Fuel request completed.",
                        )
                      }
                      className="flex-1 rounded-xl bg-primary py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
                    >
                      Confirm Receipt (Complete)
                    </button>
                    )}
                  </div>
                )}
              </section>
            )}

            <FuelCorrections req={req} run={run} busy={busy} />

            {isSuperAdmin && ["issued", "returned"].includes(req.status) && (
              <section className="space-y-3 rounded-xl border border-warning/40 bg-warning/10 p-4 text-sm">
                <div>
                  <h3 className="font-semibold">Driver can&apos;t upload the receipt?</h3>
                  <p className="text-xs text-fg-muted">
                    Close this request without the photo so the driver can request fuel again. Your
                    name, the time and the reason are saved on the request.
                  </p>
                </div>
                {override ? (
                  <>
                    <label className="block">
                      <span className="mb-1 block text-xs font-medium text-fg-muted">Reason (required)</span>
                      <textarea
                        rows={2}
                        value={override.reason}
                        onChange={(e) => setOverride({ ...override, reason: e.target.value })}
                        placeholder="e.g. Phone broke; receipt checked with the station"
                        className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-fg"
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block">
                        <span className="mb-1 block text-xs font-medium text-fg-muted">Actual liters</span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          inputMode="decimal"
                          value={override.liters}
                          onChange={(e) => setOverride({ ...override, liters: e.target.value })}
                          className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-fg"
                        />
                      </label>
                      <label className="block">
                        <span className="mb-1 block text-xs font-medium text-fg-muted">Actual price (₱, optional)</span>
                        <input
                          type="number"
                          min="0"
                          step="0.01"
                          inputMode="decimal"
                          value={override.price}
                          onChange={(e) => setOverride({ ...override, price: e.target.value })}
                          className="w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-fg"
                        />
                      </label>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => setOverride(null)}
                        className="rounded-xl border border-border px-4 py-2.5 text-sm font-medium hover:bg-surface-hover disabled:opacity-50"
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleOverride}
                        className="flex-1 rounded-xl bg-warning py-2.5 text-sm font-semibold text-black hover:opacity-90 disabled:opacity-50"
                      >
                        {busy ? "Saving..." : "Override receipt and close"}
                      </button>
                    </div>
                  </>
                ) : (
                  <button
                    type="button"
                    onClick={() =>
                      setOverride({ reason: "", liters: req.liters != null ? String(req.liters) : "", price: "" })
                    }
                    className="rounded-xl border border-warning/50 px-4 py-2 text-sm font-semibold hover:bg-warning/20"
                  >
                    Override receipt
                  </button>
                )}
              </section>
            )}

            {req.receipt_overridden && (
              <p className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm">
                <span className="font-semibold">Receipt overridden by {req.receipt_override_by || "a superadmin"}: </span>
                {req.receipt_override_reason || "-"}
                <span className="block text-xs text-fg-subtle">
                  {req.receipt_override_at} · no receipt photo from the driver
                  {req.actual_liters != null ? ` · ${req.actual_liters} L` : ""}
                  {req.actual_price != null ? ` · ₱${Number(req.actual_price).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : ""}
                </span>
              </p>
            )}

            {req.note && (
              <p
                className={`rounded-xl border px-4 py-3 text-sm ${
                  req.status === "declined" || req.status === "returned"
                    ? "border-danger/30 bg-danger/10"
                    : "border-border"
                }`}
              >
                <span className="font-semibold">
                  {req.status === "declined" ? "Declined: " : "Sent back: "}
                </span>
                {req.note}
              </p>
            )}

            {req.status === "code_cancelled" && (
              <p className="rounded-xl border border-border px-4 py-3 text-sm">
                <span className="font-semibold">Code cancelled by the driver: </span>
                {req.cancel_reason || "-"}
                {req.code_cancelled_at && (
                  <span className="block text-xs text-fg-subtle">{req.code_cancelled_at}</span>
                )}
              </p>
            )}
            {req.code_expired && (
              <p className="rounded-xl border border-danger/40 bg-danger/10 px-4 py-3 text-sm text-danger">
                The code expired and no receipt was uploaded yet. The driver can&apos;t
                request a new code until they upload the receipt or mark it as not used.
              </p>
            )}
            {req.status === "expired" && (
              <p className="rounded-xl border border-border px-4 py-3 text-sm text-fg-muted">
                The code expired before the driver used it. They can request a new one.
              </p>
            )}

            {req.completed_by && (
              <p className="text-xs text-fg-subtle">
                {req.status === "declined" ? "Declined" : "Completed"} by{" "}
                {req.completed_by} · {req.completed_at}
              </p>
            )}
          </div>
        )}
      </div>

      {zoomUrl && (
        <div
          className="fixed inset-0 z-60 flex items-center justify-center bg-black/85 p-4"
          onMouseDown={() => setZoomUrl(null)}
        >
          <img
            src={zoomUrl}
            alt=""
            className="max-h-full max-w-full rounded-lg object-contain"
          />
        </div>
      )}
    </div>
  );
}

const Info = ({ label, value }) => (
  <div className="min-w-0">
    <dt className="text-xs text-fg-subtle">{label}</dt>
    <dd className="mt-0.5 break-words font-medium">{value || "-"}</dd>
  </div>
);

const PhotoThumb = ({ url, label, onOpen }) => (
  <button
    type="button"
    onClick={() => onOpen(url)}
    title={`View ${label} photo`}
    className="block"
  >
    <img
      src={url}
      alt={label}
      className="h-36 w-full rounded-xl border border-border object-cover hover:opacity-90 sm:w-44"
    />
    <span className="mt-1 block text-left text-xs text-fg-subtle">
      {label} photo
    </span>
  </button>
);
