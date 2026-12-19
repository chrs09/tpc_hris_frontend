import api from "../services/api";

export const getApplicants = async () => {
  const res = await api.get("/admin/applicants/");
  return res.data;
};

export const getApplicantOnboarding = async (id) => {
  const res = await api.get(`/admin/applicants/${id}/onboarding`);
  return res.data;
};

export const getApplicantDetail = async (id) => {
  const res = await api.get(`/admin/applicants/${id}`);
  return res.data;
};

export const updateApplicantStatus = async (id, payload) => {
  const res = await api.patch(`/admin/applicants/${id}/status`, payload);
  return res.data;
};

export const getApplicantRemarks = async (id) => {
  const res = await api.get(`/admin/applicants/${id}/remarks`);
  return res.data;
};

export const addApplicantRemark = async (id, formData) => {
  const res = await api.post(`/admin/applicants/${id}/remarks`, formData, {
    headers: {
      "Content-Type": "multipart/form-data",
    },
  });
  return res.data;
};

// Lets an admin fill in a birthday the applicant forgot on their
// onboarding form -- conversion to employee requires it.
export const updateApplicantOnboardingBirthday = async (
  applicantId,
  birthday,
) => {
  const res = await api.patch(
    `/admin/applicants/${applicantId}/onboarding/birthday`,
    { birthday },
  );
  return res.data;
};

export const convertApplicantToEmployee = async (applicantId, payload) => {
  const response = await api.post(
    `/admin/applicants/${applicantId}/convert-to-employee`,
    payload,
  );
  return response.data;
};

// Fix & Submit: the answers that block the onboarding form, and HR
// submitting it for the applicant (only those answers can change).
export const getApplicantFormProblems = async (applicantId) => {
  const response = await api.get(
    `/admin/applicants/${applicantId}/onboarding/problems`,
  );
  return response.data;
};

export const submitFormForApplicant = async (applicantId, values) => {
  const response = await api.post(
    `/admin/applicants/${applicantId}/onboarding/submit-for-applicant`,
    { values },
  );
  return response.data;
};

export const generateEmploymentForm = async (applicantId) => {
  const response = await api.post(
    `/admin/applicants/${applicantId}/generate-employment-form`,
  );
  return response.data;
};

// Convert to Employee's confirmation: the account role picked from the
// department and that role's saved Role Access defaults (null = built-in).
export const getConvertAccessPreview = async (department) =>
  (await api.get("/admin/applicants/access-preview", { params: { department } })).data;

// Send for approval (new hires): HR sends the hired applicant with the
// department, position and start date; the HR approver (Fritzie / a
// superadmin) fills the rate and does the final conversion on HR Approvals
// (backend: app/api/admin/applicants.py, app/api/hr_approvals.py).
export const requestApplicantConversion = async (applicantId, payload) =>
  (await api.post(`/admin/applicants/${applicantId}/request-conversion`, payload)).data;

export const cancelApplicantConversionRequest = async (applicantId) =>
  (await api.delete(`/admin/applicants/${applicantId}/request-conversion`)).data;
