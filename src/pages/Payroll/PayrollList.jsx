import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import useNoScheduleLabel from "../../hooks/useNoScheduleLabel";
import { TailSpin } from "react-loader-spinner";
import * as XLSX from "xlsx";
import { getEmployeeList } from "../../api/employee";
import { attendanceRecord } from "../../api/attendance";
import { getHolidays } from "../../api/holidays/index";
import { describeRule, periodsFromRule } from "../../utils/payroll/cutoffRules";
import { getPayrollCutoffRules } from "../../api/payroll/payrollCutoffs";
import { getPayrollGroups } from "../../api/payroll/payrollGroups";
import { groupFor, isTripBasis } from "../../utils/payroll/payrollGroups";
import PayrollDetailModal from "../../components/payroll/PayrollDetailModal";
import {
  getOTApprovals,
  reverseOT,
} from "../../api/payroll/overtimeApproval";
import { getApprovedOvertimeRequests, getFiledOvertime } from "../../api/overtimeRequests";
import FiledOvertimeBadge from "../../components/overtime/FiledOvertimeBadge";
import { calculateAttendanceHours } from "../../utils/payroll/calculateAttendanceHours";
import { getExpectedHoursForDate } from "../../utils/payroll/attendance/attendanceTimeUtils";
import { exportPayrollExcel } from "../../utils/payroll/PayrollExcelExport";
import {
  formatSSSRange,
  getSSSBracket,
  getSSSEmployeeDeduction,
} from "../../utils/payroll/sssContributionTable";
import PayslipModal from "../../components/payroll/PayslipModal";
import usePagination from "../../hooks/usePagination";
import { alertDialog, confirmDialog, promptDialog } from "../../components/ui/dialog/dialogService";
import { Link } from "react-router-dom";
import PayRunPrecheck from "../../components/payroll/PayRunPrecheck";
import GovContributionsStep from "../../components/payroll/GovContributionsStep";
import DeductionsStep from "../../components/payroll/DeductionsStep";
import { downloadBlockedReason } from "../../utils/downloadLimit";
import {
  formatMissingDates,
  getCutoffCompleteness,
} from "../../utils/payroll/cutoffCompleteness";
import Pagination from "../../components/ui/pagination/Pagination";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import {
  savePayrollDeduction,
  savePayrollDeductionsBulk,
  getPayrollDeductions,
  saveOtherEarning,
  getCashAdvanceForCutoff,
  getLoansForCutoff,
  getTripChargesForCutoff,
} from "../../api/payroll/payroll_deductions";
import PayrollStatusBar from "../../components/payroll/PayrollStatusBar";
import { getSssBasis, getPhilhealthSettings } from "../../api/govContributions";
import { computePhilhealth, PHILHEALTH_DEFAULT } from "../../utils/payroll/philhealth";
import { getMinimumWages, wageOn } from "../../api/minimumWages";
import { payrollStatusLabel } from "../../utils/payroll/payrollStatus";
import {
  getPayrollRun,
  getPayRunSnapshot,
  payRunPrecheck,
  getJobSegments,
  getPayslipReleases,
  getTripCheck,
  markPayrollGenerated,
  releasePayslip,
} from "../../api/payroll/payrollRuns";
import { getScheduleTemplates } from "../../api/scheduleTemplates";
import { getIncentivesForPayroll } from "../../api/payroll/incentiveRuns";
import { getReimbursementsForPayroll } from "../../api/tripExpenses";
import { getApprovedScheduleChanges } from "../../api/scheduleChanges";
import { withScheduleOverrides } from "../../utils/payroll/attendance/scheduleOverrides";
import { fromISODate, toISODate } from "../../utils/isoDate";
import { unpaidTripsWarning } from "../../utils/payroll/tripCheck";
import { noTripWorkDays, tripPremiumFor } from "../../utils/payroll/tripPremium";
import { TABLE_HEAD_STICKY } from "../../components/ui/table/tableStyles";
import FilingStatusPanel from "../../components/payroll/FilingStatusPanel";

/*
 * Government contribution lookup used by Admin payroll.
 *
 * Because Admin payroll is semi-monthly:
 *
 * SSS EE  -> employee deduction selected from the gross-pay contribution range
 * PHIC EE -> 2.5% of Basic per cutoff (allowance excluded)
 * Pag-IBIG EE default ₱200/month -> ₱100 per cutoff
 *
 * SSS is calculated from `grossPay` inside the main payroll loop; PHIC is
 * calculated from `semiMonthlyBasic`; Pag-IBIG uses the flat lookup below.
 */
const getPagibigEmployeeShare = (monthlyBasic) => {
  const basic = Number(monthlyBasic || 0);

  if (basic <= 0) return 0;

  // Default monthly Pag-IBIG EE contribution = ₱200.
  // Admin payroll is semi-monthly, so deduct ₱100 per cutoff.
  const monthlyPagibigEE = 200;

  return monthlyPagibigEE / 2;
};

// This cutoff's cash advance deduction: HR's typed value if any, else
// what was already posted for this cutoff, else each advance's per-pay
// amount -- the default never exceeds the pay available after other
// deductions, and nothing ever exceeds what's owed.
const getCashAdvance = (info, adj, availablePay) => {
  const owed = info ? Number(info.balance_before || 0) : null;
  let amount;
  if (adj.cashAdvance !== undefined) {
    amount = Number(adj.cashAdvance || 0);
  } else if (info) {
    const base = info.posted != null ? info.posted : info.suggested;
    amount = Math.min(Number(base || 0), Math.max(availablePay, 0));
  } else {
    amount = 0;
  }
  if (owed !== null) amount = Math.min(amount, owed);
  amount = Math.max(Math.round(amount * 100) / 100, 0);
  return {
    cashAdvance: amount,
    cashAdvanceBalanceBefore: owed,
    cashAdvanceBalanceAfter:
      owed !== null ? Math.max(Math.round((owed - amount) * 100) / 100, 0) : null,
  };
};

// This cutoff's trip charge deduction (shortages, accidents): same rules as
// a cash advance, out of whatever pay the cash advance left.
const getTripCharge = (info, adj, availablePay) => {
  const result = getCashAdvance(
    info,
    adj.tripCharge !== undefined ? { cashAdvance: adj.tripCharge } : {},
    availablePay,
  );
  return {
    tripCharge: result.cashAdvance,
    tripChargeBalanceBefore: result.cashAdvanceBalanceBefore,
    tripChargeBalanceAfter: result.cashAdvanceBalanceAfter,
  };
};

// SSS / Pag-IBIG loan (Finance -> Loan Amortization): a value typed this
// session wins, else what was posted for this cutoff, else the
// amortization due -- capped at what's left on the loan. No loan on file:
// the amount saved before (typed by hand), untracked.
const getLoan = (info, typed, saved, availablePay) => {
  if (!info) {
    const amount = Number((typed !== undefined ? typed : saved) || 0);
    return { amount, before: null, after: null };
  }
  const result = getCashAdvance(info, typed !== undefined ? { cashAdvance: typed } : {}, availablePay);
  return {
    amount: result.cashAdvance,
    before: result.cashAdvanceBalanceBefore,
    after: result.cashAdvanceBalanceAfter,
  };
};

// Placeholder while a department has no cutoff rule (nothing matches it).
const HOLIDAY_TYPE_LABELS = {
  regular: "Regular",
  special_non_working: "Special Non-Working",
  special_working: "Special Working",
};

const NO_PERIOD = {
  label: "",
  cutoffStart: "",
  cutoffEnd: "",
  payoutDate: "",
  payrollType: "",
};

