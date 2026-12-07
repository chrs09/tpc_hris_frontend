import useNoScheduleLabel from "../../hooks/useNoScheduleLabel";
import { useEffect, useState } from "react";
import SeparationDetails from "./SeparationDetails";
import FileHistoryModal from "./FileHistoryModal";
import DefaultProfileImage from "./../../assets/logo/default/default-profile.jpg";
import { getBanks } from "../../api/banks";
import { civilStatusOptions } from "../../constants/civilStatus";
import { employeeRoles } from "../../constants/employeeRole";
import SearchSelect from "../SearchSelect";
import {
  schoolYearFromOptions,
  schoolYearOptions,
} from "../../utils/onboarding/constants";
import DateInput from "../ui/datePicker/DateInput";
import { MaskToggle } from "../confidential/RevealButton";
import toast from "react-hot-toast";
import { isMasked, revealConfidential } from "../../api/confidential";

// Masked form fields -> the reveal group and the backend's field name.
const MASKED_FIELDS = {
  sss: { what: "government", apiField: "sss_number" },
  philhealth: { what: "government", apiField: "philhealth_number" },
  pagibig: { what: "government", apiField: "pagibig_number" },
  tin: { what: "government", apiField: "tin_number" },
  account_name: { what: "bank", apiField: "account_name" },
  account_number: { what: "bank", apiField: "account_number" },
};

const getFileUrl = (filePath) => {
  if (!filePath) return "";

  return filePath.startsWith("http")
    ? filePath
    : `${import.meta.env.VITE_API_URL}/${filePath}`;
};

const genderOptions = ["Male", "Female", "Other", "Prefer not to say"];

const emptyEducation = {
  level: "",
  institution: "",
  degree: "",
  year_from: "",
  year_to: "",
  skills: "",
};

const emptyEmployment = {
  company_name: "",
  position: "",
  date_from: "",
  date_to: "",
};

const emptyReference = {
  name: "",
  position: "",
  address: "",
  contact: "",
};

const DRIVER_DEPARTMENTS = ["CdcDriver", "CpdcDriver", "WingvanDriver"];

