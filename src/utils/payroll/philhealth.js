// PhilHealth premium (HRIS -> Government Contributions -> PhilHealth).
// Monthly Basic Salary (MBS):
//   Monthly-paid:        monthly basic
//   Daily / weekly-paid: daily rate x factor (313) / 12
//   Per trip:            minimum daily wage x factor / 12
// MBS is kept between the floor and ceiling. Premium = MBS x rate, split
// half employee / half employer. Employee share per pay run: half each
// semi-monthly cutoff; weekly pay runs take the whole month's share in the
// month's last week.

export const PHILHEALTH_DEFAULT = {
  rate: 5,
  floor: 10000,
  ceiling: 100000,
  factor: 313,
  min_wage: 582,
};

const round2 = (n) => Math.round((Number(n) + Number.EPSILON) * 100) / 100;

const toDate = (s) => {
  const [y, m, d] = String(s || "").split("-").map(Number);
  return y ? new Date(y, m - 1, d) : null;
};

// "weekly" (cutoff of 8 days or less) or "semi".
export const cutoffKind = (start, end) => {
  const a = toDate(start);
  const b = toDate(end);
  if (!a || !b) return "semi";
  return (b - a) / 86400000 + 1 <= 8 ? "weekly" : "semi";
};

// Weekly: is this the month's last pay run (the next week ends in a new month)?
const isLastWeekOfMonth = (end) => {
  const b = toDate(end);
  if (!b) return true;
  const next = new Date(b);
  next.setDate(next.getDate() + 7);
  return next.getMonth() !== b.getMonth();
};

/**
 * @param {object} p
 * @param {"monthly"|"daily"|"trip"} p.kind
 * @param {number} p.monthlyBasic  monthly-paid only
 * @param {number} p.dailyRate     daily / weekly-paid only
 * @param {string} p.cutoffStart
 * @param {string} p.cutoffEnd
 * @param {object} p.settings      PHILHEALTH_DEFAULT shape
 */
export function computePhilhealth({ kind, monthlyBasic, dailyRate, cutoffStart, cutoffEnd, settings }) {
  const s = { ...PHILHEALTH_DEFAULT, ...(settings || {}) };
  let mbs;
  let formula;
  if (kind === "monthly") {
    mbs = Number(monthlyBasic || 0);
    formula = `monthly basic ₱${mbs.toFixed(2)}`;
  } else {
    const daily = kind === "trip" ? Number(s.min_wage) : Number(dailyRate || 0);
    mbs = round2((daily * s.factor) / 12);
    formula = `${kind === "trip" ? "min. wage " : ""}${daily} × ${s.factor} ÷ 12 = ₱${mbs.toFixed(2)}`;
  }
  if (mbs <= 0) {
    return { amount: 0, mbs: 0, base: 0, eeMonthly: 0, erMonthly: 0, formula, note: "" };
  }
  const base = Math.min(Math.max(mbs, s.floor), s.ceiling);
  const eeMonthly = round2((base * s.rate) / 100 / 2);
  const capNote =
    base !== mbs ? (base === s.floor ? ` → floor ₱${base.toFixed(2)}` : ` → ceiling ₱${base.toFixed(2)}`) : "";

  let amount;
  let share;
  if (cutoffKind(cutoffStart, cutoffEnd) === "weekly") {
    const last = isLastWeekOfMonth(cutoffEnd);
    amount = last ? eeMonthly : 0;
    share = last ? "whole month (last week)" : "taken in the month's last week";
  } else {
    amount = round2(eeMonthly / 2);
    share = "half per cutoff";
  }
  return {
    amount,
    mbs,
    base,
    eeMonthly,
    erMonthly: eeMonthly,
    formula,
    note: `MBS ${formula}${capNote} · EE ₱${eeMonthly.toFixed(2)}/mo, ${share}`,
  };
}
