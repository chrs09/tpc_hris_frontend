import React, { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import SearchSelect from "../SearchSelect";
import { getAvailableDrivers } from "../../api/adminTripManagement/trips";
import { getStores } from "../../api/adminTripManagement/stores";
import { getDefaultHub } from "../../api/adminTripManagement/origins";
import { getCustomerChart, previewTripRate } from "../../api/customerChart";
import {
  getAvailableHelpers,
  getAvailableVehicleUnits,
  dispatchTrip,
} from "../../api/tripManagement";
import { usePageCanEdit } from "../../hooks/usePageCanEdit";
import useModuleAccess from "../../hooks/useModuleAccess";
import { getVehicleUnits } from "../../api/adminTripManagement/tripMaintenance";
import UnitChoice from "./UnitChoice";
import { unitCheck } from "../../utils/unitReasons";
import ShipmentStorePairing from "./ShipmentStorePairing";
import RouteRidePicker from "./RouteRidePicker";
import SpecialRateFields from "./SpecialRateFields";
import {
  assignRouteRide,
  getRouteRideHosts,
} from "../../api/adminTripManagement/routeRides";
import {
  cleanShipmentStores,
  shipmentStoresComplete,
} from "../../utils/shipmentStores";

const peso = (n) =>
  `₱${Number(n || 0).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

// Start point order: hubs, then suppliers, then customers.
const kindRank = (s) => (s.is_hub ? 0 : s.is_supplier ? 1 : 2);

const getErrorMessage = (error) =>
  error.response?.data?.detail || error.message || "Something went wrong.";

const inputStyles =
  "w-full rounded-xl border border-border bg-background p-3 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary/30";

// A trip can cover multiple delivery stores -- capped here to match the
// backend's MAX_PLANNED_STOPS.
const MAX_DESTINATION_STORES = 20;

// A single truck/trip can carry multiple shipments -- capped here to
// match the backend's MAX_SHIPMENT_NUMBERS.
const MAX_SHIPMENT_NUMBERS = 10;

// Lets a trip manager (admin/superadmin/coordinator_admin) dispatch a
// trip to a driver from the office -- this is Step 0 of the driver flow
// (Checkout, Start Trip, Arrived, Start Unloading, Delivered, Checkin).
// The driver, vehicle, origin hub, destination store(s), and helpers
// are all picked here; the driver's own Checkout step only records the
// odometer reading and the required photos. Trip category (rate
// profile, decides driver/helper pay) is derived automatically on the
// backend from the first destination store's own rate profile -- not
// picked here.
export default function StartTripForDriverCard({
  onStarted,
  alwaysExpanded = false,
}) {
  const canEditPage = usePageCanEdit();
  const { canEditModule } = useModuleAccess();
  const canSetOneOffRate = canEditModule("trip_management.one_off_rate");
  const [expanded, setExpanded] = useState(alwaysExpanded);

  const [drivers, setDrivers] = useState([]);
  const [hubStores, setHubStores] = useState([]);
  const [destinationStores, setDestinationStores] = useState([]);
  const [vehicleUnits, setVehicleUnits] = useState([]);
  // Every unit (incl. ones on a trip) -- to find the driver's own unit.
  const [allUnits, setAllUnits] = useState([]);
  const [unitReasonType, setUnitReasonType] = useState("");
  const [unitReasonNote, setUnitReasonNote] = useState("");
  const [isUrgent, setIsUrgent] = useState(false);
  const [helpers, setHelpers] = useState([]);
  const [loadingOptions, setLoadingOptions] = useState(false);
  const [destinationSearch, setDestinationSearch] = useState("");
  const [driverSearch, setDriverSearch] = useState("");
  // Is Route Ride: the driver rides along on another driver's trip in
  // progress (shipments / stores / truck come from that trip).
  const [isRouteRide, setIsRouteRide] = useState(false);
  // Relief driver (rare): the Driver list shows the helpers instead of
  // the regular drivers -- any free helper can be picked to drive.
  const [isReliefDriver, setIsReliefDriver] = useState(false);
  // Driver as Helper (rare): the helper list also shows drivers.
  const [driverAsHelper, setDriverAsHelper] = useState(false);
  const [hosts, setHosts] = useState([]);
  const [loadingHosts, setLoadingHosts] = useState(false);
  const [hostTripId, setHostTripId] = useState(null);

  const loadHosts = () => {
    setLoadingHosts(true);
    return getRouteRideHosts()
      .then(setHosts)
      .catch((error) => toast.error(getErrorMessage(error)))
      .finally(() => setLoadingHosts(false));
  };

  const handleRouteRide = async () => {
    if (!driverId || !hostTripId) {
      toast.error("Select the driver and the driver they will ride with.");
      return;
    }
    try {
      setSubmitting(true);
      await assignRouteRide({ riderUserId: driverId, tripId: hostTripId });
      const host = hosts.find((h) => h.trip_id === hostTripId);
      toast.success(
        `Route ride assigned -- riding with ${host?.driver_name || "the driver"} on ${
          host?.trip_code || "their trip"
        }.`,
      );
      resetForm();
      if (!alwaysExpanded) setExpanded(false);
      onStarted?.();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };
  const [driverDropdownOpen, setDriverDropdownOpen] = useState(false);

  const [driverId, setDriverId] = useState("");
  const [originStoreId, setOriginStoreId] = useState("");
  // Default hub (Hubs page): preselected as the start point.
  const [defaultHubId, setDefaultHubId] = useState("");
  const [vehicleUnitId, setVehicleUnitId] = useState("");
  const [shipmentNumbers, setShipmentNumbers] = useState([]);
  const [shipmentNoInput, setShipmentNoInput] = useState("");
  // Special trip: no shipment numbers -- the server gives it an
  // "ST-########" trip code instead.
  const [isSpecial, setIsSpecial] = useState(false);
  // Special trip rate per trip (blank = the category / lane rate) + why.
  const [specialDriverRate, setSpecialDriverRate] = useState("");
  const [specialHelperRate, setSpecialHelperRate] = useState("");
  const [specialRateNote, setSpecialRateNote] = useState("");
  const [selectedDestinationIds, setSelectedDestinationIds] = useState([]);
  // {"<shipment no>": [storeId, ...]} -- which store(s) each shipment goes to.
  const [shipmentStores, setShipmentStores] = useState({});
  const [selectedHelperIds, setSelectedHelperIds] = useState([]);
  const [submitting, setSubmitting] = useState(false);
  // Customer Chart: pick the customer, then the tier -- the destination
  // list then shows only that tier's locations, and the tier decides where
  // the rate comes from (lane rate / trip profile). "none" = locations not
  // on the chart yet. Without a chart (load failed) every store is listed.
  const [customerChart, setCustomerChart] = useState(null);
  const [customerId, setCustomerId] = useState("");
  const [tierId, setTierId] = useState("");
  // What the trip would pay (or why it can't go), from the backend.
  const [ratePreview, setRatePreview] = useState(null);

  useEffect(() => {
    if (!expanded) return;

    const loadOptions = async () => {
      try {
        setLoadingOptions(true);
        const [driverRes, storeRes, vehicleData, everyUnit, defaultHub] = await Promise.all([
          getAvailableDrivers(),
          getStores(),
          getAvailableVehicleUnits(),
          getVehicleUnits().catch(() => []),
          getDefaultHub().catch(() => null),
        ]);
        getCustomerChart()
          .then(setCustomerChart)
          .catch(() => setCustomerChart(null));
        if (defaultHub?.id) {
          setDefaultHubId(defaultHub.id);
          setOriginStoreId((current) => current || defaultHub.id);
        }
        setAllUnits(Array.isArray(everyUnit) ? everyUnit : everyUnit?.items || []);

        setDrivers(driverRes.data || []);

        const storeList = Array.isArray(storeRes.data)
          ? storeRes.data
          : storeRes.data?.items || [];
        // Start point: any location -- hub, supplier or customer.
        setHubStores([...storeList].sort((a, b) => kindRank(a) - kindRank(b) || (a.name || "").localeCompare(b.name || "")));
        // Any location can be a destination -- hubs too (e.g. a trip to the Plant).
        setDestinationStores(storeList);

        setVehicleUnits(
          Array.isArray(vehicleData) ? vehicleData : vehicleData.items || [],
        );
      } catch (error) {
        toast.error(getErrorMessage(error));
      } finally {
        setLoadingOptions(false);
      }
    };

    loadOptions();
  }, [expanded]);

  useEffect(() => {
    if (!driverId) {
      setHelpers([]);
      setSelectedHelperIds([]);
      return;
    }

    getAvailableHelpers(driverId, driverAsHelper)
      .then((list) => {
        setHelpers(list);
        // Unticked: drop drivers picked as helpers.
        setSelectedHelperIds((prev) =>
          prev.filter((id) => list.some((h) => h.id === id && !h.busy_trip)),
        );
      })
      .catch(() => setHelpers([]));
  }, [driverId, driverAsHelper]);

  const toggleHelper = (helperId) => {
    setSelectedHelperIds((prev) => {
      if (prev.includes(helperId)) return prev.filter((id) => id !== helperId);
      if (prev.length >= 3) return prev;
      return [...prev, helperId];
    });
  };

  // Order matters: the first store selected becomes the trip's primary
  // destination and sets its pay rate profile (see dispatch_trip on the
  // backend), so this appends/removes rather than re-sorting.
  const toggleDestination = (storeId) => {
    setSelectedDestinationIds((prev) => {
      if (prev.includes(storeId)) return prev.filter((id) => id !== storeId);
      if (prev.length >= MAX_DESTINATION_STORES) return prev;
      return [...prev, storeId];
    });
  };

  const removeDestination = (storeId) => {
    setSelectedDestinationIds((prev) => prev.filter((id) => id !== storeId));
  };

  // A single truck/trip can carry multiple shipments (e.g. several
  // DRs/manifests loaded together) -- entered one at a time here rather
  // than as a single free-text field.
  const addShipmentNumber = () => {
    const value = shipmentNoInput.trim();
    if (!value) return;
    if (!/^\d{8}$/.test(value)) {
      toast.error("Shipment number must be exactly 8 digits (numbers only).");
      return;
    }
    if (shipmentNumbers.includes(value)) {
      toast.error("That shipment number is already added.");
      return;
    }
    if (shipmentNumbers.length >= MAX_SHIPMENT_NUMBERS) {
      toast.error(`Maximum of ${MAX_SHIPMENT_NUMBERS} shipment numbers allowed.`);
      return;
    }
    setShipmentNumbers((prev) => [...prev, value]);
    setShipmentNoInput("");
  };

  const removeShipmentNumber = (value) => {
    setShipmentNumbers((prev) => prev.filter((n) => n !== value));
  };

  // Customers with at least one active tier, labelled with their path
  // (e.g. "Coca-Cola › Visayas"), plus locations not on the chart.
  const customerOptions = useMemo(() => {
    if (!customerChart) return [];
    const byId = Object.fromEntries(customerChart.customers.map((c) => [c.id, c]));
    const path = (c) => {
      const names = [];
      for (let node = c; node; node = byId[node.parent_id]) names.unshift(node.name);
      return names.join(" › ");
    };
    const list = customerChart.customers
      .filter((c) => c.is_active && c.tiers.some((t) => t.is_active))
      .map((c) => ({ id: c.id, label: path(c), tiers: c.tiers.filter((t) => t.is_active) }))
      .sort((a, b) => a.label.localeCompare(b.label));
    if (customerChart.unassigned_count > 0) {
      list.push({ id: "none", label: "Not on Customer Chart", tiers: [] });
    }
    return list;
  }, [customerChart]);
  const selectedCustomer = customerOptions.find((c) => String(c.id) === String(customerId));
  const selectedTier = selectedCustomer?.tiers.find((t) => String(t.id) === String(tierId));

  // One customer only: preselect it.
  useEffect(() => {
    if (!customerId && customerOptions.length === 1) setCustomerId(customerOptions[0].id);
  }, [customerOptions, customerId]);

  const pickCustomer = (id) => {
    setCustomerId(id);
    setTierId("");
    setSelectedDestinationIds([]);
    setShipmentStores({});
  };
  const pickTier = (id) => {
    setTierId(id);
    setSelectedDestinationIds([]);
    setShipmentStores({});
  };

  const tierStores = !customerChart
    ? destinationStores
    : customerId === "none"
      ? destinationStores.filter((s) => !(s.customer_tier_ids || [s.customer_tier_id]).some(Boolean))
      : tierId
        ? // Home tier or a tier it's also in (Customer Chart "Also add here").
          destinationStores.filter((s) =>
            (s.customer_tier_ids || [s.customer_tier_id]).some((id) => String(id) === String(tierId)),
          )
        : [];
  const filteredDestinationStores = tierStores.filter((store) =>
    store.name.toLowerCase().includes(destinationSearch.toLowerCase()),
  );

  // Rate preview: what the trip pays with the current picks, or why not.
  useEffect(() => {
    if (!selectedDestinationIds.length) {
      setRatePreview(null);
      return undefined;
    }
    let cancelled = false;
    const timer = setTimeout(() => {
      previewTripRate({
        origin_store_id: originStoreId || null,
        destination_store_ids: selectedDestinationIds,
        vehicle_unit_id: vehicleUnitId || null,
        helper_count: selectedHelperIds.length,
        // The picked tier (a location can be in more than one).
        customer_tier_id: tierId && tierId !== "none" ? Number(tierId) : null,
        // A special trip can go without a rate (the coordinator types it).
        is_special: isSpecial,
      })
        .then((data) => !cancelled && setRatePreview({ ok: true, ...data }))
        .catch(
          (error) =>
            !cancelled &&
            setRatePreview({ ok: false, message: getErrorMessage(error) }),
        );
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [selectedDestinationIds, originStoreId, vehicleUnitId, selectedHelperIds.length, tierId, isSpecial]);

  // e.g. "2 RK GEN. MERCHANDISE (WS)" -- profile is the store's channel
  // code (WS = Wholesaler, DP, KD, KA, PUP; see StoreProfile in
  // app/models/stores.py), shown so the coordinator can tell channels
  // apart at a glance when picking destinations.
  const storeLabel = (store) =>
    store.profile ? `${store.name} (${store.profile})` : store.name;

  // A helper who can drive (relief driver) is labelled so it's clear.
  const driverLabel = (driver) =>
    (driver.employee_name
      ? `${driver.employee_name} (${driver.username})`
      : driver.username) +
    (driver.is_relief_driver ? " · Helper, relief driver" : "");

  // Only stores flagged with required_helper actually need a loader on
  // this trip -- if none of the currently-selected destinations need
  // one, there's nothing to pick, so the whole Helpers block is hidden
  // rather than showing an empty/irrelevant picker.
  const anyDestinationRequiresHelper = selectedDestinationIds.some((id) => {
    const store = destinationStores.find((s) => s.id === id);
    return Boolean(store?.required_helper);
  });

  useEffect(() => {
    if (!anyDestinationRequiresHelper && selectedHelperIds.length > 0) {
      setSelectedHelperIds([]);
    }
  }, [anyDestinationRequiresHelper]);

  const selectedDriver = drivers.find((d) => String(d.id) === String(driverId));

  const filteredDrivers = drivers.filter(
    (driver) =>
      Boolean(driver.is_relief_driver) === (isReliefDriver && !isRouteRide) &&
      driverLabel(driver).toLowerCase().includes(driverSearch.toLowerCase()),
  );

  // Picking a driver picks their assigned unit -- unless it's under
  // repair or out on another trip, then the reason is suggested.
  const selectDriver = (driver) => {
    setDriverId(driver.id);
    setDriverSearch("");
    setDriverDropdownOpen(false);
    const { ownUnit, suggested } = unitCheck(allUnits, driver.id, null);
    const ownFree =
      ownUnit && !ownUnit.in_repair && vehicleUnits.some((v) => v.id === ownUnit.id);
    setVehicleUnitId(ownFree ? ownUnit.id : "");
    setUnitReasonType(ownFree ? "" : suggested);
    setUnitReasonNote("");
  };

  const selectedUnit = vehicleUnits.find((v) => String(v.id) === String(vehicleUnitId));
  const { ownUnit, needsReason } = unitCheck(allUnits, driverId, selectedUnit);
  const unitBlocked = Boolean(selectedUnit?.in_repair);
  const reasonOk =
    !needsReason || (unitReasonType && (unitReasonType !== "OTHER" || unitReasonNote.trim()));

  const resetForm = () => {
    setDriverId("");
    setOriginStoreId(defaultHubId);
    setVehicleUnitId("");
    setShipmentNumbers([]);
    setShipmentNoInput("");
    setIsSpecial(false);
    setSpecialDriverRate("");
    setSpecialHelperRate("");
    setSpecialRateNote("");
    setIsRouteRide(false);
    setIsReliefDriver(false);
    setHostTripId(null);
    setTierId("");
    if (customerOptions.length !== 1) setCustomerId("");
    setRatePreview(null);
    setSelectedDestinationIds([]);
    setShipmentStores({});
    setSelectedHelperIds([]);
    setDestinationSearch("");
    setDriverSearch("");
    setDriverDropdownOpen(false);
    setUnitReasonType("");
    setUnitReasonNote("");
    setIsUrgent(false);
  };

  // Special trip rate: needed when the location has no rate; a reason
  // whenever one is typed.
  // Only a superadmin or someone ticked on the Org Chart types it; others
  // dispatch the special trip and the rate is set later on the trip.
  const specialTyped =
    canSetOneOffRate && isSpecial && (specialDriverRate !== "" || specialHelperRate !== "");
  const specialOk =
    !isSpecial ||
    !canSetOneOffRate ||
    ((!ratePreview?.no_rate || specialDriverRate !== "") &&
      (!specialTyped || specialRateNote.trim()));

  const canSubmit =
    specialOk &&
    driverId &&
    originStoreId &&
    vehicleUnitId &&
    !unitBlocked &&
    reasonOk &&
    selectedDestinationIds.length > 0 &&
    ratePreview?.ok !== false &&
    (isSpecial ||
      (shipmentNumbers.length > 0 &&
        shipmentStoresComplete(shipmentNumbers, selectedDestinationIds, shipmentStores)));

  const handleSubmit = async () => {
    if (unitBlocked) {
      toast.error(`${selectedUnit.plate_number} is under repair -- pick another unit.`);
      return;
    }
    if (!reasonOk) {
      toast.error("Give the reason for using this unit.");
      return;
    }
    if (!canSubmit) {
      toast.error(
        "Select a driver, start point, vehicle, shipment number, at least one destination store, and the store for each shipment.",
      );
      return;
    }

    try {
      setSubmitting(true);

      const formData = new FormData();
      formData.append("driver_id", driverId);
      formData.append("vehicle_unit_id", vehicleUnitId);
      formData.append("origin_store_id", originStoreId);
      if (selectedTier) formData.append("customer_tier_id", selectedTier.id);
      formData.append("shipment_no", JSON.stringify(isSpecial ? [] : shipmentNumbers));
      formData.append("is_special", isSpecial ? "true" : "false");
      if (isSpecial && canSetOneOffRate) {
        formData.append("special_driver_rate", specialDriverRate);
        formData.append("special_helper_rate", specialHelperRate);
        formData.append("special_rate_note", specialRateNote.trim());
      }
      formData.append(
        "destination_store_ids",
        JSON.stringify(selectedDestinationIds),
      );
      formData.append(
        "shipment_stores",
        JSON.stringify(
          isSpecial
            ? {}
            : cleanShipmentStores(shipmentNumbers, selectedDestinationIds, shipmentStores),
        ),
      );
      formData.append("helper_ids", JSON.stringify(selectedHelperIds));
      if (needsReason) {
        formData.append("unit_reason_type", unitReasonType);
        formData.append("unit_reason_note", unitReasonNote.trim());
      }
      formData.append("is_urgent", isUrgent ? "true" : "false");

      const created = await dispatchTrip(formData);

      const code = created?.trip_code || created?.data?.trip_code;
      toast.success(
        isSpecial && code
          ? `Special trip ${code} dispatched to driver.`
          : "Trip dispatched to driver.",
      );
      resetForm();
      if (!alwaysExpanded) setExpanded(false);
      onStarted?.();
    } catch (error) {
      toast.error(getErrorMessage(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="rounded-2xl border border-border bg-surface p-5 shadow-sm">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="text-sm font-semibold text-fg">Dispatch Trip</h3>
          <p className="mt-1 text-xs text-fg-subtle">
            Assign a driver, vehicle, origin hub, shipment number(s), and
            destination store(s). The driver's own Checkout step only
            records the odometer reading and photos.
          </p>
        </div>
        {!alwaysExpanded && (
          <button
            onClick={() => setExpanded((prev) => !prev)}
            className="rounded-lg border border-border px-3 py-1.5 text-xs font-medium text-fg-muted transition hover:bg-surface-hover"
          >
            {expanded ? "Close" : "Open"}
          </button>
        )}
      </div>

      {expanded && (
        <div className="mt-4 space-y-4">
          {loadingOptions ? (
            <p className="text-sm text-fg-muted">Loading options...</p>
          ) : (
            <>
              <label className="flex w-fit cursor-pointer items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm font-medium text-fg hover:bg-surface-hover">
                <input
                  type="checkbox"
                  checked={isRouteRide}
                  onChange={(e) => {
                    setIsRouteRide(e.target.checked);
                    setHostTripId(null);
                    if (e.target.checked) {
                      loadHosts();
                      // Route riders are drivers only.
                      if (isReliefDriver) {
                        setIsReliefDriver(false);
                        setDriverId("");
                      }
                    }
                  }}
                  className="h-4 w-4 accent-primary"
                />
                Is Route Ride
                <span className="text-xs font-normal text-fg-subtle">
                  (ride along with another driver&apos;s trip)
                </span>
              </label>

              {!isRouteRide && (
                <label className="flex w-fit cursor-pointer items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm font-medium text-fg hover:bg-surface-hover">
                  <input
                    type="checkbox"
                    checked={isReliefDriver}
                    onChange={(e) => {
                      setIsReliefDriver(e.target.checked);
                      setDriverId("");
                    }}
                    className="h-4 w-4 accent-primary"
                  />
                  Helper as Driver
                  <span className="text-xs font-normal text-fg-subtle">
                    (relief driver -- pick a helper to drive)
                  </span>
                </label>
              )}

              <div className="relative">
                <label className="mb-1 block text-sm font-medium text-fg">
                  {isRouteRide
                    ? "Driver (route rider)"
                    : isReliefDriver
                      ? "Driver (helper as relief driver)"
                      : "Driver"}
                </label>
                <input
                  type="text"
                  value={
                    driverDropdownOpen
                      ? driverSearch
                      : selectedDriver
                        ? driverLabel(selectedDriver)
                        : ""
                  }
                  onChange={(e) => setDriverSearch(e.target.value)}
                  onFocus={() => {
                    setDriverSearch("");
                    setDriverDropdownOpen(true);
                  }}
                  onBlur={() =>
                    setTimeout(() => setDriverDropdownOpen(false), 150)
                  }
                  placeholder={
                    isReliefDriver && !isRouteRide
                      ? "Search helper..."
                      : "Search driver..."
                  }
                  className={inputStyles}
                />

                {driverDropdownOpen && (
                  <div className="absolute z-10 mt-1 max-h-56 w-full overflow-y-auto rounded-xl border border-border bg-surface shadow-lg">
                    {filteredDrivers.length === 0 ? (
                      <p className="p-3 text-xs text-fg-subtle">
                        {isReliefDriver && !isRouteRide
                          ? "No free helpers match."
                          : "No drivers match."}
                      </p>
                    ) : (
                      filteredDrivers.map((driver) => (
                        <button
                          type="button"
                          key={driver.id}
                          onMouseDown={() => selectDriver(driver)}
                          className={`block w-full px-3 py-2 text-left text-sm hover:bg-surface-hover ${
                            String(driver.id) === String(driverId)
                              ? "bg-primary/10 text-fg"
                              : "text-fg-muted"
                          }`}
                        >
                          {driverLabel(driver)}
                        </button>
                      ))
                    )}
                  </div>
                )}
              </div>

              {isRouteRide ? (
                <RouteRidePicker
                  hosts={hosts}
                  loading={loadingHosts}
                  riderId={driverId}
                  value={hostTripId}
                  onChange={setHostTripId}
                />
              ) : (
              <>
              <div>
                <label className="mb-1 block text-sm font-medium text-fg">
                  Vehicle Unit
                </label>
                <UnitChoice
                  units={vehicleUnits}
                  ownUnit={ownUnit}
                  driverSelected={Boolean(driverId)}
                  value={vehicleUnitId}
                  onChange={setVehicleUnitId}
                  needsReason={needsReason}
                  reasonType={unitReasonType}
                  onReasonType={setUnitReasonType}
                  reasonNote={unitReasonNote}
                  onReasonNote={setUnitReasonNote}
                  isUrgent={isUrgent}
                  onUrgent={setIsUrgent}
                  inputClassName={inputStyles}
                />
              </div>

              <div>
                <label className="mb-3 flex w-fit cursor-pointer items-center gap-2 rounded-xl border border-border px-3 py-2 text-sm font-medium text-fg hover:bg-surface-hover">
                  <input
                    type="checkbox"
                    checked={isSpecial}
                    onChange={(e) => {
                      setIsSpecial(e.target.checked);
                      if (e.target.checked) {
                        setShipmentNumbers([]);
                        setShipmentNoInput("");
                        setShipmentStores({});
                      }
                    }}
                    className="h-4 w-4 accent-primary"
                  />
                  Special Trip
                  <span className="text-xs font-normal text-fg-subtle">(no shipment number)</span>
                </label>

                <fieldset disabled={isSpecial} className={isSpecial ? "opacity-50" : ""}>
                <label className="mb-1 block text-sm font-medium text-fg">
                  Shipment Number(s) ({shipmentNumbers.length}/
                  {MAX_SHIPMENT_NUMBERS})
                </label>
                <p className="mb-2 text-xs text-fg-subtle">
                  {isSpecial
                    ? "Not needed for a special trip -- it gets an ST-######## trip code automatically."
                    : "A single trip can carry multiple shipments -- add each one separately."}
                </p>

                {shipmentNumbers.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-2">
                    {shipmentNumbers.map((number) => (
                      <span
                        key={number}
                        className="flex items-center gap-1.5 rounded-full bg-primary/10 px-3 py-1 text-xs font-medium text-primary"
                      >
                        {number}
                        <button
                          type="button"
                          onClick={() => removeShipmentNumber(number)}
                          className="text-primary/70 hover:text-primary"
                          aria-label={`Remove ${number}`}
                        >
                          ✕
                        </button>
                      </span>
                    ))}
                  </div>
                )}

                <div className="flex gap-2">
                  <input
                    type="text"
                    inputMode="numeric"
                    maxLength={8}
                    value={shipmentNoInput}
                    onChange={(e) =>
                      setShipmentNoInput(e.target.value.replace(/\D/g, ""))
                    }
                    onKeyDown={(e) => {
                      if (e.key === "Enter") {
                        e.preventDefault();
                        addShipmentNumber();
                      }
                    }}
                    placeholder="8-digit shipment number"
                    disabled={shipmentNumbers.length >= MAX_SHIPMENT_NUMBERS}
                    className={inputStyles}
                  />
                  <button
                    type="button"
                    onClick={addShipmentNumber}
                    disabled={
                      !shipmentNoInput.trim() ||
                      shipmentNumbers.length >= MAX_SHIPMENT_NUMBERS
                    }
                    className="shrink-0 rounded-xl border border-border px-4 py-2 text-sm font-medium text-fg transition hover:bg-surface-hover disabled:cursor-not-allowed disabled:opacity-50"
                  >
                    Add
                  </button>
                </div>
                </fieldset>
              </div>

              {customerChart && (
                <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                  <div>
                    <label className="mb-1 block text-sm font-medium text-fg">
                      Customer
                    </label>
                    <SearchSelect
                      value={selectedCustomer || null}
                      options={customerOptions}
                      onChange={(c) => pickCustomer(c ? c.id : "")}
                      placeholder="Select customer"
                      getOptionLabel={(c) => c?.label || ""}
                      getOptionValue={(c) => String(c?.id)}
                    />
                  </div>
                  {selectedCustomer && selectedCustomer.id !== "none" && (
                    <div>
                      <label className="mb-1 block text-sm font-medium text-fg">
                        Tier
                      </label>
                      <div className="flex flex-wrap gap-2">
                        {selectedCustomer.tiers.map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => pickTier(t.id)}
                            title={t.description || undefined}
                            className={`rounded-xl border px-3 py-2 text-sm font-semibold ${
                              String(t.id) === String(tierId)
                                ? "border-primary bg-primary/10 text-primary"
                                : "border-border text-fg-muted hover:bg-surface-hover"
                            }`}
                          >
                            {t.name}
                            <span className="ml-1.5 text-xs font-normal">
                              {t.rate_source === "lane" ? "lane rate" : "trip profile"}
                            </span>
                          </button>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              )}

              <div>
                <label className="mb-1 block text-sm font-medium text-fg">
                  Start point
                </label>
                <SearchSelect
                  value={hubStores.find(
                    (s) => String(s.id) === String(originStoreId),
                  )}
                  options={hubStores}
                  onChange={(store) => setOriginStoreId(store?.id || "")}
                  placeholder="Select hub, supplier or customer"
                  getOptionLabel={(store) => store ? `${store.name} (${(store.is_hub ? "hub" : store.is_supplier ? "supplier" : "customer")})` : ""}
                  getOptionValue={(store) => store?.id}
                />
              </div>

              <div>
                <label className="mb-1 block text-sm font-medium text-fg">
                  Destination Stores ({selectedDestinationIds.length}/
                  {MAX_DESTINATION_STORES})
                </label>
                <p className="mb-2 text-xs text-fg-subtle">
                  {customerChart && !selectedCustomer
                    ? "Pick the customer first."
                    : customerChart && selectedCustomer?.id !== "none" && !selectedTier
                      ? "Pick a tier to see its locations."
                      : selectedTier
                        ? `Only ${selectedCustomer.label} · ${selectedTier.name} locations are listed. The driver visits each in turn.`
                        : "A trip can cover multiple stores under one dispatch -- the driver visits each in turn. The first store selected sets the trip's pay rate."}
                </p>

                {selectedDestinationIds.length > 0 && (
                  <div className="mb-2 flex flex-wrap gap-2">
                    {selectedDestinationIds.map((storeId, index) => {
                      const store = destinationStores.find(
                        (s) => s.id === storeId,
                      );
                      return (
                        <span
                          key={storeId}
                          className="flex items-center gap-1.5 rounded-full border border-primary/30 bg-primary/10 px-3 py-1 text-xs font-medium text-fg"
                        >
                          {index === 0 && (
                            <span className="rounded-full bg-primary px-1.5 py-0.5 text-[10px] font-semibold text-primary-foreground">
                              1st
                            </span>
                          )}
                          {store ? storeLabel(store) : `Store #${storeId}`}
                          <button
                            type="button"
                            onClick={() => removeDestination(storeId)}
                            className="text-fg-muted hover:text-danger"
                          >
                            ✕
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}

                <input
                  type="text"
                  value={destinationSearch}
                  onChange={(e) => setDestinationSearch(e.target.value)}
                  placeholder="Search stores..."
                  className={`${inputStyles} mb-2`}
                />

                <div className="max-h-56 space-y-1 overflow-y-auto rounded-xl border border-border p-2">
                  {filteredDestinationStores.length === 0 ? (
                    <p className="p-2 text-xs text-fg-subtle">
                      No stores match.
                    </p>
                  ) : (
                    filteredDestinationStores.map((store) => {
                      const isSelected = selectedDestinationIds.includes(
                        store.id,
                      );
                      const isDisabled =
                        !isSelected &&
                        selectedDestinationIds.length >= MAX_DESTINATION_STORES;
                      return (
                        <label
                          key={store.id}
                          className={`flex items-center gap-2 rounded-lg px-2 py-1.5 text-sm transition-colors ${
                            isSelected ? "bg-primary/10 text-fg" : "text-fg-muted"
                          } ${isDisabled ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:bg-surface-hover"}`}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={isDisabled}
                            onChange={() => toggleDestination(store.id)}
                            className="h-4 w-4 rounded border-border"
                          />
                          {storeLabel(store)}
                        </label>
                      );
                    })
                  )}
                </div>
              </div>

              {!isSpecial && (
              <ShipmentStorePairing
                numbers={shipmentNumbers}
                stores={selectedDestinationIds
                  .map((id) => destinationStores.find((s) => s.id === id))
                  .filter(Boolean)}
                value={shipmentStores}
                onChange={setShipmentStores}
              />
              )}

              {anyDestinationRequiresHelper && (
              <div>
                <div className="mb-1 flex flex-wrap items-center justify-between gap-2">
                  <label className="block text-sm font-medium text-fg">
                    Helpers ({selectedHelperIds.length}/3)
                  </label>
                  <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-fg-muted">
                    <input
                      type="checkbox"
                      checked={driverAsHelper}
                      onChange={(e) => setDriverAsHelper(e.target.checked)}
                      className="h-4 w-4 accent-primary"
                    />
                    Driver as Helper
                    <span className="font-normal text-fg-subtle">(rare -- a driver rides as helper)</span>
                  </label>
                </div>
                {!driverId ? (
                  <p className="text-xs text-fg-subtle">
                    Select a driver first.
                  </p>
                ) : helpers.length === 0 ? (
                  <p className="text-xs text-fg-subtle">
                    No available helpers found.
                  </p>
                ) : (
                  <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                    {helpers.map((helper) => {
                      const isSelected = selectedHelperIds.includes(
                        helper.id,
                      );
                      const isDisabled =
                        (!isSelected && selectedHelperIds.length >= 3) ||
                        (!isSelected && Boolean(helper.busy_trip));
                      return (
                        <label
                          key={helper.id}
                          title={
                            helper.busy_trip
                              ? `Out on ${helper.busy_trip}`
                              : undefined
                          }
                          className={`flex items-center gap-2 rounded-xl border p-3 text-sm transition-colors ${
                            isSelected
                              ? "border-primary bg-primary/10 text-fg"
                              : "border-border text-fg-muted"
                          } ${isDisabled ? "cursor-not-allowed opacity-50" : "cursor-pointer hover:bg-surface-hover"}`}
                        >
                          <input
                            type="checkbox"
                            checked={isSelected}
                            disabled={isDisabled}
                            onChange={() => toggleHelper(helper.id)}
                            className="h-4 w-4 rounded border-border"
                          />
                          <span className="min-w-0">
                            {helper.first_name} {helper.last_name}
                            {helper.is_driver && (
                              <span className="ml-1 text-xs text-primary">
                                · Driver{helper.busy_trip ? `, on ${helper.busy_trip}` : ""}
                              </span>
                            )}
                            {helper.also_helper && (
                              <span className="ml-1 text-xs text-fg-subtle">· {helper.department}, also helper</span>
                            )}
                          </span>
                        </label>
                      );
                    })}
                  </div>
                )}
              </div>
              )}

              </>
              )}

              {!isRouteRide && ratePreview && (
                <div
                  className={`rounded-xl border px-4 py-3 text-sm ${
                    ratePreview.ok
                      ? "border-dashed border-warning/60 bg-warning/10 text-fg"
                      : "border-danger/40 bg-danger/10 text-danger"
                  }`}
                >
                  {ratePreview.ok && ratePreview.no_rate ? (
                    "This location has no rate -- type the special trip rate below."
                  ) : ratePreview.ok ? (
                    <div className="flex flex-wrap items-baseline justify-between gap-2">
                      <span>
                        Driver 1st trip pays{" "}
                        <b className="tabular-nums">
                          {peso(ratePreview.driver_first_trip_rate)}
                        </b>
                        {ratePreview.helper_first_trip_rate > 0 &&
                          ` · helper ${peso(ratePreview.helper_first_trip_rate)}`}
                      </span>
                      <span className="text-xs text-fg-muted">{ratePreview.source}</span>
                    </div>
                  ) : (
                    ratePreview.message
                  )}
                </div>
              )}

              {isSpecial && !isRouteRide && !canSetOneOffRate && (
                <p className="rounded-xl border border-border bg-surface-hover p-3 text-xs text-fg-muted">
                  The rate for this special trip is set by a superadmin (or someone allowed on the
                  Org Chart) on the trip after dispatch.
                </p>
              )}
              {isSpecial && !isRouteRide && canSetOneOffRate && (
                <SpecialRateFields
                  driverRate={specialDriverRate}
                  onDriverRate={setSpecialDriverRate}
                  helperRate={specialHelperRate}
                  onHelperRate={setSpecialHelperRate}
                  note={specialRateNote}
                  onNote={setSpecialRateNote}
                  showHelper={selectedHelperIds.length > 0}
                  required={Boolean(ratePreview?.no_rate)}
                  inputClassName={inputStyles}
                />
              )}

              {canEditPage && (
                <button
                onClick={isRouteRide ? handleRouteRide : handleSubmit}
                disabled={
                  submitting || (isRouteRide ? !driverId || !hostTripId : !canSubmit)
                }
                className="w-full rounded-xl bg-primary px-6 py-3 text-sm font-semibold text-primary-foreground transition-colors hover:bg-primary-hover disabled:cursor-not-allowed disabled:opacity-50 sm:w-auto"
              >
                {submitting
                  ? isRouteRide
                    ? "Assigning..."
                    : "Dispatching..."
                  : isRouteRide
                    ? "Assign Route Ride"
                    : "Dispatch Trip"}
              </button>
              )}
            </>
          )}
        </div>
      )}
    </div>
  );
}