export default function EmployeeForm({
  employee,
  formData,
  isEditing,
  activeTab,
  handleChange,
  handleFileChange,
  previewImage,
  setPreviewImage,
  scheduleTemplates,
  errors = {},
  // My Profile draws its own header (photo, name, position).
  hideProfileHeader = false,
}) {
  const noScheduleLabel = useNoScheduleLabel();
  const profileImageFromDB = employee?.files?.find(
    (f) => f.document_type === "PROFILE_IMAGE",
  )?.file_url;

  const educationRecords = Array.isArray(formData.education_records)
    ? formData.education_records
    : [];

  const employmentHistory = Array.isArray(formData.employment_history)
    ? formData.employment_history
    : [];

  const characterReferences = Array.isArray(formData.character_references)
    ? formData.character_references
    : [];

  const departmentOptions = Object.values(employeeRoles).filter(
    (option) => option !== "All",
  );
  // Bank Type choices come from Finance -> Bank Master. An employee's current
  // bank stays selectable even if it was hidden since.
  const [bankNames, setBankNames] = useState([]);
  useEffect(() => {
    getBanks()
      .then((banks) => setBankNames(banks.map((bank) => bank.name)))
      .catch(() => setBankNames([]));
  }, []);
  const bankOptions =
    formData.bank_type && !bankNames.includes(formData.bank_type)
      ? [...bankNames, formData.bank_type]
      : bankNames;

  // Blank = no fixed work hours (drivers / helpers paid per trip), shown
  // with its name from the Work Schedules page (e.g. "Per Trip").
  const scheduleOptions = [
    { value: "", label: noScheduleLabel },
    ...(scheduleTemplates?.map((schedule) => ({
      value: schedule.id,
      label: schedule.name,
    })) || []),
  ];

  const isDriver = DRIVER_DEPARTMENTS.includes(formData.department);

  const isSuperAdmin = localStorage.getItem("role") === "superadmin";

  // Confidential data (backend app/services/confidential.py): what this
  // viewer may see on this record. A new employee (no record yet) or an
  // old response without `access` shows everything as before.
  const access = employee?.access;
  const hidesPersonal = Boolean(access && !access.can_view_personal);
  // Pay: superadmin, the "View pay" tick, or your own record. Only a
  // superadmin enters it.
  const showsPay = isSuperAdmin || Boolean(access?.can_view_pay);
  // Masked numbers (••••1234) each get an eye: it fetches just that number
  // (logged on Confidential Views) and shows / hides it. Fetched numbers
  // are kept for this employee, so hiding and showing again isn't
  // re-logged; opening another employee starts masked. Saving a value
  // that's still masked keeps the stored one, and a typed number wins.
  const [revealed, setRevealed] = useState({});
  const [unmasked, setUnmasked] = useState({});
  const [revealBusy, setRevealBusy] = useState(null);
  const [revealedFor, setRevealedFor] = useState(employee?.id);
  if (revealedFor !== employee?.id) {
    setRevealedFor(employee?.id);
    setRevealed({});
    setUnmasked({});
  }
  const shownValue = (field) =>
    isMasked(formData[field]) && unmasked[field] && revealed[field] != null
      ? revealed[field]
      : formData[field];
  const toggleMask = async (field) => {
    if (unmasked[field]) {
      setUnmasked((prev) => ({ ...prev, [field]: false }));
      return;
    }
    if (revealed[field] == null) {
      const { what, apiField } = MASKED_FIELDS[field];
      setRevealBusy(field);
      try {
        const values = await revealConfidential({
          subjectType: "employee",
          subjectId: employee.id,
          what,
          field: apiField,
          source: "Employee Details",
        });
        setRevealed((prev) => ({ ...prev, [field]: values[apiField] ?? "" }));
      } catch (err) {
        toast.error(err?.response?.data?.detail || "Couldn't show the number.");
        return;
      } finally {
        setRevealBusy(null);
      }
    }
    setUnmasked((prev) => ({ ...prev, [field]: true }));
  };
  // The eye for a field, only while it's masked and the viewer may reveal.
  const maskToggle = (field, label) =>
    employee?.id && access?.can_reveal_ids && isMasked(formData[field]) ? (
      <MaskToggle
        label={label}
        shown={Boolean(unmasked[field])}
        busy={revealBusy === field}
        onClick={() => toggleMask(field)}
      />
    ) : null;
  // Department, position, pay and schedule of an existing employee change
  // only in Work History (with an effective date); a new employee sets them here.
  const jobEditable = isEditing && !employee?.id;
  const payEditable = jobEditable && isSuperAdmin;

  const handleEducationChange = (index, field, value) => {
    const updated = [...educationRecords];

    updated[index] = {
      ...updated[index],
      [field]: value,
    };

    handleChange("education_records", updated);
  };

  const addEducation = () => {
    handleChange("education_records", [
      ...educationRecords,
      { ...emptyEducation },
    ]);
  };

  const removeEducation = (index) => {
    const updated = educationRecords.filter((_, i) => i !== index);
    handleChange("education_records", updated);
  };

  const handleEmploymentChange = (index, field, value) => {
    const updated = [...employmentHistory];

    updated[index] = {
      ...updated[index],
      [field]: value,
    };

    handleChange("employment_history", updated);
  };

  const addEmployment = () => {
    handleChange("employment_history", [
      ...employmentHistory,
      { ...emptyEmployment },
    ]);
  };

  const removeEmployment = (index) => {
    const updated = employmentHistory.filter((_, i) => i !== index);
    handleChange("employment_history", updated);
  };

  const handleReferenceChange = (index, field, value) => {
    const updated = [...characterReferences];

    updated[index] = {
      ...updated[index],
      [field]: value,
    };

    handleChange("character_references", updated);
  };

  const addReference = () => {
    if (characterReferences.length >= 3) return;

    handleChange("character_references", [
      ...characterReferences,
      { ...emptyReference },
    ]);
  };

  const removeReference = (index) => {
    const updated = characterReferences.filter((_, i) => i !== index);
    handleChange("character_references", updated);
  };

  return (
    <div className="p-6 space-y-10">
      {/* ================= BASIC ================= */}
      {activeTab === "basic" && (
        <>
          <div
            className={`flex items-center gap-6 mb-6 ${hideProfileHeader ? "hidden" : ""}`}
          >
            <img
              src={
                formData.profile_image?.startsWith("blob:")
                  ? formData.profile_image
                  : profileImageFromDB
                    ? getFileUrl(profileImageFromDB)
                    : DefaultProfileImage
              }
              alt="Profile"
              onClick={() =>
                setPreviewImage(
                  formData.profile_image?.startsWith("blob:")
                    ? formData.profile_image
                    : profileImageFromDB
                      ? getFileUrl(profileImageFromDB)
                      : DefaultProfileImage,
                )
              }
              className="w-28 h-28 rounded-xl object-cover border cursor-pointer"
            />

            <div>
              <h3 className="text-2xl font-bold font-serif capitalize">
                {formData.first_name} {formData.middle_name}{" "}
                {formData.last_name} {formData.suffix || ""}
              </h3>

              <p>
                {formData.position} • {formData.department}
              </p>

              {employee && (
                <p className="text-sm mt-1">Employee ID: {employee.id}</p>
              )}

              {(isEditing || Number(formData.is_active) === 0) && (
                <div className="mt-3 flex items-center gap-3">
                  <span className="text-sm text-fg-muted">Status</span>

                  {isEditing && (
                    <button
                      type="button"
                      onClick={() =>
                        handleChange("is_active", formData.is_active ? 0 : 1)
                      }
                      className={`w-12 h-6 flex items-center rounded-full p-1 transition ${
                        Number(formData.is_active) === 1
                          ? "bg-success"
                          : "bg-surface-active"
                      }`}
                    >
                      <div
                        className={`bg-surface w-4 h-4 rounded-full transition ${
                          Number(formData.is_active) === 1
                            ? "translate-x-6"
                            : ""
                        }`}
                      />
                    </button>
                  )}

                  <span className="text-sm font-medium">
                    {Number(formData.is_active) === 1 ? "Active" : "Inactive"}
                  </span>
                </div>
              )}
            </div>
          </div>

          <Section title="Basic Information">
            <EditableField
              label="First Name"
              field="first_name"
              value={formData.first_name}
              isEditing={isEditing}
              onChange={handleChange}
              error={errors.first_name}
              required
            />
            <EditableField
              label="Middle Name"
              field="middle_name"
              value={formData.middle_name}
              isEditing={isEditing}
              onChange={handleChange}
            />
            <EditableField
              label="Last Name"
              field="last_name"
              value={formData.last_name}
              isEditing={isEditing}
              onChange={handleChange}
              error={errors.last_name}
              required
            />
            <EditableField
              label="Suffix"
              field="suffix"
              value={formData.suffix}
              isEditing={isEditing}
              onChange={handleChange}
            />
            <EditableField
              label="Email"
              field="email"
              value={formData.email}
              isEditing={isEditing}
              onChange={handleChange}
              error={errors.email}
            />
            {isEditing && employee?.id && (
              <p className="md:col-span-2 rounded-lg bg-surface-hover px-3 py-2 text-xs text-fg-muted">
                Department, position, pay and work schedule are changed in the{" "}
                <strong>Work History</strong> tab, with an effective date.
              </p>
            )}
            <EditableField
              label="Department"
              field="department"
              value={formData.department}
              isEditing={jobEditable}
              onChange={handleChange}
              options={departmentOptions}
              error={errors.department}
              required
            />
            <EditableField
              label="Position"
              field="position"
              value={formData.position}
              isEditing={jobEditable}
              onChange={handleChange}
              error={errors.position}
              required
            />
            {showsPay && formData.payroll_type === "Monthly" ? (
              <>
                <EditableField
                  label="Monthly Basic"
                  field="monthly_basic"
                  value={formData.monthly_basic}
                  type="number"
                  isEditing={payEditable}
                  onChange={handleChange}
                />
                <EditableField
                  label="Monthly Allowance"
                  field="monthly_allow"
                  value={formData.monthly_allow}
                  type="number"
                  isEditing={payEditable}
                  onChange={handleChange}
                />
                <div className="space-y-1">
                  <label className="text-sm text-fg font-semibold">
                    Daily Rate Equivalent
                  </label>
                  <p className="font-serif text-fg-muted">
                    ₱
                    {((Number(formData.monthly_basic || 0) * 12) / 313).toFixed(
                      2,
                    )}{" "}
                    / day
                    <span className="text-xs text-fg-subtle ml-2">
                      (Monthly Basic × 12 ÷ 313 — auto-computed, not stored
                      directly)
                    </span>
                  </p>
                </div>
              </>
            ) : (
              showsPay && (
                <EditableField
                  label="Daily Rate"
                  field="daily_rate"
                  value={formData.daily_rate}
                  type="number"
                  isEditing={payEditable}
                  onChange={handleChange}
                />
              )
            )}

            <EditableField
              label="Employment Type"
              field="employment_type"
              value={formData.employment_type}
              isEditing={jobEditable}
              onChange={handleChange}
              options={[
                "Regular",
                "Probationary",
                "Contractual",
                "Project Based",
              ]}
              error={errors.employment_type}
              required
            />

            <EditableField
              label="Payroll Type"
              field="payroll_type"
              value={formData.payroll_type}
              isEditing={jobEditable}
              onChange={handleChange}
              options={["Daily", "Weekly", "Monthly"]}
              error={errors.payroll_type}
              required
            />
            <EditableField
              label="Work Schedule"
              field="schedule_template_id"
              value={formData.schedule_template_id}
              isEditing={jobEditable}
              onChange={handleChange}
              options={scheduleOptions}
            />
            {/* A different time in / out on a specific day, approved by
                their head (Schedule Change) -- per employee. */}
            <EditableField
              label="Can request schedule changes"
              field="allow_schedule_change"
              value={formData.allow_schedule_change || "No"}
              isEditing={isEditing}
              onChange={handleChange}
              options={["Yes", "No"]}
            />
            {/* Not a helper by position but sometimes goes out as one
                (e.g. a Motorpool mechanic): listed in Trip Dispatch's
                helpers, paid the helper trip rate on top of their pay. */}
            <EditableField
              label="Also works as helper"
              field="also_helper"
              value={formData.also_helper || "No"}
              isEditing={isEditing}
              onChange={handleChange}
              options={["Yes", "No"]}
            />
            <EditableField
              label="Date Hired"
              field="date_hired"
              value={formData.date_hired}
              type="date"
              isEditing={isEditing}
              onChange={handleChange}
              error={errors.date_hired}
              required
            />
          </Section>

          {Number(formData.is_active) === 0 && (
            <Section title="Inactive Employee Details">
              <EditableField
                label="Inactive Reason"
                field="inactive_reason"
                value={formData.inactive_reason}
                isEditing={false}
                onChange={handleChange}
              />
              <EditableField
                label="Inactive Date"
                field="inactive_date"
                value={formData.inactive_date}
                isEditing={false}
                onChange={handleChange}
              />
              <EditableField
                label="Inactive Remarks"
                field="inactive_remarks"
                value={formData.inactive_remarks}
                isEditing={false}
                onChange={handleChange}
              />
              {employee?.id && <SeparationDetails employeeId={employee.id} />}
            </Section>
          )}
        </>
      )}

      {/* ================= PERSONAL ================= */}
      {activeTab === "personal" && (
        <>
          {hidesPersonal && (
            <p className="rounded-lg bg-surface-hover px-3 py-2 text-sm text-fg-muted">
              Personal details, family, emergency contact and character
              references are hidden. They need the "View personal data" tick on
              the Org Chart.
            </p>
          )}
          {!hidesPersonal && (
            <>
              <Section title="Personal Information">
                <EditableField
                  label="Birthday"
                  field="birthday"
                  value={formData.birthday}
                  type="date"
                  isEditing={isEditing}
                  onChange={handleChange}
                />
                <EditableField
                  label="Birthplace"
                  field="birthplace"
                  value={formData.birthplace}
                  isEditing={isEditing}
                  onChange={handleChange}
                />
                <EditableField
                  label="Civil Status"
                  field="civil_status"
                  value={formData.civil_status}
                  isEditing={isEditing}
                  onChange={handleChange}
                  options={civilStatusOptions}
                />
                <EditableField
                  label="Gender"
                  field="gender"
                  value={formData.gender}
                  isEditing={isEditing}
                  onChange={handleChange}
                  options={genderOptions}
                />
                <EditableField
                  label="Citizenship"
                  field="citizenship"
                  value={formData.citizenship}
                  isEditing={isEditing}
                  onChange={handleChange}
                />
                <EditableField
                  label="Religion"
                  field="religion"
                  value={formData.religion}
                  isEditing={isEditing}
                  onChange={handleChange}
                />
                <EditableField
                  label="Height"
                  field="height"
                  value={formData.height}
                  isEditing={isEditing}
                  onChange={handleChange}
                />
                <EditableField
                  label="Weight"
                  field="weight"
                  value={formData.weight}
                  isEditing={isEditing}
                  onChange={handleChange}
                />
                <EditableField
                  label="Language"
                  field="language"
                  value={formData.language}
                  isEditing={isEditing}
                  onChange={handleChange}
                />
                <EditableField
                  label="Contact Number"
                  field="contact_number"
                  value={formData.contact_number}
                  isEditing={isEditing}
                  onChange={handleChange}
                />
                <EditableField
                  label="Current Address"
                  field="current_address"
                  value={formData.current_address}
                  isEditing={isEditing}
                  onChange={handleChange}
                />
                <EditableField
                  label="Provincial Address"
                  field="provincial_address"
                  value={formData.provincial_address}
                  isEditing={isEditing}
                  onChange={handleChange}
                />
              </Section>

              <Section title="Family Information">
                <EditableField
                  label="Spouse"
                  field="spouse"
                  value={formData.spouse}
                  isEditing={isEditing}
                  onChange={handleChange}
                />
                <EditableField
                  label="Father Name"
                  field="father_name"
                  value={formData.father_name}
                  isEditing={isEditing}
                  onChange={handleChange}
                />
                <EditableField
                  label="Mother Name"
                  field="mother_name"
                  value={formData.mother_name}
                  isEditing={isEditing}
                  onChange={handleChange}
                />
              </Section>

              <Section title="Emergency Contact">
                <EditableField
                  label="Contact Name"
                  field="emergency_contact_name"
                  value={formData.emergency_contact_name}
                  isEditing={isEditing}
                  onChange={handleChange}
                />
                <EditableField
                  label="Contact Number"
                  field="emergency_contact_number"
                  value={formData.emergency_contact_number}
                  isEditing={isEditing}
                  onChange={handleChange}
                />
                <EditableField
                  label="Relationship"
                  field="emergency_relationship"
                  value={formData.emergency_relationship}
                  isEditing={isEditing}
                  onChange={handleChange}
                />
              </Section>
            </>
          )}

          <DynamicSection
            title="Education"
            buttonLabel="Add School"
            isEditing={isEditing}
            onAdd={addEducation}
            emptyMessage="No education records yet."
          >
            {educationRecords.map((record, index) => (
              <CardBlock
                key={index}
                title={`School ${index + 1}`}
                isEditing={isEditing}
                onRemove={() => removeEducation(index)}
              >
                <EditableArrayField
                  label="Level"
                  value={record.level}
                  isEditing={isEditing}
                  options={["Primary", "Secondary", "Senior High", "Tertiary"]}
                  onChange={(value) =>
                    handleEducationChange(index, "level", value)
                  }
                />
                <EditableArrayField
                  label="Institution"
                  value={record.institution}
                  isEditing={isEditing}
                  onChange={(value) =>
                    handleEducationChange(index, "institution", value)
                  }
                />
                {/* Only show for tertiary */}
                {record.level === "Tertiary" && (
                  <EditableArrayField
                    label="Degree / Course"
                    value={record.degree}
                    isEditing={isEditing}
                    onChange={(value) =>
                      handleEducationChange(index, "degree", value)
                    }
                  />
                )}
                {/* One year per box (picked from a list), same as the
                    onboarding form. */}
                <EditableArrayField
                  label="Year From"
                  value={record.year_from}
                  isEditing={isEditing}
                  options={schoolYearFromOptions}
                  onChange={(value) =>
                    handleEducationChange(index, "year_from", value)
                  }
                />
                <EditableArrayField
                  label="Year To"
                  value={record.year_to}
                  isEditing={isEditing}
                  options={schoolYearOptions.filter(
                    (year) =>
                      !/^\d{4}$/.test(record.year_from || "") ||
                      Number(year) >= Number(record.year_from),
                  )}
                  onChange={(value) =>
                    handleEducationChange(index, "year_to", value)
                  }
                />
                <EditableArrayField
                  label="Skills"
                  value={record.skills}
                  isEditing={isEditing}
                  onChange={(value) =>
                    handleEducationChange(index, "skills", value)
                  }
                />
              </CardBlock>
            ))}
          </DynamicSection>

          <DynamicSection
            title="Employment History"
            buttonLabel="Add Employment"
            isEditing={isEditing}
            onAdd={addEmployment}
            emptyMessage="No employment records yet."
          >
            {employmentHistory.map((record, index) => (
              <CardBlock
                key={index}
                title={`Employment ${index + 1}`}
                isEditing={isEditing}
                onRemove={() => removeEmployment(index)}
              >
                <EditableArrayField
                  label="Company Name"
                  value={record.company_name}
                  isEditing={isEditing}
                  onChange={(value) =>
                    handleEmploymentChange(index, "company_name", value)
                  }
                />
                <EditableArrayField
                  label="Position"
                  value={record.position}
                  isEditing={isEditing}
                  onChange={(value) =>
                    handleEmploymentChange(index, "position", value)
                  }
                />
                <EditableArrayField
                  label="Date From"
                  type="date"
                  value={record.date_from}
                  isEditing={isEditing}
                  onChange={(value) =>
                    handleEmploymentChange(index, "date_from", value)
                  }
                />
                <EditableArrayField
                  label="Date To"
                  type="date"
                  value={record.date_to}
                  isEditing={isEditing}
                  onChange={(value) =>
                    handleEmploymentChange(index, "date_to", value)
                  }
                />
              </CardBlock>
            ))}
          </DynamicSection>

          {!hidesPersonal && (
            <DynamicSection
              title="Character Reference"
              buttonLabel="Add Reference"
              isEditing={isEditing && characterReferences.length < 3}
              onAdd={addReference}
              emptyMessage="No character references yet."
            >
              {characterReferences.map((record, index) => (
                <CardBlock
                  key={index}
                  title={`Reference ${index + 1}`}
                  isEditing={isEditing}
                  onRemove={() => removeReference(index)}
                >
                  <EditableArrayField
                    label="Reference Name"
                    value={record.name}
                    isEditing={isEditing}
                    onChange={(value) =>
                      handleReferenceChange(index, "name", value)
                    }
                  />

                  <EditableArrayField
                    label="Position"
                    value={record.position}
                    isEditing={isEditing}
                    onChange={(value) =>
                      handleReferenceChange(index, "position", value)
                    }
                  />

                  <EditableArrayField
                    label="Address"
                    value={record.address}
                    isEditing={isEditing}
                    onChange={(value) =>
                      handleReferenceChange(index, "address", value)
                    }
                  />

                  <EditableArrayField
                    label="Contact"
                    value={record.contact}
                    isEditing={isEditing}
                    onChange={(value) =>
                      handleReferenceChange(index, "contact", value)
                    }
                  />
                </CardBlock>
              ))}
            </DynamicSection>
          )}
        </>
      )}

      {/* ================= GOVERNMENT ================= */}
      {activeTab === "government" && (
        <>
          <Section title="Government Information">
            <EditableField
              label="SSS Number"
              field="sss"
              value={shownValue("sss")}
              labelAction={maskToggle("sss", "SSS Number")}
              isEditing={isEditing}
              onChange={handleChange}
            />

            <EditableField
              label="PhilHealth Number"
              field="philhealth"
              value={shownValue("philhealth")}
              labelAction={maskToggle("philhealth", "PhilHealth Number")}
              isEditing={isEditing}
              onChange={handleChange}
            />

            <EditableField
              label="Pag-IBIG Number"
              field="pagibig"
              value={shownValue("pagibig")}
              labelAction={maskToggle("pagibig", "Pag-IBIG Number")}
              isEditing={isEditing}
              onChange={handleChange}
            />

            <EditableField
              label="TIN Number"
              field="tin"
              value={shownValue("tin")}
              labelAction={maskToggle("tin", "TIN Number")}
              isEditing={isEditing}
              onChange={handleChange}
            />
          </Section>

          <div className="space-y-4">
            <div className="border-b border-border pb-1">
              <h3 className="text-lg font-semibold text-fg">
                Government Documents
              </h3>

              <p className="text-sm text-fg-subtle mt-1">
                Upload scanned copies or screenshots of government
                IDs/documents.
              </p>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4">
              <FilePreview
                label="SSS"
                field="sss_upload"
                documentType="SSS"
                employee={employee}
                formData={formData}
                isEditing={isEditing}
                onFileChange={handleFileChange}
                onExpiryChange={handleChange}
                setPreviewImage={setPreviewImage}
              />

              <FilePreview
                label="Pag-IBIG"
                field="pagibig_upload"
                documentType="PAGIBIG"
                employee={employee}
                formData={formData}
                isEditing={isEditing}
                onFileChange={handleFileChange}
                onExpiryChange={handleChange}
                setPreviewImage={setPreviewImage}
              />

              <FilePreview
                label="PhilHealth"
                field="philhealth_upload"
                documentType="PHILHEALTH"
                employee={employee}
                formData={formData}
                isEditing={isEditing}
                onFileChange={handleFileChange}
                onExpiryChange={handleChange}
                setPreviewImage={setPreviewImage}
              />
            </div>
          </div>

          <div className="space-y-4">
            <div className="border-b border-border pb-1">
              <h3 className="text-lg font-semibold text-fg">Bank Details</h3>

              <p className="text-sm text-fg-subtle mt-1">
                Employee payroll and banking information.
              </p>
            </div>


            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <EditableField
                label="Bank Type"
                field="bank_type"
                value={formData.bank_type}
                isEditing={isEditing}
                onChange={handleChange}
                options={bankOptions}
              />

              <EditableField
                label="Account Name"
                field="account_name"
                value={shownValue("account_name")}
              labelAction={maskToggle("account_name", "Account Name")}
                isEditing={isEditing}
                onChange={handleChange}
              />

              <EditableField
                label="Account Number"
                field="account_number"
                value={shownValue("account_number")}
              labelAction={maskToggle("account_number", "Account Number")}
                isEditing={isEditing}
                onChange={handleChange}
              />
            </div>

            <div className="pt-2">
              <h4 className="text-sm font-medium text-fg-muted mb-3">
                Proof of Account
              </h4>

              <div className="max-w-sm">
                <FilePreview
                  label="Upload ATM / Passbook / Screenshot"
                  field="account_number_upload"
                  documentType="ACCOUNT_NUMBER"
                  employee={employee}
                  formData={formData}
                  isEditing={isEditing}
                  onFileChange={handleFileChange}
                  onExpiryChange={handleChange}
                  setPreviewImage={setPreviewImage}
                />
              </div>
            </div>
          </div>
        </>
      )}

      {/* ================= FILES ================= */}
      {activeTab === "files" && (
        <div className="grid grid-cols-2 md:grid-cols-3 gap-6">
          <FilePreview
            label="Profile Image"
            field="profile_image"
            documentType="PROFILE_IMAGE"
            employee={employee}
            formData={formData}
            isEditing={isEditing}
            onFileChange={handleFileChange}
            onExpiryChange={handleChange}
            setPreviewImage={setPreviewImage}
          />

          <FilePreview
            label="CV"
            field="cv"
            documentType="CV"
            employee={employee}
            formData={formData}
            isEditing={isEditing}
            onFileChange={handleFileChange}
            onExpiryChange={handleChange}
            setPreviewImage={setPreviewImage}
          />

          <FilePreview
            label="Contract"
            field="contract"
            documentType="CONTRACT"
            employee={employee}
            formData={formData}
            isEditing={isEditing}
            onFileChange={handleFileChange}
            onExpiryChange={handleChange}
            setPreviewImage={setPreviewImage}
          />

          <FilePreview
            label="NBI Clearance"
            field="nbi_clearance"
            documentType="NBI_CLEARANCE"
            employee={employee}
            formData={formData}
            isEditing={isEditing}
            onFileChange={handleFileChange}
            onExpiryChange={handleChange}
            setPreviewImage={setPreviewImage}
          />

          <FilePreview
            label="Barangay Clearance"
            field="brgy_clearance"
            documentType="BRGY_CLEARANCE"
            employee={employee}
            formData={formData}
            isEditing={isEditing}
            onFileChange={handleFileChange}
            onExpiryChange={handleChange}
            setPreviewImage={setPreviewImage}
          />

          <FilePreview
            label="Company ID"
            field="company_id"
            documentType="COMPANY_ID"
            employee={employee}
            formData={formData}
            isEditing={isEditing}
            onFileChange={handleFileChange}
            onExpiryChange={handleChange}
            setPreviewImage={setPreviewImage}
          />

          <FilePreview
            label="Accountability"
            field="accountability"
            documentType="ACCOUNTABILITY"
            employee={employee}
            formData={formData}
            isEditing={isEditing}
            onFileChange={handleFileChange}
            onExpiryChange={handleChange}
            setPreviewImage={setPreviewImage}
          />

          <FilePreview
            label={isDriver ? "Driver's License (Front)" : "Driver's License"}
            field="license"
            documentType="LICENSE"
            employee={employee}
            formData={formData}
            isEditing={isEditing}
            onFileChange={handleFileChange}
            onExpiryChange={handleChange}
            setPreviewImage={setPreviewImage}
          />

          {isDriver && (
            <FilePreview
              label="Driver's License (Back)"
              field="license_back"
              documentType="LICENSE_BACK"
              employee={employee}
              formData={formData}
              isEditing={isEditing}
              onFileChange={handleFileChange}
              onExpiryChange={handleChange}
              setPreviewImage={setPreviewImage}
            />
          )}

          {isDriver && (
            <FilePreview
              label="Police Clearance"
              field="police_clearance"
              documentType="POLICE_CLEARANCE"
              employee={employee}
              formData={formData}
              isEditing={isEditing}
              onFileChange={handleFileChange}
              onExpiryChange={handleChange}
              setPreviewImage={setPreviewImage}
            />
          )}

          <FilePreview
            label="Health Card"
            field="healthcard"
            documentType="HEALTHCARD"
            employee={employee}
            formData={formData}
            isEditing={isEditing}
            onFileChange={handleFileChange}
            onExpiryChange={handleChange}
            setPreviewImage={setPreviewImage}
          />

          <FilePreview
            label="X-Ray"
            field="xray"
            documentType="XRAY"
            employee={employee}
            formData={formData}
            isEditing={isEditing}
            onFileChange={handleFileChange}
            onExpiryChange={handleChange}
            setPreviewImage={setPreviewImage}
          />

          {isDriver && (
            <FilePreview
              label="NC3"
              field="nc3"
              documentType="NC3"
              employee={employee}
              formData={formData}
              isEditing={isEditing}
              onFileChange={handleFileChange}
              onExpiryChange={handleChange}
              setPreviewImage={setPreviewImage}
            />
          )}

          {isDriver && (
            <FilePreview
              label="Defensive Driving Certificate"
              field="defensive_driving"
              documentType="DEFENSIVE_DRIVING"
              employee={employee}
              formData={formData}
              isEditing={isEditing}
              onFileChange={handleFileChange}
              onExpiryChange={handleChange}
              setPreviewImage={setPreviewImage}
            />
          )}
        </div>
      )}

      {previewImage && (
        <div
          className="fixed inset-0 bg-black/70 flex items-center justify-center z-100 cursor-pointer"
          onClick={() => setPreviewImage(null)}
        >
          <div
            className="bg-surface p-2 rounded-xl max-w-[90vw] max-h-[90vh]"
            onClick={(e) => e.stopPropagation()}
          >
            {previewImage.toLowerCase().endsWith(".pdf") ? (
              <iframe
                src={previewImage}
                title="PDF Preview"
                className="w-[80vw] h-[80vh]"
              />
            ) : (
              <img
                src={previewImage}
                alt="preview"
                className="max-h-[80vh] max-w-[90vw] rounded-xl"
              />
            )}
          </div>
        </div>
      )}
    </div>
  );
}

