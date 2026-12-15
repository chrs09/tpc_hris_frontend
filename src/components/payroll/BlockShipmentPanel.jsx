import { useEffect, useState } from "react";
import { Ban } from "lucide-react";
import { getTripBlockStatus } from "../../api/payroll/blockedShipments";
import { askAndUnblock, confirmAndBlock, isSuperadmin } from "../../utils/payroll/blockShipment";

// Block a shipment from payroll -- superadmin only (Payroll -> Blocked
// shipments, and the trip View window on Trip Document / Trip Dashboard).
// Pay is per trip, so blocking any of a trip's shipment numbers leaves the
// whole trip out of pay runs and incentives, for driver and helpers.

// One trip's block status + Block / Unblock. Renders nothing for anyone
// but a superadmin.
export default function BlockShipmentPanel({ tripId, onChanged }) {
  const allowed = isSuperadmin();
  const [info, setInfo] = useState(null);
  const [number, setNumber] = useState("");
  const [reason, setReason] = useState("");
  const [busy, setBusy] = useState(false);

  // Bumped after a block / unblock to reload the status.
  const [reloadKey, setReloadKey] = useState(0);

  useEffect(() => {
    if (!allowed || !tripId) return undefined;
    let live = true;
    getTripBlockStatus(tripId)
      .then((data) => {
        if (!live) return;
        setInfo(data);
        setNumber((n) => n || data.shipment_numbers?.[0] || "");
      })
      .catch(() => live && setInfo(null));
    return () => {
      live = false;
    };
  }, [allowed, tripId, reloadKey]);
  const load = () => setReloadKey((k) => k + 1);

  if (!allowed || !info) return null;
  const blocked = info.blocks?.length > 0;

  const block = async () => {
    if (!number || !reason.trim()) return;
    setBusy(true);
    const ok = await confirmAndBlock({ shipmentNo: number, reason: reason.trim(), trips: [info] });
    setBusy(false);
    if (ok) {
      setReason("");
      load();
      onChanged?.();
    }
  };
  const unblock = async (b) => {
    if (await askAndUnblock(b)) {
      load();
      onChanged?.();
    }
  };

  return (
    <section className="space-y-2 rounded-xl border border-danger/30 bg-danger/5 p-3">
      <p className="flex items-center gap-1.5 text-sm font-semibold text-fg">
        <Ban size={15} className="text-danger" /> Payroll block <span className="text-xs font-normal text-fg-subtle">(superadmin only)</span>
      </p>
      {blocked ? (
        info.blocks.map((b) => (
          <div key={b.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
            <p className="text-fg">
              Shipment <span className="font-semibold">{b.shipment_no}</span> is blocked: this trip isn&apos;t paid or
              counted for incentives.
              <span className="block text-xs text-fg-muted">Reason: {b.reason}</span>
            </p>
            <button
              type="button"
              onClick={() => unblock(b)}
              className="rounded-lg border border-border bg-surface px-3 py-1.5 text-xs font-semibold text-fg hover:bg-surface-hover"
            >
              Unblock
            </button>
          </div>
        ))
      ) : (
        <div className="space-y-2">
          <p className="text-xs text-fg-muted">
            Block a shipment number to leave this whole trip out of pay runs and incentives.
          </p>
          <div className="flex flex-wrap gap-2">
            {(info.shipment_numbers || []).length > 1 && (
              <select
                aria-label="Shipment number"
                value={number}
                onChange={(e) => setNumber(e.target.value)}
                className="rounded-lg border border-border bg-background px-2 py-1.5 text-sm text-fg"
              >
                {info.shipment_numbers.map((n) => (
                  <option key={n} value={n}>
                    {n}
                  </option>
                ))}
              </select>
            )}
            <input
              aria-label="Reason for blocking"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              maxLength={1000}
              placeholder="Reason (required), e.g. duplicate entry"
              className="min-w-0 flex-1 rounded-lg border border-border bg-background px-2.5 py-1.5 text-sm text-fg"
            />
            <button
              type="button"
              onClick={block}
              disabled={busy || !number || !reason.trim()}
              className="rounded-lg bg-danger px-3 py-1.5 text-xs font-semibold text-white disabled:opacity-50"
            >
              {busy ? "Blocking..." : `Block ${(info.shipment_numbers || []).length > 1 ? "" : number}`.trim()}
            </button>
          </div>
        </div>
      )}
    </section>
  );
}
