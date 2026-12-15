import { useCallback, useEffect, useState } from "react";
import { Navigate } from "react-router-dom";
import { Ban, Search } from "lucide-react";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import { TABLE_WRAP, TABLE_HEAD, TABLE_ROW } from "../../components/ui/table/tableStyles";
import { getBlockedShipments, lookupShipment } from "../../api/payroll/blockedShipments";
import { askAndUnblock, confirmAndBlock, isSuperadmin } from "../../utils/payroll/blockShipment";

// Payroll -> Blocked shipments (superadmin only). A blocked shipment
// number's whole trip is left out of every pay run and of incentives, for
// the driver and all helpers. Payroll staff see no note -- the trip just
// isn't counted; every block / unblock is kept with its reason.

const RUN_STYLE = {
  final: "bg-danger/10 text-danger",
  generated: "bg-warning/15 text-warning",
};

const inputCls =
  "w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary/30";

const crewOf = (t) => [t.driver_name && `${t.driver_name} (driver)`, ...(t.helpers || [])].filter(Boolean).join(", ");

function PayRuns({ trips }) {
  const runs = trips.flatMap((t) => t.pay_runs || []);
  if (!runs.length) return <span className="text-xs text-fg-subtle">Not in a generated run</span>;
  return (
    <ul className="space-y-1">
      {runs.map((r) => (
        <li key={`${r.department}-${r.cutoff_period}`} className="text-xs">
          <span className={`rounded-full px-2 py-0.5 font-semibold ${RUN_STYLE[r.stage]}`}>
            {r.stage === "final" ? "Already paid / approved" : "Regenerate"}
          </span>
          <span className="block text-fg-muted">
            {r.department} · {r.period}
          </span>
        </li>
      ))}
    </ul>
  );
}