function Section({ title, children }) {
  return (
    <div>
      <h3 className="text-lg font-semibold text-fg mb-4 border-b border-border pb-1">
        {title}
      </h3>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">{children}</div>
    </div>
  );
}

function EditableArrayField({
  label,
  value,
  isEditing,
  onChange,
  type = "text",
  options = null,
}) {
  const isSelect = Array.isArray(options) && options.length > 0;

  const selectedOption = isSelect
    ? options.find((option) =>
        typeof option === "object"
          ? String(option.value) === String(value ?? "")
          : String(option) === String(value),
      )
    : null;

  return (
    <div className="space-y-1">
      <label className="text-sm text-fg font-semibold">{label}</label>

      {isEditing ? (
        isSelect ? (
          <SearchSelect
            value={selectedOption || null}
            options={options}
            onChange={(option) =>
              onChange(typeof option === "object" ? option.value : option)
            }
            placeholder={`Select ${label}`}
          />
        ) : type === "date" ? (
          <DateInput
            value={value || ""}
            onChange={(v) => onChange(v)}
            className="w-full border-b border-border focus:border-fg focus:outline-none py-2 bg-transparent text-fg"
          />
        ) : (
          <input
            type={type}
            value={value || ""}
            onChange={(e) => onChange(e.target.value)}
            className="w-full border-b border-border focus:border-fg focus:outline-none py-2 bg-transparent text-fg"
          />
        )
      ) : (
        <p className="font-serif">{value || "-"}</p>
      )}
    </div>
  );
}

