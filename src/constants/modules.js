// Canonical assignable module/submodule structure. Keys MUST match
// MODULE_GROUPS in tpc_hris_backend/app/api/employee_module_access.py.
// Used by both the Sidebar (to decide what a non-superadmin user can see)
// and the Module Assignment page (to render the checkbox grid). Dashboard
// stays always-visible and is not part of this list. Module Assignment
// itself is deliberately left out of the "administrator" group below --
// granting it would let a non-superadmin grant themselves (or anyone)
// further access, a privilege-escalation loop -- it stays hardcoded
// superadmin-only.
export const MODULE_GROUPS = [
  {
    key: "hris",
    label: "HRIS",
    submodules: [
      {
        key: "attendance",
        label: "Attendance",
        path: "/dashboard/attendance",
        // Sub-permissions within the Attendance page itself -- lets an
        // employee be granted just one of the two view modes instead of
        // the whole page (see AttendanceList.jsx's canSeeListView /
        // canSeeGridView). Not a nav item on its own, so no `path`.
        children: [
          // Same names as the buttons on the Attendance page.
          { key: "attendance_list_view", label: "Table View" },
          { key: "attendance_grid_view", label: "Review View" },
        ],
      },
      {
        key: "employees",
        label: "Employees",
        path: "/dashboard/employees",
        // HR approver (backend app/services/hr_approvals.py): final Convert
        // to Employee with the rate, and approving Work History changes.
        // Sees / fills rates except the Admin department (superadmin only).
        children: [
          {
            key: "hr_approve",
            label: "Approve new hires and Work History changes (fills rates, except Admin department)",
          },
        ],
      },
      { key: "applicants", label: "Applicants", path: "/dashboard/applicants" },
      {
        key: "questionnaire",
        label: "Questionaire",
        path: "/dashboard/applicant/questionaire",
      },
      {
        key: "schedule_templates",
        label: "Work Schedules",
        path: "/dashboard/schedule-templates",
      },
      {
        key: "attendance_locations",
        label: "Attendance Locations",
        path: "/dashboard/attendance-locations",
      },
      {
        // Every employee's SSS / PhilHealth / Pag-IBIG / TIN and which
        // contributions payroll deducts.
        key: "government_contributions",
        label: "Government Contributions",
        path: "/dashboard/government-contributions",
      },
      {
        // SSS / Pag-IBIG loans: amount, monthly amortization, terms.
        key: "loan_amortization",
        label: "Loan Amortization",
        path: "/dashboard/finance/loans",
      },
      {
        // Trip days / eligible working days per driver and helper, by month.
        key: "driver_utilization",
        label: "Driver Utilization",
        path: "/dashboard/driver-utilization",
      },
      // Confidential data, not pages (backend app/services/confidential.py).
      // Everyone always sees their own. Pay (rates, salaries) is
      // superadmin-only, so it has no tick.
      { key: "reveal_ids", label: "Reveal bank and ID numbers (each reveal is logged)" },
      { key: "view_personal", label: "View personal data (birthday, address, family, contacts)" },
    ],
  },
  {
    key: "payroll",
    label: "Payroll",
    submodules: [
      {
        key: "payroll",
        label: "Payroll",
        path: "/dashboard/payroll",
        // Payroll steps (PayrollStatusBar.jsx / backend payroll_runs.py).
        // Only these ticks decide who prepares, approves and locks/pays --
        // the user's role never does. Superadmin can always.
        children: [
          { key: "payroll_prepare", label: "Prepare & Submit (generate, edit figures)" },
          { key: "payroll_approve", label: "Approve & Return for correction" },
          {
            key: "payroll_contributions",
            label: "Government Contributions (edit SSS / PhilHealth / Pag-IBIG / tax after review)",
          },
          { key: "payroll_release", label: "Lock & Mark as Paid" },
        ],
      },
      {
        key: "payroll_cutoffs",
        label: "Payroll Groups",
        path: "/dashboard/payroll-cutoffs",
      },
      {
        key: "contribution_tables",
        label: "Contribution Tables",
        path: "/dashboard/contribution-tables",
      },
      {
        key: "incentive_policies",
        label: "Incentive Policies",
        path: "/dashboard/incentive-policies",
      },
      {
        // Steps on a run (submit / approve / release) still follow the
        // Payroll ticks above.
        key: "incentive_runs",
        label: "Incentive Runs",
        path: "/dashboard/incentive-runs",
      },
      {
        // Made at 4 AM on a program's release date. The module (Can edit)
        // approves / rejects / edits rows; Final confirm = trip
        // coordinator; Release = Finance.
        key: "incentive_reports",
        label: "Incentive Reports",
        path: "/dashboard/incentive-reports",
        children: [
          { key: "incentive_reports_confirm", label: "Final confirm (pass to Finance)" },
          { key: "incentive_reports_release", label: "Release (Finance)" },
        ],
      },
    ],
  },
  {
    key: "trip_management",
    label: "Trip Management",
    submodules: [
      {
        key: "trip_dashboard",
        label: "Dashboard",
        path: "/dashboard/admin/trip-dashboard",
      },
      {
        key: "delivery_summary",
        label: "Delivery Summary",
        path: "/dashboard/admin/delivery-summary",
      },
      {
        key: "trip_assignment",
        label: "Trip Dispatch",
        path: "/dashboard/admin/trip-assignment",
        // Drivers dispatch their own trip before this time each day.
        children: [
          { key: "self_dispatch_time", label: "Driver self-dispatch time (change the cut-off)" },
          // Superadmin always; a role never grants it.
          { key: "one_off_rate", label: "Set one-off rates (special trip / any trip)" },
        ],
      },
      {
        key: "route_rides",
        label: "Route Rides",
        path: "/dashboard/admin/route-rides",
      },
      {
        // Who cancelled each trip; where its shipment number went.
        key: "cancelled_trips",
        label: "Cancelled Trips",
        path: "/dashboard/admin/cancelled-trips",
      },
      {
        key: "trips",
        label: "Trip Approvals",
        path: "/dashboard/admin/trips",
      },
      {
        key: "office_trip_review",
        label: "Trip Document",
        path: "/dashboard/office/trips",
      },
      {
        // Request corrections to finished trips (Finance approves).
        key: "trip_corrections",
        label: "Trip Corrections",
        path: "/dashboard/admin/trip-corrections",
      },
      {
        key: "trip_categories",
        label: "Trip Category & Rates",
        path: "/dashboard/admin/trip-categories",
      },
      {
        // Preset trip budget per lane.
        key: "lane_budgets",
        label: "Lane Budgets",
        path: "/dashboard/admin/lane-budgets",
      },
      {
        key: "origins",
        label: "Hubs",
        path: "/dashboard/admin/origins",
      },
      {
        key: "trip_bypass_actions",
        label: "Trip Bypass",
        path: "/dashboard/admin/trip-bypass",
      },
      {
        // Enter trips by hand; approving them stays superadmin-only.
        key: "trip_manual_entries",
        label: "Trip Manual Entries",
        path: "/dashboard/admin/trip-manual-entries",
      },
      {
        // Shortages and accidents, deducted through payroll.
        key: "trip_charges",
        label: "Trip Charges",
        path: "/dashboard/admin/trip-charges",
        children: [
          // Prepare (the page itself) -> Note & mark for charging -> Approve.
          { key: "trip_charges_note", label: "Note charges (for charging)" },
          { key: "trip_charges_approve", label: "Approve & Revise charges" },
        ],
      },
      {
        // Driver Availability + Daily Driver Monitoring: Operations act on
        // drivers / helpers with no check-out (the page itself).
        key: "driver_monitoring",
        label: "Driver Monitoring",
        path: "/dashboard/admin/driver-monitoring",
        children: [
          // HR: Confirm / Return / Incident on Operations' actions.
          { key: "driver_monitoring_hr", label: "HR verification (Confirm / Return / Incident)" },
        ],
      },
    ],
  },
  {
    key: "customers",
    label: "Customers",
    submodules: [
      { key: "customers", label: "Customers", path: "/dashboard/admin/stores" },
    ],
  },
  {
    key: "suppliers",
    label: "Suppliers",
    submodules: [
      { key: "suppliers", label: "Suppliers", path: "/dashboard/admin/suppliers" },
    ],
  },
  {
    key: "fleet_management",
    label: "Fleet Management",
    submodules: [
      {
        key: "vehicle_list",
        label: "Vehicle List",
        path: "/dashboard/admin/trip-maintenance?tab=units",
      },
      {
        key: "vehicle_maintenance",
        label: "Vehicle Maintenance",
        path: "/dashboard/admin/trip-maintenance?tab=maintenance",
      },
      {
        // km/L per vehicle type and per vehicle (week / month).
        key: "fuel_consumption",
        label: "Fuel Consumption",
        path: "/dashboard/admin/fuel-consumption",
      },
      {
        // Base days per month for Truck Utilization.
        key: "utilization_settings",
        label: "Utilization Settings",
        path: "/dashboard/admin/utilization-settings",
      },
      {
        key: "fuel_requests",
        label: "Fuel Requests",
        // Lives in Approvals -> Fuel Request now (same access key).
        path: "/dashboard/approvals?tab=fuel_request",
        children: [
          // Superadmin always; a role never grants it.
          { key: "fuel_correct", label: "Correct receipt figures (Finance)" },
        ],
      },
    ],
  },
  {
    key: "finance",
    label: "Finance",
    submodules: [
      {
        key: "finance_trips",
        label: "Trip Review",
        path: "/dashboard/finance/trips",
      },
      {
        // One month's spending by category / cost center, trip costs vs
        // lane budgets, open exceptions (app/services/expense_summary.py).
        key: "expense_summary",
        label: "Expense Summary",
        path: "/dashboard/finance/expense-summary",
      },
      {
        // Close / reopen a month (app/services/closing_period.py). Can edit:
        // Yes = can close and reopen; No = sees the closing date and history.
        key: "closing_period",
        label: "Closing Period (close / reopen a month)",
        path: "/dashboard/finance/closing-period",
      },
      {
        // Stock items (auto parts...) kept by the stock keeper, issued to
        // trucks (app/api/finance/stock_issuance.py). Moved from Fleet
        // Management; the old fleet_management.stock_issuance tick still
        // works.
        key: "stock_issuance",
        label: "Stock Issuance",
        path: "/dashboard/finance/stock-issuance",
      },
      {
        key: "finance_expenses",
        label: "Expenses",
        path: "/dashboard/finance/expenses",
        // Expense steps: Create -> Receive -> Pay. Pay is the Finance head
        // (head of the Finance box on the Org Chart) or superadmin.
        children: [
          { key: "expense_create", label: "Create (encode the receipt / details)" },
          { key: "expense_receive", label: "Receive (confirm or return)" },
        ],
      },
      {
        // Expense categories: charged to, cost center, who can use it,
        // receipt required (app/api/finance/expense_setup.py).
        key: "expense_categories",
        label: "Expense Categories",
        path: "/dashboard/finance/expense-categories",
      },
      {
        key: "cost_centers",
        label: "Cost Centers",
        path: "/dashboard/finance/cost-centers",
      },
      {
        // Common items on expense lines: unit, category, stock item.
        key: "expense_particulars",
        label: "Particulars",
        path: "/dashboard/finance/particulars",
      },
      {
        key: "cash_advance",
        label: "Cash Advances",
        path: "/dashboard/approvals?tab=cash_advance",
      },
      {
        key: "bank_master",
        label: "Bank Master",
        path: "/dashboard/finance/banks",
      },
      {
        // Approves cash advance adjustments / reversals (anyone with Cash
        // Advances can file them).
        key: "cash_advance_corrections",
        label: "CA Corrections (approve)",
        path: "/dashboard/finance/ca-corrections",
      },
      {
        // Drivers' trip budgets / expense reports: release, review, settle.
        key: "trip_expenses",
        label: "Trip Expenses",
        path: "/dashboard/approvals?tab=trip_expense",
      },
    ],
  },
  {
    // Stock in (phase 1): receiving from suppliers (scan the delivery
    // receipt), moves, empties owed, items & locations
    // (app/api/inventory.py).
    key: "inventory",
    label: "Inventory",
    submodules: [
      { key: "stock", label: "Stock on hand", path: "/dashboard/inventory/stock" },
      { key: "receiving", label: "Receiving", path: "/dashboard/inventory/receiving" },
      { key: "moves", label: "Stock moves", path: "/dashboard/inventory/moves" },
      { key: "empties", label: "Empties", path: "/dashboard/inventory/empties" },
      { key: "setup", label: "Items & locations", path: "/dashboard/inventory/setup" },
    ],
  },
  {
    key: "administrator",
    label: "Administrator",
    submodules: [
      { key: "users", label: "Users", path: "/dashboard/users" },
      { key: "hierarchy", label: "Org Chart", path: "/dashboard/org-chart" },
      { key: "role_access", label: "Role Access", path: "/dashboard/role-access" },
      // Read only: see any person's pages (changing them stays superadmin).
      { key: "access_review", label: "Access Review", path: "/dashboard/access-review" },
      {
        key: "cash_advance_settings",
        label: "Cash Advance Settings",
        path: "/dashboard/cash-advance-settings",
      },
      { key: "holidays", label: "Holidays", path: "/dashboard/holidays" },
      { key: "minimum_wage", label: "Minimum Wage", path: "/dashboard/minimum-wage" },
      { key: "error_logs", label: "Error Logs", path: "/dashboard/error-logs" },
      // Everyone can file tickets; this grants seeing every ticket and
      // managing ticket categories.
      { key: "tickets", label: "Tickets (see all, manage categories)", path: "/dashboard/tickets" },
      { key: "settings", label: "Settings", path: "/dashboard/settings" },
      { key: "photo_verification", label: "Verify Photo", path: "/dashboard/verify-photo" },
    ],
  },
];

export const moduleKey = (groupKey, subKey) => `${groupKey}.${subKey}`;
