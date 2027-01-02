import React, { useState } from "react";
import { Routes, Route, useLocation, Navigate } from "react-router-dom";
import Sidebar from "../../components/Sidebar";
import { PageAccessProvider } from "../../hooks/usePageAccess";
import DashboardHome from "./DashboardHome";
import AttendanceList from "../Attendance/AttendanceList";
import UsersPage from "../Users/UsersPage";
import AdminTrips from "../Admin/AdminTrips";
import TripDashboard from "../Admin/TripDashboard";
import TripAssignment from "../Admin/TripAssignment";
import TripBypassPage from "../Admin/TripBypass";
import TripManualEntriesPage from "../Admin/TripManualEntries";
import TripChargesPage from "../Admin/TripChargesPage";
import DriverMonitoringPage from "../Admin/DriverMonitoringPage";
import HrApprovalsPage from "../Employee/HrApprovalsPage";
import TransactionsPage from "../Admin/TransactionsPage";
import RouteRidesPage from "../Admin/RouteRidesPage";
import CancelledTripsPage from "../Admin/CancelledTripsPage";
import FuelRequestsRedirect from "../Admin/FuelRequestsRedirect";
import OrgChart from "../Admin/OrgChart";
import CashAdvanceSettings from "../Admin/CashAdvanceSettings";
import RoleAccess from "../Admin/RoleAccess";
import AccessReview from "../Admin/AccessReview";
import PayrollOverviewPage from "../Payroll/PayrollOverviewPage";
import BlockedShipmentsPage from "../Payroll/BlockedShipmentsPage";
import StoreManagement from "../Admin/StoreManagement";
import CustomerChart from "../Admin/CustomerChart";
import TripCorrections from "../Admin/TripCorrections";
import TripMaintenance from "../Admin/TripMaintenance";
import UtilizationSettings from "../Admin/UtilizationSettings";
import FuelConsumption from "../Admin/FuelConsumption";
import TripCategoriesPage from "../Admin/TripCategoriesPage";
import LaneBudgetsPage from "../Admin/LaneBudgetsPage";
import OriginsPage from "../Admin/OriginsPage";
import SuppliersPage from "../Admin/SuppliersPage";
import TripPlanning from "../Coordinator/TripPlanning";
import DriverTrips from "../Driver/DriverTrips";
import DriverCashAdvance from "../Driver/DriverCashAdvance";
import DriverFuel from "../Driver/DriverFuel";
import EmployeeListPage from "../Employee/EmployeeListPage";
import HrDashboardPage from "../Employee/HrDashboardPage";
import ApplicantsPage from "../Applicant/ApplicantsPage";
import Questionaire from "../ApplicantQuestionaire/Questionaire";
import ScheduleTemplatesPage from "../Admin/ScheduleTemplatesPage";
import AttendanceLocationsPage from "../Admin/AttendanceLocationsPage";
import GovContributionsPage from "../Admin/GovContributionsPage";
import PayrollGate from "../Payroll/PayrollGate";
import PayrollCutoffsPage from "../Payroll/PayrollCutoffsPage";
import LockedPayrollsPage from "../Payroll/LockedPayrollsPage";
import IncentivePoliciesPage from "../Payroll/IncentivePoliciesPage";
import IncentiveRunsPage from "../Payroll/IncentiveRunsPage";
import IncentiveReportsPage from "../Payroll/IncentiveReportsPage";
import ContributionTablesPage from "../Payroll/ContributionTablesPage";
import HolidaysPage from "../Holiday/HolidaysPage";
import MinimumWagePage from "../Admin/MinimumWagePage";
import DriverUtilizationPage from "../Admin/DriverUtilizationPage";
import ErrorLogsPage from "../Admin/ErrorLogsPage";
import SystemLogsPage from "../Admin/SystemLogsPage";
import ConfidentialViewsPage from "../Admin/ConfidentialViewsPage";
import CompaniesPage from "../Admin/CompaniesPage";
import TicketsPage from "../Admin/TicketsPage";
import MyProfilePage from "../Employee/MyProfilePage";
import FinanceTrips from "../Finance/FinanceTrips";
import OfficeTripReview from "../Office/OfficeTripReview";
import FinanceExpenses from "../Finance/FinanceExpenses";
import BankMaster from "../Finance/BankMaster";
import ExpenseCategories from "../Finance/ExpenseCategories";
import CostCenters from "../Finance/CostCenters";
import ExpenseParticulars from "../Finance/ExpenseParticulars";
import ExpenseSummary from "../Finance/ExpenseSummary";
import ClosingPeriod from "../Finance/ClosingPeriod";
import StockIssuance from "../Finance/StockIssuance";
import Empties from "../Inventory/Empties";
import InventorySetup from "../Inventory/InventorySetup";
import Receiving from "../Inventory/Receiving";
import StockMoves from "../Inventory/StockMoves";
import StockOnHand from "../Inventory/StockOnHand";
import LoanAmortization from "../Finance/LoanAmortization";
import CashAdvanceCorrections from "../Finance/CashAdvanceCorrections";
import SettingsPage from "../Admin/SettingsPage";
import VerifyPhotoPage from "../Admin/VerifyPhotoPage";
import PosRegister from "../POS/PosRegister";
import PosSales from "../POS/PosSales";
import PosProducts from "../POS/PosProducts";
import {
  isImpersonating,
  getImpersonatorUsername,
  stopImpersonation,
} from "../../utils/impersonation";
import ApprovalsPage from "../Approvals/ApprovalsPage";
import DeliverySummary from "../Admin/DeliverySummary";

