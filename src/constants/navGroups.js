// Single source of truth for the sidebar's group -> pages structure,
// shared between Sidebar.jsx (renders the sidebar itself) and
// SectionTabs.jsx (renders the in-page tab bar for switching between a
// group's pages without going back to the sidebar). Icons are kept out
// of this file (JSX) and mapped by label in Sidebar.jsx instead.
//
// `role` only affects the "Trips" entry (drivers land on their own
// mobile-style trip screen instead of the admin trips table).
export function getNavGroups(role) {
  return [
    {
      label: "Dashboard",
      children: [
        {
          label: "Overview",
          path: "/dashboard",
          roles: [
            "superadmin",
            "admin",
            "driver",
            "helper",
            "employee",
            "payroll_admin",
            "coordinator_admin",
            "coordinator",
            "office_admin",
          ],
        },
      ],
    },
    {
      label: "HRIS",
      children: [
        {
          // 201 compliance: lacking docs, nearing expiry, government IDs.
          label: "HR Dashboard",
          path: "/dashboard/hr-dashboard",
          roles: ["superadmin", "admin"],
          moduleKey: "hris.employees",
        },
        {
          label: "Attendance",
          path: "/dashboard/attendance",
          roles: ["superadmin", "admin"],
          moduleKey: "hris.attendance",
        },
        {
          label: "Employees",
          path: "/dashboard/employees",
          roles: ["superadmin", "admin"],
          moduleKey: "hris.employees",
        },
        {
          label: "Applicants",
          path: "/dashboard/applicants",
          roles: ["superadmin", "admin"],
          moduleKey: "hris.applicants",
        },
        {
          // New hires + Work History changes waiting for the HR approver
          // (Org Chart tick under Employees; backend app/api/hr_approvals.py).
          label: "HR Approvals",
          path: "/dashboard/hr-approvals",
          roles: ["superadmin"],
          moduleKey: "hris.hr_approve",
        },
        {
          label: "Questionaire",
          path: "/dashboard/applicant/questionaire",
          roles: ["superadmin", "admin"],
          moduleKey: "hris.questionnaire",
        },
        {
          label: "Work Schedules",
          path: "/dashboard/schedule-templates",
          roles: ["superadmin", "admin"],
          moduleKey: "hris.schedule_templates",
        },
        {
          label: "Attendance Locations",
          path: "/dashboard/attendance-locations",
          roles: ["superadmin"],
          moduleKey: "hris.attendance_locations",
        },
        {
          // Which contributions payroll deducts per employee.
          label: "Government Contributions",
          path: "/dashboard/government-contributions",
          roles: ["superadmin", "admin"],
          moduleKey: "hris.government_contributions",
        },
        {
          // SSS / Pag-IBIG loans payroll pays down every cutoff. Moved
          // from Finance (same URL); access tick is under HRIS now.
          label: "Loan Amortization",
          path: "/dashboard/finance/loans",
          roles: ["superadmin", "admin"],
          moduleKey: "hris.loan_amortization",
        },
        {
          // Trip days / eligible working days per driver and helper, by month.
          label: "Driver Utilization",
          path: "/dashboard/driver-utilization",
          roles: ["superadmin"],
          moduleKey: "hris.driver_utilization",
        },
      ],
    },
    {
      label: "Payroll",
      children: [
        {
          // Pay runs list; opening one shows its payroll (PayrollGate).
          label: "Pay Runs",
          path: "/dashboard/payroll",
          roles: ["superadmin", "payroll_admin"],
          moduleKey: "payroll.payroll",
        },
        {
          // Every locked / paid payroll; open one to release payslips.
          label: "Locked Payrolls",
          path: "/dashboard/payroll-locked",
          roles: ["superadmin", "payroll_admin"],
          moduleKey: "payroll.payroll",
        },
        {
          // Superadmin only: shipments whose trip is left out of pay runs
          // and incentives.
          label: "Blocked shipments",
          path: "/dashboard/payroll-blocked-shipments",
          roles: ["superadmin"],
        },
        {
          // Payroll groups: departments paid by the same rule and cutoff.
          label: "Payroll Groups",
          path: "/dashboard/payroll-cutoffs",
          roles: ["superadmin", "payroll_admin"],
          moduleKey: "payroll.payroll_cutoffs",
        },
        {
          // Read-only: every SSS pay range with its deduction, plus the
          // PhilHealth / Pag-IBIG / tax rules payroll uses.
          label: "Contribution Tables",
          path: "/dashboard/contribution-tables",
          roles: ["superadmin", "payroll_admin"],
          moduleKey: "payroll.contribution_tables",
        },
        {
          // Incentive programs: rules + amounts per period.
          label: "Incentive Policies",
          path: "/dashboard/incentive-policies",
          roles: ["superadmin", "payroll_admin"],
          moduleKey: "payroll.incentive_policies",
        },
        {
          // Paying incentives out apart from payroll: runs with their
          // own approval + the incentive history.
          label: "Incentive Runs",
          path: "/dashboard/incentive-runs",
          roles: ["superadmin", "payroll_admin", "admin"],
          moduleKey: "payroll.incentive_runs",
        },
        {
          // Made at 4 AM on each program's release date; rows approved,
          // confirmed by the trip coordinator, released by Finance.
          label: "Incentive Reports",
          path: "/dashboard/incentive-reports",
          roles: ["superadmin"],
          moduleKey: [
            "payroll.incentive_reports",
            "payroll.incentive_reports_confirm",
            "payroll.incentive_reports_release",
          ],
        },
      ],
    },
    {
      label: "Approvals",
      // One page, a tab per kind of approval (pages/Approvals). A tab shows
      // ONLY for an Org Chart head whose unit approves that kind
      // (approverKind) -- and superadmin. Role and the old Reporting
      // Hierarchy no longer open these tabs (Cash Advance also opens for
      // Finance -> Cash Advances, its ledger).
      children: [
        {
          label: "Attendance",
          path: "/dashboard/approvals?tab=attendance",
          roles: ["superadmin"],
          // Also heads who check their team's work accomplished.
          approverKind: ["attendance", "work_report"],
        },
        {
          label: "Cash Advance",
          path: "/dashboard/approvals?tab=cash_advance",
          roles: ["superadmin"],
          // Also Finance's cash advance ledger (balances / transactions).
          moduleKey: "finance.cash_advance",
          approverKind: "cash_advance",
        },
        {
          label: "Overtime",
          path: "/dashboard/approvals?tab=overtime",
          roles: ["superadmin"],
          approverKind: "overtime",
        },
        {
          // Only Org Chart heads with Leave ticked (and superadmin).
          label: "Leave",
          path: "/dashboard/approvals?tab=leave",
          roles: ["superadmin"],
          approverKind: "leave",
        },
        {
          // Org Chart heads with Fuel Request ticked approve here; the
          // Trip Manager (coordinator admin / Fleet Management -> Fuel
          // Requests grant) issues codes and checks receipts in the same
          // tab (moved from Fleet Management).
          label: "Fuel Request",
          path: "/dashboard/approvals?tab=fuel_request",
          roles: ["superadmin", "coordinator_admin"],
          moduleKey: "fleet_management.fuel_requests",
          approverKind: "fuel_request",
        },
        {
          // Drivers' trip budgets / expense reports: Org Chart heads with
          // Trip Expenses ticked approve budgets; Finance -> Trip Expenses
          // releases, reviews and settles.
          label: "Trip Expenses",
          path: "/dashboard/approvals?tab=trip_expense",
          roles: ["superadmin", "admin"],
          moduleKey: "finance.trip_expenses",
          approverKind: "trip_expense",
        },
        {
          // A different time in / out for one day: Org Chart heads with
          // Schedule Change ticked (and superadmin) approve.
          label: "Schedule Change",
          path: "/dashboard/approvals?tab=schedule_change",
          roles: ["superadmin"],
          approverKind: "schedule_change",
        },
        {
          // Helpers on a trip on the road (a Trip Correction): Org Chart
          // heads with Trip Helper Change ticked, from the driver's unit up.
          label: "Trip Helper Change",
          path: "/dashboard/approvals?tab=trip_helper_change",
          roles: ["superadmin"],
          approverKind: "trip_helper_change",
        },
        {
          // Loans (and loan changes) entered on HRIS -> Loan Amortization:
          // Org Chart heads with Loan Amortization ticked, from the encoder up.
          label: "Loan Amortization",
          path: "/dashboard/approvals?tab=loan_amortization",
          roles: ["superadmin"],
          approverKind: "loan_amortization",
        },
      ],
    },
    {
      label: "Trip Management",
      children: [
        {
          label: "Dashboard",
          path: "/dashboard/admin/trip-dashboard",
          roles: ["superadmin", "coordinator_admin", "coordinator"],
          moduleKey: "trip_management.trip_dashboard",
        },
        {
          // Monthly Coca-Cola delivery report, built from the trips.
          label: "Delivery Summary",
          path: "/dashboard/admin/delivery-summary",
          roles: ["superadmin", "coordinator_admin", "coordinator"],
          moduleKey: "trip_management.delivery_summary",
        },
        {
          // Dispatching trips (was "Trip Assignment"; the old empty
          // "Trip Dispatch" item was removed).
          label: "Trip Dispatch",
          path: "/dashboard/admin/trip-assignment",
          roles: ["superadmin", "coordinator_admin", "coordinator"],
          moduleKey: "trip_management.trip_assignment",
        },
        {
          label: "Trip Approvals",
          path:
            role === "driver"
              ? "/dashboard/driver/trips"
              : "/dashboard/admin/trips",
          roles: ["superadmin", "driver", "coordinator_admin"],
          moduleKey: "trip_management.trips",
        },
        {
          label: "Trip Document",
          path: "/dashboard/office/trips",
          roles: ["superadmin", "coordinator_admin", "office_admin"],
          moduleKey: "trip_management.office_trip_review",
        },
        {
          label: "Trip Category & Rates",
          path: "/dashboard/admin/trip-categories",
          roles: ["superadmin", "coordinator_admin"],
          moduleKey: "trip_management.trip_categories",
        },
        {
          // Preset trip budget per lane (ops / dispatch edit; Accounting
          // views via the Org Chart tick).
          label: "Lane Budgets",
          path: "/dashboard/admin/lane-budgets",
          roles: ["superadmin", "coordinator_admin"],
          moduleKey: "trip_management.lane_budgets",
        },
        {
          label: "Hubs",
          path: "/dashboard/admin/origins",
          roles: ["superadmin", "coordinator_admin"],
          moduleKey: "trip_management.origins",
        },
        {
          // Role-based default is superadmin-only; "selected users" get
          // in via Module Assignment granting trip_bypass_actions, same
          // pattern as Attendance's Grid View / List View sub-permissions.
          label: "Trip Bypass",
          path: "/dashboard/admin/trip-bypass",
          roles: ["superadmin"],
          moduleKey: "trip_management.trip_bypass_actions",
        },
        {
          // Superadmin + coordinator_admin by default; can also be granted
          // on the Org Chart (Trip Management -> Trip Manual Entries). Only
          // superadmin approves entries.
          label: "Trip Manual Entries",
          path: "/dashboard/admin/trip-manual-entries",
          roles: ["superadmin", "coordinator_admin"],
          moduleKey: "trip_management.trip_manual_entries",
        },
        {
          // Shortages and accidents. Approving is its own tick on the Org
          // Chart (trip_charges_approve), or superadmin.
          label: "Trip Charges",
          path: "/dashboard/admin/trip-charges",
          roles: ["superadmin", "coordinator_admin", "office_admin"],
          moduleKey: "trip_management.trip_charges",
        },
        {
          // Driver Availability + Daily Driver Monitoring: Operations act on
          // no check-out, HR verifies (its own tick: driver_monitoring_hr).
          label: "Driver Monitoring",
          path: "/dashboard/admin/driver-monitoring",
          roles: ["superadmin", "coordinator_admin"],
          moduleKey: ["trip_management.driver_monitoring", "trip_management.driver_monitoring_hr"],
        },
        {
          // Route rides (assigned in Trip Assignment) + Route Ride Manual
          // for rides done before route rides existed. Its own tick.
          label: "Route Rides",
          path: "/dashboard/admin/route-rides",
          roles: ["superadmin", "coordinator_admin", "coordinator"],
          moduleKey: "trip_management.route_rides",
        },
        {
          // Who cancelled each trip and which trip carries its shipment
          // number now. Its own tick (or Trip Dashboard access).
          label: "Cancelled Trips",
          path: "/dashboard/admin/cancelled-trips",
          roles: ["superadmin", "coordinator_admin", "coordinator"],
          moduleKey: ["trip_management.cancelled_trips", "trip_management.trip_dashboard"],
        },
        {
          // Shipment control: request a change to a finished trip;
          // Finance approves (app/api/admin/trip_corrections.py).
          label: "Correction Requests",
          path: "/dashboard/admin/trip-corrections",
          roles: ["superadmin", "coordinator_admin", "coordinator"],
          moduleKey: "trip_management.trip_corrections",
        },
      ],
    },
    {
      label: "Customers",
      children: [
        {
          // Customer master as a tree: customers -> tiers -> locations.
          label: "Customer Chart",
          path: "/dashboard/admin/customer-chart",
          roles: ["superadmin", "coordinator_admin"],
          moduleKey: "customers.customers",
        },
        {
          label: "Customers",
          path: "/dashboard/admin/stores",
          roles: ["superadmin", "coordinator_admin"],
          moduleKey: "customers.customers",
        },
      ],
    },
    {
      label: "Suppliers",
      children: [
        {
          label: "Suppliers",
          path: "/dashboard/admin/suppliers",
          roles: ["superadmin", "coordinator_admin"],
          moduleKey: "suppliers.suppliers",
        },
      ],
    },
    {
      label: "Fleet Management",
      children: [
        {
          label: "Vehicle List",
          path: "/dashboard/admin/trip-maintenance?tab=units",
          roles: ["superadmin", "coordinator_admin"],
          moduleKey: "fleet_management.vehicle_list",
        },
        {
          label: "Vehicle Maintenance",
          path: "/dashboard/admin/trip-maintenance?tab=maintenance",
          roles: ["superadmin", "coordinator_admin"],
          moduleKey: "fleet_management.vehicle_maintenance",
        },
        {
          // Trips, days used, downtime and utilization per truck.
          label: "Truck Utilization",
          path: "/dashboard/admin/trip-maintenance?tab=utilization",
          roles: ["superadmin", "coordinator_admin"],
          moduleKey: "fleet_management.vehicle_list",
        },
        {
          // km/L per vehicle type and per vehicle, by week / month.
          // Superadmin + Org Chart tick (fleet manager, finance,
          // management).
          label: "Fuel Consumption",
          path: "/dashboard/admin/fuel-consumption",
          roles: ["superadmin"],
          moduleKey: "fleet_management.fuel_consumption",
        },
        {
          // Base days per month -- Truck Utilization's denominator.
          label: "Utilization Settings",
          path: "/dashboard/admin/utilization-settings",
          roles: ["superadmin"],
          moduleKey: "fleet_management.utilization_settings",
        },
      ],
    },
    {
      // Driver's own fuel requests (same flow as the phone app's Fuel
      // tab); also yard heads ("Fuel for yard units" on the Org Chart).
      label: "Fuel",
      children: [
        {
          label: "Fuel Request",
          path: "/dashboard/driver/fuel",
          roles: ["driver"],
          approverKind: "yard_fuel",
        },
      ],
    },
    {
      label: "Cash Advance",
      children: [
        {
          // Self-service filing -- every role except superadmin can file
          // (see app/api/cash_advance_request.py's file_cash_advance_request),
          // so this is deliberately not gated behind a moduleKey the same
          // way Dashboard/Overview isn't.
          label: "Cash Advance",
          path: "/dashboard/cash-advance",
          roles: [
            "admin",
            "driver",
            "helper",
            "employee",
            "payroll_admin",
            "coordinator_admin",
            "coordinator",
            "office_admin",
          ],
        },
      ],
    },
    {
      label: "Finance",
      children: [
        {
          label: "Trip Review",
          path: "/dashboard/finance/trips",
          roles: ["superadmin"],
          moduleKey: "finance.finance_trips",
        },
        {
          // Approve / reject trip corrections (same page as Trip
          // Management's Correction Requests).
          label: "Trip Corrections",
          path: "/dashboard/admin/trip-corrections",
          roles: ["superadmin", "admin"],
          moduleKey: "finance.finance_trips",
        },
        {
          // One month: by category, by cost center, trip costs vs lane
          // budgets, open exceptions.
          label: "Expense Summary",
          path: "/dashboard/finance/expense-summary",
          roles: ["superadmin"],
          moduleKey: "finance.expense_summary",
        },
        {
          // Close a month after it ends: its transactions are locked until
          // it's reopened. Superadmin, or ticked per person on the Org Chart.
          label: "Closing Period",
          path: "/dashboard/finance/closing-period",
          roles: ["superadmin"],
          moduleKey: "finance.closing_period",
        },
        {
          label: "Expenses",
          path: "/dashboard/finance/expenses",
          roles: ["superadmin"],
          moduleKey: "finance.finance_expenses",
        },
        {
          // Charged to (trip / truck / stock item / cost center), cost
          // center, who can use it, receipt required.
          label: "Expense Categories",
          path: "/dashboard/finance/expense-categories",
          roles: ["superadmin"],
          moduleKey: "finance.expense_categories",
        },
        {
          label: "Cost Centers",
          path: "/dashboard/finance/cost-centers",
          roles: ["superadmin"],
          moduleKey: "finance.cost_centers",
        },
        {
          // Stock items kept by the stock keeper, issued to trucks at
          // average cost. Moved from Fleet Management (that tick still
          // works).
          label: "Stock Issuance",
          path: "/dashboard/finance/stock-issuance",
          roles: ["superadmin"],
          moduleKey: ["finance.stock_issuance", "fleet_management.stock_issuance"],
        },
        {
          // Common items on expense lines (unit, category, stock item).
          label: "Particulars",
          path: "/dashboard/finance/particulars",
          roles: ["superadmin"],
          moduleKey: "finance.expense_particulars",
        },
        {
          // Banks offered on the employee 201 form (Bank Type).
          label: "Bank Master",
          path: "/dashboard/finance/banks",
          roles: ["superadmin"],
          moduleKey: "finance.bank_master",
        },
        {
          // Cash advance adjustments / deduction reversals: filed by Cash
          // Advance, approved by admin or the CA Corrections tick.
          label: "CA Corrections",
          path: "/dashboard/finance/ca-corrections",
          roles: ["superadmin", "admin"],
          moduleKey: ["finance.cash_advance_corrections", "finance.cash_advance"],
        },
      ],
    },
    {
      // Inventory (phase 1: stock in). Superadmin + Org Chart ticks
      // (inventory.*). Backend: app/api/inventory.py.
      label: "Inventory",
      children: [
        { label: "Stock on hand", path: "/dashboard/inventory/stock", roles: ["superadmin"], moduleKey: "inventory.stock" },
        { label: "Receiving", path: "/dashboard/inventory/receiving", roles: ["superadmin"], moduleKey: "inventory.receiving" },
        { label: "Stock moves", path: "/dashboard/inventory/moves", roles: ["superadmin"], moduleKey: "inventory.moves" },
        { label: "Empties", path: "/dashboard/inventory/empties", roles: ["superadmin"], moduleKey: "inventory.empties" },
        { label: "Items & locations", path: "/dashboard/inventory/setup", roles: ["superadmin"], moduleKey: "inventory.setup" },
      ],
    },
    {
      // Point of Sale -- UI only for now (sample data in localStorage,
      // see src/pages/POS/posData.js). Role-based until the backend and
      // its module key exist.
      label: "POS",
      children: [
        {
          label: "Register",
          path: "/dashboard/pos/register",
          roles: ["superadmin", "admin"],
        },
        {
          label: "Sales",
          path: "/dashboard/pos/sales",
          roles: ["superadmin", "admin"],
        },
        {
          label: "Products",
          path: "/dashboard/pos/products",
          roles: ["superadmin", "admin"],
        },
      ],
    },
    {
      // Everyone: their own employee record (read-only).
      label: "My Profile",
      children: [
        {
          label: "My Profile",
          path: "/dashboard/my-profile",
          roles: [
            "superadmin",
            "admin",
            "driver",
            "helper",
            "employee",
            "payroll_admin",
            "coordinator_admin",
            "coordinator",
            "office_admin",
          ],
        },
      ],
    },
    {
      // Helpdesk: everyone can file and follow tickets. Seeing every
      // ticket and managing categories is Administrator -> Tickets.
      label: "Tickets",
      children: [
        {
          label: "Tickets",
          path: "/dashboard/tickets",
          roles: [
            "superadmin",
            "admin",
            "driver",
            "helper",
            "employee",
            "payroll_admin",
            "coordinator_admin",
            "coordinator",
            "office_admin",
          ],
        },
      ],
    },
    {
      label: "Administrator",
      children: [
        {
          label: "Users",
          path: "/dashboard/users",
          roles: ["superadmin"],
          moduleKey: "administrator.users",
        },
        {
          // The source of truth for who reports to / approves for whom
          // and what each person can access (replaced Hierarchy and
          // Module Assignment). Only a real superadmin can change access.
          label: "Org Chart",
          path: "/dashboard/org-chart",
          roles: ["superadmin"],
          moduleKey: "administrator.hierarchy",
        },
        {
          label: "Role Access",
          path: "/dashboard/role-access",
          roles: ["superadmin"],
          moduleKey: "administrator.role_access",
        },
        {
          // Read only: pick a person, see every page they can open and
          // why. Superadmin, or the Org Chart tick.
          label: "Access Review",
          path: "/dashboard/access-review",
          roles: ["superadmin"],
          moduleKey: "administrator.access_review",
        },
        {
          label: "Cash Advance Settings",
          path: "/dashboard/cash-advance-settings",
          roles: ["superadmin"],
          moduleKey: "administrator.cash_advance_settings",
        },
        {
          label: "Holidays",
          path: "/dashboard/holidays",
          roles: ["superadmin"],
          moduleKey: "administrator.holidays",
        },
        {
          // Minimum daily wage by effective date; payroll's PhilHealth for
          // per-trip drivers / helpers uses it (wage x 313 / 12).
          label: "Minimum Wage",
          path: "/dashboard/minimum-wage",
          roles: ["superadmin"],
          moduleKey: "administrator.minimum_wage",
        },
        {
          // Superadmin only, no module key -- can't be granted to others.
          label: "Companies",
          path: "/dashboard/companies",
          roles: ["superadmin"],
        },
        {
          label: "Error Logs",
          path: "/dashboard/error-logs",
          roles: ["superadmin"],
          moduleKey: "administrator.error_logs",
        },
        {
          // Superadmin only, no module key -- every change, who and what.
          label: "System Logs",
          path: "/dashboard/system-logs",
          roles: ["superadmin"],
        },
        {
          // Superadmin only: search an employee or a plate number and see
          // everything recorded under it (backend app/api/admin/employee_ledger.py).
          label: "Transactions",
          path: "/dashboard/transactions",
          roles: ["superadmin"],
        },
        {
          // Superadmin only -- every reveal of a full bank / ID number.
          label: "Confidential Views",
          path: "/dashboard/confidential-views",
          roles: ["superadmin"],
        },
        {
          label: "Settings",
          path: "/dashboard/settings",
          roles: ["superadmin"],
          moduleKey: "administrator.settings",
        },
        {
          label: "Verify Photo",
          path: "/dashboard/verify-photo",
          roles: ["superadmin", "admin", "coordinator_admin"],
          moduleKey: "administrator.photo_verification",
        },
      ],
    },
  ];
}
