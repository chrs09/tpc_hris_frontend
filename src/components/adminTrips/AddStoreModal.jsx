import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import SearchSelect from "../SearchSelect";
import { getStores } from "../../api/adminTripManagement/stores";
import { addTripStore } from "../../api/adminTripManagement/trips";

// Trip details / Active Trips -> Add store: a store was left off the
// dispatch. The coordinator (or whoever dispatched the trip) adds it to
// the end of the route while the trip is assigned or in progress, with
// its own shipment number if it has one. The driver's app checks in
// there like any other stop. Logged with the reason. See add_trip_store
// in app/api/admin/trips.py.
export default function AddStoreModal({ trip, onClose, onAdded }) {
  const onTrip = useMemo(() => new Set(trip.store_ids || []), [trip.store_ids]);
  const [stores, setStores] = useState([]);
  const [store, setStore] = useState(null);
  const [shipment, setShipment] = useState("");
  const [reason, setReason] = useState("");
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getStores()
      .then((res) => {
        if (cancelled) return;
        setStores(Array.isArray(res.data) ? res.data : res.data?.items || []);
      })
      .catch(() => !cancelled && toast.error("Couldn't load the stores."));
    return () => {
      cancelled = true;
    };
  }, []);

  // Customer stores not on the trip yet (no hubs).
  const options = useMemo(
    () =>
      stores
        .filter((s) => !onTrip.has(s.id) && !s.is_hub)
        .sort((a, b) => (a.name || "").localeCompare(b.name || "")),
    [stores, onTrip],
  );

  const shipmentOk = !shipment.trim() || /^\d{8}$/.test(shipment.trim());

  const save = async () => {
    if (!store || !reason.trim() || !shipmentOk) return;
    try {
      setSaving(true);
      const res = await addTripStore(trip.id, store.id, shipment.trim() || null, reason.trim());
      toast.success(res.data?.message || "Store added.");
      await onAdded?.();
      onClose();
    } catch (error) {
      toast.error(error.response?.data?.detail || "Couldn't add the store.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[70] flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && !saving && onClose()}
    >
      <div className="w-full max-w-lg rounded-t-2xl border border-border bg-surface text-fg sm:rounded-2xl">
        <div className="border-b border-border px-5 py-4">
          <h2 className="text-lg font-bold">Add store</h2>
          <p className="text-xs text-fg-subtle">
            {[trip.trip_code, trip.driver_name].filter(Boolean).join(" · ")}
          </p>
        </div>

        <div className="space-y-4 px-5 py-4">
          {trip.store_names?.length > 0 && (
            <div>
              <p className="mb-1 text-xs font-medium text-fg-subtle">Stores on this trip</p>
              <ol className="space-y-0.5 text-sm">
                {trip.store_names.map((name, i) => (
                  <li key={`${name}-${i}`} className="truncate">
                    <span className="mr-2 text-xs tabular-nums text-fg-subtle">{i + 1}.</span>
                    {name}
                  </li>
                ))}
                <li className="font-semibold text-primary">
                  <span className="mr-2 text-xs tabular-nums">{trip.store_names.length + 1}.</span>
                  {store ? store.name : "New store"}
                </li>
              </ol>
            </div>
          )}

          <div>
            <span className="mb-1.5 block text-xs font-medium text-fg-subtle">Store to add</span>
            <SearchSelect
              value={store}
              options={options}
              onChange={setStore}
              placeholder="Search a store"
              getOptionLabel={(s) => (s ? [s.name, s.area].filter(Boolean).join(" · ") : "")}
              getOptionValue={(s) => String(s?.id)}
            />
          </div>

          <div>
            <label htmlFor="add-store-shipment" className="mb-1.5 block text-xs font-medium text-fg-subtle">
              Shipment number for this store <span className="font-normal">(optional)</span>
            </label>
            <input
              id="add-store-shipment"
              value={shipment}
              onChange={(e) => setShipment(e.target.value.replace(/\D/g, "").slice(0, 8))}
              inputMode="numeric"
              placeholder="8 digits -- leave blank if it's on an existing shipment"
              className={`w-full rounded-lg border bg-background p-2.5 text-sm text-fg ${
                shipmentOk ? "border-border" : "border-danger"
              }`}
            />
            {!shipmentOk && (
              <p className="mt-1 text-xs text-danger">Shipment numbers are exactly 8 digits.</p>
            )}
          </div>

          <div>
            <label htmlFor="add-store-reason" className="mb-1.5 block text-xs font-medium text-fg-subtle">
              Reason
            </label>
            <textarea
              id="add-store-reason"
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              rows={2}
              maxLength={500}
              placeholder="e.g. Forgot to include this store at dispatch."
              className="w-full rounded-lg border border-border bg-background p-2.5 text-sm text-fg"
            />
          </div>

          <p className="text-xs text-fg-subtle">
            It&apos;s added as the last stop. The driver&apos;s app picks it up on its next refresh
            and checks in there like any other store.
          </p>
        </div>

        <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-xl border border-border px-4 py-2 text-sm font-medium text-fg-muted hover:bg-surface-hover"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving || !store || !reason.trim() || !shipmentOk}
            className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
          >
            {saving ? "Adding..." : "Add store"}
          </button>
        </div>
      </div>
    </div>
  );
}
