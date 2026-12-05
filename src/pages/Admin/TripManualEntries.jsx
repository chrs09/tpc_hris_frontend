import React, { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { useSearchParams } from "react-router-dom";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import ManualEntryViewModal from "../../components/adminTrips/ManualEntryViewModal";
import SearchSelect from "../../components/SearchSelect";
import PhotoPicker from "../../components/ui/photoPicker/PhotoPicker";
import ShipmentStorePairing from "../../components/adminTrips/ShipmentStorePairing";
import {
  cleanShipmentStores,
  shipmentStoresComplete,
} from "../../utils/shipmentStores";
import {
  confirmDialog,
  promptDialog,
} from "../../components/ui/dialog/dialogService";
import useModuleAccess from "../../hooks/useModuleAccess";
import { getStores } from "../../api/adminTripManagement/stores";
import {
  approveManualEntry,
  createManualEntry,
  rejectManualEntry,
  getManualEntryOptions,
} from "../../api/tripManualEntries";
import DateInput from "../../components/ui/datePicker/DateInput";

// Start point order: hubs, then suppliers, then customers.
const kindRank = (s) => (s.is_hub ? 0 : s.is_supplier ? 1 : 2);

const getErrorMessage = (error) =>
  error.response?.data?.detail || error.message || "Something went wrong.";

const inputStyles =
  "w-full rounded-xl border border-border bg-background p-3 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary/30";

// Same caps as the backend (MAX_SHIPMENT_NUMBERS / MAX_PLANNED_STOPS).
const MAX_SHIPMENT_NUMBERS = 10;
const MAX_STORES = 20;

const emptyForm = {
  driverId: "",
  vehicleId: "",
  originId: "",
  startTime: "",
  endTime: "",
  odometer: "",
  reason: "",
};

// Superadmin, coordinator_admin, or anyone granted Trip Manual Entries on
// the Org Chart: records a whole trip that really
// happened but never went through the driver's phone (e.g. the server
// was down that day). The trip is created already finished -- every
// store delivered, no GPS or geofence checks -- and goes straight to Trip
// Document (office review), skipping Trip Approvals since the coordinator
// entered it. A coordinator_admin's entry first waits for a
// superadmin to accept or reject it -- done from Trip Approvals, or from
// the View window the alert bell opens here (?view=<trip id>).
export default function TripManualEntries() {
  const { isSuperAdmin, canEdit } = useModuleAccess();
  // Superadmin, coordinator admin, or anyone granted Trip Management ->
  // Trip Manual Entries (Can edit: Yes) on the Org Chart. Only superadmin
  // approves; everyone else's entry waits for that.
  const canEnter =
    isSuperAdmin || canEdit("trip_management.trip_manual_entries", ["coordinator_admin"]);
  const [decidingId, setDecidingId] = useState(null);
  // Entry open in the View window. ?view=<trip id> (from the alert bell)
  // opens it straight away.
  const [searchParams, setSearchParams] = useSearchParams();
  const [viewingId, setViewingId] = useState(null);
  const [viewRefreshKey, setViewRefreshKey] = useState(0);

  useEffect(() => {
    const fromLink = Number(searchParams.get("view"));
    if (fromLink) {
      setViewingId(fromLink);
      setSearchParams({}, { replace: true });
    }
  }, [searchParams, setSearchParams]);

  // After an approve/reject: refresh the open View window and the alert
  // bell count.
  const afterDecision = async () => {
    setViewRefreshKey((k) => k + 1);
    window.dispatchEvent(new Event("manual-entries-changed"));
  };

  const [options, setOptions] = useState({
    drivers: [],
    vehicles: [],
    helpers: [],
  });
  const [hubs, setHubs] = useState([]);
  const [destinations, setDestinations] = useState([]);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);

  // Overlap exemption: the server said this trip overlaps another of the
  // driver's trips (409). If both really happened -- e.g. the driver
  // checked in late on the other trip -- allow it with a reason.
  const [overlapError, setOverlapError] = useState("");
  const [allowOverlap, setAllowOverlap] = useState(false);
  const [overlapReason, setOverlapReason] = useState("");

  const [form, setForm] = useState(emptyForm);

  // A different driver or times: check the overlap again from scratch.
  useEffect(() => {
    setOverlapError("");
    setAllowOverlap(false);
    setOverlapReason("");
  }, [form.driverId, form.startTime, form.endTime]);
  const [shipmentInput, setShipmentInput] = useState("");
  const [shipments, setShipments] = useState([]);
  // Special trip: no shipment numbers -- the server gives it an
  // ST-######## code (same as Trip Dispatch -> Special Trip).
  const [isSpecial, setIsSpecial] = useState(false);
  const [storeSearch, setStoreSearch] = useState("");
  // [{ storeId, pod }] in visiting order
  const [stops, setStops] = useState([]);
  // {"<shipment no>": [storeId, ...]} -- which store(s) each shipment goes to.
  const [shipmentStores, setShipmentStores] = useState({});
  const [helperIds, setHelperIds] = useState([]);
  // Relief driver (rare): the Driver list shows the helpers instead.
  const [helperAsDriver, setHelperAsDriver] = useState(false);
  // Driver as Helper (rare): drivers also listed as helpers.
  const [driverAsHelper, setDriverAsHelper] = useState(false);
  const [photos, setPhotos] = useState({});

  const setField = (field, value) =>
    setForm((prev) => ({ ...prev, [field]: value }));

  useEffect(() => {
    if (!canEnter) return;
    const load = async () => {
      try {
        const [opts, storeRes] = await Promise.all([
          getManualEntryOptions(),
          getStores(),
        ]);
        setOptions(opts);
        const storeList = Array.isArray(storeRes.data)
          ? storeRes.data
          : storeRes.data?.items || [];
        // Start point: any location -- hub, supplier or customer.
        setHubs([...storeList].sort((a, b) => kindRank(a) - kindRank(b) || (a.name || "").localeCompare(b.name || "")));
        // Any location can be a destination -- hubs too.
        setDestinations(storeList);
      } catch (error) {
        toast.error(getErrorMessage(error));
      } finally {
        setLoading(false);
      }
    };
    load();
  }, [canEnter]);

  const storeName = (id) =>
    destinations.find((s) => s.id === id)?.name || `Store #${id}`;

  const filteredStores = useMemo(
    () =>
      destinations.filter((s) =>
        `${s.name} ${s.profile || ""}`
          .toLowerCase()
          .includes(storeSearch.toLowerCase()),
      ),
    [destinations, storeSearch],
  );

  const addShipment = () => {
    const value = shipmentInput.trim();
    if (!value) return;
    if (!/^\d{8}$/.test(value)) {
      toast.error("Shipment number must be exactly 8 digits (numbers only).");
      return;
    }
    if (shipments.includes(value)) {
      toast.error("That shipment number is already added.");
      return;
    }
    if (shipments.length >= MAX_SHIPMENT_NUMBERS) {
      toast.error(`Maximum of ${MAX_SHIPMENT_NUMBERS} shipment numbers.`);
      return;
    }
    setShipments((prev) => [...prev, value]);
    setShipmentInput("");
  };

  const toggleStore = (storeId) =>
    setStops((prev) => {
      if (prev.some((s) => s.storeId === storeId)) {
        return prev.filter((s) => s.storeId !== storeId);
      }
      if (prev.length >= MAX_STORES) return prev;
      return [...prev, { storeId, pod: null }];
    });

  const moveStop = (index, direction) =>
    setStops((prev) => {
      const target = index + direction;
      if (target < 0 || target >= prev.length) return prev;
      const next = [...prev];
      [next[index], next[target]] = [next[target], next[index]];
      return next;
    });

  const updateStop = (storeId, field, value) =>
    setStops((prev) =>
      prev.map((s) => (s.storeId === storeId ? { ...s, [field]: value } : s)),
    );

  const toggleHelper = (id) =>
    setHelperIds((prev) => {
      if (prev.includes(id)) return prev.filter((x) => x !== id);
      if (prev.length >= 3) return prev;
      return [...prev, id];
    });

  const canSubmit =
    form.driverId &&
    form.vehicleId &&
    form.originId &&
    form.startTime &&
    form.endTime &&
    form.reason.trim() &&
    stops.length > 0 &&
    (!allowOverlap || overlapReason.trim().length >= 5) &&
    (isSpecial ||
      (shipments.length > 0 &&
        shipmentStoresComplete(
          shipments,
          stops.map((s) => s.storeId),
          shipmentStores,
        )));

  const resetForm = () => {
    setForm(emptyForm);
    setShipments([]);
    setIsSpecial(false);
    setShipmentInput("");
    setStops([]);
    setShipmentStores({});
    setHelperIds([]);
    setHelperAsDriver(false);
    setPhotos({});
    setOverlapError("");
    setAllowOverlap(false);
    setOverlapReason("");
  };

  const handleSubmit = async () => {
    const driver = options.drivers.find((d) => d.id === form.driverId);
    if (
      !(await confirmDialog(
        `Enter this trip for ${driver?.label || "the driver"}? It's created as already completed and goes to Trip Document for office review. Logged for audit.`,
      ))
    ) {
      return;
    }

    const fd = new FormData();
    fd.append("driver_id", form.driverId);
    fd.append("vehicle_unit_id", form.vehicleId);
    fd.append("origin_store_id", form.originId);
    fd.append("start_time", form.startTime);
    fd.append("end_time", form.endTime);
    fd.append("reason", form.reason.trim());
    if (form.odometer) fd.append("odometer_reading", form.odometer);
    fd.append("is_special", isSpecial ? "true" : "false");
    if (allowOverlap) {
      fd.append("allow_overlap", "true");
      fd.append("overlap_reason", overlapReason.trim());
    }
    fd.append("shipment_numbers", JSON.stringify(isSpecial ? [] : shipments));
    fd.append(
      "shipment_stores",
      JSON.stringify(
        isSpecial
          ? {}
          : cleanShipmentStores(
              shipments,
              stops.map((s) => s.storeId),
              shipmentStores,
            ),
      ),
    );
    fd.append("helper_ids", JSON.stringify(helperIds));
    fd.append(
      "stops",
      JSON.stringify(
        stops.map((s) => ({
          store_id: s.storeId,
        })),
      ),
    );
    Object.entries(photos).forEach(([field, file]) => {
      if (file) fd.append(field, file);
    });
    stops.forEach((s) => {
      if (s.pod) fd.append(`pod_photo_${s.storeId}`, s.pod);
    });

    try {
      setSubmitting(true);
      const res = await createManualEntry(fd);
      toast.success(`${res.trip_code}: ${res.message}`);
      resetForm();
      // A coordinator admin's entry adds to the superadmin's alert bell.
      window.dispatchEvent(new Event("manual-entries-changed"));
    } catch (error) {
      if (error?.response?.status === 409) {
        // Overlaps another trip: show the exemption box above Save.
        setOverlapError(getErrorMessage(error));
        toast.error("This overlaps another of the driver's trips. See below.");
      } else {
        toast.error(getErrorMessage(error));
      }
    } finally {
      setSubmitting(false);
    }
  };

  const handleApprove = async (entry) => {
    const remarks = await promptDialog(
      `Approve ${entry.trip_code} for ${entry.driver_name || "the driver"}? It goes to Trip Document for office review. Remarks (optional):`,
    );
    if (remarks === null) return;
    try {
      setDecidingId(entry.trip_id);
      const res = await approveManualEntry(entry.trip_id, remarks.trim());
      toast.success(res.message);
      await afterDecision();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setDecidingId(null);
    }
  };

  const handleReject = async (entry) => {
    const reason = await promptDialog(
      `Reject ${entry.trip_code}? The entry is cancelled and its shipment numbers are freed. Reason (required):`,
    );
    if (reason === null) return;
    if (!reason.trim()) {
      toast.error("A reason is required to reject an entry.");
      return;
    }
    try {
      setDecidingId(entry.trip_id);
      const res = await rejectManualEntry(entry.trip_id, reason.trim());
      toast.success(res.message);
      await afterDecision();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setDecidingId(null);
    }
  };

  if (!canEnter) {
    return (
      <div className="space-y-5">
        <SectionTabs group="Trip Management" />
        <div className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-fg-subtle">
          You don&apos;t have access to enter trips. Ask a superadmin to give you
          Trip Management &rarr; Trip Manual Entries (Can edit: Yes) on the Org Chart.
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-5">
      <SectionTabs group="Trip Management" />

      <div>
        <h1 className="text-lg font-semibold text-fg sm:text-xl">
          Trip Manual Entries
        </h1>
        <p className="mt-1 text-sm text-fg-subtle">
          Record a trip that really happened but never went through the
          driver&apos;s phone -- e.g. the server was down that day. It&apos;s
          created as already completed (every store delivered, no location
          checks) and goes straight to Trip Document for office review.
          {isSuperAdmin
            ? " Entries from coordinator admins wait for your approval first."
            : " Your entry waits for a superadmin's approval first."}{" "}
          Every entry is logged for audit.
        </p>
      </div>

      {loading ? (
        <p className="py-10 text-center text-sm text-fg-subtle">Loading...</p>
      ) : (
        <div className="max-w-4xl">
          {/* ================= FORM ================= */}
          <div className="space-y-5 rounded-2xl border border-border bg-surface p-5">
            <Section title="Driver & Vehicle">
              <label className="mb-3 flex w-fit cursor-pointer items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm font-medium text-fg hover:bg-surface-hover">
                <input
                  type="checkbox"
                  checked={helperAsDriver}
                  onChange={(e) => {
                    setHelperAsDriver(e.target.checked);
                    setField("driverId", "");
                  }}
                  className="h-4 w-4 accent-primary"
                />
                Helper as Driver
                <span className="text-xs font-normal text-fg-subtle">
                  (relief driver -- pick a helper to drive)
                </span>
              </label>
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <Field label={helperAsDriver ? "Driver (helper as relief driver)" : "Driver"}>
                  <SearchSelect
                    value={options.drivers.find((d) => d.id === form.driverId)}
                    options={options.drivers.filter(
                      (d) => Boolean(d.is_relief_driver) === helperAsDriver,
                    )}
                    onChange={(d) => {
                      setField("driverId", d?.id || "");
                      // A relief driver (helper who can drive) can't also
                      // be a helper on this trip.
                      if (d?.employee_id)
                        setHelperIds((prev) =>
                          prev.filter((id) => id !== d.employee_id),
                        );
                    }}
                    placeholder={helperAsDriver ? "Select helper" : "Select driver"}
                    getOptionLabel={(d) =>
                      d ? `${d.label}${d.is_active ? "" : " (inactive)"}` : ""
                    }
                    getOptionValue={(d) => d?.id}
                  />
                </Field>
                <Field label="Vehicle unit">
                  <SearchSelect
                    value={options.vehicles.find(
                      (v) => v.id === form.vehicleId,
                    )}
                    options={options.vehicles}
                    onChange={(v) => setField("vehicleId", v?.id || "")}
                    placeholder="Select vehicle"
                    getOptionLabel={(v) => v?.label || ""}
                    getOptionValue={(v) => v?.id}
                  />
                </Field>
                <Field label="Start point">
                  <SearchSelect
                    value={hubs.find((h) => h.id === form.originId)}
                    options={hubs}
                    onChange={(h) => setField("originId", h?.id || "")}
                    placeholder="Select hub, supplier or customer"
                    getOptionLabel={(h) => (h ? `${h.name} (${h.is_hub ? "hub" : h.is_supplier ? "supplier" : "customer"})` : "")}
                    getOptionValue={(h) => h?.id}
                  />
                </Field>
                <Field label="Odometer reading (optional)">
                  <input
                    type="number"
                    min="0"
                    className={inputStyles}
                    value={form.odometer}
                    onChange={(e) => setField("odometer", e.target.value)}
                  />
                </Field>
              </div>
            </Section>

            <Section title="When">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                <Field label="Start -- Checkout (date & time)">
                  <DateInput
                    mode="datetime"
                    className={inputStyles}
                    value={form.startTime}
                    onChange={(value) => setField("startTime", value)}
                  />
                </Field>
                <Field label="End -- Checkin back at hub (date & time)">
                  <DateInput
                    mode="datetime"
                    className={inputStyles}
                    value={form.endTime}
                    onChange={(value) => setField("endTime", value)}
                  />
                </Field>
              </div>
              <p className="mt-2 text-xs text-fg-subtle">
                Philippine time. The start date decides which payroll cutoff
                the trip is paid in.
              </p>
            </Section>

            <Section
              title={`Shipment Numbers (${shipments.length}/${MAX_SHIPMENT_NUMBERS})`}
            >
              <label className="mb-3 flex w-fit cursor-pointer items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm font-medium text-fg hover:bg-surface-hover">
                <input
                  type="checkbox"
                  checked={isSpecial}
                  onChange={(e) => {
                    setIsSpecial(e.target.checked);
                    if (e.target.checked) {
                      setShipments([]);
                      setShipmentInput("");
                      setShipmentStores({});
                    }
                  }}
                  className="h-4 w-4 accent-primary"
                />
                Special Trip
                <span className="text-xs font-normal text-fg-subtle">(no shipment number)</span>
              </label>
              {isSpecial && (
                <p className="mb-2 text-xs text-fg-subtle">
                  Not needed for a special trip -- it gets an ST-######## trip code automatically.
                </p>
              )}
              <fieldset disabled={isSpecial} className={isSpecial ? "opacity-50" : ""}>
              <div className="flex gap-2">
                <input
                  inputMode="numeric"
                  maxLength={8}
                  className={inputStyles}
                  value={shipmentInput}
                  onChange={(e) =>
                    setShipmentInput(e.target.value.replace(/\D/g, ""))
                  }
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      addShipment();
                    }
                  }}
                  placeholder="8-digit shipment number"
                />
                <button
                  type="button"
                  onClick={addShipment}
                  className="rounded-xl border border-border px-4 text-sm font-medium text-fg hover:bg-surface-hover"
                >
                  Add
                </button>
              </div>
              {shipments.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {shipments.map((n) => (
                    <Chip
                      key={n}
                      label={n}
                      onRemove={() =>
                        setShipments((prev) => prev.filter((x) => x !== n))
                      }
                    />
                  ))}
                </div>
              )}
              </fieldset>
            </Section>

            <Section title={`Destination Stores (${stops.length}/${MAX_STORES})`}>
              <input
                className={`${inputStyles} mb-2`}
                value={storeSearch}
                onChange={(e) => setStoreSearch(e.target.value)}
                placeholder="Search stores"
              />
              <div className="max-h-44 space-y-1 overflow-y-auto rounded-xl border border-border p-2">
                {filteredStores.map((store) => (
                  <label
                    key={store.id}
                    className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 text-sm text-fg hover:bg-surface-hover"
                  >
                    <input
                      type="checkbox"
                      checked={stops.some((s) => s.storeId === store.id)}
                      onChange={() => toggleStore(store.id)}
                      className="h-4 w-4 rounded border-border"
                    />
                    {store.profile ? `${store.name} (${store.profile})` : store.name}
                  </label>
                ))}
                {filteredStores.length === 0 && (
                  <p className="p-2 text-xs text-fg-subtle">No stores found.</p>
                )}
              </div>

              {stops.length > 0 && (
                <div className="mt-3 space-y-3">
                  <p className="text-xs text-fg-subtle">
                    In the order visited. The first store sets the trip&apos;s
                    rate. Each store&apos;s arrival and delivery times are set
                    automatically, spread evenly between Checkout and Checkin.
                  </p>
                  {stops.map((stop, index) => (
                    <div
                      key={stop.storeId}
                      className="rounded-xl border border-border p-3"
                    >
                      <div className="flex items-center gap-2">
                        <span className="text-xs font-semibold text-fg-subtle">
                          {index + 1}.
                        </span>
                        <span className="flex-1 text-sm font-semibold text-fg">
                          {storeName(stop.storeId)}
                        </span>
                        <IconButton
                          label="Move up"
                          disabled={index === 0}
                          onClick={() => moveStop(index, -1)}
                        >
                          ↑
                        </IconButton>
                        <IconButton
                          label="Move down"
                          disabled={index === stops.length - 1}
                          onClick={() => moveStop(index, 1)}
                        >
                          ↓
                        </IconButton>
                        <IconButton
                          label="Remove"
                          onClick={() => toggleStore(stop.storeId)}
                        >
                          ✕
                        </IconButton>
                      </div>
                      {/* Store times aren't asked for: the backend spreads
                          them evenly between the trip's start and end. */}
                      <div className="mt-2 grid grid-cols-1 gap-2 md:grid-cols-3">
                        <Field label="Delivery proof photo (optional)" small>
                          <PhotoPicker
                            file={stop.pod}
                            compact
                            onChange={(file) =>
                              updateStop(stop.storeId, "pod", file)
                            }
                          />
                        </Field>
                      </div>
                    </div>
                  ))}
                </div>
              )}
              {!isSpecial && (
              <div className="mt-3">
                <ShipmentStorePairing
                  numbers={shipments}
                  stores={stops.map((s) => ({
                    id: s.storeId,
                    name:
                      destinations.find((d) => d.id === s.storeId)?.name ||
                      `Store ${s.storeId}`,
                  }))}
                  value={shipmentStores}
                  onChange={setShipmentStores}
                />
              </div>
              )}
            </Section>

            <Section title={`Helpers (${helperIds.length}/3, optional)`}>
              <label className="mb-2 flex w-fit cursor-pointer items-center gap-2 text-xs font-medium text-fg-muted">
                <input
                  id="manual-driver-as-helper"
                  type="checkbox"
                  checked={driverAsHelper}
                  onChange={(e) => {
                    setDriverAsHelper(e.target.checked);
                    if (!e.target.checked) {
                      setHelperIds((prev) =>
                        prev.filter(
                          (id) => !options.helpers.find((h) => h.id === id)?.is_driver,
                        ),
                      );
                    }
                  }}
                  className="h-4 w-4 accent-primary"
                />
                Driver as Helper
                <span className="font-normal text-fg-subtle">(rare -- a driver rode as helper)</span>
              </label>
              <SearchSelect
                value={null}
                options={options.helpers.filter(
                  (h) =>
                    !helperIds.includes(h.id) &&
                    (driverAsHelper || !h.is_driver) &&
                    // Not the person picked as driver (relief driver).
                    h.id !==
                      options.drivers.find((d) => d.id === form.driverId)
                        ?.employee_id,
                )}
                onChange={(h) => h && toggleHelper(h.id)}
                placeholder={
                  helperIds.length >= 3 ? "Maximum of 3 helpers" : "Add helper"
                }
                disabled={helperIds.length >= 3}
                getOptionLabel={(h) => h?.label || ""}
                getOptionValue={(h) => h?.id}
              />
              {helperIds.length > 0 && (
                <div className="mt-2 flex flex-wrap gap-2">
                  {helperIds.map((id) => (
                    <Chip
                      key={id}
                      label={
                        options.helpers.find((h) => h.id === id)?.label ||
                        `Helper #${id}`
                      }
                      onRemove={() => toggleHelper(id)}
                    />
                  ))}
                </div>
              )}
            </Section>

            <Section title="Photos (optional)">
              <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                {[
                  ["invoice_photo", "Invoice"],
                  ["lm_photo", "LM"],
                  ["lm_checkout_stamped_photo", "LM (stamped 'checkout')"],
                  ["stamped_invoice_photo", "LM (stamped 'check-in')"],
                ].map(([field, label]) => (
                  <Field key={field} label={label} small>
                    <PhotoPicker
                      file={photos[field] || null}
                      onChange={(file) =>
                        setPhotos((prev) => ({ ...prev, [field]: file }))
                      }
                    />
                  </Field>
                ))}
              </div>
            </Section>

            <Section title="Reason">
              <textarea
                rows={2}
                className={`${inputStyles} resize-none`}
                value={form.reason}
                onChange={(e) => setField("reason", e.target.value)}
                placeholder="e.g. Server was down on Sept 20, trip confirmed with the driver and coordinator."
              />
            </Section>

            {overlapError && (
              <div className="space-y-3 rounded-xl border border-warning/40 bg-warning/10 p-4">
                <p className="text-sm font-semibold text-warning">Overlaps another trip</p>
                <p className="text-sm text-fg">{overlapError}</p>
                <label
                  htmlFor="allow-overlap"
                  className="flex cursor-pointer items-start gap-2 text-sm text-fg"
                >
                  <input
                    id="allow-overlap"
                    type="checkbox"
                    checked={allowOverlap}
                    onChange={(e) => setAllowOverlap(e.target.checked)}
                    className="mt-0.5 h-4 w-4 accent-primary"
                  />
                  Allow overlap. Both trips really happened.
                </label>
                {allowOverlap && (
                  <textarea
                    id="overlap-reason"
                    rows={2}
                    className={`${inputStyles} resize-none`}
                    value={overlapReason}
                    onChange={(e) => setOverlapReason(e.target.value)}
                    placeholder="e.g. Deliveries on 202611-00177 finished Nov 14, but the driver only checked in at the hub Nov 16. Special trip done Nov 15."
                  />
                )}
                <p className="text-xs text-fg-subtle">
                  The reason is added to this entry&apos;s reason, for the superadmin who approves it
                  and in Trip Document.
                </p>
              </div>
            )}

            <button
              type="button"
              onClick={handleSubmit}
              disabled={submitting || !canSubmit}
              className="w-full rounded-xl bg-primary py-3 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50"
            >
              {submitting ? "Saving..." : "Save Trip Entry"}
            </button>
          </div>

        </div>
      )}

      {viewingId && (
        <ManualEntryViewModal
          tripId={viewingId}
          refreshKey={viewRefreshKey}
          canDecide={isSuperAdmin}
          deciding={decidingId === viewingId}
          onApprove={handleApprove}
          onReject={handleReject}
          onClose={() => setViewingId(null)}
        />
      )}
    </div>
  );
}

const Section = ({ title, children }) => (
  <section>
    <h3 className="mb-2 text-sm font-semibold text-fg">{title}</h3>
    {children}
  </section>
);

const Field = ({ label, small = false, children }) => (
  <div>
    <label
      className={`mb-1 block font-medium text-fg-subtle ${small ? "text-[11px]" : "text-xs"}`}
    >
      {label}
    </label>
    {children}
  </div>
);

const Chip = ({ label, onRemove }) => (
  <span className="inline-flex items-center gap-1 rounded-full bg-surface-active px-2.5 py-1 text-xs font-medium text-fg">
    {label}
    <button
      type="button"
      onClick={onRemove}
      className="text-fg-subtle hover:text-danger"
      aria-label={`Remove ${label}`}
    >
      ✕
    </button>
  </span>
);

const IconButton = ({ label, disabled = false, onClick, children }) => (
  <button
    type="button"
    title={label}
    aria-label={label}
    disabled={disabled}
    onClick={onClick}
    className="flex h-7 w-7 items-center justify-center rounded-lg border border-border text-xs text-fg-muted hover:bg-surface-hover disabled:opacity-30"
  >
    {children}
  </button>
);
