import ExcelJS from "exceljs";
import { saveAs } from "file-saver";

const money = (n) => Math.round((Number(n) || 0) * 100) / 100;

// Trip-paid rows (drivers / helpers): split the trip pay from the trip
// breakdown into the sheet's columns, and count the trips.
//   Basic       = basic of each day's 1st trip
//   Allowance   = allowance of the 1st trips
//   Succeeding  = basic of the succeeding trips
//   Others      = the "other" part of any trip (+ the row's own others)
//   RH / SH / Rest Day = the holiday / rest-day premium on trips
// so Adjusted Basic + RH + SH + Rest Day + Others = Gross, as before.
const tripSplit = (row) => {
  const trips = row.tripBreakdown || [];
  if (!trips.length) return null;
  const out = { firstCount: 0, nextCount: 0, basic: 0, allowance: 0, succeeding: 0, other: 0, rh: 0, sh: 0, rest: 0 };
  trips.forEach((t) => {
    const base = Number(t.baseRate ?? t.rate ?? 0);
    const parts = t.rateParts;
    const basic = parts ? Number(parts.basic || 0) : base;
    const allowance = parts ? Number(parts.allowance || 0) : 0;
    const other = parts ? Number(parts.other || 0) : 0;
    if (t.isFirstTrip) {
      out.firstCount += 1;
      out.basic += basic;
      out.allowance += allowance;
    } else {
      out.nextCount += 1;
      out.succeeding += basic;
    }
    out.other += other;
    const premium = Number(t.premium || 0);
    if (premium) {
      const label = String(t.premiumLabel || "");
      if (/regular holiday/i.test(label)) out.rh += premium;
      else if (/special holiday/i.test(label)) out.sh += premium;
      else out.rest += premium;
    }
  });
  Object.keys(out).forEach((k) => {
    if (!k.endsWith("Count")) out[k] = money(out[k]);
  });
  return out;
};

