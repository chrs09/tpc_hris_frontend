import api from "../services/api";

// Fleet operations (tpc_hris_backend/app/services/fleet_status.py).

// Set a unit to available / breakdown / maintenance / hold / retired.
export const setVehicleUnitStatus = async (unitId, { status, reason, until }) =>
  (
    await api.put(`/trip-maintenance/vehicle-units/${unitId}/status`, {
      status,
      reason: reason || null,
      until: until || null,
    })
  ).data;

// Truck availability for Trip Dispatch: counts per group + every unit.
export const getFleetBoard = async () =>
  (await api.get("/trip-maintenance/fleet-board")).data;

// Truck Utilization report, dates "YYYY-MM-DD".
export const getTruckUtilization = async (dateFrom, dateTo) =>
  (
    await api.get("/trip-maintenance/utilization", {
      params: { date_from: dateFrom, date_to: dateTo },
    })
  ).data;

// Utilization Settings: { base_days, partial_month: "full" | "prorate" }.
export const getUtilizationSettings = async () =>
  (await api.get("/trip-maintenance/utilization-settings")).data;

export const saveUtilizationSettings = async (settings) =>
  (await api.put("/trip-maintenance/utilization-settings", settings)).data;

// Fleet Management -> Fuel Consumption: km/L per vehicle type and per
// vehicle, by week or month (app/services/fuel_consumption.py).
export const getFuelConsumption = async ({ dateFrom, dateTo, group }) =>
  (
    await api.get("/trip-maintenance/fuel-consumption", {
      params: { date_from: dateFrom, date_to: dateTo, group },
    })
  ).data;
