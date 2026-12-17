import { useEffect, useState } from "react";
import { Lock, Pencil, Trash2 } from "lucide-react";
import { toast } from "react-hot-toast";
import MaintenanceModal from "./MaintenanceModal";
import { getTripRateRuleHistory } from "../../api/adminTripManagement/tripRateRules";

// Driver rate history (backend: GET /trip-rate-rules/history). With a
// rule: that lane's periods (one per effective date, oldest locked by
// payroll) and its change log. Without: every change on the page.

const PERIOD_STYLE = {
  Locked: "bg-fg-subtle/15 text-fg-muted",
  Current: "bg-success/15 text-success",
  Upcoming: "bg-primary/15 text-primary",
  Past: "bg-fg-subtle/15 text-fg-muted",
};

const ACTION_STYLE = {
  added: "bg-success/15 text-success",
  changed: "bg-primary/15 text-primary",
  deleted: "bg-danger/15 text-danger",
};

const LANE_FIELDS = ["category", "truck", "from", "to"];

const when = (iso) =>
  new Date(iso).toLocaleString("en-PH", {
    timeZone: "Asia/Manila",
    month: "short",
    day: "numeric",
    year: "numeric",
    hour: "numeric",
    minute: "2-digit",
  });

export default function RateHistoryModal({
  isOpen,
  onClose,
  rule,
  labels,
  formatValue,
  // This lane's periods, newest first: rule + { until, status, locked }.
  periods = [],
  rateFields = [],
  canEdit = false,
  onEditPeriod,
  onDeletePeriod,
  formatDate,
}) {
  // Which history the entries are for; loading until it matches.
  const key = isOpen ? String(rule?.id ?? "all") : null;
  const [loaded, setLoaded] = useState({ key: null, entries: [] });
  const loading = Boolean(key) && loaded.key !== key;
  const entries = loaded.entries;

  useEffect(() => {
    if (!key) return;
    let cancelled = false;
    getTripRateRuleHistory(key === "all" ? null : key)
      .then(
        (data) => !cancelled && setLoaded({ key, entries: data.entries || [] }),
      )
      .catch((err) => {
        if (cancelled) return;
        toast.error(err?.response?.data?.detail || "Failed to load history");
        setLoaded({ key, entries: [] });
      });
    return () => {
      cancelled = true;
    };
  }, [key]);

  // Forget on close, so reopening shows changes made since.
  const close = () => {
    setLoaded({ key: null, entries: [] });
    onClose();
  };

  const label = (field) => labels[field] || field;

  const lines = (entry) => {
    const keys = Object.keys(entry.changes).filter(
      // The lane is already in the heading; only list it when it changed.
      (key) => entry.action === "changed" || !LANE_FIELDS.includes(key),
    );
    return keys.map((key) => {
      const [oldValue, newValue] = entry.changes[key];
      if (entry.action === "added")
        return [key, null, formatValue(key, newValue)];
      if (entry.action === "deleted")
        return [key, formatValue(key, oldValue), null];
      return [key, formatValue(key, oldValue), formatValue(key, newValue)];
    });
  };

  return (
    <MaintenanceModal
      isOpen={isOpen}
      onClose={close}
      title={rule ? "Rate periods and history" : "Driver rate history"}
      cancelLabel="Close"
      hideSave
    >
      {rule && (
        <div className="mb-5">
          <p className="mb-2 text-sm font-semibold text-fg">Periods</p>
          <ol className="space-y-2">
            {periods.map((period) => {
              const set = rateFields.filter(
                ([field]) => period[field] !== null && period[field] !== undefined,
              );
              return (
                <li
                  key={period.id}
                  className="rounded-lg border border-border px-3 py-2 text-sm"
                >
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-semibold text-fg">
                      {formatDate(period.effective_from)} –{" "}
                      {period.until ? formatDate(period.until) : "onwards"}
                    </span>
                    <span
                      className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-semibold ${PERIOD_STYLE[period.status] || ""}`}
                    >
                      {period.locked && <Lock size={11} />}
                      {period.status}
                    </span>
                    <span className="flex-1" />
                    {canEdit && !period.locked && (
                      <>
                        <button
                          type="button"
                          title="Edit this period"
                          onClick={() => onEditPeriod(period)}
                          className="rounded-lg p-1.5 text-primary hover:bg-primary/10"
                        >
                          <Pencil size={14} />
                        </button>
                        <button
                          type="button"
                          title="Delete this period"
                          onClick={() => onDeletePeriod(period)}
                          className="rounded-lg p-1.5 text-danger hover:bg-danger/10"
                        >
                          <Trash2 size={14} />
                        </button>
                      </>
                    )}
                  </div>
                  <p className="mt-1 text-fg-muted">
                    {set.length
                      ? set
                          .map(([field, name]) => `${name} ${formatValue(field, period[field])}`)
                          .join(" · ")
                      : "Category rates"}
                  </p>
                  {period.notes && (
                    <p className="text-xs text-fg-subtle">{period.notes}</p>
                  )}
                </li>
              );
            })}
          </ol>
          <p className="mb-2 mt-5 text-sm font-semibold text-fg">Changes</p>
        </div>
      )}
      {loading ? (
        <p className="text-sm text-fg-subtle">Loading...</p>
      ) : entries.length === 0 ? (
        <p className="text-sm text-fg-subtle">
          No changes recorded yet. History starts from the first rate added,
          changed or deleted after this update.
        </p>
      ) : (
        <>
          {rule && (
            <p className="mb-3 text-sm font-medium text-fg">
              {entries[0].label}
            </p>
          )}
          <ol className="space-y-4">
            {entries.map((entry) => (
              <li key={entry.id} className="border-l-2 border-border pl-3">
                <div className="flex flex-wrap items-center gap-2 text-xs text-fg-muted">
                  <span
                    className={`rounded-full px-2 py-0.5 font-semibold capitalize ${ACTION_STYLE[entry.action] || ""}`}
                  >
                    {entry.action}
                  </span>
                  <span>{when(entry.created_at)}</span>
                  <span>by {entry.username || "unknown"}</span>
                </div>
                {!rule && (
                  <p className="mt-1 text-sm font-medium text-fg">
                    {entry.label}
                  </p>
                )}
                <ul className="mt-1 space-y-0.5 text-sm">
                  {lines(entry).map(([key, oldText, newText]) => (
                    <li key={key} className="text-fg-muted">
                      <span className="text-fg">{label(key)}:</span>{" "}
                      {oldText !== null && (
                        <span
                          className={newText !== null ? "line-through" : ""}
                        >
                          {oldText}
                        </span>
                      )}
                      {oldText !== null && newText !== null && " → "}
                      {newText !== null && (
                        <span className="font-semibold text-fg">{newText}</span>
                      )}
                    </li>
                  ))}
                </ul>
              </li>
            ))}
          </ol>
        </>
      )}
    </MaintenanceModal>
  );
}
