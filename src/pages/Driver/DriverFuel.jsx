import { useCallback, useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { Camera, Car, Clock, Fuel, Lock, RefreshCw } from "lucide-react";
import SearchSelect from "../../components/SearchSelect";
import { confirmDialog } from "../../components/ui/dialog/dialogService";
import {
  cancelMyFuelCode,
  cancelMyFuelRequest,
  createMyFuelRequest,
  getFuelUnitOptions,
  getMyFuelRequests,
  submitMyFuelReceipt,
} from "../../api/fuelRequests";

// Driver web: Fuel -- same flow as the phone app's Fuel tab
// (tytan_mobile/src/app/driver/fuel.tsx): send the odometer photo +
// reading + city -> (heads approve, if any) -> the coordinator issues a
// fuel code + liters -> upload the receipt with actual liters / price ->
// the coordinator confirms it. Backend: app/api/fuel_requests.py.

const OPEN_STATUSES = ["pending", "issued", "returned", "receipt_submitted"];

const STATUS_META = {
  pending: ["Waiting for Fuel Code", "bg-warning/15 text-warning"],
  issued: ["Fuel Code Issued", "bg-primary/15 text-primary"],
  returned: ["Receipt Sent Back", "bg-danger/15 text-danger"],
  receipt_submitted: ["Receipt Submitted", "bg-violet-500/15 text-violet-600 dark:text-violet-400"],
  completed: ["Completed", "bg-success/15 text-success"],
  declined: ["Declined", "bg-danger/15 text-danger"],
  cancelled: ["Cancelled", "bg-surface-active text-fg-subtle"],
  receipt_overdue: ["Receipt Overdue", "bg-danger/15 text-danger"],
  expired: ["Code Expired", "bg-surface-active text-fg-subtle"],
  code_cancelled: ["Code Cancelled", "bg-surface-active text-fg-subtle"],
};

const STEPS = ["Requested", "Fuel Code", "Receipt", "Completed"];
const stepIndex = (status) =>
  status === "pending" ? 0 : status === "issued" || status === "returned" ? 1 : status === "receipt_submitted" ? 2 : 3;

// Digits with at most one "." and 2 decimals.
const toDecimal = (text, maxInt) => {
  const cleaned = text.replace(/[^0-9.]/g, "");
  const [whole, ...rest] = cleaned.split(".");
  const intPart = whole.slice(0, maxInt);
  return rest.length ? `${intPart}.${rest.join("").slice(0, 2)}` : intPart;
};
const positive = (v) => v.trim() !== "" && Number(v) > 0;
const peso = (v) =>
  `₱${Number(v).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const errorOf = (err, fallback) =>
  typeof err?.response?.data?.detail === "string" ? err.response.data.detail : fallback;
const unitLabel = (u) => (u ? u.plate_number || u.unit_code || `Unit #${u.id}` : "");

function StatusPill({ status }) {
  const [label, cls] = STATUS_META[status] || [status, "bg-surface-active text-fg-subtle"];
  return <span className={`shrink-0 rounded-full px-2.5 py-1 text-xs font-semibold ${cls}`}>{label}</span>;
}

function Notice({ tone = "warning", children }) {
  const cls = {
    warning: "border-warning/30 bg-warning/10 text-warning",
    danger: "border-danger/30 bg-danger/10 text-danger",
    info: "border-primary/30 bg-primary/10 text-primary",
  }[tone];
  return <div className={`rounded-xl border px-3 py-2.5 text-sm ${cls}`}>{children}</div>;
}

// Photo taken with the camera (phones open the camera directly).
function PhotoPick({ id, label, file, onPick }) {
  const preview = useMemo(() => (file ? URL.createObjectURL(file) : null), [file]);
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview]);
  return (
    <label
      htmlFor={id}
      className={`flex cursor-pointer flex-col items-center justify-center gap-2 overflow-hidden rounded-xl border-2 border-dashed text-sm ${
        file ? "border-primary/40" : "border-border text-fg-muted hover:bg-surface-hover"
      } ${file ? "" : "h-36"}`}
    >
      {file ? (
        <div className="relative w-full">
          <img src={preview} alt="" className="max-h-64 w-full object-contain" />
          <span className="absolute bottom-2 right-2 inline-flex items-center gap-1 rounded-full bg-black/60 px-2.5 py-1 text-xs text-white">
            <Camera size={12} /> Retake
          </span>
        </div>
      ) : (
        <>
          <Camera size={24} />
          {label}
        </>
      )}
      <input
        id={id}
        type="file"
        accept="image/*"
        capture="environment"
        className="hidden"
        onChange={(e) => {
          const f = e.target.files?.[0];
          if (f) onPick(f);
          e.target.value = "";
        }}
      />
    </label>
  );
}

