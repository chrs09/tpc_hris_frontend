import { forwardRef, useMemo } from "react";
import DatePicker from "react-datepicker";
import "react-datepicker/dist/react-datepicker.css";
import "./datePicker.css";
import { formatDateValue, parseDateValue } from "../../../utils/dateValue";

// The one date picker for the whole app (in place of <input type="date">,
// "month" and "datetime-local"). Same values as the native inputs, so pages
// keep their state as plain strings:
//   mode "date"      "YYYY-MM-DD"        (default)
//   mode "month"     "YYYY-MM"
//   mode "datetime"  "YYYY-MM-DDTHH:mm"
// onChange gets that string ("" when cleared). `className` styles the
// field like the page's other inputs; a w-full field fills its column.
// The calendar opens in a layer above modals and, on phones, as a centered
// sheet without the keyboard.

const FORMATS = {
  date: { show: "MMM d, yyyy", typed: ["MMM d, yyyy", "MM/dd/yyyy", "M/d/yyyy", "yyyy-MM-dd"], placeholder: "Pick a date" },
  month: { show: "MMM yyyy", typed: ["MMM yyyy", "MM/yyyy", "yyyy-MM"], placeholder: "Pick a month" },
  datetime: {
    show: "MMM d, yyyy h:mm aa",
    typed: ["MMM d, yyyy h:mm aa", "MM/dd/yyyy h:mm aa", "yyyy-MM-dd HH:mm"],
    placeholder: "Pick a date and time",
  },
};

const isPhone = () =>
  typeof window !== "undefined" && window.matchMedia?.("(max-width: 639px)").matches;

// The visible field: a normal input with a calendar icon. On phones it
// takes no keyboard (the calendar sheet does the picking).
const Field = forwardRef(function Field({ phone, ...props }, ref) {
  return <input ref={ref} {...props} inputMode={phone ? "none" : undefined} autoComplete="off" />;
});

export default function DateInput({
  value,
  onChange,
  mode = "date",
  min,
  max,
  disabled = false,
  readOnly = false,
  required = false,
  id,
  name,
  placeholder,
  className = "",
  autoFocus,
  showIcon = true,
  filterDate,
  "aria-label": ariaLabel,
  "aria-describedby": ariaDescribedBy,
}) {
  const fmt = FORMATS[mode] || FORMATS.date;
  const phone = useMemo(() => isPhone(), []);
  const selected = parseDateValue(value, mode);
  const block = /(^|\s)w-full(\s|$)/.test(className);

  return (
    <DatePicker
      selected={selected}
      onChange={(d) => onChange?.(formatDateValue(d, mode))}
      dateFormat={[fmt.show, ...fmt.typed]}
      minDate={parseDateValue(min, mode)}
      maxDate={parseDateValue(max, mode)}
      filterDate={filterDate}
      showMonthYearPicker={mode === "month"}
      showTimeInput={mode === "datetime"}
      timeInputLabel="Time"
      shouldCloseOnSelect={mode !== "datetime"}
      disabled={disabled}
      readOnly={readOnly}
      required={required}
      id={id}
      name={name}
      autoFocus={autoFocus}
      placeholderText={placeholder ?? fmt.placeholder}
      customInput={<Field phone={phone} aria-label={ariaLabel} aria-describedby={ariaDescribedBy} />}
      className={`${className} ${showIcon ? "tytan-date-input" : ""}`}
      wrapperClassName={block ? "tytan-date-block" : "tytan-date-inline"}
      calendarClassName="tytan-datepicker"
      popperPlacement="bottom-start"
      portalId="tytan-datepicker-portal"
      withPortal={phone}
      todayButton={mode === "date" ? "Today" : undefined}
      showPopperArrow={false}
    />
  );
}