export default function BlockedShipmentsPage() {
  const allowed = isSuperadmin();
  const [blocks, setBlocks] = useState([]);
  const [loading, setLoading] = useState(true);
  const [query, setQuery] = useState("");
  const [found, setFound] = useState(null);
  const [finding, setFinding] = useState(false);
  const [number, setNumber] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    try {
      setBlocks((await getBlockedShipments()).blocks || []);
    } catch {
      setBlocks([]);
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    if (allowed) load();
  }, [allowed, load]);

  if (!allowed) return <Navigate to="/dashboard" replace />;

  const find = async (e) => {
    e?.preventDefault();
    const q = query.trim();
    if (!q) return;
    setFinding(true);
    try {
      const data = await lookupShipment(q);
      setFound(data);
      // The typed number when a trip carries it exactly, else that trip's first.
      const exact = data.trips.find((t) => (t.shipment_numbers || []).includes(q));
      setNumber(exact ? q : data.trips[0]?.shipment_numbers?.[0] || q);
    } catch {
      setFound({ query: q, trips: [] });
      setNumber(q);
    } finally {
      setFinding(false);
    }
  };

  const target = found?.trips.filter((t) => (t.shipment_numbers || []).includes(number)) || [];
  const alreadyBlocked = blocks.some((b) => b.shipment_no === number);

  const block = async () => {
    if (!number || !reason.trim() || alreadyBlocked) return;
    setBusy(true);
    const ok = await confirmAndBlock({ shipmentNo: number, reason: reason.trim(), trips: target });
    setBusy(false);
    if (ok) {
      setReason("");
      setFound(null);
      setQuery("");
      await load();
    }
  };

  return (
    <div className="space-y-5">
      <SectionTabs group="Payroll" />

      <div>
        <h1 className="text-2xl font-bold text-fg">Blocked shipments</h1>
        <p className="mt-1 text-sm text-fg-subtle">
          A blocked shipment&apos;s whole trip is left out of every pay run and of incentives, for the driver and every
          helper. Superadmin only.
        </p>
      </div>

      {/* BLOCK A SHIPMENT */}
      <section className="space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
        <h2 className="text-base font-semibold text-fg">Block a shipment</h2>
        <form onSubmit={find} className="flex flex-wrap items-end gap-2">
          <div className="min-w-0 flex-1 sm:max-w-md">
            <label htmlFor="block-q" className="mb-1 block text-xs font-medium text-fg-subtle">
              Shipment no. or trip code
            </label>
            <div className="relative">
              <Search size={15} className="absolute left-3 top-1/2 -translate-y-1/2 text-fg-subtle" />
              <input
                id="block-q"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="e.g. 32360557"
                className={`${inputCls} pl-9`}
              />
            </div>
          </div>
          <button
            type="submit"
            disabled={!query.trim() || finding}
            className="rounded-xl border border-border px-4 py-2.5 text-sm font-semibold text-fg hover:bg-surface-hover disabled:opacity-50"
          >
            {finding ? "Finding..." : "Find"}
          </button>
        </form>

        {found && (
          <div className="space-y-3">
            {found.trips.length === 0 ? (
              <p className="rounded-xl bg-surface-hover px-3 py-2 text-sm text-fg-muted">
                No trip carries &ldquo;{found.query}&rdquo; yet. You can still block the number: the trip that carries it
                later won&apos;t be paid.
              </p>
            ) : (
              found.trips.map((t) => (
                <div key={t.trip_id} className="rounded-xl border border-border p-3 text-sm">
                  <div className="flex flex-wrap items-start justify-between gap-2">
                    <div>
                      <p className="font-semibold text-fg">{t.trip_code || `Trip #${t.trip_id}`}</p>
                      <p className="text-xs text-fg-subtle">
                        {[t.trip_date, t.trip_category, t.trip_status].filter(Boolean).join(" · ")}
                      </p>
                    </div>
                    {t.blocks.length > 0 && (
                      <span className="rounded-full bg-danger/10 px-2 py-0.5 text-xs font-semibold text-danger">
                        Blocked ({t.blocks.map((b) => b.shipment_no).join(", ")})
                      </span>
                    )}
                  </div>
                  <p className="mt-2 text-fg-muted">Crew: {crewOf(t) || "-"}</p>
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {(t.shipment_numbers || []).map((n) => (
                      <button
                        key={n}
                        type="button"
                        onClick={() => setNumber(n)}
                        className={`rounded-full border px-2.5 py-1 text-xs font-semibold ${
                          number === n ? "border-danger bg-danger/10 text-danger" : "border-border text-fg-muted"
                        }`}
                      >
                        {n}
                      </button>
                    ))}
                  </div>
                  <div className="mt-2">
                    <PayRuns trips={[t]} />
                  </div>
                </div>
              ))
            )}

            <div className="flex flex-wrap items-end gap-2">
              <div className="min-w-0 flex-1">
                <label htmlFor="block-reason" className="mb-1 block text-xs font-medium text-fg-subtle">
                  Reason for blocking {number} (required, kept on record)
                </label>
                <input
                  id="block-reason"
                  value={reason}
                  onChange={(e) => setReason(e.target.value)}
                  maxLength={1000}
                  placeholder="e.g. Duplicate of shipment 32360558, wrong input"
                  className={inputCls}
                />
              </div>
              <button
                type="button"
                onClick={block}
                disabled={busy || !number || !reason.trim() || alreadyBlocked}
                title={alreadyBlocked ? `${number} is already blocked` : undefined}
                className="inline-flex items-center gap-1.5 rounded-xl bg-danger px-4 py-2.5 text-sm font-semibold text-white disabled:opacity-50"
              >
                <Ban size={15} /> {busy ? "Blocking..." : "Block from payroll"}
              </button>
            </div>
            {alreadyBlocked && <p className="text-xs text-warning">{number} is already blocked (see below).</p>}
          </div>
        )}
      </section>

      {/* BLOCKED NOW */}
      <section className="space-y-2">
        <h2 className="text-base font-semibold text-fg">
          Blocked now <span className="font-normal text-fg-subtle">({blocks.length})</span>
        </h2>
        {loading ? (
          <p className="rounded-2xl border border-border bg-surface p-6 text-sm text-fg-subtle">Loading...</p>
        ) : blocks.length === 0 ? (
          <p className="rounded-2xl border border-dashed border-border px-4 py-8 text-center text-sm text-fg-subtle">
            No shipments are blocked. Find one above to block it.
          </p>
        ) : (
          <div className={TABLE_WRAP}>
            <table className="w-full min-w-[960px] text-sm">
              <thead className={TABLE_HEAD}>
                <tr className="text-left">
                  <th className="px-4 py-3">Shipment</th>
                  <th className="px-4 py-3">Trip</th>
                  <th className="px-4 py-3">Crew</th>
                  <th className="px-4 py-3">Blocked</th>
                  <th className="px-4 py-3">Reason</th>
                  <th className="px-4 py-3">Pay runs</th>
                  <th className="px-4 py-3" />
                </tr>
              </thead>
              <tbody>
                {blocks.map((b) => (
                  <tr key={b.id} className={`${TABLE_ROW} align-top`}>
                    <td className="px-4 py-3 font-semibold text-fg">{b.shipment_no}</td>
                    <td className="px-4 py-3 text-fg-muted">
                      {b.trips.length
                        ? b.trips.map((t) => (
                            <span key={t.trip_id} className="block">
                              {t.trip_code || `#${t.trip_id}`}
                              <span className="block text-xs text-fg-subtle">{t.trip_date}</span>
                            </span>
                          ))
                        : <span className="text-xs text-fg-subtle">No trip yet</span>}
                    </td>
                    <td className="max-w-[220px] px-4 py-3 text-fg-muted">{b.trips.map(crewOf).join("; ") || "-"}</td>
                    <td className="whitespace-nowrap px-4 py-3 text-fg-muted">
                      {b.blocked_by || "-"}
                      <span className="block text-xs text-fg-subtle">{b.blocked_at}</span>
                    </td>
                    <td className="max-w-[240px] px-4 py-3 text-fg-muted">{b.reason}</td>
                    <td className="px-4 py-3">
                      <PayRuns trips={b.trips} />
                    </td>
                    <td className="px-4 py-3 text-right">
                      <button
                        type="button"
                        onClick={async () => (await askAndUnblock(b)) && load()}
                        className="rounded-lg border border-border px-3 py-1.5 text-xs font-semibold text-fg hover:bg-surface-hover"
                      >
                        Unblock
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>
    </div>
  );
}