export const exportPayrollExcel = async (
  payrollRows,
  activePeriod,
  department,
  bankTypeById = {},
) => {
  const workbook = new ExcelJS.Workbook();

  workbook.creator = "Tytan HRIS";
  workbook.company = "Tytan Prime Corporation";

  ////////////////////////////////////////////
  // PAYROLL SHEET
  ////////////////////////////////////////////

  const payroll = workbook.addWorksheet("Payroll", {
    views: [
      {
        state: "frozen",
        ySplit: 7,
      },
    ],
  });

  payroll.mergeCells("A1:AF1");

  const title = payroll.getCell("A1");

  title.value = "TYTAN PRIME CORPORATION";

  title.font = {
    bold: true,
    size: 18,
    color: { argb: "FFFFFF" },
  };

  title.fill = {
    type: "pattern",
    pattern: "solid",
    fgColor: {
      argb: "1F4E78",
    },
  };

  title.alignment = {
    horizontal: "center",
  };

  payroll.addRow([]);

  payroll.addRow(["Department", department]);

  payroll.addRow([
    "Payroll Period",
    `${activePeriod.cutoffStart} - ${activePeriod.cutoffEnd}`,
  ]);

  payroll.addRow(["Payout Date", activePeriod.payoutDate]);

  payroll.addRow([]);

  const header = payroll.addRow([
    "Employee",
    "Bank Type",
    "Daily Rate",
    "1st Trips",
    "Succeeding Trips",
    "Basic",
    "Allowance",
    "Succeeding",
    "Total Basic",
    "Absent",
    "UT",
    "Adjusted Basic",
    "OT",
    "RH",
    "SH",
    "Rest Day",
    "Leave",
    "Others",
    "Gross",
    "SSS",
    "PhilHealth",
    "PagIBIG",
    "WHT",
    "SSS Loan",
    "Pag-IBIG Loan",
    "Cash Advance",
    "Trip Charges",
    "Personal",
    "Net Pay",
    "Incentives (separate)",
    "Reimbursements",
    "Take-home",
  ]);

  header.eachCell((cell) => {
    cell.font = {
      bold: true,
      color: {
        argb: "FFFFFF",
      },
    };

    cell.fill = {
      type: "pattern",
      pattern: "solid",
      fgColor: {
        argb: "4472C4",
      },
    };

    cell.alignment = {
      horizontal: "center",
    };

    cell.border = {
      top: { style: "thin" },
      left: { style: "thin" },
      bottom: { style: "thin" },
      right: { style: "thin" },
    };
  });

  payrollRows.forEach((row) => {
    const trip = tripSplit(row);
    const tripTotal = trip ? money(trip.basic + trip.allowance + trip.succeeding) : null;
    payroll.addRow([
      `${row.employee.last_name}, ${row.employee.first_name}`,

      bankTypeById[row.employee.id] || row.employee.bank_type || "",

      row.dailyRate,

      trip ? trip.firstCount : null,

      trip ? trip.nextCount : null,

      trip ? trip.basic : row.semiMonthlyBasic,

      trip ? trip.allowance : row.semiMonthlyAllowance,

      trip ? trip.succeeding : null,

      trip ? tripTotal : row.totalBasicPay,

      row.absentDeduction,

      row.undertimeDeduction,

      // Trip rows: without the premiums and "other" parts (own columns).
      trip ? tripTotal : row.basicPay,

      row.otPay,

      money((row.rhPay || 0) + (trip ? trip.rh : 0)),

      money((row.shPay || 0) + (trip ? trip.sh : 0)),

      money((row.restDayPay || 0) + (trip ? trip.rest : 0)),

      row.leavePay,

      // Others + helper trips (also works as helper) + trips' "other" parts.
      money((row.others || 0) + (row.helperTripsPay || 0) + (trip ? trip.other : 0)),

      row.grossPay,

      row.sssDeduction,

      row.philhealthDeduction,

      row.pagibigDeduction,

      row.withholdingTax,

      row.sssLoan,

      row.pagibigLoan || 0,

      row.cashAdvance,

      row.tripCharge || 0,

      row.personalDeduction,

      row.netPay,

      row.incentivesPay || 0,

      row.reimbursementsPay || 0,

      (row.netPay || 0) + (row.incentivesPay || 0) + (row.reimbursementsPay || 0),
    ]);
  });

  payroll.columns.forEach((column) => {
    column.width = 15;
  });

  payroll.getColumn(1).width = 30;

  ////////////////////////////////////////////
  // Currency
  ////////////////////////////////////////////

  // Money columns (Bank Type is 2; the trip counts, 4 and 5, are plain numbers).
  for (let i = 3; i <= 32; i++) {
    if (i === 4 || i === 5) continue;
    payroll.getColumn(i).numFmt = "₱#,##0.00";
  }
  payroll.getColumn(4).numFmt = "0";
  payroll.getColumn(5).numFmt = "0";

  ////////////////////////////////////////////
  // Attendance Sheet
  ////////////////////////////////////////////

  const attendance = workbook.addWorksheet("Attendance");

  payrollRows.forEach((row) => {
    ////////////////////////////////////

    attendance.addRow([]);

    const employeeRow = attendance.addRow([
      `${row.employee.last_name}, ${row.employee.first_name}`,
    ]);

    employeeRow.font = {
      bold: true,
      size: 14,
    };

    attendance.addRow([]);

    const attendanceHeader = attendance.addRow([
      "Date",

      "Status",

      "Check In",

      "Check Out",

      "Rendered",

      "Regular",

      "OT",

      "UT",
    ]);

    attendanceHeader.eachCell((cell) => {
      cell.font = {
        bold: true,
        color: {
          argb: "FFFFFF",
        },
      };

      cell.fill = {
        type: "pattern",
        pattern: "solid",
        fgColor: {
          argb: "5B9BD5",
        },
      };
    });

    row.records.forEach((record) => {
      attendance.addRow([
        record.attendance_date,

        record.status,

        record.check_in_time_raw,

        record.check_out_time_raw,

        row.renderedHours,

        row.regularHours,

        row.otHours,

        row.undertimeHours,
      ]);
    });

    attendance.addRow([]);
    attendance.addRow([]);
  });

  attendance.columns.forEach((col) => {
    col.width = 18;
  });

  ////////////////////////////////////////////
  // Borders
  ////////////////////////////////////////////

  workbook.eachSheet((sheet) => {
    sheet.eachRow((row) => {
      row.eachCell((cell) => {
        cell.border = {
          top: { style: "thin" },

          left: { style: "thin" },

          bottom: { style: "thin" },

          right: { style: "thin" },
        };
      });
    });
  });

  ////////////////////////////////////////////
  // Download
  ////////////////////////////////////////////

  const buffer = await workbook.xlsx.writeBuffer();

  const formatForFilename = (dateString) => {
    return dateString.replace(/\//g, "-");
  };

  const period = `${formatForFilename(activePeriod.cutoffStart)}_to_${formatForFilename(activePeriod.cutoffEnd)}`;

  const filename = `Payroll_${department}_${period}.xlsx`;

  saveAs(new Blob([buffer]), filename);
};