const PayrollList = () => {
  const noScheduleLabel = useNoScheduleLabel();
  const [employees, setEmployees] = useState([]);
  const [attendance, setAttendance] = useState([]);
  const [loading, setLoading] = useState(true);
  // Opened from Locked Payrolls: ?payroll=<group>&cutoff=<start>_<end>.
  // ?preview=1 -> read-only "possible salary" preview (superadmin opens it
  // from Payroll Overview): shows the live computed figures without letting
  // anything be generated, saved, released or status-changed.
  const [openTarget] = useState(() => {
    const params = new URLSearchParams(window.location.search);
    return {
      payroll: params.get("payroll"),
      cutoff: params.get("cutoff"),
      preview: params.get("preview") === "1",
    };
  });
  const previewOnly = openTarget.preview;
  const [department, setDepartment] = useState(openTarget.payroll || "Motorpool");
  const [searchEmployee, setSearchEmployee] = useState("");
  const [selectedPeriod, setSelectedPeriod] = useState(0);
  const [selectedPayroll, setSelectedPayroll] = useState(null);
  const [selectedPayslips, setSelectedPayslips] = useState([]);
  const [otApprovals, setOTApprovals] = useState([]);
  // Head-approved OvertimeRequest entries (immediate head approval on the
  // OT Approvals page) -- summed per employee against whichever cutoff
  // period they fall in, to pre-fill the OT hours offered for HR's own
  // approval below instead of starting from raw attendance-detected hours.
  const [headApprovedOTRequests, setHeadApprovedOTRequests] = useState([]);
  const [holidays, setHolidays] = useState([]);
  // SSS basis per payroll type (HRIS -> Government Contributions).
  const [sssBasis, setSssBasis] = useState({ Monthly: "basic", Daily: "basic", Weekly: "basic" });
  const [philhealthSettings, setPhilhealthSettings] = useState(PHILHEALTH_DEFAULT);
  // Administrator -> Minimum Wage (per-trip PhilHealth uses the one in
  // effect on the cutoff's end; none = the PhilHealth setting's fallback).
  const [minimumWages, setMinimumWages] = useState([]);
  useEffect(() => {
    getSssBasis().then(setSssBasis).catch(() => {});
    getPhilhealthSettings().then(setPhilhealthSettings).catch(() => {});
    getMinimumWages().then(setMinimumWages).catch(() => {});
  }, []);

  // Manual per-employee, per-cutoff entries that aren't computed from
  // attendance (Others, government deductions, personal deductions, etc.)
  // Keyed by `${employeeId}_${cutoffStart}_${cutoffEnd}`.
  // NOTE: this lives only in local state for now — nothing is persisted to
  // the backend. If you want these saved, they'll need employee/payroll
  // fields + an API endpoint on your end.
  const [adjustments, setAdjustments] = useState({});
  // Read by updateAdjustment (declared before the payroll status loads).
  const payrollEditableRef = useRef(true);

  // Cash advance owed per employee for the active cutoff (from their
  // approved cash advances), keyed by employee id -- pre-fills the Cash
  // Advance column. Posted to the cash advance balance on save.
  const [cashAdvanceInfo, setCashAdvanceInfo] = useState({});
  const [tripChargeInfo, setTripChargeInfo] = useState({});
  const [loanInfo, setLoanInfo] = useState({});

  const getAdjustmentKey = (employeeId, period) =>
    `${employeeId}_${period.cutoffStart}_${period.cutoffEnd}`;

  const updateAdjustment = (employeeId, period, field, value) => {
    // Approved / locked / paid payroll is read-only.
    if (!payrollEditableRef.current) return;
    const key = getAdjustmentKey(employeeId, period);

    setAdjustments((prev) => ({
      ...prev,
      [key]: {
        ...prev[key],
        [field]: field === "othersNote" ? value : value === "" ? 0 : Number(value),
      },
    }));
  };

  // Others (earning): saved when the box loses focus.
  const persistOthers = async (row) => {
    if (!payrollEditableRef.current) return;
    const key = getAdjustmentKey(row.employee.adjId ?? row.employee.id, activePeriod);
    const adj = adjustments[key] || {};
    try {
      await saveOtherEarning({
        employee_id: row.employee.id,
        cutoff_period: `${activePeriod.cutoffStart}_${activePeriod.cutoffEnd}`,
        department,
        segment: row.employee._segment?.key || "",
        amount: Number(adj.others || 0),
        note: adj.othersNote || "",
      });
    } catch (error) {
      alertDialog(error?.response?.data?.detail || "Couldn't save Others.");
    }
  };

  useEffect(() => {
    setSelectedPeriod(0);
  }, [department]);

  useEffect(() => {
    const loadData = async () => {
      try {
        const currentYear = new Date().getFullYear();

        // Attendance loads per cutoff (below), not every record ever.
        const [employeeData, holidayData] = await Promise.all([
          getEmployeeList(1, { forPayroll: true }),
          getHolidays(currentYear),
        ]);

        setEmployees(employeeData);
        setHolidays(holidayData);
      } catch (error) {
        console.error(error);
      } finally {
        setLoading(false);
      }
    };

    loadData();
  }, []);

  const loadOTApprovals = async () => {
    try {
      const data = await getOTApprovals();

      setOTApprovals(data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadOTApprovals();
  }, []);

  const loadHeadApprovedOT = async () => {
    try {
      const data = await getApprovedOvertimeRequests();

      setHeadApprovedOTRequests(data);
    } catch (err) {
      console.error(err);
    }
  };

  useEffect(() => {
    loadHeadApprovedOT();
  }, []);

  // Payroll groups (Payroll Groups page): one payroll per group. Past
  // department payrolls (from before groups) open from Locked Payrolls.
  const [payrollGroups, setPayrollGroups] = useState(null);
  useEffect(() => {
    getPayrollGroups()
      .then((data) => {
        const groups = data.groups || [];
        setPayrollGroups(groups);
        if (groups.length) {
          setDepartment((current) => (current === "Motorpool" ? groups[0].name : current));
        }
      })
      .catch(() => setPayrollGroups([]));
  }, []);
  const selectedGroup = useMemo(
    () => (payrollGroups || []).find((g) => g.name === department) || null,
    [payrollGroups, department],
  );
  // Who's in this payroll: the group's departments (and payroll type), or
  // the one department.
  const inThisPayroll = useCallback(
    (dept, payrollType) =>
      selectedGroup
        ? groupFor(payrollGroups, dept, payrollType)?.name === selectedGroup.name
        : dept === department,
    [selectedGroup, payrollGroups, department],
  );
  // Per trip or not: the group's pay basis, else (department payrolls from
  // before groups) the department name.
  const tripPaid = useCallback(
    (dept) =>
      selectedGroup
        ? isTripBasis(selectedGroup.pay_basis)
        : Boolean(dept?.toLowerCase().includes("driver") || dept?.toLowerCase().includes("helper")),
    [selectedGroup],
  );
  const driverPaid = useCallback(
    (dept) =>
      selectedGroup
        ? selectedGroup.pay_basis === "per_trip_driver"
        : Boolean(dept?.toLowerCase().includes("driver")),
    [selectedGroup],
  );

  // Cutoffs come from the Payroll Cutoffs page (one rule per department)
  // instead of being hard-coded; a department without one shows a notice.
  const [cutoffRules, setCutoffRules] = useState(null);
  useEffect(() => {
    getPayrollCutoffRules()
      .then((data) => setCutoffRules(data.rules || []))
      .catch(() => setCutoffRules([]));
  }, []);
  const cutoffRule = useMemo(
    () => (cutoffRules || []).find((rule) => rule.department === department) || null,
    [cutoffRules, department],
  );

  const periods = useMemo(() => periodsFromRule(cutoffRule, 24), [cutoffRule]);
  // The pay run's own cutoff (?cutoff=start_end): the rule's period that
  // starts there (for its label and payday), however far back it is.
  const runPeriod = useMemo(() => {
    if (!openTarget.cutoff) return null;
    const [start, end] = openTarget.cutoff.split("_");
    if (!start || !end) return null;
    const fromRule = cutoffRule
      ? periodsFromRule(cutoffRule, 1, new Date(`${start}T00:00:00`))[0]
      : null;
    if (fromRule && fromRule.cutoffStart === start && fromRule.cutoffEnd === end) return fromRule;
    return { ...NO_PERIOD, label: `${start} to ${end}`, cutoffStart: start, cutoffEnd: end };
  }, [openTarget.cutoff, cutoffRule]);
  // Payroll status for this department + cutoff (Draft -> ... -> Paid).
  const [payrollRun, setPayrollRun] = useState(null);
  // The pay date saved on the pay run (New Pay Run) wins over the rule's.
  const activePeriod = useMemo(() => {
    const base = runPeriod || periods[selectedPeriod] || periods[0] || NO_PERIOD;
    return payrollRun?.pay_date ? { ...base, payoutDate: payrollRun.pay_date } : base;
  }, [runPeriod, periods, selectedPeriod, payrollRun?.pay_date]);

  // Attendance for this cutoff only (fast, and no 5000-record cap cutting
  // off an older cutoff). A generated run shows its snapshot meanwhile.
  const [attendanceLoading, setAttendanceLoading] = useState(true);
  useEffect(() => {
    if (!activePeriod?.cutoffStart || !activePeriod?.cutoffEnd) return undefined;
    let cancelled = false;
    setAttendanceLoading(true);
    attendanceRecord({
      includePhotos: false,
      scope: "all",
      dateFrom: activePeriod.cutoffStart,
      dateTo: activePeriod.cutoffEnd,
    })
      .then((data) => !cancelled && setAttendance(data))
      .catch((error) => console.error(error))
      .finally(() => !cancelled && setAttendanceLoading(false));
    return () => {
      cancelled = true;
    };
  }, [activePeriod?.cutoffStart, activePeriod?.cutoffEnd]);

  // "Filed OT" column: overtime requests filed in this cutoff.
  const [filedOvertime, setFiledOvertime] = useState([]);
  useEffect(() => {
    if (!activePeriod?.cutoffStart || !activePeriod?.cutoffEnd) return;
    getFiledOvertime(activePeriod.cutoffStart, activePeriod.cutoffEnd)
      .then(setFiledOvertime)
      .catch(() => setFiledOvertime([]));
  }, [activePeriod?.cutoffStart, activePeriod?.cutoffEnd]);
  const filedOvertimeByEmployee = useMemo(() => {
    const map = {};
    filedOvertime.forEach((r) => {
      (map[r.employee_id] = map[r.employee_id] || []).push(r);
    });
    return map;
  }, [filedOvertime]);
  // Every trip drivers / helpers did in this cutoff, any status -- the
  // ones payroll doesn't pay yet are listed on their row and in details.
  const [tripCheck, setTripCheck] = useState([]);
  useEffect(() => {
    if (!activePeriod?.cutoffStart || !activePeriod?.cutoffEnd) return;
    getTripCheck(activePeriod.cutoffStart, activePeriod.cutoffEnd)
      .then(setTripCheck)
      .catch(() => setTripCheck([]));
  }, [activePeriod?.cutoffStart, activePeriod?.cutoffEnd]);

  // Approved / released Incentive Runs paid "with payroll" on this cutoff,
  // by employee id. Shown after Net Pay as a separate amount -- never in
  // gross, so contributions and saved payroll figures stay payroll-only.
  const [incentivesByEmployee, setIncentivesByEmployee] = useState({});
  useEffect(() => {
    if (!activePeriod?.cutoffStart || !activePeriod?.cutoffEnd) return;
    getIncentivesForPayroll(activePeriod.cutoffStart, activePeriod.cutoffEnd)
      .then(setIncentivesByEmployee)
      .catch(() => setIncentivesByEmployee({}));
  }, [activePeriod?.cutoffStart, activePeriod?.cutoffEnd]);

  // Approved schedule changes in this cutoff: a different time in / out on
  // a date, which that day's late / undertime / pay follow.
  // { "<employee id>": { "YYYY-MM-DD": { time_in, time_out } } }
  const [scheduleChanges, setScheduleChanges] = useState({});
  useEffect(() => {
    if (!activePeriod?.cutoffStart || !activePeriod?.cutoffEnd) return;
    getApprovedScheduleChanges(activePeriod.cutoffStart, activePeriod.cutoffEnd)
      .then(setScheduleChanges)
      .catch(() => setScheduleChanges({}));
  }, [activePeriod?.cutoffStart, activePeriod?.cutoffEnd]);

  // Trip Expenses reimbursements (expense reports, budget overspend) paid
  // with this cutoff -- like incentives, a separate amount after Net Pay.
  const [reimbursementsByEmployee, setReimbursementsByEmployee] = useState({});
  useEffect(() => {
    if (!activePeriod?.cutoffStart || !activePeriod?.cutoffEnd) return;
    getReimbursementsForPayroll(activePeriod.cutoffStart, activePeriod.cutoffEnd)
      .then(setReimbursementsByEmployee)
      .catch(() => setReimbursementsByEmployee({}));
  }, [activePeriod?.cutoffStart, activePeriod?.cutoffEnd]);

  // Work History: an employee whose department / pay changed inside this
  // cutoff gets one row per part (each in its own department's payroll).
  // Trip-paid departments (drivers / helpers) keep back-to-back parts as
  // one row -- trip pay doesn't depend on position, rate or schedule, so
  // a change of those mid-cutoff shouldn't split the driver in two.
  const [jobSegments, setJobSegments] = useState({});
  const [scheduleList, setScheduleList] = useState([]);
  useEffect(() => {
    if (!activePeriod?.cutoffStart || !activePeriod?.cutoffEnd) return;
    getJobSegments(activePeriod.cutoffStart, activePeriod.cutoffEnd)
      .then(setJobSegments)
      .catch(() => setJobSegments({}));
  }, [activePeriod?.cutoffStart, activePeriod?.cutoffEnd]);
  useEffect(() => {
    getScheduleTemplates()
      .then((data) => setScheduleList(Array.isArray(data) ? data : data?.items || []))
      .catch(() => setScheduleList([]));
  }, []);

  // This payroll's people for the cutoff: everyone in it the whole time,
  // plus the part of the cutoff of anyone moved in or out.
  // adjId keys a part's inputs / saved row (employee id @ part's first day).
  const departmentEntries = useMemo(() => {
    const entries = [];
    employees.forEach((emp) => {
      const spans = jobSegments[String(emp.id)];
      if (!spans || spans.length === 0) {
        if (inThisPayroll(emp.department, emp.payroll_type)) {
          entries.push({
            ...emp,
            schedule_template: withScheduleOverrides(
              emp.schedule_template,
              scheduleChanges[String(emp.id)],
            ),
          });
        }
        return;
      }
      let own = spans.filter((span) => inThisPayroll(span.department, span.payroll_type));
      if (tripPaid(department)) {
        own = own.reduce((acc, span) => {
          const prev = acc[acc.length - 1];
          const dayAfterPrev = prev && toISODate(new Date(fromISODate(prev.to).getTime() + 86400000));
          if (prev && span.from === dayAfterPrev) {
            acc[acc.length - 1] = { ...span, from: prev.from };
          } else {
            acc.push(span);
          }
          return acc;
        }, []);
      }
      const split =
        own.length > 1 || spans.some((span) => !inThisPayroll(span.department, span.payroll_type));
      own
        .forEach((span) => {
          const segmentKey = split && span.from !== activePeriod.cutoffStart ? span.from : "";
          const schedule =
            span.schedule_template_id === emp.schedule_template?.id
              ? emp.schedule_template
              : scheduleList.find((t) => t.id === span.schedule_template_id) ||
                emp.schedule_template;
          entries.push({
            ...emp,
            department: span.department,
            position: span.position,
            employment_type: span.employment_type,
            payroll_type: span.payroll_type,
            daily_rate: span.daily_rate,
            monthly_basic: span.monthly_basic,
            monthly_allow: span.monthly_allow,
            schedule_template: withScheduleOverrides(schedule, scheduleChanges[String(emp.id)]),
            adjId: split ? `${emp.id}@${segmentKey}` : emp.id,
            _segment: split
              ? {
                  from: span.from,
                  to: span.to,
                  is_last: span.is_last,
                  key: segmentKey,
                  others: spans
                    .filter(
                      (other) =>
                        !inThisPayroll(other.department, other.payroll_type) || own.length > 1,
                    )
                    .filter((other) => other.from !== span.from)
                    .map((other) => `${other.department} ${other.from.slice(5)}–${other.to.slice(5)}`),
                }
              : null,
          });
        });
    });
    return entries;
  }, [
    employees,
    jobSegments,
    scheduleList,
    scheduleChanges,
    department,
    inThisPayroll,
    tripPaid,
    activePeriod?.cutoffStart,
  ]);

  const cutoffKey = activePeriod.cutoffStart
    ? `${activePeriod.cutoffStart}_${activePeriod.cutoffEnd}`
    : "";


  // Pay run snapshot (saved at Generate): what the page shows once
  // generated, so figures don't move. "Edit & regenerate" switches back to
  // live figures until it's generated again (Draft / Generated only).
  const [snapshot, setSnapshot] = useState(null);
  const [editingLive, setEditingLive] = useState(false);
  useEffect(() => {
    setEditingLive(false);
    if (!payrollRun?.has_snapshot || !department || !cutoffKey) {
      setSnapshot(null);
      return;
    }
    getPayRunSnapshot(department, cutoffKey)
      .then(setSnapshot)
      .catch(() => setSnapshot(null));
  }, [payrollRun?.has_snapshot, payrollRun?.snapshot_at, department, cutoffKey]);

  const loadPayrollRun = useCallback(async () => {
    if (!department || !cutoffKey) {
      setPayrollRun(null);
      return;
    }
    try {
      const run = await getPayrollRun(department, cutoffKey);
      setPayrollRun(run);
    } catch (err) {
      console.error("Failed to load payroll status", err);
      setPayrollRun(null);
    }
  }, [department, cutoffKey]);

  useEffect(() => {
    loadPayrollRun();
  }, [loadPayrollRun]);

  // Released payslips of this payroll, keyed "employee id|segment" --
  // Release Payslip shows once it's Locked / Paid.
  const releasable = ["LOCKED", "PAID"].includes(payrollRun?.status);
  const canRelease = !previewOnly && releasable && Boolean(payrollRun?.my_steps?.release);
  const [releases, setReleases] = useState({});
  const [releasingKey, setReleasingKey] = useState(null);
  useEffect(() => {
    if (!releasable || !department || !cutoffKey) {
      setReleases({});
      return;
    }
    getPayslipReleases(department, cutoffKey)
      .then((data) => setReleases(data || {}))
      .catch(() => setReleases({}));
  }, [releasable, department, cutoffKey]);
  const releaseKeyOf = (row) => `${row.employee.id}|${row.employee._segment?.key || ""}`;

  // Saves the payslip exactly as it opens here (row + period), so the
  // employee sees what was locked even if data changes later.
  const releaseOne = async (row) => {
    const result = await releasePayslip({
      department,
      cutoff_period: cutoffKey,
      employee_id: row.employee.id,
      segment: row.employee._segment?.key || "",
      payout_date: activePeriod.payoutDate || null,
      gross_pay: Number(row.grossPay || 0),
      net_pay: Number(row.netPay || 0),
      // Attendance records / warnings aren't on the payslip -- left out.
      snapshot: JSON.parse(
        JSON.stringify({
          row: { ...row, records: undefined, warnings: undefined },
          period: activePeriod,
        }),
      ),
    });
    setReleases((prev) => ({
      ...prev,
      [result.key]: { released_at: result.released_at, released_by: result.released_by },
    }));
  };

  const handleReleasePayslip = async (row) => {
    const key = releaseKeyOf(row);
    const name = `${row.employee.first_name} ${row.employee.last_name}`;
    const again = Boolean(releases[key]);
    const ok = await confirmDialog(
      again
        ? `Release ${name}'s payslip again? It replaces the one they already have.`
        : `Release ${name}'s payslip? They'll see it in My Payslips.`,
    );
    if (!ok) return;
    try {
      setReleasingKey(key);
      await releaseOne(row);
    } catch (err) {
      alertDialog(err?.response?.data?.detail || "Could not release the payslip.");
    } finally {
      setReleasingKey(null);
    }
  };

  // Checked rows for "Release selected" (all pages, keyed like releases).
  const [releaseSelection, setReleaseSelection] = useState(() => new Set());
  const [bulkRelease, setBulkRelease] = useState(null); // { done, total }
  useEffect(() => {
    setReleaseSelection(new Set());
  }, [department, cutoffKey]);
  const toggleReleaseRow = (row) =>
    setReleaseSelection((prev) => {
      const next = new Set(prev);
      const key = releaseKeyOf(row);
      if (next.has(key)) next.delete(key);
      else next.add(key);
      return next;
    });

  // Releases each row in turn (re-releases any already released);
  // failures are listed at the end, the rest still go out.
  const releaseMany = async (rows, what) => {
    if (!rows.length) return;
    const ok = await confirmDialog(
      `Release ${rows.length} payslip${rows.length === 1 ? "" : "s"} (${what})? Each employee sees theirs in My Payslips.`,
    );
    if (!ok) return;
    const failed = [];
    setBulkRelease({ done: 0, total: rows.length });
    for (const [index, row] of rows.entries()) {
      try {
        await releaseOne(row);
      } catch (err) {
        failed.push(
          `${row.employee.first_name} ${row.employee.last_name}: ${
            err?.response?.data?.detail || "error"
          }`,
        );
      }
      setBulkRelease({ done: index + 1, total: rows.length });
    }
    setBulkRelease(null);
    setReleaseSelection(new Set());
    alertDialog(
      failed.length
        ? `Released ${rows.length - failed.length} of ${rows.length}. Not released:\n${failed.join("\n")}`
        : `Released ${rows.length} payslip${rows.length === 1 ? "" : "s"}.`,
    );
  };

  // Figures can be saved only by someone with Org Chart -> Payroll ->
  // Prepare & Submit, and only until the payroll is approved.
  const canPrepare = !previewOnly && Boolean(payrollRun?.my_steps?.prepare);
  // The run can still be generated (Draft / Generated) ...
  const runEditable = !previewOnly && Boolean(payrollRun?.can_generate);
  // ... and the page shows the saved snapshot unless editing live figures.
  const showSnapshot = Boolean(snapshot?.rows) && !(editingLive && runEditable);
  const payrollEditable = runEditable && !showSnapshot;
  payrollEditableRef.current = payrollEditable;

  // Re-hydrates the manual SSS/PhilHealth/Pag-IBIG override inputs from
  // whatever was last saved to `payroll_deductions` for this cutoff +
  // department. Without this, `adjustments` starts empty on every page
  // load/refresh and the inputs silently fall back to their computed
  // defaults even though a row was already saved.
  useEffect(() => {
    if (!activePeriod?.cutoffStart || !activePeriod?.cutoffEnd) return;

    const loadSavedDeductions = async () => {
      try {
        const cutoff_period = `${activePeriod.cutoffStart}_${activePeriod.cutoffEnd}`;
        const saved = await getPayrollDeductions({ cutoff_period, department });
        const records = Array.isArray(saved) ? saved : saved?.items || [];

        if (records.length === 0) return;

        setAdjustments((prev) => {
          const next = { ...prev };

          records.forEach((record) => {
            const key = getAdjustmentKey(
              record.segment ? `${record.employee_id}@${record.segment}` : record.employee_id,
              activePeriod,
            );

            next[key] = {
              // Seed from the DB first...
              // Unticked contributions are zeroed in the row calculation
              // anyway (HRIS -> Government Contributions).
              sssDeduction: record.sss_deduction,
              philhealthDeduction: record.philhealth_deduction,
              pagibigDeduction: record.pagibig_deduction,
              // Saved only once edited (e.g. at the Contributions step).
              ...(record.withholding_tax != null
                ? { withholdingTax: record.withholding_tax }
                : {}),
              // Set at the Deductions step.
              // Loans: kept apart -- a loan on file (Loan Amortization)
              // decides the amount; this is only the hand-typed fallback.
              ...(record.sss_loan != null ? { savedSssLoan: record.sss_loan } : {}),
              ...(record.pagibig_loan != null ? { savedPagibigLoan: record.pagibig_loan } : {}),
              ...(record.other_deduction != null
                ? { personalDeduction: record.other_deduction }
                : {}),
              // Others (earning) and what it's for.
              ...(record.other_earning != null ? { others: Number(record.other_earning) } : {}),
              ...(record.other_earning_note ? { othersNote: record.other_earning_note } : {}),
              // ...but let any value already edited locally this session
              // (e.g. the user just typed something) win.
              ...prev[key],
            };
          });

          return next;
        });
      } catch (err) {
        console.error("Failed to load saved payroll_deductions", err);
      }
    };

    loadSavedDeductions();
  }, [activePeriod, department, employees]);

  // Paid per trip: left out of the pre-check's time out / face checks.
  const tripBasedIds = useMemo(
    () => departmentEntries.filter((emp) => tripPaid(emp.department)).map((emp) => emp.id),
    [departmentEntries, tripPaid],
  );

  const departmentEmployeeIds = useMemo(
    () => [...new Set(departmentEntries.map((emp) => emp.id))],
    [departmentEntries],
  );

  const loadCashAdvanceInfo = useCallback(async () => {
    if (!activePeriod?.cutoffStart || !activePeriod?.cutoffEnd) return;
    try {
      const data = await getCashAdvanceForCutoff(
        `${activePeriod.cutoffStart}_${activePeriod.cutoffEnd}`,
        departmentEmployeeIds,
      );
      setCashAdvanceInfo(data);
    } catch (err) {
      console.error("Failed to load cash advance balances", err);
      setCashAdvanceInfo({});
    }
    try {
      setTripChargeInfo(
        await getTripChargesForCutoff(
          `${activePeriod.cutoffStart}_${activePeriod.cutoffEnd}`,
          departmentEmployeeIds,
        ),
      );
    } catch (err) {
      console.error("Failed to load trip charges", err);
      setTripChargeInfo({});
    }
    try {
      setLoanInfo(
        await getLoansForCutoff(
          `${activePeriod.cutoffStart}_${activePeriod.cutoffEnd}`,
          departmentEmployeeIds,
        ),
      );
    } catch (err) {
      console.error("Failed to load loans", err);
      setLoanInfo({});
    }
  }, [activePeriod, departmentEmployeeIds]);

  useEffect(() => {
    loadCashAdvanceInfo();
  }, [loadCashAdvanceInfo]);

  // Deductions set at the Deductions step (cash advance, trip charges,
  // loans, other) live in the snapshot. "Edit & regenerate" (also after a
  // Return for corrections) starts from them instead of the suggested
  // amounts, so Generate re-posts what was typed and the new snapshot keeps
  // it. A value typed here this session still wins.
  const snapshotDeductions = useMemo(() => {
    const out = {};
    (snapshot?.rows || []).forEach((row) => {
      if (!row.deductionsEdited || !row.employee) return;
      out[getAdjustmentKey(row.employee.adjId ?? row.employee.id, activePeriod)] = {
        cashAdvance: Number(row.cashAdvance || 0),
        tripCharge: Number(row.tripCharge || 0),
        sssLoan: Number(row.sssLoan || 0),
        pagibigLoan: Number(row.pagibigLoan || 0),
        personalDeduction: Number(row.personalDeduction || 0),
      };
    });
    return out;
  }, [snapshot, activePeriod]);

  // Everyone in this pay run, calculated live from attendance / trips.
  // Generate saves these as the snapshot.
  const liveRows = useMemo(() => {
    return departmentEntries
      .map((employee) => {
        const records = attendance
          .filter(
            (record) =>
              record.employee_id === employee.id &&
              record.attendance_date >= (employee._segment?.from || activePeriod.cutoffStart) &&
              record.attendance_date <= (employee._segment?.to || activePeriod.cutoffEnd),
          )
          .sort(
            (a, b) => new Date(a.attendance_date) - new Date(b.attendance_date),
          );

        //new added
        const isTripBasedEmployee = tripPaid(employee.department);

        // Incentives (separate from pay) -- on the last part of a split row.
        const incentive =
          employee._segment && !employee._segment.is_last
            ? null
            : incentivesByEmployee[String(employee.id)];
        const incentivesPay = Number(incentive?.total || 0);
        const incentiveLines = incentive?.lines || [];
        const reimbursement =
          employee._segment && !employee._segment.is_last
            ? null
            : reimbursementsByEmployee[String(employee.id)];
        const reimbursementsPay = Number(reimbursement?.total || 0);
        const reimbursementLines = reimbursement?.lines || [];

        let tripPay = 0;
        // Rest-day / holiday premium (part of tripPay).
        let tripPremiumPay = 0;
        let totalTrips = 0;
        let tripBreakdown = [];

        const tripsByDate = {};
        const processedTrips = new Set();
        // Route rides paid above: their tickets are "rr-<ride>-<n>", trip
        // check lists them by route_ride_id.
        const paidRouteRides = new Set();

        let renderedHours = 0;
        let regularHours = 0;
        let otHours = 0;
        let daysWorked = 0;
        // Worked on a day with no schedule (e.g. Sunday) -- paid 130%
        // below, kept out of regularHours so it isn't paid twice.
        let restDayHours = 0;
        let restDaysWorked = 0;

        let undertimeHours = 0;
        let tardinessHours = 0;

        let undertimeDeduction = 0;
        let tardinessDeduction = 0;

        // Payslip transparency figures: what the cutoff was worth with
        // perfect attendance (every record's own scheduled hours, present
        // or absent), and how much of that was lost to half-day absences.
        let totalScheduledHours = 0;
        let firstHalfAbsentHours = 0;
        let secondHalfAbsentHours = 0;
        let absentHours = 0;

        let attendanceCount = records.length;
        let missingTimeouts = 0;
        let warnings = [];

        records.forEach((record) => {
          const isLeave = record.status === "On Leave";

          const isAbsent = record.status === "Absent";

          const scheduledHoursForDay = getExpectedHoursForDate(
            employee.schedule_template,
            record.attendance_date,
          );

          totalScheduledHours += scheduledHoursForDay;

          // Unpaid absence: whole-day Absent/On Leave records have no
          // check-in/out to derive hours from, so use that day's own
          // schedule instead of a flat 8-hour guess.
          if (isAbsent || isLeave) {
            absentHours += scheduledHoursForDay;
          }

          if (
            !isLeave &&
            !isAbsent &&
            record.check_in_time_raw &&
            !record.check_out_time_raw
          ) {
            missingTimeouts++;
          }
          if (!record.check_in_time_raw || !record.check_out_time_raw) {
            return;
          }

          daysWorked++;

          const checkIn = new Date(record.check_in_time_raw);

          const checkOut = new Date(record.check_out_time_raw);

          const result = calculateAttendanceHours({
            checkIn,
            checkOut,
            schedule: employee.schedule_template,
            attendanceDate: record.attendance_date,
            payrollType: employee.payroll_type,
          });

          if (
            Number.isNaN(result.renderedHours) ||
            Number.isNaN(result.regularHours) ||
            Number.isNaN(result.undertimeHours) ||
            Number.isNaN(result.overtimeHours)
          ) {
            console.error("BAD RECORD FOUND", {
              employee: employee.first_name + " " + employee.last_name,

              attendanceDate: record.attendance_date,

              checkInRaw: record.check_in_time_raw,

              checkOutRaw: record.check_out_time_raw,

              result,
            });
          }

          renderedHours += result.renderedHours;

          if (result.isRestDay) {
            restDayHours += result.restDayHours || 0;
            restDaysWorked++;
          } else {
            regularHours += result.regularHours;
          }

          otHours += result.overtimeHours;

          undertimeHours += result.undertimeHours;
          tardinessHours += result.tardinessHours || 0;

          const halfDayHours = (result.expectedHours || 0) / 2;

          if (result.firstHalfAbsent) {
            firstHalfAbsentHours += halfDayHours;
          }

          if (result.secondHalfAbsent) {
            secondHalfAbsentHours += halfDayHours;
          }
        });

        //added
        if (isTripBasedEmployee) {
          records.forEach((record) => {
            const trips = record.trip_tickets || [];

            if (!trips.length) return;

            if (!tripsByDate[record.attendance_date]) {
              tripsByDate[record.attendance_date] = [];
            }

            tripsByDate[record.attendance_date].push(...trips);
          });

          // Manual route rides are admin-entered and trip-based: paid even
          // on a day with no attendance record. (A day with a record already
          // has these tickets -- processedTrips drops the repeat.)
          tripCheck
            .filter(
              (ride) =>
                ride.employee_id === employee.id &&
                ride.status === "MANUAL" &&
                ride.date >= (employee._segment?.from || activePeriod.cutoffStart) &&
                ride.date <= (employee._segment?.to || activePeriod.cutoffEnd),
            )
            .forEach((ride) => {
              if (!tripsByDate[ride.date]) tripsByDate[ride.date] = [];
              for (let n = 1; n <= (ride.quantity || 1); n += 1) {
                tripsByDate[ride.date].push({
                  ...ride,
                  trip_id: `rr-${ride.route_ride_id}-${n}`,
                });
              }
            });

          const dailyTripCounter = {};
          const holidayTypeByDate = Object.fromEntries(
            holidays.map((h) => [h.holiday_date, h.holiday_type]),
          );

          Object.entries(tripsByDate)
            .sort(([a], [b]) => a.localeCompare(b))
            .forEach(([date, trips]) => {
            // The day's first trip in a "carry next rate" category (e.g. KA
            // - Key Accounts, ticked on Trip Categories): the succeeding
            // trips that day pay ITS next rate, whatever their own category.
            // A trip with its own one-off rate keeps it.
            let carryFrom = null;
            trips.forEach((trip) => {
              if (processedTrips.has(trip.trip_id)) {
                return;
              }

              processedTrips.add(trip.trip_id);
              if (trip.route_ride_id) paidRouteRides.add(trip.route_ride_id);

              dailyTripCounter[date] = (dailyTripCounter[date] || 0) + 1;

              const isFirstTrip = dailyTripCounter[date] === 1;
              const isOneOff = (t) =>
                t.driver_rate_note === "One-off rate" || t.helper_rate_note === "One-off rate";
              if (isFirstTrip) {
                carryFrom =
                  trip.role !== "route_rider" && trip.carry_next_rate && !isOneOff(trip) ? trip : null;
              }
              // Where this trip's rate fields come from.
              const carried = !isFirstTrip && carryFrom && trip.role !== "route_rider" && !isOneOff(trip);
              // The rate set for this trip's category after that first one
              // (Trip Categories -> KA -> Succeeding trip rates), else the
              // first trip's own next rate.
              const setFor = carried ? carryFrom.carry_rates?.[trip.trip_rate_profile_id] : null;
              const src = carried ? setFor || carryFrom : trip;

              let rate = 0;
              // The rate's basic -- the rest-day / holiday premium is a
              // share of this only (not the allowance or other).
              let basicKey = null;

              // Their role on this trip decides the rate (a helper who
              // drove as relief driver gets the driver rate); older data
              // without a role falls back to the payroll group. The rate,
              // its note and its parts all follow this.
              const paidAsDriver =
                trip.role === "driver" ||
                (trip.role !== "helper" && driverPaid(employee.department));

              // Route ride (rode along, or Route Ride Manual): paid like a
              // driver trip of that category (Driver 1st / Next with their
              // other trips that day) -- or the typed amount per ride.
              if (trip.role === "route_rider" && trip.route_ride_amount != null) {
                rate = Number(trip.route_ride_amount);
              } else if (trip.role === "route_rider" || paidAsDriver) {
                rate = isFirstTrip
                  ? Number(trip.driver_first_trip_rate || 0)
                  : Number(src.driver_next_trip_rate || 0);
                basicKey = isFirstTrip ? "driver_basic_rate" : "driver_next_basic_rate";
              } else {
                rate = isFirstTrip
                  ? Number(trip.helper_first_trip_rate || 0)
                  : Number(src.helper_next_trip_rate || 0);
                basicKey = isFirstTrip ? "helper_first_basic_rate" : "helper_next_basic_rate";
              }

              // Rest day (e.g. Sunday) or holiday: + a share of the basic.
              // A holiday's premium is on the day's FIRST trip only; the
              // succeeding trips that day pay their plain rate. (A rest day
              // that isn't a holiday still adds it to every trip.)
              const baseRate = rate;
              const isHoliday = ["regular", "special_non_working"].includes(holidayTypeByDate[date]);
              const premiumRule =
                isHoliday && !isFirstTrip
                  ? null
                  : tripPremiumFor(employee.schedule_template, date, holidayTypeByDate[date]);
              const premiumBasic =
                basicKey && src[basicKey] != null ? Number(src[basicKey]) : baseRate;
              const premium = premiumRule
                ? Math.round(premiumBasic * premiumRule.pct * 100) / 100
                : 0;
              rate = baseRate + premium;
              tripPremiumPay += premium;

              tripPay += rate;
              totalTrips++;

              tripBreakdown.push({
                date,

                trip_id: trip.trip_id,

                ticket_no: trip.ticket_no,

                vehicle_unit: trip.vehicle_unit,

                plate_number: trip.plate_number,

                trip_rate_profile: trip.trip_rate_profile,

                // Vehicle type; a type ticked "Own payslip rows by lane"
                // (e.g. 10WV) gets payslip rows per lane instead of 1st /
                // 2nd ... Trip Pay.
                truck_type: trip.truck_type || null,
                payslip_by_lane: trip.role !== "route_rider" && trip.payslip_by_lane === true,
                lane:
                  trip.origin_name || trip.destination_name
                    ? `${trip.origin_name || "?"} → ${trip.destination_name || "?"}`
                    : null,

                // Which rate applied (truck type / lane / effective date);
                // a 2-helper trip with only 1 helper pays the 1-helper rates.
                rate_source: (() => {
                  if (trip.role === "route_rider") return trip.rate_source;
                  if (carried) {
                    return setFor
                      ? `${trip.trip_rate_profile} after ${carryFrom.trip_rate_profile} (from ${setFor.effective_from})`
                      : `${carryFrom.trip_rate_profile} next rate (first trip of the day)`;
                  }
                  const note = paidAsDriver
                    ? trip.driver_rate_note
                    : trip.helper_rate_note;
                  // A one-off rate (typed on the trip) replaces the category's.
                  if (note === "One-off rate") return note;
                  return [trip.rate_source, note].filter(Boolean).join(" · ");
                })(),

                rate,
                baseRate,
                premium,
                premiumBasic,
                premiumLabel: premiumRule
                  ? `${premiumRule.label} +${Math.round(premiumRule.pct * 100)}%`
                  : null,

                // The rate's parts when it has more than a basic: a
                // driver's first trip is basic + allowance + other; the
                // others are basic + other.
                rateParts: (() => {
                  if (trip.role === "route_rider") return null;
                  const isDriver = paidAsDriver;
                  const [basicKey, allowanceKey, otherKey] = isDriver
                    ? isFirstTrip
                      ? ["driver_basic_rate", "driver_allowance", "driver_other"]
                      : ["driver_next_basic_rate", null, "driver_next_other"]
                    : isFirstTrip
                      ? ["helper_first_basic_rate", null, "helper_first_other"]
                      : ["helper_next_basic_rate", null, "helper_next_other"];
                  const allowance = allowanceKey ? Number(src[allowanceKey] || 0) : 0;
                  const other = Number(src[otherKey] || 0);
                  return allowance || other
                    ? { basic: Number(src[basicKey] || 0), allowance, other }
                    : null;
                })(),

                tripSequence: dailyTripCounter[date],

                isFirstTrip,
              });
            });
          });
        }
        //

        const payrollType = employee.payroll_type;
        const isMonthlyRateType = payrollType === "Monthly";

        // Monthly-rate employees: Monthly Basic/Allow is the source of
        // truth. Daily equivalents are derived using Factor 313
        // (Annual Basic ÷ 313), matching the rate sheet:
        //   Daily Rate = (Monthly Basic × 12) ÷ 313
        //   Daily Allow = (Monthly Allow × 12) ÷ 313
        // Daily/Weekly employees: daily_rate/daily_allowance is the
        // source of truth, entered directly (no conversion).
        const monthlyBasic = Number(employee.monthly_basic || 0);
        const monthlyAllow = Number(employee.monthly_allow || 0);

        const rate = isMonthlyRateType
          ? Math.round((monthlyBasic * 12) / 313)
          : Number(employee.daily_rate || 0);

        const dailyAllowanceFromRate = isMonthlyRateType
          ? Math.round((monthlyAllow * 12) / 313)
          : Number(employee.daily_allowance || employee.allowance || 0);

        let basicPay = 0;
        let hourlyRate = rate / 8;

        // First/second-half absences (e.g. clocked in during lunch, or
        // left before the afternoon half) are hour-for-hour, deducted at
        // the same hourly rate as tardiness/undertime -- shown as its own
        // line so it's clear exactly how the peso amount was derived
        // (half-day hours x hourly rate), not folded silently into
        // another deduction.
        const halfDayAbsentDeduction =
          (firstHalfAbsentHours + secondHalfAbsentHours) * hourlyRate;

        // ============================================================
        // PAYROLL BREAKDOWN VARIABLES
        // ============================================================

        let semiMonthlyBasic = 0;
        let semiMonthlyAllowance = 0;

        let absentBasicDeduction = 0;
        let absentAllowanceDeduction = 0;
        let absentDeduction = 0;

        let adjustedBasicPay = 0;
        let adjustedAllowancePay = 0;

        // Unpaid absence: no leave credits, so On Leave is treated like Absent.
        const absentDays = records.filter(
          (record) => record.status === "Absent" || record.status === "On Leave",
        ).length;

        // ============================================================
        // BASIC PAY CALCULATION
        // ============================================================

        // ------------------------------------------------------------
        // DAILY / WEEKLY
        // ------------------------------------------------------------
        // Regular Hours already represents the employee's payable hours.
        //
        // Example:
        // Scheduled = 8 hours
        // Employee was late 41 minutes
        // Regular Hours may become 7.32 hours
        //
        // Therefore we DO NOT subtract tardiness/undertime again here.
        // Otherwise the same attendance issue would be deducted twice.
        // ------------------------------------------------------------
        if (payrollType === "Daily" || payrollType === "Weekly") {
          // Records without time-in/time-out (Absent/On Leave) contribute
          // zero payable hours, so they already receive no basic pay.
          basicPay = regularHours * hourlyRate;

          adjustedBasicPay = basicPay;

          // Reference value only; do not subtract again from basicPay.
          absentBasicDeduction = absentDays * rate;
          absentAllowanceDeduction = absentDays * dailyAllowanceFromRate;
          absentDeduction = absentBasicDeduction + absentAllowanceDeduction;

          // Daily/Weekly allowance is based on days actually worked.
          adjustedAllowancePay = dailyAllowanceFromRate * daysWorked;

          // These are REFERENCE VALUES only.
          // They should not be deducted again from basicPay.
          undertimeDeduction = undertimeHours * hourlyRate;

          tardinessDeduction = tardinessHours * hourlyRate;

          // halfDayAbsentDeduction is also a reference value here -- a
          // first/second-half absence already reduced regularHours for
          // that day (see calculateStandardAttendanceHours.js), so it's
          // already reflected in basicPay above and must not be
          // subtracted a second time.
        }

        // ------------------------------------------------------------
        // MONTHLY
        // ------------------------------------------------------------
        // Monthly employees start with their semi-monthly salary.
        //
        // Basic and Allowance are kept separate.
        // This prevents "Basic Pay" from accidentally containing
        // the employee's allowance.
        // ------------------------------------------------------------
        else if (payrollType === "Monthly") {
          // ----------------------------------------------------------
          // 1. Semi-monthly salary components
          // ----------------------------------------------------------
          semiMonthlyBasic = monthlyBasic / 2;

          semiMonthlyAllowance = monthlyAllow / 2;

          // ----------------------------------------------------------
          // 2. Count unpaid absence days
          // ----------------------------------------------------------
          // ----------------------------------------------------------
          // 3. Absence deduction for BASIC only
          // ----------------------------------------------------------
          absentBasicDeduction = absentDays * rate;

          // ----------------------------------------------------------
          // 4. Absence deduction for ALLOWANCE only
          // ----------------------------------------------------------
          absentAllowanceDeduction = absentDays * dailyAllowanceFromRate;

          // ----------------------------------------------------------
          // 5. Total absence reference
          // ----------------------------------------------------------
          absentDeduction = absentBasicDeduction + absentAllowanceDeduction;

          // ----------------------------------------------------------
          // 6. Tardiness / Undertime
          // ----------------------------------------------------------
          undertimeDeduction = undertimeHours * hourlyRate;

          tardinessDeduction = tardinessHours * hourlyRate;

          // ----------------------------------------------------------
          // 7. ADJUSTED BASIC PAY
          // ----------------------------------------------------------
          // Only BASIC belongs here.
          //
          // Semi-monthly Basic
          // - Absence
          // - Tardiness
          // - Undertime
          // - Half Day Absence
          // = Adjusted Basic
          //
          // IMPORTANT:
          // This value will later be used ONCE in Gross Pay.
          // ----------------------------------------------------------
          adjustedBasicPay =
            semiMonthlyBasic -
            absentBasicDeduction -
            undertimeDeduction -
            tardinessDeduction -
            halfDayAbsentDeduction;

          // ----------------------------------------------------------
          // 8. ADJUSTED ALLOWANCE
          // ----------------------------------------------------------
          adjustedAllowancePay =
            semiMonthlyAllowance - absentAllowanceDeduction;

          // ----------------------------------------------------------
          // 9. basicPay remains BASIC ONLY
          // ----------------------------------------------------------
          basicPay = adjustedBasicPay;
        }

        const approval = otApprovals.find(
          (item) =>
            item.employee_id === employee.id &&
            item.cutoff_start === activePeriod.cutoffStart &&
            item.cutoff_end === activePeriod.cutoffEnd &&
            item.status === "Approved",
        );

        // Sum of this employee's OvertimeRequest hours approved in
        // Approvals -> Overtime whose date falls inside this cutoff.
        const headApprovedInCutoff = headApprovedOTRequests.filter(
          (r) =>
            r.employee_id === employee.id &&
            r.ot_date >= activePeriod.cutoffStart &&
            r.ot_date <= activePeriod.cutoffEnd,
        );
        const headApprovedOTHours = headApprovedInCutoff.reduce(
          (sum, r) => sum + (r.approved_hours || 0),
          0,
        );
        // Per day, for the detail modal's Approved OT column.
        const headApprovedOTByDate = {};
        headApprovedInCutoff.forEach((r) => {
          headApprovedOTByDate[r.ot_date] =
            (headApprovedOTByDate[r.ot_date] || 0) + (r.approved_hours || 0);
        });

        // OT that's paid: HR's own Approve OT figure for this cutoff when
        // there is one (it overrides), else the hours approved in
        // Approvals -> Overtime -- those count without HR re-approving.
        const approvedOTHours = approval
          ? approval.approved_ot_hours || 0
          : headApprovedOTHours;
        const otSource = approval ? "payroll" : headApprovedOTHours > 0 ? "approvals" : null;

        const otPay = approvedOTHours * hourlyRate * 1.25;

        // ===== Allowance =====
        // Paid per day actually worked. Derived above from monthly_allow
        // (Monthly type) or entered directly as daily_allowance (Daily/
        // Weekly type).
        const dailyAllowance = dailyAllowanceFromRate;
        const allowancePay =
          payrollType === "Monthly" ? 0 : dailyAllowance * daysWorked;

        // ===== Special / Regular Holiday pay =====
        // Counts days where the attendance record status marks a holiday
        // was worked. Multipliers follow the common DOLE convention
        // (Special Non-Working Holiday worked = 130%, Regular Holiday
        // worked = 200%) — adjust these if your company policy differs.
        // const shDaysWorked = records.filter(
        //   (r) => r.status === "Special Holiday",
        // ).length;
        // const rhDaysWorked = records.filter(
        //   (r) => r.status === "Regular Holiday",
        // ).length;

        const regularHolidayDates = holidays
          .filter((h) => h.holiday_type === "regular")
          .map((h) => h.holiday_date);

        const specialHolidayDates = holidays
          .filter((h) => h.holiday_type === "special_non_working")
          .map((h) => h.holiday_date);

        const shDaysWorked = records.filter(
          (record) =>
            specialHolidayDates.includes(record.attendance_date) &&
            record.check_in_time_raw &&
            record.check_out_time_raw,
        ).length;

        const rhDaysWorked = records.filter(
          (record) =>
            regularHolidayDates.includes(record.attendance_date) &&
            record.check_in_time_raw &&
            record.check_out_time_raw,
        ).length;

        // Special Non-Working Holiday
        // 130% of the daily rate
        const shPay = rate * 0.3 * shDaysWorked;

        // Regular Holiday
        // 200% of the daily rate
        const rhPay = rate * 1.0 * rhDaysWorked;

        // ===== Rest day worked =====
        // Hours on a day with no schedule (e.g. Sunday), 130% of the
        // hourly rate (100% + 30% rest-day premium). Not part of basic
        // pay for any payroll type: Daily/Weekly basic only counts
        // scheduled hours, and the Monthly salary (factor 313) doesn't
        // cover rest days.
        const REST_DAY_RATE = 1.3;
        const restDayPay = restDayHours * hourlyRate * REST_DAY_RATE;

        // ===== Leave pay =====
        // Only pays out for leave explicitly marked paid on the record
        // (e.g. record.is_paid_leave === true). Your sheet shows "no leave
        // credit" for most rows, so this defaults to 0 unless the record
        // says otherwise.
        const paidLeaveDays = records.filter(
          (r) => r.status === "On Leave" && r.is_paid_leave,
        ).length;
        const leavePay = rate * paidLeaveDays;

        // Monthly Basic used for statutory computations — for Daily-type
        // employees this is the derived equivalent (Daily Rate × 26),
        // computed above via `monthlyBasic` when Monthly type, or here for
        // Daily type, so PHIC/WHT formulas have a consistent base either way.
        const monthlyBasicForContributions = isMonthlyRateType
          ? monthlyBasic
          : rate * 26;
        const annualBasicForContributions = monthlyBasicForContributions * 12;

        // ===== Manual entries (Others) =====
        const adjKey = getAdjustmentKey(employee.adjId ?? employee.id, activePeriod);
        const adj = { ...snapshotDeductions[adjKey], ...adjustments[adjKey] };

        const others = Number(adj.others || 0);
        const othersNote = adj.othersNote || "";

        // ===== Helper trips (also works as helper) =====
        // A non-helper ticked "Also works as helper" on the 201 (e.g. a
        // Motorpool mechanic): each trip they went out on as a helper adds
        // the helper trip rate (1st / next of the day) on top of their pay.
        let helperTripsPay = 0;
        let helperTripsCount = 0;
        if (!isTripBasedEmployee && employee.also_helper) {
          const seen = new Set();
          records.forEach((record) => {
            let nth = 0;
            (record.trip_tickets || []).forEach((trip) => {
              if (trip.role !== "helper" || seen.has(trip.trip_id)) return;
              seen.add(trip.trip_id);
              nth += 1;
              helperTripsPay += Number(
                (nth === 1 ? trip.helper_first_trip_rate : trip.helper_next_trip_rate) || 0,
              );
              helperTripsCount += 1;
            });
          });
          helperTripsPay = Math.round(helperTripsPay * 100) / 100;
        }

        // ===== Gross pay =====
        // Computed before statutory deductions since SSS and PHIC are now
        // calculated as a percentage of gross pay for the cutoff.
        let grossPay = 0;

        if (payrollType === "Monthly") {
          grossPay =
            adjustedBasicPay +
            adjustedAllowancePay +
            otPay +
            shPay +
            rhPay +
            restDayPay +
            leavePay +
            others +
            helperTripsPay;
        } else {
          grossPay =
            basicPay +
            allowancePay +
            otPay +
            shPay +
            rhPay +
            restDayPay +
            leavePay +
            others +
            helperTripsPay;
        }

        // ===== Statutory deductions =====
        // SSS is looked up from the official contribution table (see
        // utils/payroll/sssContributionTable.js) — grossPay for the cutoff
        // is matched directly against the bracket ranges, and the boxed
        // "Employee Total" amount for that bracket is deducted as-is.
        // PHIC = 2.5% of Basic only for the cutoff; allowance is excluded.
        // Pag-IBIG EE (flat ₱100/cutoff) and WHT keep their existing
        // calculations.
        let sssDeduction = 0;
        let philhealthDeduction = 0;
        let pagibigDeduction = 0;
        let withholdingTax = 0;

        // Per-trip drivers / helpers: everything is worked out from this
        // cutoff's trip pay + Others (their gross), monthly = x2.
        const tripGross = tripPay + others;
        // PhilHealth table (HRIS -> Government Contributions): MBS from
        // monthly basic / daily rate x 313 / 12 / minimum wage (per trip),
        // floor + ceiling, employee half split per cutoff.
        const phic = computePhilhealth({
          kind: isTripBasedEmployee ? "trip" : isMonthlyRateType ? "monthly" : "daily",
          monthlyBasic,
          dailyRate: rate,
          cutoffStart: activePeriod?.cutoffStart,
          cutoffEnd: activePeriod?.cutoffEnd,
          settings: {
            ...philhealthSettings,
            min_wage:
              wageOn(minimumWages, activePeriod?.cutoffEnd)?.daily_wage ?? philhealthSettings.min_wage,
          },
        });
        const computedPhilhealth = phic.amount;
        const annualForTax = isTripBasedEmployee
          ? tripGross * 2 * 12
          : annualBasicForContributions;
        const computedWithholdingTax =
          annualForTax > 250000 ? ((annualForTax - 250000) * 0.15) / 12 : 0;
        const computedPagibig = getPagibigEmployeeShare(
          isTripBasedEmployee ? tripGross * 2 : monthlyBasicForContributions,
        );
        // SSS basis per payroll type (HRIS -> Government Contributions):
        // Base Pay (basic only) or Gross Pay. Per trip: trip gross.
        const sssBasisKind = isTripBasedEmployee
          ? "gross"
          : sssBasis[payrollType] === "gross"
            ? "gross"
            : "basic";
        const sssBase = isTripBasedEmployee
          ? tripGross
          : sssBasisKind === "gross"
            ? grossPay
            : basicPay;
        const computedSSS = getSSSEmployeeDeduction(sssBase);
        // Where the SSS amount comes from: the bracket that basis falls
        // into (shown next to the deduction).
        const sssBracket = getSSSBracket(sssBase);

        // Which contributions this employee has (HRIS -> Government
        // Contributions). Unticked = never deducted, even if a value was
        // saved earlier. Older data without ticks: Monthly-paid only.
        // Per trip: only what's ticked there (no ticks = none).
        const has = (key) =>
          employee.contributions
            ? Boolean(employee.contributions[key])
            : !isTripBasedEmployee && payrollType === "Monthly";
        // Saved amount (Contributions step) wins over the table. Per trip,
        // a saved 0 is from before they had contributions -> use the table.
        const savedOr = (value, computed) =>
          value === undefined || (isTripBasedEmployee && !Number(value))
            ? computed
            : Number(value);

        sssDeduction = !has("sss") ? 0 : savedOr(adj.sssDeduction, computedSSS);

        philhealthDeduction = !has("philhealth")
          ? 0
          : savedOr(adj.philhealthDeduction, computedPhilhealth);

        pagibigDeduction = !has("pagibig")
          ? 0
          : savedOr(adj.pagibigDeduction, computedPagibig);

        withholdingTax = !has("tax")
          ? 0
          : savedOr(adj.withholdingTax, computedWithholdingTax);

        // Split cutoff: contributions are taken once, in the last part.
        if (employee._segment && !employee._segment.is_last) {
          sssDeduction = 0;
          philhealthDeduction = 0;
          pagibigDeduction = 0;
          withholdingTax = 0;
        }

        const personalDeduction = Number(adj.personalDeduction || 0);

        const govtDeductions =
          sssDeduction +
          philhealthDeduction +
          pagibigDeduction +
          withholdingTax;

        // Loans: once per cutoff, in the last part.
        const loanPart = !employee._segment || employee._segment.is_last;
        const loans = loanInfo[String(employee.id)] || {};
        const loanBase = isTripBasedEmployee
          ? tripPay - govtDeductions
          : grossPay - govtDeductions - personalDeduction;
        const sssLoanCalc = loanPart
          ? getLoan(loans.SSS, adj.sssLoan, adj.savedSssLoan, loanBase)
          : { amount: 0, before: null, after: null };
        const sssLoan = sssLoanCalc.amount;
        const pagibigLoanCalc = loanPart
          ? getLoan(loans.PAGIBIG, adj.pagibigLoan, adj.savedPagibigLoan, loanBase - sssLoan)
          : { amount: 0, before: null, after: null };
        const pagibigLoan = pagibigLoanCalc.amount;
        const loanFields = {
          sssLoan,
          sssLoanBalanceBefore: sssLoanCalc.before,
          sssLoanBalanceAfter: sssLoanCalc.after,
          pagibigLoan,
          pagibigLoanBalanceBefore: pagibigLoanCalc.before,
          pagibigLoanBalanceAfter: pagibigLoanCalc.after,
        };

        const ca = getCashAdvance(
          employee._segment && !employee._segment.is_last
            ? null
            : cashAdvanceInfo[String(employee.id)],
          employee._segment && !employee._segment.is_last ? {} : adj,
          isTripBasedEmployee
            ? tripPay - govtDeductions - sssLoan - pagibigLoan
            : grossPay - govtDeductions - sssLoan - pagibigLoan - personalDeduction,
        );
        const cashAdvance = ca.cashAdvance;

        const charge = getTripCharge(
          employee._segment && !employee._segment.is_last
            ? null
            : tripChargeInfo[String(employee.id)],
          employee._segment && !employee._segment.is_last ? {} : adj,
          (isTripBasedEmployee
            ? tripPay - govtDeductions - sssLoan - pagibigLoan
            : grossPay - govtDeductions - sssLoan - pagibigLoan - personalDeduction) - cashAdvance,
        );
        const tripCharge = charge.tripCharge;

        const otherDeductions =
          sssLoan + pagibigLoan + cashAdvance + tripCharge + personalDeduction;

        const totalDeductions = govtDeductions + otherDeductions;

        const netPay = grossPay - totalDeductions;

        // Completeness: every scheduled working day in the cutoff should
        // have a record (valid or not). A day with none -- e.g. system
        // downtime -- would otherwise just drop out of the pay.
        const completeness = getCutoffCompleteness({
          schedule: employee.schedule_template,
          records,
          cutoffStart: employee._segment?.from || activePeriod.cutoffStart,
          cutoffEnd: employee._segment?.to || activePeriod.cutoffEnd,
          holidayDates: holidays.map((h) => h.holiday_date),
        });

        if (!isTripBasedEmployee) {
          if (completeness.missingDates.length > 0) {
            const n = completeness.missingDates.length;
            warnings.push(
              `${n} day${n === 1 ? "" : "s"} with no attendance record: ${formatMissingDates(completeness.missingDates)}`,
            );
          }
          if (!completeness.hasSchedule) {
            warnings.push("No schedule -- days can't be checked");
          }

          if (missingTimeouts > 0) {
            warnings.push(`${missingTimeouts} Missing Timeout`);
          }

          if (rate <= 0) {
            warnings.push("No Payroll Rate");
          }

          if (!payrollType) {
            warnings.push("No Payroll Type");
          }
        }

        if (isTripBasedEmployee) {
          // Trips in the cutoff that aren't in tripBreakdown -- not
          // approved yet, or no attendance on that day.
          const notInPay = tripCheck.filter(
            (trip) =>
              trip.employee_id === employee.id &&
              (trip.route_ride_id
                ? !paidRouteRides.has(trip.route_ride_id)
                : !processedTrips.has(trip.trip_id)) &&
              (!employee._segment ||
                (trip.date >= employee._segment.from && trip.date <= employee._segment.to)),
          );
          // Blocked shipments (superadmin only sees them) are never paid:
          // listed apart, not as "not paid yet".
          const unpaidTrips = notInPay.filter((trip) => !trip.blocked);
          const blockedTrips = notInPay.filter((trip) => trip.blocked);
          const tripWarnings = [];
          // Work days (from the Trip-based schedule, else Mon-Sat) with no trip.
          const tripDays = noTripWorkDays({
            schedule: employee.schedule_template,
            from: employee._segment?.from || activePeriod.cutoffStart,
            to: employee._segment?.to || activePeriod.cutoffEnd,
            tripDates: Object.keys(tripsByDate),
            holidayDates: holidays.map((h) => h.holiday_date),
          });
          const unpaidWarning = unpaidTripsWarning(unpaidTrips);
          if (unpaidWarning) tripWarnings.push(unpaidWarning);
          const zeroRate = tripBreakdown.filter((trip) => !Number(trip.rate));
          if (zeroRate.length) {
            tripWarnings.push(
              `${zeroRate.length} paid trip${zeroRate.length === 1 ? "" : "s"} with no rate (₱0)`,
            );
          }

          return {
            employee,

            isTripBasedEmployee: true,

            unpaidTrips,

            blockedTrips,

            totalTrips,

            tripPay,
            tripPremiumPay,
            workDays: tripDays.workDays,
            noTripDates: tripDays.noTripDates,

            incentivesPay,
            incentiveLines,
            reimbursementsPay,
            reimbursementLines,

            // Trip pay + Others (typed extra earning).
            grossPay: tripPay + others,

            tripBreakdown,

            records,

            warnings: tripWarnings,

            daysWorked: Object.keys(tripsByDate).length,
            absentDays: 0,
            absentHours: 0,
            totalScheduledHours: 0,
            firstHalfAbsentHours: 0,
            secondHalfAbsentHours: 0,
            halfDayAbsentDeduction: 0,

            dailyRate: 0,
            hourlyRate: 0,

            payrollType: "Trip-Based",

            totalHours: 0,

            undertimeHours,
            tardinessHours,

            undertimeDeduction,
            tardinessDeduction,

            otHours: 0,

            approvedOTHours: 0,

            basicPay: tripPay,

            otPay: 0,

            allowancePay: 0,
            shPay: 0,
            rhPay: 0,
            restDayHours: 0,
            restDaysWorked: 0,
            restDayPay: 0,
            leavePay: 0,
            others,
            othersNote,
            // Ticked in HRIS -> Government Contributions, from trip gross.
            sssDeduction,
            sssBracket,
            sssBase,
            sssBasisKind,
            sssComputed: has("sss") ? computedSSS : 0,
            philhealthDeduction,
            philhealthNote: has("philhealth") ? phic.note : "",
            philhealthBase: has("philhealth") ? phic.base : 0,
            philhealthComputed: has("philhealth") ? computedPhilhealth : 0,
            pagibigDeduction,
            withholdingTax,
            ...loanFields,
            cashAdvance,
            cashAdvanceBalanceBefore: ca.cashAdvanceBalanceBefore,
            cashAdvanceBalanceAfter: ca.cashAdvanceBalanceAfter,
            ...charge,
            personalDeduction: 0,
            totalDeductions: govtDeductions + sssLoan + pagibigLoan + cashAdvance + tripCharge,
            netPay:
              tripPay + others - govtDeductions - sssLoan - pagibigLoan - cashAdvance - tripCharge,

            attendanceCount: records.length,

            missingTimeouts: 0,

            otStatus: "N/A",

            needsOTApproval: false,
          };
        }

        return {
          employee,

          isTripBasedEmployee: false,

          attendanceCount,
          missingTimeouts,
          warnings,
          completeness,

          daysWorked,

          undertimeHours,
          tardinessHours,

          undertimeDeduction,
          tardinessDeduction,

          dailyRate: rate,
          hourlyRate,
          isMonthlyRateType,
          monthlyBasic: isMonthlyRateType ? monthlyBasic : null,
          monthlyAllow: isMonthlyRateType ? monthlyAllow : null,

          // ============================================================
          // BASIC / ALLOWANCE BREAKDOWN
          // ============================================================

          semiMonthlyBasic,
          semiMonthlyAllowance,

          absentDays,
          absentHours,
          totalScheduledHours,
          firstHalfAbsentHours,
          secondHalfAbsentHours,
          halfDayAbsentDeduction,
          absentBasicDeduction,
          absentAllowanceDeduction,
          absentDeduction,

          adjustedBasicPay,
          adjustedAllowancePay,

          payrollType,

          renderedHours,
          regularHours,
          otHours,

          approvedOTHours,
          headApprovedOTHours,
          headApprovedOTByDate,

          otSource,
          otStatus:
            approval?.status || (headApprovedOTHours > 0 ? "From Approvals" : "Pending"),

          basicPay,
          otPay,

          allowancePay,
          shDaysWorked,
          rhDaysWorked,
          shPay,
          rhPay,
          restDayHours,
          restDaysWorked,
          restDayPay,
          paidLeaveDays,
          leavePay,
          others,
          othersNote,
          helperTripsPay,
          helperTripsCount,
          sssDeduction,
          sssBracket,
          sssBase,
          sssBasisKind,
          sssComputed: has("sss") ? computedSSS : 0,
          philhealthDeduction,
          philhealthNote: has("philhealth") ? phic.note : "",
          philhealthBase: has("philhealth") ? phic.base : 0,
          philhealthComputed: has("philhealth") ? computedPhilhealth : 0,
          pagibigDeduction,
          withholdingTax,
          ...loanFields,
          cashAdvance,
          cashAdvanceBalanceBefore: ca.cashAdvanceBalanceBefore,
          cashAdvanceBalanceAfter: ca.cashAdvanceBalanceAfter,
          ...charge,
          personalDeduction,
          totalDeductions,

          incentivesPay,
          incentiveLines,
          reimbursementsPay,
          reimbursementLines,

          grossPay,
          netPay,

          records,

          needsOTApproval:
            (otHours > 0 || headApprovedOTHours > 0) && approvedOTHours === 0,
        };
      });
  }, [
    attendance,
    headApprovedOTRequests,
    holidays,
    activePeriod,
    otApprovals,
    adjustments,
    snapshotDeductions,
    cashAdvanceInfo,
    tripChargeInfo,
    loanInfo,
    tripCheck,
    departmentEntries,
    incentivesByEmployee,
    reimbursementsByEmployee,
    tripPaid,
    driverPaid,
    sssBasis,
    philhealthSettings,
    minimumWages,
  ]);

  // Holidays inside the selected cutoff, oldest first.
  const cutoffHolidays = useMemo(
    () =>
      activePeriod.cutoffStart
        ? holidays
            .filter(
              (h) =>
                h.holiday_date >= activePeriod.cutoffStart &&
                h.holiday_date <= activePeriod.cutoffEnd,
            )
            .sort((a, b) => a.holiday_date.localeCompare(b.holiday_date))
        : [],
    [holidays, activePeriod.cutoffStart, activePeriod.cutoffEnd],
  );

  // What the page shows: the snapshot once generated, else live figures.
  const allRows = showSnapshot ? snapshot.rows : liveRows;
  const payrollRows = useMemo(() => {
    const q = searchEmployee.trim().toLowerCase();
    if (!q) return allRows;
    return allRows.filter((row) =>
      `${row.employee?.first_name || ""} ${row.employee?.last_name || ""}`.toLowerCase().includes(q),
    );
  }, [allRows, searchEmployee]);

  // Employees with scheduled days that have no attendance record at all.
  // Memoized: the pre-check reports back on every change, so a new array
  // each render would loop forever (and block navigating away).
  const incompleteRows = useMemo(
    () =>
      liveRows.filter(
        (row) => !row.isTripBasedEmployee && row.completeness?.missingDates.length > 0,
      ),
    [liveRows],
  );

  const summary = useMemo(() => {
    const payrollRows = allRows;
    return {
      employees: payrollRows.length,

      totalRenderedHours: payrollRows.reduce(
        (sum, row) => sum + (row.renderedHours || 0),
        0,
      ),

      totalRegularHours: payrollRows.reduce(
        (sum, row) => sum + (row.regularHours || 0),
        0,
      ),

      totalOT: payrollRows.reduce((sum, row) => sum + (row.otHours || 0), 0),

      totalGross: payrollRows.reduce(
        (sum, row) => sum + (row.grossPay || 0),
        0,
      ),

      totalNet: payrollRows.reduce((sum, row) => sum + (row.netPay || 0), 0),

      totalIncentives: payrollRows.reduce((sum, row) => sum + (row.incentivesPay || 0), 0),

      totalReimbursements: payrollRows.reduce(
        (sum, row) => sum + (row.reimbursementsPay || 0),
        0,
      ),
    };
  }, [allRows]);

  const {
    page: payrollPage,
    setPage: setPayrollPage,
    totalPages: payrollTotalPages,
    paginatedItems: paginatedPayrollRows,
  } = usePagination(payrollRows, 20);

  const handleReverseOT = async (row) => {
    try {
      await reverseOT({
        employee_id: row.employee.id,

        cutoff_start: activePeriod.cutoffStart,

        cutoff_end: activePeriod.cutoffEnd,
      });

      await loadOTApprovals();
    } catch (err) {
      console.error(err);
    }
  };

  const [savingPayslipFor, setSavingPayslipFor] = useState(null);

  // Persists the SSS / PhilHealth / Pag-IBIG / tardiness / undertime /
  // absent deductions (and gross/net pay, for reference) to the
  // `payroll_deductions` table, then opens the payslip modal. Backend
  // upserts on (employee_id, cutoff_period) so re-generating a payslip
  // for the same cutoff updates the existing row instead of duplicating it.
  // One employee's saved payroll record for the active cutoff. Trip-based
  // employees (drivers/helpers) are saved too so their cash advance
  // deduction is posted; their contributions only when ticked in HRIS.
  const toDeductionPayload = (row) => ({
    cutoff_period: `${activePeriod.cutoffStart}_${activePeriod.cutoffEnd}`,
    employee_id: row.employee.id,
    department,
    gross_pay: row.grossPay,
    sss_deduction: row.sssDeduction || 0,
    philhealth_deduction: row.philhealthDeduction || 0,
    pagibig_deduction: row.pagibigDeduction || 0,
    withholding_tax: row.withholdingTax || 0,
    sss_loan: row.sssLoan || 0,
    pagibig_loan: row.pagibigLoan || 0,
    other_deduction: row.personalDeduction || 0,
    other_earning: row.others || 0,
    other_earning_note: row.othersNote || "",
    tardiness_deduction: row.isTripBasedEmployee ? 0 : row.tardinessDeduction,
    undertime_deduction: row.isTripBasedEmployee ? 0 : row.undertimeDeduction,
    absent_deduction: row.isTripBasedEmployee ? 0 : row.absentDeduction || 0,
    cash_advance_deduction: row.cashAdvance || 0,
    trip_charge_deduction: row.tripCharge || 0,
    net_pay: row.netPay,
    segment: row.employee._segment?.key || "",
    // Cash advance and trip charges are posted once per cutoff, from the
    // last part only.
    ...(row.employee._segment && !row.employee._segment.is_last
      ? {
          cash_advance_deduction: undefined,
          trip_charge_deduction: undefined,
          sss_loan: undefined,
          pagibig_loan: undefined,
        }
      : {}),
  });

  const handleGeneratePayslip = async (row) => {
    // View-only or approved payroll: just open the payslip, nothing is saved.
    if (row.employee && payrollEditable) {
      setSavingPayslipFor(row.employee.id);

      try {
        await savePayrollDeduction(toDeductionPayload(row));
        await loadCashAdvanceInfo();
      } catch (err) {
        console.error("Failed to save payroll_deductions", err);

        // Surface it — silently swallowing this means deductions can look
        // "saved" from the UI's perspective when they never hit the DB.
        alertDialog(
          `Could not save deductions for ${row.employee.first_name} ${row.employee.last_name}: ` +
            (err?.response?.data?.detail || err.message || "Unknown error") +
            "\n\nThe payslip will still open, but this record was NOT saved.",
        );
      } finally {
        setSavingPayslipFor(null);
      }
    }

    setSelectedPayslips([row]);
  };

  const [isExporting, setIsExporting] = useState(false);
  const [isGeneratingPayroll, setIsGeneratingPayroll] = useState(false);

  const buildDeductionRows = () => liveRows.map(toDeductionPayload);

  // Bulk-saves every row's deductions for the active cutoff to
  // `payroll_deductions`. Shared by "Generate Payroll" and "Export Excel"
  // so both buttons persist the exact same data the same way.
  const saveAllDeductions = async ({ onErrorSuffix = "" } = {}) => {
    // View-only, or payroll already approved: Export Excel still works,
    // nothing is saved.
    if (!payrollEditable) return true;
    const deductionRows = buildDeductionRows();

    if (deductionRows.length === 0) return true;

    try {
      await savePayrollDeductionsBulk(deductionRows);
      await loadCashAdvanceInfo();

      return true;
    } catch (err) {
      console.error("Failed to save payroll_deductions", err);

      alertDialog(
        "Some deduction records could not be saved to the database: " +
          (err?.response?.data?.detail || err.message || "Unknown error") +
          onErrorSuffix,
      );

      return false;
    }
  };

  // What Generate will post to cash advance / trip charge balances (the
  // Cash Advance and Trip Charges columns), for the confirm and the
  // message after.
  const postingsSummary = () => {
    const total = (key) =>
      Math.round(liveRows.reduce((acc, row) => acc + Number(row[key] || 0), 0) * 100) / 100;
    const count = (key) => liveRows.filter((row) => Number(row[key] || 0) > 0).length;
    const peso = (n) => `₱${n.toLocaleString("en-PH", { minimumFractionDigits: 2 })}`;
    const parts = [];
    if (count("cashAdvance")) {
      parts.push(`${peso(total("cashAdvance"))} cash advance from ${count("cashAdvance")} employee(s)`);
    }
    if (count("tripCharge")) {
      parts.push(`${peso(total("tripCharge"))} trip charges from ${count("tripCharge")} employee(s)`);
    }
    const loanCount = liveRows.filter(
      (row) => Number(row.sssLoan || 0) + Number(row.pagibigLoan || 0) > 0,
    ).length;
    if (loanCount) {
      const loanTotal = Math.round((total("sssLoan") + total("pagibigLoan")) * 100) / 100;
      parts.push(`${peso(loanTotal)} SSS / Pag-IBIG loans from ${loanCount} employee(s)`);
    }
    return parts.length
      ? `This deducts ${parts.join(" and ")} from their balances for this cutoff.`
      : "No cash advance, trip charge or loan deductions this cutoff -- no balances change.";
  };

  // Pre-check: what's still open before generating (PayRunPrecheck).
  // Server items + the ones worked out here (days with no attendance,
  // trips not cleared).
  const [precheckItems, setPrecheckItems] = useState(null);
  const handleGeneratePayroll = async () => {
    const open = (precheckItems || []).filter((item) => item.count > 0);
    let note = "";
    if (open.length > 0) {
      const answer = await promptDialog(
        `${open.length} pre-check item${open.length === 1 ? " is" : "s are"} still open: ${open
          .map((item) => `${item.label} (${item.count})`)
          .join(", ")}.\n\nGenerate anyway? Anything not captured goes in the next pay run. Add a note for the record (optional):`,
        "",
        { confirmText: "Generate anyway" },
      );
      if (answer === null) return;
      note = answer.trim();
    }
    // Confirm first (Cancel = nothing saved or posted).
    if (
      !(await confirmDialog(
        `Generate payroll for ${liveRows.length} employee(s)? ${postingsSummary()} This saves a snapshot of everyone's figures -- the pay run shows it from now on. Generating again later replaces it, it doesn't deduct twice.`,
      ))
    ) {
      return;
    }
    setIsGeneratingPayroll(true);

    const saved = await saveAllDeductions();

    setIsGeneratingPayroll(false);

    if (!saved) return;

    try {
      const sum = (key) =>
        Math.round(liveRows.reduce((acc, row) => acc + Number(row[key] || 0), 0) * 100) / 100;
      const run = await markPayrollGenerated({
        department,
        cutoff_period: cutoffKey,
        employee_count: liveRows.length,
        total_gross: sum("grossPay"),
        total_net: sum("netPay"),
        snapshot: buildSnapshot(),
        precheck: {
          items: (precheckItems || []).map(({ key, label, count }) => ({ key, label, count })),
          note: note || null,
        },
      });
      setPayrollRun(run);
      setEditingLive(false);
      alertDialog(
        `Payroll generated for ${liveRows.length} employee(s). ${postingsSummary().replace("This deducts", "Deducted")}

The pay run now shows this snapshot. Next: Submit for Review. Until it's submitted you can still edit and generate again.`,
      );
    } catch (err) {
      alertDialog(err?.response?.data?.detail || "Figures were saved, but the payroll status could not be updated.");
    }
  };

  // The pay run snapshot: every row as calculated now, with the period and
  // group. Very long text values (e.g. photos as data) are left out.
  const buildSnapshot = () =>
    JSON.parse(
      JSON.stringify(
        {
          rows: liveRows,
          period: activePeriod,
          group: selectedGroup
            ? { name: selectedGroup.name, pay_basis: selectedGroup.pay_basis }
            : null,
          taken_at: new Date().toISOString(),
        },
        (key, value) => (typeof value === "string" && value.length > 5000 ? undefined : value),
      ),
    );

  // Takes back this cutoff's cash advance / trip charge deductions for
  // everyone in this payroll (e.g. after a test Generate): saves them as 0,
  // which removes what was posted and restores the balances, and zeroes
  // the columns so net pay matches. Only while the payroll can still be
  // generated (before Approved).
  const [isDiscarding, setIsDiscarding] = useState(false);
  const handleDiscardDeductions = async () => {
    const ok = await confirmDialog(
      `Discard this cutoff's cash advance and trip charge deductions for all ${liveRows.length} employee(s)? Their balances go back to before this cutoff, and the Cash Advance / Trip Charges columns become 0. Net pay goes up by the same amount. You can enter amounts again and Generate again.`,
    );
    if (!ok) return;
    const rows = liveRows.map((row) => {
      const payload = toDeductionPayload(row);
      let net = Number(row.netPay || 0);
      // Parts without the key (earlier Work History parts) don't carry
      // the deduction -- left untouched.
      if (payload.cash_advance_deduction !== undefined) {
        net += Number(row.cashAdvance || 0);
        payload.cash_advance_deduction = 0;
      }
      if (payload.trip_charge_deduction !== undefined) {
        net += Number(row.tripCharge || 0);
        payload.trip_charge_deduction = 0;
      }
      // Loans on file (Loan Amortization) too; a hand-typed one stays.
      [
        ["sss_loan", "sssLoan"],
        ["pagibig_loan", "pagibigLoan"],
      ].forEach(([field, key]) => {
        if (payload[field] !== undefined && row[`${key}BalanceBefore`] != null) {
          net += Number(row[key] || 0);
          payload[field] = 0;
        }
      });
      return { ...payload, net_pay: Math.round(net * 100) / 100 };
    });
    try {
      setIsDiscarding(true);
      await savePayrollDeductionsBulk(rows);
      setAdjustments((prev) => {
        const next = { ...prev };
        liveRows.forEach((row) => {
          const key = getAdjustmentKey(row.employee.adjId ?? row.employee.id, activePeriod);
          next[key] = { ...next[key], cashAdvance: 0, tripCharge: 0 };
        });
        return next;
      });
      await loadCashAdvanceInfo();
      alertDialog(
        "Deductions discarded. Balances are back to before this cutoff. Generate again to save the payroll's figures without them.",
      );
    } catch (err) {
      alertDialog(err?.response?.data?.detail || "Could not discard the deductions.");
    } finally {
      setIsDiscarding(false);
    }
  };

  const handleExportExcel = async () => {
    // Non-superadmins: current and previous month only. A cutoff counts
    // as the month it ends in (Sep 26 - Oct 10 is October's payroll).
    const blocked = downloadBlockedReason(activePeriod.cutoffEnd);
    if (blocked) {
      alertDialog(blocked);
      return;
    }
    setIsExporting(true);

    await saveAllDeductions({
      onErrorSuffix: "\n\nThe Excel file will still be generated.",
    });

    setIsExporting(false);

    // Bank type from the current employee files (saved runs too).
    const bankTypeById = Object.fromEntries(employees.map((e) => [e.id, e.bank_type || ""]));
    exportPayrollExcel(allRows, activePeriod, department, bankTypeById);
  };

  return (
    <div className="space-y-6 p-6">
      {!previewOnly && <SectionTabs group="Payroll" />}

      {previewOnly && (
        <div className="rounded-xl border border-primary/30 bg-primary/10 px-4 py-3 text-sm text-primary">
          <strong>Preview (read-only).</strong> These are live computed figures
          for this cutoff — nothing is generated, saved, released or changed.
          Possible salary only; real figures are saved when payroll is
          generated on the Pay Runs page.
        </div>
      )}

      {cutoffRules && !cutoffRule && department && (
        <div className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-sm text-warning">
          No payroll cutoff is set for <strong>{department}</strong>, so there
          are no cutoff periods to show. Set it in Payroll &rarr; Payroll
          Groups.
        </div>
      )}
      {cutoffRule && department && (
        <FilingStatusPanel
          group={department}
          dateFrom={activePeriod.cutoffStart}
          dateTo={activePeriod.cutoffEnd}
        />
      )}
      {cutoffRule && (
        <div className="text-xs text-fg-subtle">
          <p>
            {department} cutoff: {describeRule(cutoffRule)}
          </p>
          <p className="mt-0.5">
            Holidays this cutoff
            {activePeriod.cutoffStart &&
              ` (${activePeriod.cutoffStart} to ${activePeriod.cutoffEnd})`}
            :{" "}
            {cutoffHolidays.length === 0 ? (
              "none"
            ) : (
              cutoffHolidays.map((h, index) => (
                <span key={`${h.holiday_date}-${h.holiday_name}`}>
                  {index > 0 && " · "}
                  <span className="font-semibold text-fg-muted">
                    {formatMissingDates([h.holiday_date])}
                  </span>{" "}
                  {h.holiday_name}
                  {h.holiday_type && ` (${HOLIDAY_TYPE_LABELS[h.holiday_type] || h.holiday_type})`}
                </span>
              ))
            )}
          </p>
        </div>
      )}

      {runEditable && !showSnapshot && cutoffKey && (
        <PayRunPrecheck
          start={activePeriod.cutoffStart}
          end={activePeriod.cutoffEnd}
          employees={departmentEntries}
          tripBasedIds={tripBasedIds}
          incompleteRows={incompleteRows}
          tripCheck={tripCheck}
          loadServerItems={payRunPrecheck}
          onItems={setPrecheckItems}
        />
      )}
      {payrollRun?.precheck?.items?.length > 0 && (showSnapshot || !runEditable) && (
        <div className="rounded-xl border border-warning/40 bg-warning/10 px-4 py-3 text-xs text-warning">
          Generated with open pre-check items:{" "}
          {payrollRun.precheck.items.map((item) => `${item.label} (${item.count})`).join(", ")}
          {payrollRun.precheck.note ? ` · Note: ${payrollRun.precheck.note}` : ""}
          {payrollRun.precheck.by ? ` · ${payrollRun.precheck.by}` : ""}
        </div>
      )}

      {incompleteRows.length > 0 && !showSnapshot && (
        <div className="rounded-xl border border-danger/30 bg-danger/10 px-4 py-3 text-sm text-danger">
          <p className="font-semibold">
            {incompleteRows.length} employee
            {incompleteRows.length === 1 ? " has" : "s have"} scheduled days with
            no attendance record in this cutoff
          </p>
          <p className="mt-1 text-xs">
            {incompleteRows
              .slice(0, 5)
              .map(
                (row) =>
                  `${row.employee.first_name} ${row.employee.last_name}: ${formatMissingDates(row.completeness.missingDates)}`,
              )
              .join(" · ")}
            {incompleteRows.length > 5 ? ` · and ${incompleteRows.length - 5} more` : ""}
          </p>
          <p className="mt-1 text-xs text-fg-muted">
            Those days aren&apos;t paid or deducted until a record is added (e.g.
            enter the attendance for the downtime day, or mark it absent/leave).
          </p>
        </div>
      )}

      {/* HEADER: this pay run (picked on Pay Runs) */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div className="min-w-0">
          <Link
            to="/dashboard/payroll"
            className="text-xs font-semibold text-primary hover:underline"
          >
            &larr; Pay Runs
          </Link>
          <h1 className="mt-1 text-2xl font-bold">{department}</h1>
          <p className="text-sm text-fg-muted">
            {activePeriod.label || "No cutoff"}
            {activePeriod.payoutDate ? ` · Payday ${activePeriod.payoutDate}` : ""}
            {` · ${allRows.length} employee${allRows.length === 1 ? "" : "s"}`}
          </p>
          <p className="text-xs text-fg-subtle">
            {showSnapshot
              ? `Snapshot from ${new Date(payrollRun?.snapshot_at || snapshot?.taken_at).toLocaleString("en-PH", { timeZone: "Asia/Manila" })}${payrollRun?.snapshot_by ? ` by ${payrollRun.snapshot_by}` : ""} -- figures don't change`
              : runEditable
                ? "Live figures -- they change until you generate"
                : "Live figures (generated before snapshots were kept)"}
          </p>
        </div>

        <div className="flex flex-wrap gap-3">
          <input
            type="text"
            placeholder="Search employee..."
            value={searchEmployee}
            onChange={(e) => setSearchEmployee(e.target.value)}
            className="border border-border rounded-lg px-3 h-10 bg-surface text-fg w-full sm:w-auto"
          />

          {canPrepare && runEditable && showSnapshot && (
            <button
              type="button"
              className="rounded-lg border border-primary px-4 text-primary transition hover:bg-primary/10"
              title="Switch to live figures to make corrections, then generate again"
              onClick={() => setEditingLive(true)}
            >
              Edit &amp; regenerate
            </button>
          )}
          {canPrepare && runEditable && editingLive && snapshot?.rows && (
            <button
              type="button"
              className="rounded-lg border border-border px-4 text-fg-muted transition hover:bg-surface-hover"
              onClick={() => setEditingLive(false)}
            >
              Back to snapshot
            </button>
          )}
          {canPrepare && !showSnapshot && (
            <button
            className="bg-blue-600 text-white px-4 rounded-lg disabled:opacity-60"
            disabled={isGeneratingPayroll || !cutoffRule || !payrollEditable}
            title={
              payrollEditable
                ? undefined
                : `Payroll is ${payrollStatusLabel(payrollRun?.status).toLowerCase()} -- return it for correction to generate again`
            }
            onClick={handleGeneratePayroll}
          >
            {isGeneratingPayroll
              ? "Saving..."
              : payrollRun && payrollRun.status !== "DRAFT"
                ? "Generate Again"
                : "Generate Payroll"}
          </button>
          )}

          {canPrepare && payrollEditable && payrollRun && payrollRun.status !== "DRAFT" && (
            <button
              type="button"
              className="rounded-lg border border-danger/40 px-4 text-danger transition hover:bg-danger/10 disabled:opacity-60"
              disabled={isDiscarding || isGeneratingPayroll}
              title="Take back this cutoff's cash advance and trip charge deductions (e.g. after a test)"
              onClick={handleDiscardDeductions}
            >
              {isDiscarding ? "Discarding..." : "Discard deductions"}
            </button>
          )}

          <button
            className="bg-green-600 text-white px-4 rounded-lg hover:bg-green-700 transition disabled:opacity-60"
            disabled={isExporting}
            onClick={handleExportExcel}
          >
            {isExporting ? "Saving..." : "Export Excel"}
          </button>

          {/* Payslips for everyone only once the run is Paid. */}
          {payrollRun?.status === "PAID" && (
            <button
              type="button"
              className="bg-violet-600 text-white px-4 rounded-lg hover:bg-violet-700 transition disabled:cursor-not-allowed disabled:bg-violet-300"
              onClick={() => setSelectedPayslips(payrollRows)}
              disabled={payrollRows.length === 0}
            >
              Generate Bulk Payslips
            </button>
          )}

          {canRelease &&
            (() => {
              const selectedRows = payrollRows.filter((row) =>
                releaseSelection.has(releaseKeyOf(row)),
              );
              const unreleased = payrollRows.filter((row) => !releases[releaseKeyOf(row)]);
              return (
                <>
                  <button
                    type="button"
                    className="rounded-lg bg-emerald-600 px-4 text-white transition hover:bg-emerald-700 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={Boolean(bulkRelease) || selectedRows.length === 0}
                    onClick={() => releaseMany(selectedRows, "selected")}
                  >
                    Release selected ({selectedRows.length})
                  </button>
                  <button
                    type="button"
                    className="rounded-lg border border-emerald-600 px-4 text-emerald-600 transition hover:bg-emerald-600/10 disabled:cursor-not-allowed disabled:opacity-50"
                    disabled={Boolean(bulkRelease) || unreleased.length === 0}
                    onClick={() => releaseMany(unreleased, "everyone not released yet")}
                  >
                    {bulkRelease
                      ? `Releasing ${bulkRelease.done}/${bulkRelease.total}...`
                      : `Release all (${unreleased.length})`}
                  </button>
                </>
              );
            })()}
        </div>
      </div>

      {!previewOnly && cutoffKey && department && (
        <PayrollStatusBar
          run={payrollRun}
          department={department}
          cutoffPeriod={cutoffKey}
          onChange={(run) => setPayrollRun(run)}
        />
      )}

      {/* Deductions step (at Generated, on the snapshot). */}
      {!previewOnly && payrollRun?.status === "GENERATED" && showSnapshot && snapshot?.rows && (
        <DeductionsStep
          rows={snapshot.rows}
          run={payrollRun}
          department={department}
          cutoffPeriod={cutoffKey}
          onSaved={async (run, reloadSnapshot) => {
            setPayrollRun(run);
            if (reloadSnapshot) setSnapshot(await getPayRunSnapshot(department, cutoffKey));
          }}
        />
      )}

      {/* Contributions step: SSS / PhilHealth / Pag-IBIG / tax only. */}
      {!previewOnly && ["CONTRIBUTIONS", "HEAD_REVIEW"].includes(payrollRun?.status) && snapshot?.rows && (
        <GovContributionsStep
          rows={snapshot.rows}
          editable={Boolean(payrollRun?.can_edit_contributions)}
          department={department}
          cutoffPeriod={cutoffKey}
          onSaved={async (run) => {
            setPayrollRun(run);
            setSnapshot(await getPayRunSnapshot(department, cutoffKey));
          }}
        />
      )}

      <div className="bg-primary/10 border border-primary/20 rounded-xl p-3 sm:p-4">
        <div className="grid grid-cols-2 md:grid-cols-4 gap-3 sm:gap-4">
          <div>
            <p className="text-xs text-fg-subtle">
              {selectedGroup ? "Payroll Group" : "Department"}
            </p>

            <p className="font-semibold text-sm sm:text-base">{department}</p>
            {selectedGroup && (
              <p className="text-[11px] text-fg-subtle">
                {selectedGroup.departments.join(", ")}
                {selectedGroup.payroll_type ? ` (${selectedGroup.payroll_type})` : ""}
              </p>
            )}
          </div>

          <div>
            <p className="text-xs text-fg-subtle">Payroll Type</p>

            <p className="font-semibold text-sm sm:text-base">
              {activePeriod.payrollType}
            </p>
          </div>

          <div>
            <p className="text-xs text-fg-subtle">Cutoff Period</p>

            <p className="font-semibold text-sm sm:text-base">
              {activePeriod.cutoffStart} → {activePeriod.cutoffEnd}
            </p>
          </div>

          <div>
            <p className="text-xs text-fg-subtle">Payout Date</p>

            <p className="font-semibold text-sm sm:text-base text-green-700">
              {activePeriod.payoutDate}
            </p>
          </div>
        </div>
      </div>

      {/* SUMMARY */}
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3 sm:gap-4">
        <div className="bg-surface border border-border rounded-xl p-3 sm:p-4">
          <p className="text-xs sm:text-sm text-fg-subtle">Employees</p>

          <h2 className="text-lg sm:text-2xl font-bold">
            {summary.employees}
          </h2>
        </div>

        <div className="bg-surface border border-border rounded-xl p-3 sm:p-4">
          <p className="text-xs sm:text-sm text-fg-subtle">
            Total Regular Hours
          </p>

          <h2 className="text-lg sm:text-2xl font-bold">
            {summary.totalRegularHours.toFixed(2)}
          </h2>
        </div>

        <div className="bg-surface border border-border rounded-xl p-3 sm:p-4">
          <p className="text-xs sm:text-sm text-fg-subtle">OT Hours</p>

          <h2 className="text-lg sm:text-2xl font-bold">
            {summary.totalOT.toFixed(2)}
          </h2>
        </div>

        <div className="bg-surface border border-border rounded-xl p-3 sm:p-4">
          <p className="text-xs sm:text-sm text-fg-subtle">Gross Payroll</p>

          <h2 className="text-lg sm:text-2xl font-bold text-green-700">
            ₱
            {summary.totalGross.toLocaleString(undefined, {
              minimumFractionDigits: 2,
            })}
          </h2>
        </div>

        <div className="bg-surface border border-border rounded-xl p-3 sm:p-4">
          <p className="text-xs sm:text-sm text-fg-subtle">Net Payroll</p>

          <h2 className="text-lg sm:text-2xl font-bold text-blue-700">
            ₱
            {summary.totalNet.toLocaleString(undefined, {
              minimumFractionDigits: 2,
            })}
          </h2>
        </div>

        <div
          className="bg-surface border border-border rounded-xl p-3 sm:p-4"
          title="Approved Incentive Runs paid with this payroll — separate from gross / net"
        >
          <p className="text-xs sm:text-sm text-fg-subtle">Incentives (separate)</p>

          <h2 className="text-lg sm:text-2xl font-bold text-primary">
            ₱
            {summary.totalIncentives.toLocaleString(undefined, {
              minimumFractionDigits: 2,
            })}
          </h2>
          {summary.totalReimbursements > 0 && (
            <p className="text-[11px] text-fg-subtle">
              + Reimbursements ₱
              {summary.totalReimbursements.toLocaleString(undefined, {
                minimumFractionDigits: 2,
              })}
            </p>
          )}
          <p className="text-[11px] text-fg-subtle">
            Take-home ₱
            {(
              summary.totalNet +
              summary.totalIncentives +
              summary.totalReimbursements
            ).toLocaleString(undefined, {
              minimumFractionDigits: 2,
            })}
          </p>
        </div>
      </div>

      {/* TABLE */}
      <div className="bg-surface border border-border rounded-xl overflow-hidden">
        {loading || (attendanceLoading && !showSnapshot) ? (
          <div className="flex flex-col items-center justify-center gap-3 p-16">
            <TailSpin
              visible
              height="60"
              width="60"
              color="#2563eb"
              ariaLabel="loading-payroll"
            />
            <p className="text-sm text-fg-muted">Loading payroll data...</p>
          </div>
        ) : (
          <div className="overflow-auto max-h-[70vh]">
            <table
              className="
                min-w-550 w-full
                text-xs sm:text-sm
                [&_th]:px-2 [&_th]:py-2 [&_td]:px-2 [&_td]:py-2
                sm:[&_th]:px-4 sm:[&_th]:py-3 sm:[&_td]:px-4 sm:[&_td]:py-3
                whitespace-nowrap
              "
            >
              <thead className={`sticky top-0 z-30 ${TABLE_HEAD_STICKY}`}>
                <tr>
                  <th className="sticky left-0 z-20 bg-surface-hover px-4 py-3 text-left min-w-55">
                    {canRelease ? (
                      <label className="flex cursor-pointer items-center gap-2">
                        <input
                          type="checkbox"
                          className="h-4 w-4 accent-emerald-600"
                          title="Select everyone for Release selected"
                          checked={
                            payrollRows.length > 0 &&
                            payrollRows.every((row) => releaseSelection.has(releaseKeyOf(row)))
                          }
                          onChange={(e) =>
                            setReleaseSelection(
                              e.target.checked
                                ? new Set(payrollRows.map(releaseKeyOf))
                                : new Set(),
                            )
                          }
                        />
                        Employee
                      </label>
                    ) : (
                      "Employee"
                    )}
                  </th>

                  <th className="px-4 py-3">Trip Profile</th>

                  <th className="px-4 py-3 text-left">
                    {tripPaid(department) ? "Trips" : "Days Worked"}
                  </th>

                  <th className="px-4 py-3 text-left">Daily Rate</th>

                  <th className="px-4 py-3 text-left">Payroll Type</th>

                  <th className="px-4 py-3 text-left">Regular Hours</th>

                  <th className="px-4 py-3 text-left">Undertime</th>

                  <th className="px-4 py-3 text-left">UT Deduction</th>

                  <th className="px-4 py-3 text-left">OT</th>
                  <th className="px-4 py-3 text-left">Approved OT</th>

                  <th className="px-4 py-3 text-left">OT Status</th>

                  <th
                    className="px-4 py-3 text-left"
                    title="Overtime the employee filed for this cutoff (approved by their head / still pending). Hover a value for each request."
                  >
                    Filed OT
                  </th>

                  <th className="px-4 py-3 text-left">Semi-Monthly Basic</th>

                  <th className="px-4 py-3 text-left">
                    Semi-Monthly Allowance
                  </th>

                  <th className="px-4 py-3 text-left">Absent</th>

                  <th className="px-4 py-3 text-left">
                    Half Day Deduction
                  </th>

                  <th className="px-4 py-3 text-left">Tardiness Deduction</th>

                  <th className="px-4 py-3 text-left">UT Deduction</th>

                  <th className="px-4 py-3 text-left">Adjusted Basic</th>

                  <th className="px-4 py-3 text-left">OT Pay</th>

                  <th className="px-4 py-3 text-left">SH Pay</th>

                  <th className="px-4 py-3 text-left">RH Pay</th>

                  <th className="px-4 py-3 text-left" title="Rest day worked (e.g. Sunday), 130%">
                    RD Pay
                  </th>

                  <th className="px-4 py-3 text-left">Leave Pay</th>

                  <th className="px-4 py-3 text-left">Others</th>

                  <th className="px-4 py-3 text-left">Gross Pay</th>

                  <th className="px-4 py-3 text-left">SSS</th>

                  <th className="px-4 py-3 text-left">PhilHealth</th>

                  <th className="px-4 py-3 text-left">Pag-IBIG</th>

                  <th className="px-4 py-3 text-left">WHT</th>

                  <th className="px-4 py-3 text-left">SSS Loan</th>

                  <th
                    className="px-4 py-3 text-left"
                    title="From Finance -> Loan Amortization"
                  >
                    Pag-IBIG Loan
                  </th>

                  <th className="px-4 py-3 text-left">Cash Advance</th>

                  <th
                    className="px-4 py-3 text-left"
                    title="Shortages and accidents from Trip Management -> Trip Charges"
                  >
                    Trip Charges
                  </th>

                  <th className="px-4 py-3 text-left">Personal Ded.</th>

                  <th className="px-4 py-3 text-left">Net Pay</th>

                  <th
                    className="px-4 py-3 text-left"
                    title="Approved Incentive Runs paid with this payroll — separate from gross / net"
                  >
                    Incentives (separate)
                  </th>

                  <th
                    className="px-4 py-3 text-left"
                    title="Trip Expenses reimbursements paid with this payroll -- separate from gross / net"
                  >
                    Reimbursements
                  </th>

                  <th className="px-4 py-3 text-left">Take-home</th>

                  <th className="px-4 py-3 text-left">Status</th>

                  <th className="px-4 py-3 text-left" title="Scheduled working days in this cutoff that have an attendance record (present, absent, leave...), out of all scheduled days so far">
                    Days (recorded / scheduled)
                  </th>
                  <th className="px-4 py-3 text-left">Missing Timeout</th>
                  <th className="px-4 py-3 text-left">Warnings</th>
                  <th className="px-4 py-3 text-left">Actions</th>
                </tr>
              </thead>

              <tbody>
                {paginatedPayrollRows.map((row) => (
                  <tr key={row.employee.adjId ?? row.employee.id} className="border-t border-border">
                    <td className="sticky left-0 z-10 bg-surface px-4 py-3 min-w-55 border-r border-border">
                      {canRelease && (
                        <input
                          type="checkbox"
                          className="mr-2 h-4 w-4 align-middle accent-emerald-600"
                          checked={releaseSelection.has(releaseKeyOf(row))}
                          onChange={() => toggleReleaseRow(row)}
                        />
                      )}
                      {row.employee.first_name} {row.employee.last_name}
                      {row.employee._segment && (
                        <div
                          className="mt-1 text-[11px] font-medium text-warning"
                          title={`Also paid: ${row.employee._segment.others.join(", ")}`}
                        >
                          {row.employee._segment.from.slice(5)} to {row.employee._segment.to.slice(5)} only
                          {row.employee._segment.is_last ? "" : " · contributions in the later part"}
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      {row.isTripBasedEmployee
                        ? row.tripBreakdown?.[0]?.trip_rate_profile || "-"
                        : "-"}
                    </td>

                    <td className="px-4 py-3">
                      {row.isTripBasedEmployee
                        ? row.totalTrips
                        : row.daysWorked}
                    </td>

                    <td className="px-4 py-3">
                      ₱{row.dailyRate.toFixed(2)}
                      {row.isMonthlyRateType && (
                        <div className="text-xs text-fg-subtle">
                          (₱{row.monthlyBasic?.toLocaleString()}/mo ÷ 313)
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3">{row.payrollType}</td>
                    <td className="px-4 py-3">
                      {row.isTripBasedEmployee
                        ? `${row.totalTrips} Trips`
                        : row.regularHours.toFixed(2)}
                    </td>

                    <td className="px-4 py-3 text-red-600 font-medium">
                      {row.isTripBasedEmployee
                        ? "--"
                        : row.undertimeHours.toFixed(2)}
                    </td>

                    <td className="px-4 py-3">
                      {row.undertimeDeduction.toFixed(2)}
                    </td>

                    <td className="px-4 py-3">
                      {row.isTripBasedEmployee ? "--" : row.otHours.toFixed(2)}
                      {row.headApprovedOTHours > 0 && (
                        <div className="text-xs text-fg-subtle">
                          Head-approved: {row.headApprovedOTHours.toFixed(2)}
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      {row.approvedOTHours.toFixed(2)}
                    </td>

                    <td className="px-4 py-3">{row.otStatus}</td>

                    <td className="px-4 py-3">
                      <FiledOvertimeBadge requests={filedOvertimeByEmployee[row.employee?.id] || []} />
                    </td>

                    {/* Basic */}
                    <td className="px-4 py-3">
                      {row.isTripBasedEmployee
                        ? "--"
                        : `₱${row.semiMonthlyBasic.toFixed(2)}`}
                    </td>

                    {/* Allowance */}
                    <td className="px-4 py-3">
                      {row.isTripBasedEmployee
                        ? "--"
                        : `₱${row.semiMonthlyAllowance.toFixed(2)}`}
                    </td>

                    {/* Total Basic */}
                    {/* <td className="px-4 py-3 font-semibold text-blue-700">
                      {row.isTripBasedEmployee
                        ? "--"
                        : `₱${row.totalBasicPay.toFixed(2)}`}
                    </td> */}

                    {/* Absent */}
                    <td className="px-4 py-3 text-red-600">
                      {row.isTripBasedEmployee
                        ? "--"
                        : `₱${row.absentDeduction.toFixed(2)}`}
                    </td>

                    {/* Half Day Deduction */}
                    <td className="px-4 py-3 text-red-600">
                      {row.isTripBasedEmployee ? (
                        "--"
                      ) : (
                        <>
                          ₱{row.halfDayAbsentDeduction.toFixed(2)}
                          {row.halfDayAbsentDeduction > 0 && (
                            <div className="text-xs text-fg-subtle">
                              ({(row.firstHalfAbsentHours + row.secondHalfAbsentHours).toFixed(2)}{" "}
                              hrs × ₱{row.hourlyRate.toFixed(2)}/hr)
                            </div>
                          )}
                        </>
                      )}
                    </td>

                    {/* Tardiness */}
                    <td className="px-4 py-3 text-red-600">
                      {row.isTripBasedEmployee
                        ? "--"
                        : `₱${row.tardinessDeduction.toFixed(2)}`}
                    </td>

                    {/* Undertime */}
                    <td className="px-4 py-3 text-red-600">
                      {row.isTripBasedEmployee
                        ? "--"
                        : `₱${row.undertimeDeduction.toFixed(2)}`}
                    </td>

                    {/* Adjusted Basic */}
                    <td className="px-4 py-3 font-semibold">
                      {row.isTripBasedEmployee
                        ? "--"
                        : `₱${row.adjustedBasicPay.toFixed(2)}`}
                    </td>

                    {/* OT */}
                    <td className="px-4 py-3">
                      {row.isTripBasedEmployee
                        ? "--"
                        : `₱${row.otPay.toFixed(2)}`}
                    </td>

                    {/* SH */}
                    <td className="px-4 py-3">
                      {row.isTripBasedEmployee
                        ? "--"
                        : `₱${row.shPay.toFixed(2)}`}
                    </td>

                    {/* RH */}
                    <td className="px-4 py-3">
                      {row.isTripBasedEmployee
                        ? "--"
                        : `₱${row.rhPay.toFixed(2)}`}
                    </td>

                    {/* RD -- rest day worked, 130% */}
                    <td className="px-4 py-3 whitespace-nowrap">
                      {row.isTripBasedEmployee ? (
                        "--"
                      ) : (
                        <>
                          ₱{(row.restDayPay || 0).toFixed(2)}
                          {row.restDayHours > 0 && (
                            <span className="block text-xs text-fg-subtle">
                              {row.restDayHours.toFixed(2)} hrs · {row.restDaysWorked}{" "}
                              {row.restDaysWorked === 1 ? "day" : "days"}
                            </span>
                          )}
                        </>
                      )}
                    </td>

                    {/* Leave */}
                    <td className="px-4 py-3">
                      {row.isTripBasedEmployee
                        ? "--"
                        : `₱${row.leavePay.toFixed(2)}`}
                    </td>

                    {/* Others */}
                    <td className="min-w-[10rem] px-4 py-3 align-top">
                      {payrollEditable ? (
                        <div className="flex w-36 flex-col gap-1">
                          <input
                            type="number"
                            min="0"
                            aria-label={`Others for ${row.employee.first_name || "employee"}`}
                            className="block w-full border border-border rounded px-2 py-1 text-sm bg-surface text-fg"
                            value={row.others || ""}
                            placeholder="0"
                            onChange={(e) =>
                              updateAdjustment(
                                row.employee.adjId ?? row.employee.id,
                                activePeriod,
                                "others",
                                e.target.value,
                              )
                            }
                            onBlur={() => persistOthers(row)}
                          />
                          <input
                            type="text"
                            maxLength={200}
                            aria-label="What the Others amount is for"
                            className="block w-full border border-border rounded px-2 py-1 text-[11px] bg-surface text-fg"
                            value={row.othersNote || ""}
                            placeholder="What for? e.g. Bonus"
                            onChange={(e) =>
                              updateAdjustment(
                                row.employee.adjId ?? row.employee.id,
                                activePeriod,
                                "othersNote",
                                e.target.value,
                              )
                            }
                            onBlur={() => persistOthers(row)}
                          />
                        </div>
                      ) : row.others ? (
                        <div className="w-32">
                          <span className="font-medium">₱{Number(row.others).toFixed(2)}</span>
                          {row.othersNote && (
                            <span className="block text-[11px] text-fg-subtle">{row.othersNote}</span>
                          )}
                        </div>
                      ) : (
                        <span
                          title={
                            runEditable
                              ? "Click Edit & regenerate to add Others"
                              : "Payroll can't be changed at this step"
                          }
                        >
                          --
                        </span>
                      )}
                    </td>

                    {/* Gross */}
                    <td className="px-4 py-3 font-semibold text-green-700">
                      ₱{row.grossPay.toFixed(2)}
                    </td>

                    <td className="px-4 py-3">
                      {row.isTripBasedEmployee && !Number(row.sssDeduction) ? (
                        "--"
                      ) : (
                        <div>
                          <input
                            disabled title="Set at the Contributions step"
                            type="number"
                            className="w-24 border border-border rounded px-2 py-1 text-sm bg-surface text-fg"
                            value={row.sssDeduction || ""}
                            placeholder="0"
                            onChange={(e) =>
                              updateAdjustment(
                                row.employee.adjId ?? row.employee.id,
                                activePeriod,
                                "sssDeduction",
                                e.target.value,
                              )
                            }
                          />
                          {row.sssBracket && (
                            <p
                              className="mt-1 whitespace-nowrap text-[10px] text-fg-subtle"
                              title={`${row.sssBasisKind === "gross" ? "Gross pay" : "Base pay"} ₱${Number(row.sssBase ?? row.grossPay).toFixed(2)} falls in the SSS range ${formatSSSRange(row.sssBracket)}, which is ₱${row.sssBracket.employeeDeduction.toFixed(2)}.`}
                            >
                              {formatSSSRange(row.sssBracket)}
                              {row.sssComputed > 0 &&
                              Number(row.sssDeduction || 0) !== row.sssComputed
                                ? ` · table ₱${row.sssComputed.toFixed(2)} (edited)`
                                : ""}
                            </p>
                          )}
                        </div>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      {row.isTripBasedEmployee && !Number(row.philhealthDeduction) ? (
                        "--"
                      ) : (
                        <input
                          disabled title="Set at the Contributions step"
                          type="number"
                          className="w-20 border border-border rounded px-2 py-1 text-sm bg-surface text-fg"
                          value={row.philhealthDeduction || ""}
                          placeholder="0"
                          onChange={(e) =>
                            updateAdjustment(
                              row.employee.adjId ?? row.employee.id,
                              activePeriod,
                              "philhealthDeduction",
                              e.target.value,
                            )
                          }
                        />
                      )}
                      {row.philhealthNote && (
                        <p
                          className="mt-1 max-w-[11rem] text-[10px] leading-tight text-fg-subtle"
                          title={row.philhealthNote}
                        >
                          MBS ₱{Number(row.philhealthBase || 0).toFixed(2)}
                          {row.philhealthComputed > 0 &&
                          Number(row.philhealthDeduction || 0) !== row.philhealthComputed
                            ? ` · table ₱${row.philhealthComputed.toFixed(2)} (edited)`
                            : ""}
                        </p>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      {row.isTripBasedEmployee && !Number(row.pagibigDeduction) ? (
                        "--"
                      ) : (
                        <input
                          disabled title="Set at the Contributions step"
                          type="number"
                          className="w-20 border border-border rounded px-2 py-1 text-sm bg-surface text-fg"
                          value={row.pagibigDeduction || ""}
                          placeholder="0"
                          onChange={(e) =>
                            updateAdjustment(
                              row.employee.adjId ?? row.employee.id,
                              activePeriod,
                              "pagibigDeduction",
                              e.target.value,
                            )
                          }
                        />
                      )}
                    </td>

                    <td className="px-4 py-3">
                      {row.isTripBasedEmployee && !Number(row.withholdingTax) ? (
                        "--"
                      ) : (
                        <input
                          disabled title="Set at the Contributions step"
                          type="number"
                          className="w-20 border border-border rounded px-2 py-1 text-sm bg-surface text-fg"
                          value={row.withholdingTax || ""}
                          placeholder="0"
                          onChange={(e) =>
                            updateAdjustment(
                              row.employee.adjId ?? row.employee.id,
                              activePeriod,
                              "withholdingTax",
                              e.target.value,
                            )
                          }
                        />
                      )}
                    </td>

                    {[
                      ["sssLoan", "SSS loan"],
                      ["pagibigLoan", "Pag-IBIG loan"],
                    ].map(([key, label]) => (
                      <td key={key} className="px-4 py-3">
                        <input
                          disabled
                          title="Set in the Deductions panel (Finance -> Loan Amortization)"
                          aria-label={label}
                          type="number"
                          className="w-20 border border-border rounded px-2 py-1 text-sm bg-surface text-fg"
                          value={row[key] || ""}
                          placeholder="0"
                          readOnly
                        />
                        {row[`${key}BalanceBefore`] != null && (
                          <p
                            className="mt-1 text-[11px] text-fg-subtle"
                            title={`${label} left before this cutoff -> after this deduction`}
                          >
                            Bal ₱{row[`${key}BalanceBefore`].toFixed(2)} → ₱
                            {row[`${key}BalanceAfter`].toFixed(2)}
                          </p>
                        )}
                      </td>
                    ))}

                    <td className="px-4 py-3">
                      <input
                        disabled title="Set in the Deductions panel"
                        type="number"
                        min="0"
                        className="w-24 border border-border rounded px-2 py-1 text-sm bg-surface text-fg"
                        value={row.cashAdvance || ""}
                        placeholder="0"
                        onChange={(e) =>
                          updateAdjustment(
                            row.employee.adjId ?? row.employee.id,
                            activePeriod,
                            "cashAdvance",
                            e.target.value,
                          )
                        }
                      />
                      {row.cashAdvanceBalanceBefore != null && (
                        <p
                          className="mt-1 text-[11px] text-fg-subtle"
                          title="Cash advance owed before this cutoff -> after this deduction"
                        >
                          Bal ₱{row.cashAdvanceBalanceBefore.toFixed(2)} → ₱
                          {row.cashAdvanceBalanceAfter.toFixed(2)}
                        </p>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      <input
                        disabled title="Set in the Deductions panel"
                        type="number"
                        min="0"
                        className="w-24 border border-border rounded px-2 py-1 text-sm bg-surface text-fg"
                        value={row.tripCharge || ""}
                        placeholder="0"
                        onChange={(e) =>
                          updateAdjustment(
                            row.employee.adjId ?? row.employee.id,
                            activePeriod,
                            "tripCharge",
                            e.target.value,
                          )
                        }
                      />
                      {row.tripChargeBalanceBefore != null && (
                        <p
                          className="mt-1 text-[11px] text-fg-subtle"
                          title="Trip charges owed before this cutoff -> after this deduction"
                        >
                          Bal ₱{row.tripChargeBalanceBefore.toFixed(2)} → ₱
                          {row.tripChargeBalanceAfter.toFixed(2)}
                        </p>
                      )}
                      {row.tripCharge > row.grossPay * 0.2 && (
                        <p
                          className="mt-1 text-[11px] font-semibold text-warning"
                          title="Loss or damage deductions are generally limited to 20% of wages. Please check with HR."
                        >
                          Over 20% of pay
                        </p>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      {row.isTripBasedEmployee ? (
                        "--"
                      ) : (
                        <input
                          disabled title="Set in the Deductions panel"
                          type="number"
                          className="w-24 border border-border rounded px-2 py-1 text-sm bg-surface text-fg"
                          value={row.personalDeduction || ""}
                          placeholder="0"
                          onChange={(e) =>
                            updateAdjustment(
                              row.employee.adjId ?? row.employee.id,
                              activePeriod,
                              "personalDeduction",
                              e.target.value,
                            )
                          }
                        />
                      )}
                    </td>

                    <td className="px-4 py-3 font-semibold text-blue-700">
                      ₱{row.netPay.toFixed(2)}
                    </td>

                    {/* Incentives (separate) */}
                    <td
                      className="px-4 py-3 text-primary"
                      title={row.incentiveLines
                        .map(
                          (line) =>
                            `${line.run_name} · ${line.program_name}: ₱${Number(line.amount).toFixed(2)} (${line.status.toLowerCase()})`,
                        )
                        .join("\n")}
                    >
                      {row.incentivesPay ? `₱${row.incentivesPay.toFixed(2)}` : "--"}
                    </td>

                    {/* Trip Expenses reimbursements (separate) */}
                    <td
                      className="px-4 py-3 text-primary"
                      title={row.reimbursementLines
                        .map((line) => `${line.label}: ₱${Number(line.amount).toFixed(2)}`)
                        .join("\n")}
                    >
                      {row.reimbursementsPay ? `₱${row.reimbursementsPay.toFixed(2)}` : "--"}
                    </td>

                    <td className="px-4 py-3 font-semibold">
                      ₱{(row.netPay + row.incentivesPay + row.reimbursementsPay).toFixed(2)}
                    </td>

                    <td className="px-4 py-3">
                      {row.needsOTApproval ? (
                        <span className="px-2 py-1 rounded-full text-xs bg-warning/15 text-warning">
                          Needs OT Approval
                        </span>
                      ) : (
                        <span className="px-2 py-1 rounded-full text-xs bg-success/15 text-success">
                          Ready
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      {row.isTripBasedEmployee ? (
                        <span className="text-xs text-fg-subtle">{noScheduleLabel}</span>
                      ) : !row.completeness?.hasSchedule ? (
                        <span className="text-xs text-fg-subtle">No schedule</span>
                      ) : (
                        <span
                          title={[
                            row.completeness.missingDates.length
                              ? `No record: ${formatMissingDates(row.completeness.missingDates)}`
                              : "Every scheduled day has a record",
                            row.completeness.holidayDates.length
                              ? `Holidays (not counted): ${formatMissingDates(row.completeness.holidayDates)}`
                              : "",
                          ]
                            .filter(Boolean)
                            .join(" · ")}
                          className={`rounded-full px-2 py-0.5 text-xs font-semibold ${
                            row.completeness.missingDates.length
                              ? "bg-danger/15 text-danger"
                              : "bg-success/15 text-success"
                          }`}
                        >
                          {row.completeness.recordedDays}/{row.completeness.expectedDays}
                        </span>
                      )}
                      {!row.isTripBasedEmployee &&
                        row.completeness?.holidayDates.length > 0 && (
                        <p
                          className="mt-1 text-[11px] text-fg-subtle"
                          title={`Holidays (not counted): ${formatMissingDates(row.completeness.holidayDates)}`}
                        >
                          +{row.completeness.holidayDates.length} holiday
                          {row.completeness.holidayDates.length === 1 ? "" : "s"} (
                          {formatMissingDates(row.completeness.holidayDates)})
                        </p>
                      )}
                    </td>

                    <td>
                      {row.isTripBasedEmployee ? "--" : row.missingTimeouts}
                    </td>

                    <td className="px-4 py-3">
                      {row.warnings.length > 0 ? (
                        <div className="space-y-1">
                          {row.warnings.map((warning, index) => (
                            <div key={index} className="text-xs text-danger">
                              ⚠ {warning}
                            </div>
                          ))}
                        </div>
                      ) : (
                        <span className="text-success text-xs">
                          No Issues
                        </span>
                      )}
                    </td>

                    <td className="px-4 py-3">
                      <div className="flex gap-2 flex-wrap">
                        <button
                          className="px-3 py-1 rounded-lg bg-blue-600 text-white text-xs"
                          onClick={() => setSelectedPayroll(row)}
                        >
                          View Details
                        </button>

                        <button
                          className="px-3 py-1 rounded-lg bg-violet-600 text-white text-xs hover:bg-violet-700 disabled:opacity-60"
                          disabled={savingPayslipFor === row.employee.id}
                          onClick={() => handleGeneratePayslip(row)}
                        >
                          {savingPayslipFor === row.employee.id
                            ? "Saving..."
                            : "Generate Payslip"}
                        </button>

                        {releasable &&
                          (() => {
                            const released = releases[releaseKeyOf(row)];
                            const busy = releasingKey === releaseKeyOf(row);
                            return (
                              <>
                                {released && (
                                  <span
                                    className="self-center rounded-lg bg-success/15 px-2 py-1 text-xs font-semibold text-success"
                                    title={`Released ${new Date(released.released_at).toLocaleString()}${
                                      released.released_by ? ` by ${released.released_by}` : ""
                                    }`}
                                  >
                                    Released {new Date(released.released_at).toLocaleDateString()}
                                  </span>
                                )}
                                {canRelease && (
                                  <button
                                    className={`px-3 py-1 rounded-lg text-xs disabled:opacity-60 ${
                                      released
                                        ? "border border-border text-fg-muted hover:bg-surface-hover"
                                        : "bg-emerald-600 text-white hover:bg-emerald-700"
                                    }`}
                                    disabled={busy}
                                    onClick={() => handleReleasePayslip(row)}
                                  >
                                    {busy ? "Releasing..." : released ? "Release again" : "Release Payslip"}
                                  </button>
                                )}
                              </>
                            );
                          })()}

                        {/* No Approve OT here: OT is approved in Approvals ->
                            Overtime (or per day in View Details). Reverse OT
                            stays so an older HR figure can be cleared. */}
                        {row.otStatus === "Approved" ? (
                          (payrollEditable ? (
                            <button
                            className="px-3 py-1 rounded-lg bg-red-600 text-white text-xs"
                            onClick={() => handleReverseOT(row)}
                          >
                            Reverse OT
                          </button>
                          ) : null)
                        ) : null}
                      </div>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>

            <Pagination
              page={payrollPage}
              totalPages={payrollTotalPages}
              onChange={setPayrollPage}
            />
          </div>
        )}
      </div>
      <PayrollDetailModal
        isOpen={!!selectedPayroll}
        payroll={selectedPayroll}
        activePeriod={activePeriod}
        onClose={() => setSelectedPayroll(null)}
      />
      <PayslipModal
        isOpen={selectedPayslips.length > 0}
        payrolls={selectedPayslips}
        activePeriod={activePeriod}
        limitDownloads
        onClose={() => setSelectedPayslips([])}
      />
    </div>
  );
};

export default PayrollList;