const Info = ({ label, value }) =>
  value == null || value === "" ? null : (
    <div className="min-w-0">
      <p className="text-xs text-fg-subtle">{label}</p>
      <p className="break-words text-sm font-medium text-fg">{value}</p>
    </div>
  );

const inputCls =
  "w-full rounded-lg border border-border bg-background px-3 py-2.5 text-sm text-fg outline-none focus:border-primary focus:ring-2 focus:ring-primary/20";

export default function DriverFuel() {
  const [requests, setRequests] = useState([]);
  const [options, setOptions] = useState(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);

  // New request
  const [odoPhoto, setOdoPhoto] = useState(null);
  const [odometer, setOdometer] = useState("");
  const [city, setCity] = useState("");
  const [note, setNote] = useState("");
  const [pickedUnit, setPickedUnit] = useState(null);
  const [forYard, setForYard] = useState(false);
  const [pickedYard, setPickedYard] = useState(null);

  // Receipt per open request; cancel-code reason
  const [receipts, setReceipts] = useState({});
  const receiptOf = (id) => receipts[id] || { photo: null, liters: "", price: "" };
  const setReceipt = (id, patch) =>
    setReceipts((prev) => ({ ...prev, [id]: { ...receiptOf(id), ...prev[id], ...patch } }));
  const [cancellingId, setCancellingId] = useState(null);
  const [cancelReason, setCancelReason] = useState("");

  const load = useCallback(async () => {
    try {
      const [mine, opts] = await Promise.all([
        getMyFuelRequests(),
        getFuelUnitOptions().catch(() => null),
      ]);
      setRequests(Array.isArray(mine) ? mine : []);
      setOptions(opts);
      setPickedUnit((prev) => (opts?.mode === "pick" && opts.choices.some((c) => c.id === prev?.id) ? prev : null));
      setPickedYard((prev) => (opts?.yard?.choices.some((c) => c.id === prev?.id) ? prev : null));
    } catch (err) {
      toast.error(errorOf(err, "Couldn't load your fuel requests."));
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const open = requests.filter((r) => OPEN_STATUSES.includes(r.status));
  const ownOpen = open.find((r) => !r.for_yard) || null;
  const yardAllowed = Boolean(options?.yard?.allowed);
  const showForm = !ownOpen || yardAllowed;
  const yardMode = yardAllowed && (forYard || Boolean(ownOpen));
  const history = requests.filter((r) => !OPEN_STATUSES.includes(r.status) && r.status !== "completed");
  const completed = requests.filter((r) => r.status === "completed").slice(0, 5);

  const lockedUnit = !yardMode && options && options.mode !== "pick" ? options.unit : null;
  const unitReady = yardMode ? Boolean(pickedYard) : Boolean(lockedUnit) || Boolean(pickedUnit);
  const requestReady = Boolean(odoPhoto) && Boolean(odometer.trim()) && unitReady && Boolean(city.trim());

  const sendRequest = async () => {
    if (!requestReady) return;
    try {
      setBusy(true);
      await createMyFuelRequest({
        vehicleUnitId: yardMode ? pickedYard?.id : options?.mode === "pick" ? pickedUnit?.id : null,
        forYard: yardMode,
        city: city.trim(),
        odometerReading: odometer.trim(),
        note,
        odoPhoto,
      });
      setOdoPhoto(null);
      setOdometer("");
      setCity("");
      setNote("");
      setPickedUnit(null);
      setPickedYard(null);
      setForYard(false);
      toast.success("Fuel request sent. Your fuel code will show here once it's issued.");
      await load();
    } catch (err) {
      toast.error(errorOf(err, "Couldn't send the fuel request."));
    } finally {
      setBusy(false);
    }
  };

  const sendReceipt = async (req) => {
    const r = receiptOf(req.id);
    if (!r.photo || !positive(r.liters) || !positive(r.price)) return;
    try {
      setBusy(true);
      await submitMyFuelReceipt(req.id, { photo: r.photo, actualLiters: r.liters.trim(), actualPrice: r.price.trim() });
      setReceipt(req.id, { photo: null, liters: "", price: "" });
      toast.success("Receipt sent. The coordinator will confirm it.");
      await load();
    } catch (err) {
      toast.error(errorOf(err, "Couldn't send the receipt."));
      await load();
    } finally {
      setBusy(false);
    }
  };

  const cancelRequest = async (req) => {
    if (!(await confirmDialog("Cancel this fuel request?"))) return;
    try {
      setBusy(true);
      await cancelMyFuelRequest(req.id);
      await load();
    } catch (err) {
      toast.error(errorOf(err, "Couldn't cancel the request."));
    } finally {
      setBusy(false);
    }
  };

  const cancelCode = async (req) => {
    if (!cancelReason.trim()) return;
    try {
      setBusy(true);
      await cancelMyFuelCode(req.id, cancelReason.trim());
      setCancellingId(null);
      setCancelReason("");
      toast.success("Code cancelled. You can request a new fuel code.");
      await load();
    } catch (err) {
      toast.error(errorOf(err, "Couldn't cancel the code."));
    } finally {
      setBusy(false);
    }
  };

  const renderOpen = (req) => {
    const current = stepIndex(req.status);
    const needsReceipt = req.status === "issued" || req.status === "returned";
    const r = receiptOf(req.id);
    const waitingFrom = req.approval_steps?.find((s) => s.state === "current")?.name;
    return (
      <section key={req.id} className="space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
        <div className="flex items-start justify-between gap-3">
          <h2 className="font-semibold text-fg">
            {req.for_yard ? `Yard unit · ${req.plate_number}` : "Current request"}
          </h2>
          <StatusPill status={req.code_expired ? "receipt_overdue" : req.status} />
        </div>

        {/* Stepper */}
        <ol className="grid grid-cols-4 gap-1">
          {STEPS.map((step, i) => {
            const done = i < current || req.status === "completed";
            const active = i === current;
            return (
              <li key={step} className="flex flex-col items-center gap-1 text-center">
                <span
                  className={`flex h-7 w-7 items-center justify-center rounded-full text-xs font-bold ${
                    done
                      ? "bg-success text-white"
                      : active
                        ? "bg-primary text-primary-foreground"
                        : "bg-surface-active text-fg-subtle"
                  }`}
                >
                  {done ? "✓" : i + 1}
                </span>
                <span className={`text-[11px] ${done || active ? "font-semibold text-fg" : "text-fg-subtle"}`}>{step}</span>
              </li>
            );
          })}
        </ol>

        <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
          <Info label="Plate number" value={req.plate_number} />
          <Info
            label="Odometer"
            value={req.odometer_reading != null ? `${Number(req.odometer_reading).toLocaleString()} km` : null}
          />
          <Info label="City" value={req.city} />
          <Info label="Requested" value={req.created_at} />
          <Info label="Your note" value={req.driver_note} />
        </div>

        {req.status === "pending" && (
          <>
            <Notice>
              <Clock size={14} className="mr-1.5 inline" />
              {req.awaiting_approval
                ? `Waiting for approval${waitingFrom ? ` from ${waitingFrom}` : ""}. Your fuel code comes after.`
                : "Waiting for the coordinator to issue your fuel code."}
            </Notice>
            <button
              type="button"
              disabled={busy}
              onClick={() => cancelRequest(req)}
              className="w-full rounded-xl border border-danger/40 py-2.5 text-sm font-semibold text-danger hover:bg-danger/10 disabled:opacity-50"
            >
              Cancel request
            </button>
          </>
        )}

        {req.fuel_code && (
          <div className="flex items-stretch overflow-hidden rounded-xl border border-primary/30 bg-primary/5">
            <div className="min-w-0 flex-1 p-3">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-fg-subtle">Fuel code</p>
              <p className="select-all break-all font-mono text-2xl font-bold tracking-wider text-primary">
                {req.fuel_code}
              </p>
            </div>
            <div className="border-l border-primary/20 p-3 text-center">
              <p className="text-[11px] font-semibold uppercase tracking-wider text-fg-subtle">Liters</p>
              <p className="text-2xl font-bold text-fg">{req.liters ?? "-"}</p>
            </div>
          </div>
        )}
        {req.issued_by && (
          <p className="text-xs text-fg-subtle">
            Issued by {req.issued_by} · {req.issued_at}
          </p>
        )}
        {req.code_expired ? (
          <Notice tone="danger">
            This code expired on {req.code_expires_at}. If you used it, upload the receipt below. If you
            didn&apos;t, click &quot;I didn&apos;t use this code&quot;. You can&apos;t request a new code until then.
          </Notice>
        ) : (
          req.status === "issued" &&
          req.code_expires_at && (
            <Notice>
              Use this code before {req.code_expires_at}. Once used, upload the receipt, even after it expires.
            </Notice>
          )
        )}
        {req.status === "returned" && req.note && <Notice tone="danger">Receipt sent back: {req.note}</Notice>}

        {needsReceipt && (
          <div className="space-y-3">
            <p className="text-sm font-medium text-fg">After fueling, take a photo of the receipt</p>
            <PhotoPick
              id={`fuel-receipt-${req.id}`}
              label="Take receipt photo"
              file={r.photo}
              onPick={(photo) => setReceipt(req.id, { photo })}
            />
            <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
              <div>
                <label htmlFor={`fuel-liters-${req.id}`} className="mb-1 block text-xs font-medium text-fg-muted">
                  Actual liters (from receipt)
                </label>
                <input
                  id={`fuel-liters-${req.id}`}
                  inputMode="decimal"
                  value={r.liters}
                  onChange={(e) => setReceipt(req.id, { liters: toDecimal(e.target.value, 4) })}
                  placeholder={req.liters != null ? `e.g. ${req.liters}` : "e.g. 50.25"}
                  className={inputCls}
                />
              </div>
              <div>
                <label htmlFor={`fuel-price-${req.id}`} className="mb-1 block text-xs font-medium text-fg-muted">
                  Actual price (₱ total from receipt)
                </label>
                <input
                  id={`fuel-price-${req.id}`}
                  inputMode="decimal"
                  value={r.price}
                  onChange={(e) => setReceipt(req.id, { price: toDecimal(e.target.value, 7) })}
                  placeholder="e.g. 3250.00"
                  className={inputCls}
                />
              </div>
            </div>
            <button
              type="button"
              disabled={busy || !r.photo || !positive(r.liters) || !positive(r.price)}
              onClick={() => sendReceipt(req)}
              className="w-full rounded-xl bg-primary py-2.5 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
            >
              {busy ? "Sending..." : "Send receipt"}
            </button>
          </div>
        )}

        {req.status === "issued" &&
          (cancellingId === req.id ? (
            <div className="space-y-2 rounded-xl border border-border p-3">
              <label htmlFor={`fuel-cancel-${req.id}`} className="block text-sm font-medium text-fg">
                {req.code_expired ? "Why wasn't this code used?" : "Why are you cancelling this code?"}
              </label>
              <textarea
                id={`fuel-cancel-${req.id}`}
                value={cancelReason}
                onChange={(e) => setCancelReason(e.target.value.slice(0, 500))}
                rows={2}
                placeholder="e.g. Changed to another unit"
                className={inputCls}
              />
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => {
                    setCancellingId(null);
                    setCancelReason("");
                  }}
                  className="flex-1 rounded-xl border border-border py-2 text-sm font-medium text-fg-muted hover:bg-surface-hover"
                >
                  Keep code
                </button>
                <button
                  type="button"
                  disabled={busy || !cancelReason.trim()}
                  onClick={() => cancelCode(req)}
                  className="flex-1 rounded-xl border border-danger/40 py-2 text-sm font-semibold text-danger hover:bg-danger/10 disabled:opacity-50"
                >
                  {req.code_expired ? "Not used" : "Cancel code"}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={busy}
              onClick={() => {
                setCancellingId(req.id);
                setCancelReason("");
              }}
              className="w-full rounded-xl border border-danger/40 py-2.5 text-sm font-semibold text-danger hover:bg-danger/10 disabled:opacity-50"
            >
              {req.code_expired ? "I didn't use this code" : "Cancel code"}
            </button>
          ))}

        {(req.actual_liters != null || req.actual_price != null) && (
          <div className="grid grid-cols-2 gap-3">
            <Info label="Actual liters" value={req.actual_liters != null ? `${req.actual_liters} L` : null} />
            <Info label="Actual price" value={req.actual_price != null ? peso(req.actual_price) : null} />
          </div>
        )}
        {req.status === "receipt_submitted" && (
          <Notice tone="info">
            Receipt sent {req.receipt_submitted_at}. Waiting for the coordinator to confirm it.
          </Notice>
        )}
      </section>
    );
  };

  const renderForm = () => (
    <section className="space-y-4 rounded-2xl border border-border bg-surface p-4 sm:p-5">
      <div>
        <h2 className="font-semibold text-fg">Request fuel</h2>
        <p className="mt-0.5 text-sm text-fg-muted">
          Send a photo of the odometer, its reading, the plate number and city. The coordinator will send back a
          fuel code.
        </p>
      </div>

      {yardAllowed && (
        <div>
          <p className="mb-1.5 text-xs font-medium text-fg-muted">Fuel for</p>
          <div className="grid grid-cols-2 gap-1 rounded-xl bg-surface-hover p-1">
            {[
              { key: false, label: "My unit", disabled: Boolean(ownOpen) },
              { key: true, label: "Yard truck (no driver)", disabled: false },
            ].map((opt) => (
              <button
                key={String(opt.key)}
                type="button"
                disabled={opt.disabled}
                onClick={() => setForYard(opt.key)}
                className={`rounded-lg py-2 text-sm font-medium disabled:opacity-40 ${
                  yardMode === opt.key ? "bg-surface text-fg shadow-sm ring-1 ring-border" : "text-fg-muted"
                }`}
              >
                {opt.label}
              </button>
            ))}
          </div>
          {ownOpen && (
            <p className="mt-1.5 text-xs text-fg-subtle">
              Your own unit already has a request in progress. You can still request fuel for yard trucks.
            </p>
          )}
        </div>
      )}

      <div>
        <p className="mb-1.5 text-xs font-medium text-fg-muted">Odometer photo</p>
        <PhotoPick id="fuel-odo-photo" label="Take odometer photo" file={odoPhoto} onPick={setOdoPhoto} />
      </div>

      <div>
        <label htmlFor="fuel-odometer" className="mb-1 block text-xs font-medium text-fg-muted">
          Odometer reading (km)
        </label>
        <input
          id="fuel-odometer"
          inputMode="numeric"
          value={odometer}
          onChange={(e) => setOdometer(e.target.value.replace(/[^0-9]/g, "").slice(0, 7))}
          placeholder="e.g. 125430"
          className={inputCls}
        />
      </div>

      {yardMode ? (
        <div>
          <p className="mb-1.5 text-xs font-medium text-fg-muted">Yard truck you&apos;re fueling</p>
          {options?.yard?.choices?.length ? (
            <SearchSelect
              value={pickedYard}
              options={options.yard.choices}
              onChange={setPickedYard}
              placeholder="Select a truck with no driver"
              getOptionLabel={(u) =>
                u ? [unitLabel(u), u.description, u.status !== "available" ? u.status_label : null].filter(Boolean).join(" · ") : ""
              }
              getOptionValue={(u) => String(u?.id)}
            />
          ) : (
            <p className="text-sm text-fg-subtle">
              No yard trucks to fuel right now. Every unit without a driver already has a fuel request in progress.
            </p>
          )}
          <p className="mt-1.5 text-xs text-fg-subtle">Goes to your head for approval, then the coordinator sends the fuel code.</p>
        </div>
      ) : lockedUnit ? (
        <div>
          <p className="mb-1.5 text-xs font-medium text-fg-muted">Plate number</p>
          <div className="flex items-center gap-3 rounded-lg border border-border bg-surface-hover px-3 py-2.5">
            <Car size={18} className="text-primary" />
            <div className="min-w-0 flex-1">
              <p className="font-semibold text-fg">{lockedUnit.plate_number}</p>
              <p className="text-xs text-fg-subtle">
                {options.mode === "trip" ? `From Trip Dispatch · trip ${options.trip_code || ""}`.trim() : "Your assigned unit"}
                {lockedUnit.unit_code ? ` · ${lockedUnit.unit_code}` : ""}
              </p>
            </div>
            <Lock size={15} className="text-fg-subtle" />
          </div>
          {options.mode === "trip" && options.assigned_unit && (
            <p className="mt-1.5 text-xs text-fg-subtle">
              Your unit {options.assigned_unit.plate_number} is{" "}
              {(options.assigned_unit.status_label || "not available").toLowerCase()}
              {options.assigned_unit.status_reason ? ` (${options.assigned_unit.status_reason})` : ""}, so the unit
              from your dispatched trip is used.
            </p>
          )}
        </div>
      ) : (
        <div className="space-y-2">
          {options?.reason && (
            <Notice tone="danger">
              {options.assigned_unit
                ? `${options.reason}. Pick the unit you're using instead.`
                : "No unit is assigned to you yet. Pick the unit you're using."}
            </Notice>
          )}
          <p className="text-xs font-medium text-fg-muted">Unit you&apos;re fueling</p>
          {options?.choices?.length ? (
            <SearchSelect
              value={pickedUnit}
              options={options.choices}
              onChange={setPickedUnit}
              placeholder="Select an available unit"
              getOptionLabel={(u) =>
                u
                  ? [
                      unitLabel(u),
                      u.description,
                      u.assigned_driver_name ? `${u.assigned_driver_name}'s unit` : "No assigned driver",
                    ]
                      .filter(Boolean)
                      .join(" · ")
                  : ""
              }
              getOptionValue={(u) => String(u?.id)}
            />
          ) : (
            <p className="text-sm text-fg-subtle">
              {options
                ? "No available units right now. Ask your coordinator to assign you a unit."
                : "Couldn't load your units. Click Refresh."}
            </p>
          )}
        </div>
      )}

      <div>
        <label htmlFor="fuel-city" className="mb-1 block text-xs font-medium text-fg-muted">
          City
        </label>
        <input id="fuel-city" value={city} onChange={(e) => setCity(e.target.value)} placeholder="e.g. Cebu City" className={inputCls} />
      </div>

      <div>
        <label htmlFor="fuel-note" className="mb-1 block text-xs font-medium text-fg-muted">
          Note (optional)
        </label>
        <textarea
          id="fuel-note"
          value={note}
          onChange={(e) => setNote(e.target.value.slice(0, 1000))}
          rows={3}
          placeholder="Anything the coordinator should know"
          className={inputCls}
        />
      </div>

      <button
        type="button"
        disabled={busy || !requestReady}
        onClick={sendRequest}
        className="w-full rounded-xl bg-primary py-3 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
      >
        {busy ? "Sending..." : "Send fuel request"}
      </button>
    </section>
  );

  return (
    <div className="mx-auto max-w-2xl space-y-4">
      <div className="flex items-start justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex h-10 w-10 items-center justify-center rounded-xl bg-primary/10 text-primary">
            <Fuel size={20} />
          </span>
          <div>
            <h1 className="text-xl font-bold text-fg">Fuel</h1>
            <p className="text-sm text-fg-muted">Request fuel and send receipts</p>
          </div>
        </div>
        <button
          type="button"
          onClick={() => {
            setLoading(true);
            load();
          }}
          className="inline-flex items-center gap-1.5 rounded-lg border border-border px-3 py-2 text-sm text-fg-muted hover:bg-surface-hover"
        >
          <RefreshCw size={14} /> Refresh
        </button>
      </div>

      {loading ? (
        <p className="py-10 text-center text-sm text-fg-subtle">Loading...</p>
      ) : (
        <>
          {open.map(renderOpen)}
          {showForm && renderForm()}

          {(history.length > 0 || completed.length > 0) && (
            <section className="space-y-2">
              <h2 className="pt-2 text-sm font-semibold text-fg-muted">History</h2>
              {[...history, ...completed].map((req) => (
                <div key={req.id} className="flex items-start justify-between gap-3 rounded-xl border border-border bg-surface p-3">
                  <div className="min-w-0">
                    <p className="text-sm font-medium text-fg">
                      {req.for_yard ? "Yard · " : ""}
                      {req.plate_number} · {req.city}
                    </p>
                    <p className="text-xs text-fg-subtle">
                      {req.created_at}
                      {req.liters != null ? ` · ${req.liters} L` : ""}
                      {req.fuel_code ? ` · ${req.fuel_code}` : ""}
                    </p>
                    {req.status === "declined" && req.note && <p className="mt-1 text-xs text-danger">{req.note}</p>}
                    {req.status === "code_cancelled" && req.cancel_reason && (
                      <p className="mt-1 text-xs text-fg-muted">{req.cancel_reason}</p>
                    )}
                  </div>
                  <StatusPill status={req.status} />
                </div>
              ))}
            </section>
          )}
        </>
      )}
    </div>
  );
}
