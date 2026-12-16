import {
  LUNCH_BREAK_START_MINUTES,
  MORNING_SHIFT_END_MINUTES,
  AFTERNOON_SHIFT_START_MINUTES,
  toLocalMinutes,
  formatLocalTimeFromMinutes,
  crossesLunchBreak,
  isFirstHalfAbsent,
  isSecondHalfAbsent,
  getExpectedHoursForSchedule,
} from "./attendanceTimeUtils";
import { scheduleTimesForDate } from "./scheduleOverrides";

// =====================================================
// STANDARD ATTENDANCE CALCULATOR
// =====================================================
//
// This function handles the actual time calculation.
//
// Payroll-specific behavior is selected by:
//
// calculateWeeklyHours()
// calculateSemiMonthlyHours()
// calculateMonthlyHours()
//
// =====================================================

// Hours paid as rest-day work in one day (anything past is OT).
export const REST_DAY_MAX_HOURS = 8;

function calculateRestDayHours(checkIn, checkOut) {
  const actualInMinutes = toLocalMinutes(
    checkIn.getUTCHours() * 60 + checkIn.getUTCMinutes(),
  );
  const elapsedMinutes = Math.max(
    Math.round((checkOut.getTime() - checkIn.getTime()) / 60000),
    0,
  );

  let workedMinutes = elapsedMinutes;
  if (crossesLunchBreak(actualInMinutes, actualInMinutes + elapsedMinutes)) {
    workedMinutes -= 60;
  }
  workedMinutes = Math.max(workedMinutes, 0);

  const restDayHours = Math.min(workedMinutes / 60, REST_DAY_MAX_HOURS);
  const overtimeMinutes = workedMinutes - REST_DAY_MAX_HOURS * 60;
  const overtimeHours = overtimeMinutes >= 60 ? Math.floor(overtimeMinutes / 60) : 0;

  return {
    // Shown in the hours columns like any worked day.
    scheduledTimeIn: "--",
    scheduledTimeOut: "--",
    expectedHours: 0,
    renderedHours: Number((elapsedMinutes / 60).toFixed(2)),
    regularHours: Number(restDayHours.toFixed(2)),
    overtimeHours,

    tardinessMinutes: 0,
    tardinessHours: 0,
    undertimeMinutes: 0,
    undertimeHours: 0,

    firstHalfAbsent: false,
    secondHalfAbsent: false,

    // PayrollList keeps these apart from regular hours and pays 130%.
    isRestDay: true,
    restDayHours: Number(restDayHours.toFixed(2)),
  };
}

