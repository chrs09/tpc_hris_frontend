import api from "./services/api";

// Confidential data (backend app/api/confidential.py). Bank and ID numbers
// come masked (••••1234); people with the "Reveal bank and ID numbers"
// tick (and everyone for their own record) can reveal them. Each reveal
// is logged.

// subjectType: "employee" | "applicant"; what: "bank" | "government";
// field (optional): just one number, e.g. "sss_number".
// Returns { field: full value }.
export const revealConfidential = async ({ subjectType, subjectId, what, source, field }) =>
  (
    await api.post("/confidential/reveal", {
      subject_type: subjectType,
      subject_id: subjectId,
      what,
      source,
      field,
    })
  ).data.values;

// Superadmin: every reveal, newest first.
export const getConfidentialViews = async (params = {}) =>
  (await api.get("/confidential/views", { params })).data;

// A masked copy from the server ("••••1234").
export const isMasked = (value) => typeof value === "string" && value.includes("•");
