import { getNavGroups } from "../constants/navGroups";

// The pages a person can open -- the same rule as useModuleAccess:
//   granted       Set of module keys from their own grants or their role's
//                 Role Access defaults; null = the role's built-in pages
//   readOnlyKeys  granted keys set to "Can edit: No"
//   approverKinds what they approve as an Org Chart head ({ overtime: true, ... })
// Returns [{ group, pages: [{ label, readOnly, viaApproval }] }].
export const accessPages = ({ role, granted = null, readOnlyKeys = [], approverKinds = {} }) => {
  const readOnly = new Set(readOnlyKeys);
  const approves = (kind) => [].concat(kind).some((k) => Boolean(approverKinds[k]));
  return getNavGroups(role)
    .map((group) => {
      const seen = new Set();
      const pages = [];
      for (const item of group.children || []) {
        if (seen.has(item.label)) continue;
        let ok;
        let viaApproval = false;
        if (role === "superadmin") ok = true;
        else if (item.approverKind && approves(item.approverKind)) ok = viaApproval = true;
        else if (item.requiresDepartmentHead) ok = viaApproval = Boolean(approverKinds.overtime);
        else if (!item.moduleKey || !granted) ok = (item.roles || []).includes(role);
        else ok = [].concat(item.moduleKey).some((k) => granted.has(k));
        if (!ok) continue;
        seen.add(item.label);
        pages.push({
          label: item.label,
          path: item.path,
          readOnly: role !== "superadmin" && [].concat(item.moduleKey || []).some((k) => readOnly.has(k)),
          viaApproval,
        });
      }
      return { group: group.label, pages };
    })
    .filter((g) => g.pages.length);
};

// A brand-new account of `role` (no own grants, not a head yet). `saved` =
// the role's Role Access defaults or null for the built-in ones.
export const roleAccessPreview = (role, saved) =>
  accessPages({
    role,
    granted: saved ? new Set(saved.module_keys || []) : null,
    readOnlyKeys: saved?.read_only_keys || [],
  });

export const ROLE_LABELS = {
  superadmin: "Superadmin",
  admin: "Admin",
  hr: "HR",
  employee: "Employee",
  driver: "Driver",
  helper: "Helper",
  coordinator_admin: "Coordinator Admin",
  coordinator: "Coordinator",
  payroll_admin: "Payroll Admin",
  office_admin: "Office Admin",
};