export function calculateStandardAttendanceHours({
  checkIn,
  checkOut,
  schedule,
  attendanceDate,
}) {
  // ===================================================
  // INVALID INPUT
  // ===================================================

  if (!checkIn || !checkOut || !schedule) {
    return {
      expectedHours: 0,
      renderedHours: 0,
      regularHours: 0,
      overtimeHours: 0,

      tardinessMinutes: 0,
      tardinessHours: 0,

      undertimeMinutes: 0,
      undertimeHours: 0,

      firstHalfAbsent: false,
      secondHalfAbsent: false,

      scheduledTimeIn: "--",
      scheduledTimeOut: "--",
    };
  }

  // ===================================================
  // DETERMINE DAY
  // ===================================================

  // That date's schedule: an approved schedule change, else the weekday's.
  const { inStr: scheduleInStr, outStr: scheduleOutStr } = scheduleTimesForDate(
    schedule,
    attendanceDate,
  );

  // ===================================================
  // NO SCHEDULE THAT DAY = REST DAY WORKED
  // ===================================================
  //
  // The schedule has no time in/out for this weekday (e.g. Sunday), yet
  // the employee clocked in and out. Those hours are paid as rest-day
  // work (130%, see PayrollList), not dropped as 0:
  //
  //   worked = time in -> time out, less the 12-1 lunch when spanned
  //   rest-day hours = worked, up to 8
  //   OT = whole hours past 8 (still needs approval, like any OT)
  //
  // No tardiness / undertime / half-day -- there's no schedule to be
  // late against.
  // ===================================================

  if (!scheduleInStr || !scheduleOutStr) {
    return calculateRestDayHours(checkIn, checkOut);
  }

  // ===================================================
  // SCHEDULE MINUTES
  // ===================================================

  const [inHour, inMinute] = scheduleInStr.split(":").map(Number);

  const [outHour, outMinute] = scheduleOutStr.split(":").map(Number);

  const scheduleInMinutes = toLocalMinutes(inHour * 60 + inMinute);

  const scheduleOutMinutes = toLocalMinutes(outHour * 60 + outMinute);

  const scheduledTimeIn = formatLocalTimeFromMinutes(scheduleInMinutes);

  const scheduledTimeOut = formatLocalTimeFromMinutes(scheduleOutMinutes);

  // ===================================================
  // ACTUAL TIME
  // ===================================================

  // UTC clock + 8 = PH, same as the schedule above (stored on the UTC
  // clock). getUTC*, not get*: the server marks times as UTC ("...Z"), so
  // get* would already be PH and toLocalMinutes would add 8 hours twice.
  const actualInMinutes = toLocalMinutes(
    checkIn.getUTCHours() * 60 + checkIn.getUTCMinutes(),
  );

  let actualOutMinutes = toLocalMinutes(
    checkOut.getUTCHours() * 60 + checkOut.getUTCMinutes(),
  );

  // Worked past midnight on a day schedule (e.g. 08:27 AM -> 02:14 AM the
  // next day): measure the time out from the time-in day instead of by
  // its clock time -- otherwise 02:14 AM reads as "left in the morning"
  // (2nd half absent, 0 regular hours). Past 24:00 here = next day.
  const elapsedMinutes = Math.round((checkOut.getTime() - checkIn.getTime()) / 60000);
  if (
    scheduleOutMinutes > scheduleInMinutes &&
    actualInMinutes + elapsedMinutes >= 1440
  ) {
    actualOutMinutes = actualInMinutes + elapsedMinutes;
  }

  // ===================================================
  // RENDERED HOURS
  // ===================================================
  //
  // Total elapsed time between actual IN and OUT.
  //
  // Lunch is included here.
  //
  // Example:
  //
  // 08:20 AM → 05:49 PM
  //
  // Rendered:
  // approximately 9.48 hours
  //
  // ===================================================

  let renderedHours =
    (checkOut.getTime() - checkIn.getTime()) / (1000 * 60 * 60);

  if (renderedHours < 0) {
    renderedHours = 0;
  }

  // ===================================================
  // DETECT HALF-DAY ABSENCE
  // ===================================================

  // ---------------------------------------------------
  // FIRST HALF ABSENT
  // ---------------------------------------------------
  //
  // Example:
  //
  // 12:40 PM → 05:17 PM
  //
  // Time-in occurs during lunch.
  //
  // Therefore:
  //
  // 08:00 AM → 12:00 PM
  // = FIRST HALF ABSENT
  //
  // 12:00 PM → 01:00 PM
  // = LUNCH
  //
  // 01:00 PM → 05:00 PM
  // = SECOND HALF WORKED
  //
  // ---------------------------------------------------

  const firstHalfAbsent = isFirstHalfAbsent(
    actualInMinutes,
    scheduleInMinutes,
    scheduleOutMinutes,
  );

  // ---------------------------------------------------
  // SECOND HALF ABSENT
  // ---------------------------------------------------
  //
  // Example:
  //
  // 08:00 AM → 12:00 PM
  //
  // Employee completed the morning half
  // but did not work the afternoon.
  //
  // ---------------------------------------------------

  const secondHalfAbsent = isSecondHalfAbsent(
    actualOutMinutes,
    scheduleInMinutes,
    scheduleOutMinutes,
  );

  // ===================================================
  // EXPECTED HOURS
  // ===================================================

  const expectedHours = getExpectedHoursForSchedule(
    scheduleInMinutes,
    scheduleOutMinutes,
  );

  // ===================================================
  // REGULAR HOURS
  // ===================================================

  let regularHours = 0;

  // ---------------------------------------------------
  // CASE 1: FIRST HALF ABSENT
  // ---------------------------------------------------
  //
  // Example:
  //
  // 12:40 PM → 05:17 PM
  //
  // Work starts at 01:00 PM.
  //
  // 01:00 PM → 05:00 PM
  // = 4 regular hours
  //
  // The 12:40 PM → 01:00 PM period is lunch.
  //
  // It is NOT:
  //
  // - regular work
  // - tardiness
  // - undertime
  //
  // ---------------------------------------------------

  if (firstHalfAbsent) {
    // Afternoon work starts at 1:00 PM, or later when they came in after
    // 1:00 (1:13 PM -> 5:00 PM = 3.78 hrs); nothing past the schedule out.
    const secondHalfWorkedMinutes = Math.max(
      Math.min(actualOutMinutes, scheduleOutMinutes) -
        Math.max(actualInMinutes, AFTERNOON_SHIFT_START_MINUTES),
      0,
    );

    const secondHalfScheduledMinutes = Math.max(
      scheduleOutMinutes - AFTERNOON_SHIFT_START_MINUTES,
      0,
    );

    regularHours = Math.min(
      secondHalfWorkedMinutes / 60,
      secondHalfScheduledMinutes / 60,
    );
  }

  // ---------------------------------------------------
  // CASE 2: SECOND HALF ABSENT
  // ---------------------------------------------------
  //
  // Example:
  //
  // 08:00 AM → 12:00 PM
  //
  // Regular = 4 hours
  //
  // No UT because this is an intentional
  // second-half absence.
  //
  // ---------------------------------------------------
  else if (secondHalfAbsent) {
    // The employee worked only the first half.
    // Actual worked time must start from the later of:
    // - scheduled time in
    // - actual time in
    //
    // Example:
    // Schedule: 07:00 AM
    // Time In:  08:27 AM
    // Time Out: 12:00 PM
    //
    // Regular Hours:
    // 08:27 AM → 12:00 PM
    // = 3 hours 33 minutes
    // = 3.55 hours

    const effectiveMorningStart = Math.max(
      actualInMinutes,
      scheduleInMinutes,
    );

    const morningWorkedMinutes = Math.max(
      actualOutMinutes - effectiveMorningStart,
      0,
    );

    const morningScheduledMinutes = Math.max(
      MORNING_SHIFT_END_MINUTES - scheduleInMinutes,
      0,
    );

    regularHours = Math.min(
      morningWorkedMinutes / 60,
      morningScheduledMinutes / 60,
    );
  }

  // ---------------------------------------------------
  // CASE 3
  // NORMAL FULL-DAY ATTENDANCE
  //
  // DO NOT calculate regular hours here yet.
  //
  // We need tardiness and undertime first.
  // They are calculated below.
  // ---------------------------------------------------

  // ===================================================
  // TARDINESS
  // ===================================================
  //
  // IMPORTANT:
  //
  // If employee arrives during lunch:
  //
  // 12:40 PM
  //
  // this is NOT 4h40m tardiness.
  //
  // Their second-half work starts at 1:00 PM.
  //
  // Therefore:
  //
  // 12:40 PM → 1:00 PM = lunch
  // 1:00 PM onward    = work
  //
  // ===================================================

  let tardinessMinutes = 0;

  // ---------------------------------------------------
  // FIRST HALF ABSENCE
  // ---------------------------------------------------

  if (firstHalfAbsent) {
    // Arriving during lunch is not tardiness; arriving after 1:00 PM is
    // late from 1:00 (1:13 PM = 13 mins), the morning being the half-day
    // absence.
    tardinessMinutes = Math.max(actualInMinutes - AFTERNOON_SHIFT_START_MINUTES, 0);
  }

  // ---------------------------------------------------
  // NORMAL LATE ARRIVAL
  // ---------------------------------------------------
  else if (actualInMinutes > scheduleInMinutes) {
    tardinessMinutes = actualInMinutes - scheduleInMinutes;
  }

  tardinessMinutes = Math.max(tardinessMinutes, 0);

  const tardinessHours = Number((tardinessMinutes / 60).toFixed(2));

  // ===================================================
  // UNDERTIME
  // ===================================================

  let undertimeMinutes = 0;

  // ---------------------------------------------------
  // FIRST HALF ABSENCE
  // ---------------------------------------------------
  //
  // 12:40 PM → 05:17 PM
  //
  // The employee completed the second half.
  //
  // Therefore:
  //
  // UT = 0
  //
  // ---------------------------------------------------

  if (firstHalfAbsent) {
    undertimeMinutes = 0;
  }

  // ---------------------------------------------------
  // SECOND HALF ABSENCE
  // ---------------------------------------------------
  //
  // 08:00 AM → 12:00 PM
  //
  // The employee completed the morning half.
  //
  // This is not an undertime deduction.
  //
  // ---------------------------------------------------
  else if (secondHalfAbsent) {
    undertimeMinutes = 0;
  }

  // ---------------------------------------------------
  // NORMAL EARLY-OUT
  // ---------------------------------------------------
  else if (actualOutMinutes < scheduleOutMinutes) {
    undertimeMinutes = scheduleOutMinutes - actualOutMinutes;

    // If the employee leaves before lunch,
    // do not count the lunch hour as UT.

    if (
      crossesLunchBreak(scheduleInMinutes, scheduleOutMinutes) &&
      actualOutMinutes <= LUNCH_BREAK_START_MINUTES
    ) {
      undertimeMinutes -= 60;
    }

    undertimeMinutes = Math.max(undertimeMinutes, 0);
  }

  const undertimeHours = Number((undertimeMinutes / 60).toFixed(2));

  // ===================================================
  // FINAL REGULAR HOURS
  // ===================================================
  //
  // For normal full-day attendance:
  //
  // Expected Hours
  // - Tardiness
  // - Undertime
  // = Payable Regular Hours
  //
  // This is the important correction.
  //
  // Example:
  //
  // Schedule = 08:00 → 17:00
  // Expected = 8.00 hours
  //
  // Time In = 08:20
  // Tardiness = 0.33 hr
  //
  // Regular:
  //
  // 8.00 - 0.33
  // = 7.67 hours
  //
  // We do NOT deduct tardiness again in PayrollList.
  //
  // ===================================================

  if (!firstHalfAbsent && !secondHalfAbsent) {
    const payableRegularHours = Math.max(
      expectedHours - tardinessHours - undertimeHours,
      0,
    );

    regularHours = Number(payableRegularHours.toFixed(2));
  }

  // ===================================================
  // SAFETY LIMIT
  // ===================================================
  //
  // Regular hours should never exceed expected
  // scheduled hours.
  //
  // Overtime is handled separately.
  //
  // ===================================================

  regularHours = Math.min(regularHours, expectedHours);

  // ===================================================
  // OVERTIME
  // ===================================================

  let overtimeHours = 0;

  const overtimeMinutes = actualOutMinutes - scheduleOutMinutes;

  // Only count OT when at least 60 minutes
  // were rendered beyond the scheduled end.
  //
  // Example:
  //
  // 05:49 PM
  // 05:00 PM
  //
  // = 49 minutes
  // = 0 OT
  //
  // 06:18 PM
  // 05:00 PM
  //
  // = 78 minutes
  // = 1 OT hour
  //
  if (overtimeMinutes >= 60) {
    overtimeHours = Math.floor(overtimeMinutes / 60);
  }

  // ===================================================
  // RESULT
  // ===================================================

  return {
    scheduledTimeIn,
    scheduledTimeOut,

    // Scheduled hours for this specific day (varies with the
    // employee's own schedule_template) - used by callers that need
    // to prorate a half-day absence instead of assuming a fixed 4
    // hours (e.g. a 6-hour-shift employee's "half day" is 3 hours).
    expectedHours: Number(expectedHours.toFixed(2)),

    renderedHours: Number(renderedHours.toFixed(2)),

    regularHours: Number(regularHours.toFixed(2)),

    overtimeHours: Number(overtimeHours.toFixed(2)),

    tardinessMinutes,

    tardinessHours,

    undertimeMinutes,

    undertimeHours,

    firstHalfAbsent,

    secondHalfAbsent,
  };
}