function DynamicSection({
  title,
  buttonLabel,
  isEditing,
  onAdd,
  emptyMessage,
  children,
}) {
  const items = Array.isArray(children) ? children.filter(Boolean) : [];
  const hasItems = items.length > 0;

  return (
    <div className="space-y-4">
      <div className="border-b border-border pb-2">
        <h3 className="text-lg font-semibold text-fg">{title}</h3>
      </div>

      {!hasItems ? (
        <div className="space-y-3">
          <p className="text-sm text-fg-subtle">{emptyMessage}</p>

          {isEditing && (
            <div>
              <button
                type="button"
                onClick={onAdd}
                className="px-4 py-2 rounded-lg border border-fg text-fg text-sm hover:bg-surface-hover"
              >
                {buttonLabel}
              </button>
            </div>
          )}
        </div>
      ) : (
        <>
          <div className="space-y-5">{items}</div>

          {isEditing && (
            <div className="pt-1">
              <button
                type="button"
                onClick={onAdd}
                className="w-full sm:w-auto px-4 py-2 rounded-lg border border-fg text-fg text-sm hover:bg-surface-hover disabled:opacity-50 disabled:cursor-not-allowed"
              >
                {buttonLabel}
              </button>
            </div>
          )}
        </>
      )}
    </div>
  );
}

