import { useEffect, useState } from "react";
import { useSearchParams } from "react-router-dom";
import toast from "react-hot-toast";
import { ArrowRight, ChevronLeft, ChevronRight, RotateCcw } from "lucide-react";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import SearchInput from "../../components/ui/searchInput/SearchInput";
import DateInput from "../../components/ui/datePicker/DateInput";
import StatusPill from "../../components/ui/statusPill/StatusPill";
import { TABLE_HEAD, TABLE_ROW, TABLE_WRAP } from "../../components/ui/table/tableStyles";
import { getCancelledTrips, restoreCancelledTrip } from "../../api/adminTripManagement/cancelledTrips";
import { promptDialog } from "../../components/ui/dialog/dialogService";

const todayPH = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
const daysAgo = (n) => {
  const d = new Date(`${todayPH()}T00:00:00`);
  d.setDate(d.getDate() - n);
  return d.toLocaleDateString("en-CA");
};

const STAGES = ["Not started", "On the road", "Rejected at approval", "Manual entry rejected", "Unknown"];
const STAGE_TONE = {
  "Not started": "neutral",
  "On the road": "danger",
  "Rejected at approval": "warning",
  "Manual entry rejected": "warning",
  Unknown: "neutral",
};
const STATUS_TONE = (status) =>
  status === "CANCELLED" ? "danger" : ["COMPLETED", "APPROVED"].includes(status) ? "success" : "primary";

// Where the cancelled trip's shipment is now: the trip carrying it, and any
// number changes on the way.
function NowOn({ leads }) {
  if (!leads.length) return <span className="text-fg-subtle">Not dispatched again</span>;
  return (
    <div className="space-y-2">
      {leads.map((lead) => (
        <div key={`${lead.trip_id}-${lead.number}`} className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <span className="font-medium text-fg">{lead.trip_code || `Trip #${lead.trip_id}`}</span>
            <span className="text-fg">{lead.number}</span>
            {lead.status && (
              <StatusPill tone={STATUS_TONE(lead.status)}>{lead.status.replaceAll("_", " ").toLowerCase()}</StatusPill>
            )}
          </div>
          {lead.trip_date && <p className="text-xs text-fg-muted">Trip date {lead.trip_date}</p>}
          {lead.via.map((step, i) => (
            <p key={i} className="flex flex-wrap items-center gap-1 text-xs text-fg-muted">
              <span className="text-fg">{step.old}</span>
              <ArrowRight size={12} aria-label="changed to" />
              <span className="font-semibold text-fg">{step.new}</span>
              <span>
                ({step.source}
                {step.by ? ` by ${step.by}` : ""}
                {step.at ? `, ${step.at}` : ""})
              </span>
            </p>
          ))}
          {lead.likely && (
            <p className="text-xs text-warning">
              Likely the re-dispatch: same driver and store, dispatched soon after. Its shipment number differs.
            </p>
          )}
        </div>
      ))}
    </div>
  );
}

