import DateInput from "./DateInput";
import { fromISODate, toISODate } from "../../../utils/isoDate";

const inputClass =
  "w-36 rounded-lg border border-border bg-background px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary/30";

const addDays = (iso, days) => {
  const d = fromISODate(iso);
  if (!d) return "";
  d.setDate(d.getDate() + days);
  return toISODate(d);
};

// Date from / Date to (two DateInputs). Values are "YYYY-MM-DD"; "to" can't
// be before "from", and `maxDays` caps the range.
export default function DateRangeFilter({ from, to, onChange, maxDays }) {
  const maxEnd = from && maxDays ? addDays(from, maxDays - 1) : undefined;

  const pickFrom = (d) => {
    if (!d) return;
    let nextTo = to;
    if (!nextTo || nextTo < d) nextTo = d;
    const cap = maxDays ? addDays(d, maxDays - 1) : null;
    if (cap && nextTo > cap) nextTo = cap;
    onChange({ from: d, to: nextTo });
  };

  return (
    <div className="flex flex-wrap items-center gap-2 text-sm text-fg-muted">
      <label className="flex items-center gap-1.5">
        From
        <DateInput value={from} onChange={pickFrom} className={inputClass} />
      </label>
      <label className="flex items-center gap-1.5">
        To
        <DateInput
          value={to}
          onChange={(d) => d && onChange({ from, to: d })}
          min={from}
          max={maxEnd}
          className={inputClass}
        />
      </label>
    </div>
  );
}