function CardBlock({ title, isEditing, onRemove, children }) {
  return (
    <div className="border border-border rounded-xl p-4 bg-surface-hover space-y-4">
      <div className="flex items-center justify-between">
        <h4 className="font-semibold text-fg">{title}</h4>

        {isEditing && (
          <button
            type="button"
            onClick={onRemove}
            className="text-sm text-danger hover:underline"
          >
            Remove
          </button>
        )}
      </div>

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">{children}</div>
    </div>
  );
}

function EditableField({
  label,
  field,
  value,
  isEditing,
  onChange,
  type = "text",
  options = null,
  error,
  required = false,
  labelAction = null,
}) {
  const isSelect = Array.isArray(options) && options.length > 0;

  // For a select-backed field (e.g. Work Schedule, stored as an id), show
  // the matching option's label in read-only view instead of the raw
  // stored value.
  const selectedOption = isSelect
    ? options.find((option) =>
        typeof option === "object"
          ? String(option.value) === String(value ?? "")
          : String(option) === String(value),
      )
    : null;
  const displayValue = selectedOption
    ? typeof selectedOption === "object"
      ? selectedOption.label
      : selectedOption
    : value;

  return (
    <div className="space-y-1">
      <label className="text-sm text-fg font-semibold">
        {label}

        {required && <span className="text-danger ml-1">*</span>}
        {labelAction}
      </label>

      {isEditing ? (
        isSelect ? (
          <SearchSelect
            value={selectedOption || null}
            options={options}
            onChange={(option) => {
              const rawValue =
                typeof option === "object" ? option.value : option;

              onChange(
                field,
                field === "schedule_template_id"
                  ? rawValue === "" || rawValue == null
                    ? ""
                    : Number(rawValue)
                  : rawValue,
              );
            }}
            placeholder={`Select ${label}`}
          />
        ) : type === "date" ? (
          <DateInput
            value={value || ""}
            onChange={(v) => onChange(field, v)}
            className={`w-full border-b focus:outline-none py-2 bg-transparent text-fg ${
              error ? "border-danger" : "border-border"
            }`}
          />
        ) : (
          <input
            type={type}
            value={value || ""}
            onChange={(e) => onChange(field, e.target.value)}
            className={`w-full border-b focus:outline-none py-2 bg-transparent text-fg ${
              error ? "border-danger" : "border-border"
            }`}
          />
        )
      ) : (
        <p className="font-serif">{displayValue || "-"}</p>
      )}
      {error && <p className="text-xs text-danger mt-1">{error}</p>}
    </div>
  );
}

