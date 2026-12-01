// src/pages/dashboard/DashboardHome.jsx

import AdminDashboard from "./AdminDashboard";
import DriverDashboard from "./DriverDashboard";
import EmployeeDashboard from "./EmployeeDashboard";
import PWAInstallButton from "../../components/PWAInstallButton";
import MyPayslipsButton from "../../components/payslips/MyPayslipsButton";

const ADMIN_DASHBOARD_ROLES = [
  "admin",
  "superadmin",
  "coordinator_admin",
  "coordinator",
  "payroll_admin",
  "office_admin",
];

const EMPLOYEE_DASHBOARD_ROLES = ["employee", "helper"];

const DashboardHome = () => {
  const role = localStorage.getItem("role");

  return (
    <div className="p-4">
      <div className="mb-4 flex flex-wrap items-center justify-end gap-2">
        {/* Employee / driver dashboards have their own My Payslips card. */}
        {ADMIN_DASHBOARD_ROLES.includes(role) && <MyPayslipsButton />}
        <PWAInstallButton />
      </div>

      {role === "driver" && <DriverDashboard />}

      {EMPLOYEE_DASHBOARD_ROLES.includes(role) && <EmployeeDashboard />}

      {ADMIN_DASHBOARD_ROLES.includes(role) && <AdminDashboard />}

      {!role && (
        <div className="p-8 text-danger font-semibold">Unauthorized role.</div>
      )}
    </div>
  );
};

export default DashboardHome;
