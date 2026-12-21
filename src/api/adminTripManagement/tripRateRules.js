import api from "../services/api";

// Driver / helper rates by trip category, truck type and lane, each with
// an effective date (backend: app/api/tripProfile/trip_rate_rules.py).

// customerId: that customer's own rates (Customer Chart -> Rates);
// without it, the Driver Rates lanes.
export const getTripRateRules = async (customerId) => {
  const res = await api.get("/trip-rate-rules", {
    params: customerId ? { customer_id: customerId } : {},
  });
  return res.data;
};

export const createTripRateRule = async (payload) => {
  const res = await api.post("/trip-rate-rules", payload);
  return res.data;
};

export const updateTripRateRule = async (id, payload) => {
  const res = await api.put(`/trip-rate-rules/${id}`, payload);
  return res.data;
};

export const deleteTripRateRule = async (id) => {
  const res = await api.delete(`/trip-rate-rules/${id}`);
  return res.data;
};

// Who added / changed / deleted which rate, newest first. With a rule id:
// every change on that rate's lane (same category, truck, from and to).
export const getTripRateRuleHistory = async (ruleId) => {
  const res = await api.get("/trip-rate-rules/history", {
    params: ruleId ? { rule_id: ruleId } : {},
  });
  return res.data;
};

// Succeeding-trip rates after a "carry next rate" first trip (e.g. what a
// DP trip pays after a KA first trip). Backend:
// app/api/tripProfile/trip_carry_rates.py.
export const getCarryRates = async (firstProfileId) =>
  (await api.get("/trip-carry-rates", { params: { first_profile_id: firstProfileId } })).data;
export const addCarryRate = async (payload) => (await api.post("/trip-carry-rates", payload)).data;
export const deleteCarryRate = async (id) => (await api.delete(`/trip-carry-rates/${id}`)).data;