// "Expires Mar 3, 2027" -- red once expired, amber within 60 days.
function ExpiryBadge({ date, hasFile }) {
  if (!date) {
    return hasFile ? (
      <span className="text-[11px] text-fg-subtle">No expiry date set</span>
    ) : null;
  }
  const [y, m, d] = date.split("-").map(Number);
  const expiry = new Date(y, m - 1, d);
  const today = new Date();
  today.setHours(0, 0, 0, 0);
  const daysLeft = Math.round((expiry - today) / 86400000);
  const text = expiry.toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    year: "numeric",
  });
  const tone =
    daysLeft < 0
      ? "bg-danger/10 text-danger"
      : daysLeft <= 60
        ? "bg-warning/15 text-warning"
        : "bg-surface-hover text-fg-muted";
  return (
    <span
      className={`rounded-full px-2 py-0.5 text-[11px] font-semibold ${tone}`}
    >
      {daysLeft < 0 ? `Expired ${text}` : `Expires ${text}`}
    </span>
  );
}

function FilePreview({
  label,
  field,
  documentType,
  employee,
  formData,
  isEditing,
  onFileChange,
  onExpiryChange,
  setPreviewImage,
}) {
  const [showHistory, setShowHistory] = useState(false);
  // Expiry (HR Dashboard -> Nearing expiry). Not for the profile photo.
  const canExpire = documentType !== "PROFILE_IMAGE";
  const expiries = formData?.document_expiries || {};
  const expiry = expiries[documentType] || {
    has_expiry: false,
    expiry_date: null,
  };
  const setExpiry = (patch) =>
    onExpiryChange?.("document_expiries", {
      ...expiries,
      [documentType]: { ...expiry, ...patch },
    });
  const fileFromDB = employee?.files?.find(
    (f) => f.document_type === documentType,
  )?.file_url;

  const fileFromForm = formData?.[field];
  const fileObject = formData?.[`${field}_file`];

  const isBlob =
    typeof fileFromForm === "string" && fileFromForm.startsWith("blob:");

  const fileUrl =
    isEditing && isBlob
      ? fileFromForm
      : fileFromDB
        ? getFileUrl(fileFromDB)
        : null;

  const lowerUrl = fileUrl?.toLowerCase?.() || "";

  const isImage =
    (isBlob && fileObject?.type?.startsWith("image/")) ||
    (!isBlob &&
      fileUrl &&
      (lowerUrl.endsWith(".png") ||
        lowerUrl.endsWith(".jpg") ||
        lowerUrl.endsWith(".jpeg") ||
        lowerUrl.endsWith(".webp")));

  const isPDF =
    (isBlob && fileObject?.type === "application/pdf") ||
    (!isBlob && fileUrl && lowerUrl.endsWith(".pdf"));

  return (
    <div className="border border-border rounded-xl p-3 bg-surface shadow-sm flex flex-col items-center gap-2 hover:shadow-md transition">
      <p className="text-sm text-fg-muted text-center">{label}</p>

      <div
        className="relative w-24 h-24 border border-border rounded-lg flex items-center justify-center overflow-hidden cursor-pointer group bg-surface-hover"
        title={employee?.id && !isBlob ? "View upload history" : undefined}
        onClick={() => {
          // A new file picked (not saved yet): preview it. Otherwise
          // open the upload history of this document.
          if (isEditing && isBlob) setPreviewImage(fileUrl);
          else if (employee?.id) setShowHistory(true);
          else if (fileUrl) setPreviewImage(fileUrl);
        }}
      >
        {fileUrl ? (
          isImage ? (
            <>
              <img
                src={fileUrl}
                alt={label}
                className="w-full h-full object-cover"
              />

              <div className="absolute inset-0 bg-black/40 opacity-0 group-hover:opacity-100 transition flex items-center justify-center">
                <span className="text-white text-xl">👁</span>
              </div>
            </>
          ) : isPDF ? (
            <div className="flex flex-col items-center justify-center text-danger">
              <span className="text-3xl">📄</span>
              <span className="text-xs mt-1">PDF</span>
            </div>
          ) : (
            <span className="text-xs text-fg-subtle">File</span>
          )
        ) : (
          <span className="text-xs text-fg-subtle">No File</span>
        )}
      </div>

      {isEditing && (
        <label className="text-xs px-3 py-1.5 bg-primary text-primary-foreground rounded-lg cursor-pointer hover:bg-primary-hover transition">
          Upload
          <input
            type="file"
            hidden
            onChange={(e) => onFileChange(field, e.target.files[0])}
          />
        </label>
      )}

      {canExpire &&
        (isEditing ? (
          <div className="w-full space-y-1">
            <label className="flex items-center justify-center gap-1.5 text-xs text-fg-muted">
              <input
                type="checkbox"
                checked={Boolean(expiry.has_expiry)}
                onChange={(e) =>
                  setExpiry({
                    has_expiry: e.target.checked,
                    expiry_date: e.target.checked ? expiry.expiry_date : null,
                  })
                }
              />
              Has expiry
            </label>
            {expiry.has_expiry && (
              <DateInput
                value={expiry.expiry_date || ""}
                onChange={(value) => setExpiry({ expiry_date: value || null })}
                className="w-full rounded-md border border-border bg-surface px-2 py-1 text-xs text-fg"
                aria-label={`${label} expiry date`}
              />
            )}
          </div>
        ) : (
          expiry.has_expiry && (
            <ExpiryBadge date={expiry.expiry_date} hasFile={Boolean(fileUrl)} />
          )
        ))}

      {showHistory && (
        <FileHistoryModal
          employeeId={employee.id}
          documentType={documentType}
          label={label}
          onClose={() => setShowHistory(false)}
          onPreview={setPreviewImage}
        />
      )}
    </div>
  );
}
