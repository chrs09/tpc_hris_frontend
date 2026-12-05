// DateInput values (src/components/ui/datePicker/DateInput.jsx) to and
// from Date objects, in local time like the native inputs:
// "YYYY-MM-DD" (date), "YYYY-MM" (month), "YYYY-MM-DDTHH:mm" (datetime).
import { fromISODate, toISODate } from "./isoDate";

const pad = (n) => String(n).padStart(2, "0");

export const parseDateValue = (value, mode = "date") => {
  if (!value) return null;
  const s = String(value);
  let d = null;
  if (mode === "month") d = new Date(`${s.slice(0, 7)}-01T00:00:00`);
  else if (mode === "datetime") d = new Date(s.length >= 16 ? s.slice(0, 16) : `${s.slice(0, 10)}T00:00`);
  else d = fromISODate(s.slice(0, 10));
  return d && !Number.isNaN(d.getTime()) ? d : null;
};

export const formatDateValue = (d, mode = "date") => {
  if (!d) return "";
  if (mode === "month") return `${d.getFullYear()}-${pad(d.getMonth() + 1)}`;
  if (mode === "datetime") return `${toISODate(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
  return toISODate(d);
};