// Old Employee Transactions links (bell, bookmarks) keep their ?query.
function TransactionsRedirect() {
  const { search } = useLocation();
  return <Navigate to={`/dashboard/transactions${search}`} replace />;
}

const Dashboard = () => {
  const [isCollapsed, setIsCollapsed] = useState(false);
  const location = useLocation();
  const passwordChanged = location.state?.passwordChanged || false;
  const impersonating = isImpersonating();
  const currentUsername = localStorage.getItem("username");
  const impersonatorUsername = getImpersonatorUsername();

  const handleReturnToSuperadmin = () => {
    stopImpersonation();
    window.location.href = "/dashboard/users";
  };

  return (
    <div className="min-h-screen bg-background">
      <Sidebar isCollapsed={isCollapsed} setIsCollapsed={setIsCollapsed} />

      {impersonating && (
        <div
          className={`
            fixed z-40 flex flex-wrap items-center justify-center gap-3 bg-warning px-4 py-2 text-center text-sm font-semibold text-warning-foreground shadow-md
            left-0 right-0 top-16
            md:left-64 md:top-0
          `}
        >
          <span>
            {impersonatorUsername && (
              <span className="capitalize">{impersonatorUsername}</span>
            )}{" "}
            is viewing as{" "}
            <span className="capitalize">{currentUsername}</span> (read-only)
          </span>
          <button
            onClick={handleReturnToSuperadmin}
            className="rounded-lg bg-black/20 px-3 py-1 text-xs font-bold hover:bg-black/30"
          >
            Return to Superadmin
          </button>
        </div>
      )}

      {/* Content */}
      <div
        className={`
          transition-all duration-300
          ${isCollapsed ? "md:ml-20" : "md:ml-64"}
          ${impersonating ? "pt-32 md:pt-16" : "pt-20 md:pt-6"}
          p-4 pb-24 md:p-6
          overflow-x-auto
        `}
      >
        {passwordChanged && (
          <div className="mb-6 rounded-xl border border-success/30 bg-success/10 p-4 text-success">
            <div className="font-semibold">
              Password updated successfully 🎉
            </div>
            <div className="text-sm">
              Your account is now secured with your new password.
            </div>
          </div>
        )}
        <PageAccessProvider>
        <Routes>
          <Route index element={<DashboardHome />} />
          <Route path="attendance" element={<AttendanceList />} />
          <Route path="approvals" element={<ApprovalsPage />} />
          {/* Old approval addresses -> the Approvals tabs */}
          <Route path="leave" element={<Navigate to="/dashboard/approvals?tab=leave" replace />} />
          <Route path="employees" element={<EmployeeListPage />} />
          <Route path="hr-dashboard" element={<HrDashboardPage />} />
          <Route path="payroll" element={<PayrollGate />} />
          <Route path="payroll-cutoffs" element={<PayrollCutoffsPage />} />
          <Route path="payroll-locked" element={<LockedPayrollsPage />} />
          {/* Superadmin only (page and backend). */}
          <Route path="payroll-blocked-shipments" element={<BlockedShipmentsPage />} />
          {/* Superadmin-only payroll overview across all groups. Reachable
              by URL (/dashboard/payroll-overview); intentionally not in the nav.
              Page and backend both enforce superadmin. */}
          <Route path="payroll-overview" element={<PayrollOverviewPage />} />
          <Route path="incentive-policies" element={<IncentivePoliciesPage />} />
          <Route path="incentive-runs" element={<IncentiveRunsPage />} />
          <Route path="incentive-reports" element={<IncentiveReportsPage />} />
          <Route path="contribution-tables" element={<ContributionTablesPage />} />
          <Route path="users" element={<UsersPage />} />
          {/* Retired -- the Org Chart replaced them. */}
          <Route path="hierarchy" element={<Navigate to="/dashboard/org-chart" replace />} />
          <Route path="org-chart" element={<OrgChart />} />
          <Route
            path="cash-advance-settings"
            element={<CashAdvanceSettings />}
          />
          <Route
            path="cash-advance-approvals"
            element={<Navigate to="/dashboard/approvals?tab=cash_advance" replace />}
          />
          <Route
            path="module-assignment"
            element={<Navigate to="/dashboard/org-chart" replace />}
          />
          <Route path="role-access" element={<RoleAccess />} />
          <Route path="access-review" element={<AccessReview />} />
          <Route
            path="overtime-approvals"
            element={<Navigate to="/dashboard/approvals?tab=overtime" replace />}
          />
          <Route
            path="attendance-approvals"
            element={<Navigate to="/dashboard/approvals?tab=attendance" replace />}
          />
          <Route path="holidays" element={<HolidaysPage />} />
          <Route path="minimum-wage" element={<MinimumWagePage />} />
          <Route path="driver-utilization" element={<DriverUtilizationPage />} />
          <Route path="error-logs" element={<ErrorLogsPage />} />
          <Route path="system-logs" element={<SystemLogsPage />} />
          <Route path="confidential-views" element={<ConfidentialViewsPage />} />
          <Route path="companies" element={<CompaniesPage />} />
          <Route path="tickets" element={<TicketsPage />} />
          <Route path="my-profile" element={<MyProfilePage />} />
          <Route path="admin/trips" element={<AdminTrips />} />
          <Route path="admin/trip-dashboard" element={<TripDashboard />} />
          <Route path="admin/delivery-summary" element={<DeliverySummary />} />
          <Route path="admin/trip-assignment" element={<TripAssignment />} />
          <Route path="admin/trip-corrections" element={<TripCorrections />} />
          <Route path="admin/trip-bypass" element={<TripBypassPage />} />
          <Route
            path="admin/trip-manual-entries"
            element={<TripManualEntriesPage />}
          />
          <Route path="admin/trip-charges" element={<TripChargesPage />} />
          <Route path="admin/driver-monitoring" element={<DriverMonitoringPage />} />
          <Route path="admin/route-rides" element={<RouteRidesPage />} />
          <Route path="admin/cancelled-trips" element={<CancelledTripsPage />} />
          <Route path="admin/stores" element={<StoreManagement />} />
          <Route path="admin/customer-chart" element={<CustomerChart />} />
          <Route path="applicants" element={<ApplicantsPage />} />
          <Route path="hr-approvals" element={<HrApprovalsPage />} />
          <Route path="transactions" element={<TransactionsPage />} />
          {/* Old address (was under HRIS as Employee Transactions). */}
          <Route path="employee-transactions" element={<TransactionsRedirect />} />
          <Route path="applicant/questionaire" element={<Questionaire />} />
          <Route
            path="schedule-templates"
            element={<ScheduleTemplatesPage />}
          />
          <Route
            path="attendance-locations"
            element={<AttendanceLocationsPage />}
          />
          <Route path="government-contributions" element={<GovContributionsPage />} />
          <Route path="admin/trip-maintenance" element={<TripMaintenance />} />
          <Route path="admin/utilization-settings" element={<UtilizationSettings />} />
          <Route path="admin/fuel-consumption" element={<FuelConsumption />} />
          {/* Moved to Approvals -> Fuel Request */}
          <Route path="admin/fuel-requests" element={<FuelRequestsRedirect />} />
          <Route path="admin/trip-categories" element={<TripCategoriesPage />} />
          <Route path="admin/lane-budgets" element={<LaneBudgetsPage />} />
          <Route path="admin/origins" element={<OriginsPage />} />
          <Route path="admin/suppliers" element={<SuppliersPage />} />
          <Route path="admin/shipment-planning" element={<TripPlanning />} />
          {/* Office */}
          <Route path="office/trips" element={<OfficeTripReview />} />
          {/* FINANCE */}
          <Route path="finance/trips" element={<FinanceTrips />} />
          <Route path="finance/expenses" element={<FinanceExpenses />} />
          <Route path="finance/banks" element={<BankMaster />} />
          <Route path="finance/expense-categories" element={<ExpenseCategories />} />
          <Route path="finance/cost-centers" element={<CostCenters />} />
          <Route path="finance/particulars" element={<ExpenseParticulars />} />
          <Route path="finance/expense-summary" element={<ExpenseSummary />} />
          <Route path="finance/closing-period" element={<ClosingPeriod />} />
          <Route path="finance/stock-issuance" element={<StockIssuance />} />
          <Route path="inventory" element={<Navigate to="/dashboard/inventory/stock" replace />} />
          <Route path="inventory/stock" element={<StockOnHand />} />
          <Route path="inventory/receiving" element={<Receiving />} />
          <Route path="inventory/moves" element={<StockMoves />} />
          <Route path="inventory/empties" element={<Empties />} />
          <Route path="inventory/setup" element={<InventorySetup />} />
          <Route path="admin/stock-issuance" element={<Navigate to="/dashboard/finance/stock-issuance" replace />} />
          <Route path="finance/loans" element={<LoanAmortization />} />
          <Route path="finance/ca-corrections" element={<CashAdvanceCorrections />} />
          {/* DRIVER */}
          <Route path="driver/trips" element={<DriverTrips />} />
          {/* Fuel requests, same flow as the phone app's Fuel tab. */}
          <Route path="driver/fuel" element={<DriverFuel />} />
          {/* Not driver-only despite the component's filename -- any
              employee (everyone except superadmin, per the backend's
              file_cash_advance_request check) can file a cash advance
              request, so this lives at a role-neutral path. */}
          <Route path="cash-advance" element={<DriverCashAdvance />} />
          <Route path="settings" element={<SettingsPage />} />
          <Route path="verify-photo" element={<VerifyPhotoPage />} />
          {/* POS (UI only, no backend yet) */}
          <Route path="pos" element={<PosRegister />} />
          <Route path="pos/register" element={<PosRegister />} />
          <Route path="pos/sales" element={<PosSales />} />
          <Route path="pos/products" element={<PosProducts />} />
        </Routes>
        </PageAccessProvider>
      </div>
    </div>
  );
};

export default Dashboard;
