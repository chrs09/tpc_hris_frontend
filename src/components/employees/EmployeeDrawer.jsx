import { useState, useEffect } from "react";
import toast from "react-hot-toast";
import { mapEmployeeToForm } from "../../utils/mapEmployee";
import { updateEmployeeDetails } from "../../api/employee";
import { getScheduleTemplates } from "../../api/scheduleTemplates";
import EmployeeForm from "./EmployeeForm";
import WorkHistory from "./WorkHistory";
import { confirmDialog } from "../ui/dialog/dialogService";
import SearchSelect from "../SearchSelect";
import DateInput from "../ui/datePicker/DateInput";

const INACTIVE_REASON_OPTIONS = [
  { value: "RESIGNED", label: "Resigned" },
  { value: "TERMINATED", label: "Terminated" },
  { value: "AWOL", label: "AWOL" },
  { value: "END_OF_CONTRACT", label: "End of Contract" },
  { value: "RETIRED", label: "Retired" },
  { value: "OTHERS", label: "Others" },
];

const tabs = [
  { key: "basic", label: "Basic Information" },
  { key: "personal", label: "Personal Details" },
  { key: "government", label: "Government & Legal" },
  { key: "files", label: "Employment Files" },
  { key: "history", label: "Work History" },
];

export default function EmployeeDrawer({
  employee,
  isOpen,
  onClose,
  onSuccess,
  // False = view-only (no Edit button); see useModuleAccess().canEdit.
  canEdit = true,
  // Refresh the list without closing (Work History changes).
  onDataChanged,
}) {
  const [activeTab, setActiveTab] = useState("basic");
  const [isEditing, setIsEditing] = useState(false);
  const [formData, setFormData] = useState({});
  const [previewImage, setPreviewImage] = useState(null);
  const [showInactiveModal, setShowInactiveModal] = useState(false);
  const [scheduleTemplates, setScheduleTemplates] = useState([]);
  const [errors, setErrors] = useState({});

  useEffect(() => {
    if (!isOpen) return;

    const loadSchedules = async () => {
      try {
        const data = await getScheduleTemplates();

        setScheduleTemplates(data || []);
      } catch (error) {
        console.error("Schedule API Error:", error);
      }
    };

    loadSchedules();
  }, [isOpen]);

  if (!isOpen || !employee) return null;

  const displayData = isEditing ? formData : mapEmployeeToForm(employee);

  const handleClose = async () => {
    if (isEditing) {
      const confirmLeave = await confirmDialog("Discard unsaved changes?");
      if (!confirmLeave) return;
    }

    setIsEditing(false);
    setActiveTab("basic");
    setPreviewImage(null);
    setShowInactiveModal(false);
    onClose();
  };

  const handleEdit = () => {
    setFormData(mapEmployeeToForm(employee));
    setIsEditing(true);
  };

  const handleCancel = () => {
    setFormData(mapEmployeeToForm(employee));
    setIsEditing(false);
    setPreviewImage(null);
    setShowInactiveModal(false);
  };

  const handleChange = (field, value) => {
    setErrors((prev) => ({
      ...prev,
      [field]: undefined,
    }));
    if (field === "is_active") {
      const normalizedValue = Number(value);

      if (normalizedValue === 0) {
        setFormData((prev) => ({
          ...prev,
          is_active: 0,
        }));
        setShowInactiveModal(true);
        return;
      }

      setFormData((prev) => ({
        ...prev,
        is_active: 1,
        inactive_reason: "",
        inactive_date: "",
        inactive_remarks: "",
      }));
      return;
    }

    setFormData((prev) => ({
      ...prev,
      [field]: value,
    }));
  };

  const handleFileChange = (field, file) => {
    if (!file) return;

    const preview = URL.createObjectURL(file);

    setFormData((prev) => ({
      ...prev,
      [field]: preview,
      [`${field}_file`]: file,
    }));
  };

  const handleSave = async () => {
    if (!validateForm()) {
      toast.error("Please complete all required fields.");
      return;
    }
    try {
      const DOCUMENT_TYPE_MAP = {
        profile_image_file: "PROFILE_IMAGE",
        cv_file: "CV",
        contract_file: "CONTRACT",
        nbi_clearance_file: "NBI_CLEARANCE",
        brgy_clearance_file: "BRGY_CLEARANCE",
        company_id_file: "COMPANY_ID",
        account_number_upload_file: "ACCOUNT_NUMBER",
        accountability_file: "ACCOUNTABILITY",
        license_file: "LICENSE",
        license_back_file: "LICENSE_BACK",
        police_clearance_file: "POLICE_CLEARANCE",
        healthcard_file: "HEALTHCARD",
        xray_file: "XRAY",
        sss_upload_file: "SSS",
        philhealth_upload_file: "PHILHEALTH",
        pagibig_upload_file: "PAGIBIG",
        nc3_file: "NC3",
        defensive_driving_file: "DEFENSIVE_DRIVING",
      };

      if (Number(formData.is_active) === 0) {
        if (!formData.inactive_reason || !formData.inactive_date) {
          toast.error("Inactive employee requires reason and inactive date.");
          return;
        }
      }

      const formDataUpload = new FormData();

      Object.keys(formData).forEach((key) => {
        const value = formData[key];

        if (key.endsWith("_file") && value instanceof File) {
          const docType = DOCUMENT_TYPE_MAP[key];
          if (!docType) return;

          formDataUpload.append("files", value);
          formDataUpload.append("document_types", docType);
          return;
        }

        if (typeof value === "string" && value.startsWith("blob:")) {
          return;
        }

        if (
          key === "education_records" ||
          key === "employment_history" ||
          key === "character_references"
        ) {
          formDataUpload.append(key, JSON.stringify(value || []));
          return;
        }

        if (key === "document_expiries") {
          formDataUpload.append(key, JSON.stringify(value || {}));
          return;
        }

        if (!key.endsWith("_file") && value !== null && value !== undefined) {
          formDataUpload.append(key, value);
        }
      });

      await updateEmployeeDetails(employee.id, formDataUpload);

      if (Number(formData.is_active) === 0) {
        toast.success(
          `${formData.first_name} ${formData.last_name} marked as inactive.`,
        );
      } else {
        toast.success(
          `${formData.first_name} ${formData.last_name} updated successfully.`,
        );
      }

      setIsEditing(false);
      setShowInactiveModal(false);

      if (onSuccess) {
        onSuccess();
      }

      setTimeout(() => {
        toast.dismiss();
      }, 2500);
    } catch (error) {
      console.error("Update failed:", error);

      toast.error("Update failed. Please try again.");

      setTimeout(() => {
        toast.dismiss();
      }, 2500);
    }
  };

  //Validation
  const validateForm = () => {
    const newErrors = {};

    const requiredFields = {
      first_name: "First Name",
      last_name: "Last Name",
      department: "Department",
      position: "Position",
      date_hired: "Date Hired",
      employment_type: "Employment Type",
      payroll_type: "Payroll Type",
    };

    Object.entries(requiredFields).forEach(([field, label]) => {
      if (!formData[field]?.toString().trim()) {
        newErrors[field] = `${label} is required`;
      }
    });

    // if (["CdcDriver", "CpdcDriver"].includes(formData.department)) {
    //   if (!formData.license) {
    //     newErrors.license = "Driver's License is required";
    //   }

    //   if (!formData.nc3) {
    //     newErrors.nc3 = "NC3 is required";
    //   }
    // }

    setErrors(newErrors);

    return Object.keys(newErrors).length === 0;
  };
  return (
    <>
      <div className="fixed inset-0 bg-black/40 z-40" onClick={handleClose} />

      <div className="fixed right-0 top-0 h-full w-full sm:w-175 bg-surface z-50 shadow-2xl overflow-y-auto">
        <div className="p-6 border-b border-border flex items-center justify-between">
          <h2 className="text-xl font-semibold text-fg">Employee Details</h2>

          {employee.updated_at && (
            <div className="mt-3 rounded-lg border border-border bg-surface-hover px-4 py-2 text-xs text-fg-muted">
              Updated by{" "}
              <span className="font-semibold text-fg">
                {employee.updated_by_name || "Unknown"}
              </span>
              <br />
              {new Date(employee.updated_at).toLocaleString()}
            </div>
          )}

          <div className="flex items-center gap-3">
            {!canEdit ? (
              <span className="rounded-full bg-surface-active px-3 py-1 text-xs font-medium text-fg-muted">
                View only
              </span>
            ) : !isEditing ? (
              <button
                type="button"
                onClick={handleEdit}
                className="px-4 py-2 rounded-lg bg-primary text-primary-foreground hover:bg-primary-hover"
              >
                Edit
              </button>
            ) : (
              <>
                <button
                  type="button"
                  onClick={handleSave}
                  className="px-4 py-2 rounded-lg bg-primary text-primary-foreground hover:bg-primary-hover"
                >
                  Save
                </button>

                <button
                  type="button"
                  onClick={handleCancel}
                  className="px-4 py-2 rounded-lg bg-surface-active text-fg hover:opacity-90"
                >
                  Cancel
                </button>
              </>
            )}

            <button
              type="button"
              onClick={handleClose}
              className="text-xl text-fg-muted hover:text-fg"
            >
              ✕
            </button>
          </div>
        </div>

        <div className="border-b border-border px-6">
          <div className="flex space-x-6 overflow-x-auto">
            {tabs.map((tab) => (
              <button
                key={tab.key}
                type="button"
                onClick={() => setActiveTab(tab.key)}
                className={`py-4 text-sm whitespace-nowrap ${
                  activeTab === tab.key
                    ? "text-fg border-b-2 border-fg font-semibold"
                    : "text-fg-subtle hover:text-fg"
                }`}
              >
                {tab.label}
              </button>
            ))}
          </div>
        </div>
        <EmployeeForm
          employee={employee}
          formData={displayData}
          isEditing={isEditing}
          activeTab={activeTab}
          handleChange={handleChange}
          handleFileChange={handleFileChange}
          previewImage={previewImage}
          setPreviewImage={setPreviewImage}
          scheduleTemplates={scheduleTemplates}
          errors={errors}
        />
        {activeTab === "history" && (
          <WorkHistory
            employee={employee}
            canEdit={canEdit}
            scheduleTemplates={scheduleTemplates}
            onChanged={onDataChanged}
          />
        )}
      </div>

      {showInactiveModal && (
        <div className="fixed inset-0 z-60 flex items-center justify-center bg-black/50 px-4">
          <div className="w-full max-w-lg rounded-2xl bg-surface p-6 shadow-2xl">
            <h3 className="text-lg font-semibold text-fg">
              Set Employee as Inactive
            </h3>

            <p className="mt-1 text-sm text-fg-subtle">
              Please provide the required details before saving.
            </p>

            <div className="mt-5 space-y-4">
              <div>
                <label className="mb-1 block text-sm text-fg">
                  Inactive Reason <span className="text-danger">*</span>
                </label>
                <SearchSelect
                  value={
                    INACTIVE_REASON_OPTIONS.find(
                      (option) => option.value === formData.inactive_reason,
                    ) || null
                  }
                  options={INACTIVE_REASON_OPTIONS}
                  onChange={(option) =>
                    handleChange("inactive_reason", option.value)
                  }
                  placeholder="Select reason"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm text-fg">
                  Inactive Date <span className="text-danger">*</span>
                </label>
                <DateInput
                  value={formData.inactive_date || ""}
                  onChange={(value) => handleChange("inactive_date", value)}
                  className="w-full border border-border rounded-lg px-3 py-2 bg-surface text-fg"
                />
              </div>

              <div>
                <label className="mb-1 block text-sm text-fg">Remarks</label>
                <textarea
                  rows={3}
                  value={formData.inactive_remarks || ""}
                  onChange={(e) =>
                    handleChange("inactive_remarks", e.target.value)
                  }
                  className="w-full border border-border rounded-lg px-3 py-2 bg-surface text-fg"
                  placeholder="Optional remarks..."
                />
              </div>
            </div>

            <div className="mt-6 flex justify-end gap-3">
              <button
                type="button"
                onClick={() => {
                  setShowInactiveModal(false);
                  setFormData((prev) => ({
                    ...prev,
                    is_active: 1,
                    inactive_reason: "",
                    inactive_date: "",
                    inactive_remarks: "",
                  }));
                }}
                className="px-4 py-2 rounded-lg bg-surface-active text-fg hover:opacity-90"
              >
                Cancel
              </button>

              <button
                type="button"
                onClick={() => setShowInactiveModal(false)}
                className="px-4 py-2 rounded-lg bg-primary text-primary-foreground hover:bg-primary-hover"
              >
                Done
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}