// Cancelled Trips: every cancelled trip, who cancelled it, at what stage and
// why, and which trip carries its shipment number now (following any
// number change).
export default function CancelledTripsPage() {
  const [params] = useSearchParams();
  const initialQ = params.get("q") || "";
  const [start, setStart] = useState(initialQ ? "" : daysAgo(30));
  const [end, setEnd] = useState(initialQ ? "" : todayPH());
  const [search, setSearch] = useState(initialQ);
  const [query, setQuery] = useState(initialQ);
  const [stage, setStage] = useState("");
  const [page, setPage] = useState(1);
  const [perPage, setPerPage] = useState(20);
  const [data, setData] = useState({ items: [], total: 0, counts: {}, redispatched: 0 });
  const [loadedKey, setLoadedKey] = useState(null);
  const [reload, setReload] = useState(0);
  const [restoring, setRestoring] = useState(null);
  const isSuperadmin = localStorage.getItem("role") === "superadmin";
  // A filter change starts again from page 1.
  const refilter = (setter) => (value) => {
    setter(value);
    setPage(1);
  };

  // Search waits for typing to pause.
  useEffect(() => {
    const t = setTimeout(() => {
      setQuery(search.trim());
      setPage(1);
    }, 350);
    return () => clearTimeout(t);
  }, [search]);

  const requestKey = JSON.stringify([start, end, query, stage, page, perPage, reload]);
  const loading = loadedKey !== requestKey;

  useEffect(() => {
    let alive = true;
    getCancelledTrips({
      date_from: start || undefined,
      date_to: end || undefined,
      search: query || undefined,
      stage: stage || undefined,
      page,
      per_page: perPage,
    })
      .then((res) => alive && setData(res))
      .catch((error) => alive && toast.error(error.response?.data?.detail || "Failed to load cancelled trips."))
      .finally(() => alive && setLoadedKey(requestKey));
    return () => {
      alive = false;
    };
  }, [start, end, query, stage, page, perPage, requestKey]);

  // Superadmin: put the trip back where it was when cancelled.
  const restore = async (row) => {
    const reason = await promptDialog(
      `Restore ${row.trip_code || `trip #${row.id}`}? It goes back to where it was when cancelled (${row.stage.toLowerCase()}). Reason:`,
    );
    if (reason === null) return;
    if (!reason.trim()) return toast.error("A reason is required.");
    try {
      setRestoring(row.id);
      const res = await restoreCancelledTrip(row.id, reason.trim());
      toast.success(res.message || "Trip restored.");
      setReload((n) => n + 1);
    } catch (error) {
      toast.error(error.response?.data?.detail || "Failed to restore.");
    } finally {
      setRestoring(null);
    }
  };

  const allCount = Object.values(data.counts || {}).reduce((a, b) => a + b, 0);
  const pages = Math.max(1, Math.ceil(data.total / perPage));
  const input =
    "w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary/30";
  const chip = (active) =>
    `rounded-full border px-3 py-1.5 text-xs font-semibold transition-colors ${
      active ? "border-primary bg-primary/10 text-primary" : "border-border text-fg-muted hover:bg-surface-hover"
    }`;

  return (
    <div className="space-y-5">
      <SectionTabs group="Trip Management" />
      <div>
        <h1 className="text-2xl font-bold text-fg">Cancelled Trips</h1>
        <p className="mt-1 max-w-3xl text-sm text-fg-muted">
          Who cancelled each trip, when and why. A cancelled trip frees its shipment number, so
          <strong> Now on</strong> shows the trip that carries that shipment now, including any change to
          its number.
        </p>
      </div>

      <div className="flex flex-wrap items-end gap-3">
        <label className="text-xs text-fg-muted">
          Cancelled from
          <DateInput value={start} max={end || undefined} onChange={refilter(setStart)} className={`${input} mt-1 w-40`} />
        </label>
        <label className="text-xs text-fg-muted">
          To
          <DateInput value={end} min={start || undefined} onChange={refilter(setEnd)} className={`${input} mt-1 w-40`} />
        </label>
        <SearchInput value={search} onChange={setSearch} placeholder="Search trip, shipment no., driver, reason..." />
        <p className="ml-auto text-sm text-fg-muted">
          {data.total} cancelled · {data.redispatched} dispatched again
        </p>
      </div>

      <div className="flex flex-wrap gap-2">
        <button type="button" className={chip(!stage)} onClick={() => refilter(setStage)("")}>
          All {stage ? "" : allCount}
        </button>
        {STAGES.filter((s) => data.counts?.[s] || stage === s).map((s) => (
          <button key={s} type="button" className={chip(stage === s)} onClick={() => refilter(setStage)(stage === s ? "" : s)}>
            {s} {data.counts?.[s] ?? 0}
          </button>
        ))}
      </div>

      <div className={TABLE_WRAP}>
        <table className="w-full min-w-[1100px] text-sm">
          <thead className={TABLE_HEAD}>
            <tr className="text-left">
              <th className="px-4 py-3">Trip</th>
              <th className="px-4 py-3">Shipment no.</th>
              <th className="px-4 py-3">Driver</th>
              <th className="px-4 py-3">Dispatched</th>
              <th className="px-4 py-3">Cancelled by</th>
              <th className="px-4 py-3">Reason</th>
              <th className="px-4 py-3">Now on</th>
              {isSuperadmin && <th className="px-4 py-3" />}
            </tr>
          </thead>
          <tbody>
            {loading ? (
              <tr>
                <td colSpan={isSuperadmin ? 8 : 7} className="px-4 py-8 text-center text-fg-subtle">Loading...</td>
              </tr>
            ) : data.items.length === 0 ? (
              <tr>
                <td colSpan={isSuperadmin ? 8 : 7} className="px-4 py-8 text-center text-fg-subtle">
                  No cancelled trips match. Widen the dates or clear the search.
                </td>
              </tr>
            ) : (
              data.items.map((row) => (
                <tr key={row.id} className={`${TABLE_ROW} align-top`}>
                  <td className="px-4 py-3">
                    <p className="font-medium text-fg">{row.trip_code || `Trip #${row.id}`}</p>
                    {row.trip_date && <p className="text-xs text-fg-muted">{row.trip_date}</p>}
                  </td>
                  <td className="px-4 py-3 text-fg">{row.shipment_numbers.join(", ") || "--"}</td>
                  <td className="px-4 py-3 text-fg">{row.driver || "--"}</td>
                  <td className="px-4 py-3">
                    <p className="text-fg">{row.dispatched_by || "--"}</p>
                    <p className="text-xs text-fg-muted">{row.dispatched_at}</p>
                  </td>
                  <td className="px-4 py-3">
                    <StatusPill tone={STAGE_TONE[row.stage] || "neutral"}>{row.stage}</StatusPill>
                    <p className="mt-1 font-medium text-fg">{row.cancelled_by || "Not recorded"}</p>
                    {row.cancelled_at && <p className="text-xs text-fg-muted">{row.cancelled_at}</p>}
                  </td>
                  <td className="max-w-[240px] px-4 py-3 text-fg">{row.reason || <span className="text-fg-subtle">--</span>}</td>
                  <td className="px-4 py-3">
                    <NowOn leads={row.now_on} />
                  </td>
                  {isSuperadmin && (
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={() => restore(row)}
                        disabled={Boolean(row.restore_blocked) || restoring === row.id}
                        title={row.restore_blocked || "Put the trip back where it was when cancelled"}
                        className="inline-flex items-center gap-1.5 whitespace-nowrap rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-fg hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-40"
                      >
                        <RotateCcw size={14} /> {restoring === row.id ? "Restoring..." : "Restore"}
                      </button>
                      {row.restore_blocked && (
                        <p className="mt-1 max-w-[180px] text-xs text-fg-subtle">{row.restore_blocked}</p>
                      )}
                    </td>
                  )}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>

      <div className="flex flex-wrap items-center justify-between gap-3 text-sm text-fg-muted">
        <label className="flex items-center gap-2">
          Show
          <select
            value={perPage}
            onChange={(e) => refilter(setPerPage)(Number(e.target.value))}
            className="rounded-lg border border-border bg-surface px-2 py-1 text-fg"
          >
            {[10, 20, 50, 100].map((n) => (
              <option key={n} value={n}>{n}</option>
            ))}
          </select>
          per page
        </label>
        <div className="flex items-center gap-2">
          <button
            type="button"
            aria-label="Previous page"
            disabled={page <= 1}
            onClick={() => setPage((p) => p - 1)}
            className="rounded-lg border border-border p-1.5 disabled:opacity-40"
          >
            <ChevronLeft size={16} />
          </button>
          <span>
            Page {page} of {pages}
          </span>
          <button
            type="button"
            aria-label="Next page"
            disabled={page >= pages}
            onClick={() => setPage((p) => p + 1)}
            className="rounded-lg border border-border p-1.5 disabled:opacity-40"
          >
            <ChevronRight size={16} />
          </button>
        </div>
      </div>
    </div>
  );
}
