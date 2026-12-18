import React, { useState } from "react";
import { CalendarDays, Eye, List, X } from "lucide-react";
import { statusColors } from "../../constants/statusColors";
import useViewType from "../../hooks/useViewType";
import ImageViewer from "../ui/ImageViewer";

// My attendance as a month-style calendar (default) or the plain list.
// start / end ("YYYY-MM-DD") are the period shown -- a payroll cutoff or a
// month; without them the calendar spans the records' first..last day.

const WEEKDAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];

const formatDate = (value) =>
  new Date(`${value}T00:00:00`).toLocaleDateString("en-US", {
    weekday: "short",
    month: "short",
    day: "numeric",
  });

const iso = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const parseIso = (value) => new Date(`${value}T00:00:00`);
const todayPH = () => new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });

// "08:24 AM" -> "8:24a"
const shortTime = (value) => {
  if (!value || value === "--") return null;
  const m = String(value).match(/(\d{1,2}):(\d{2})\s*([AP])M/i);
  return m ? `${Number(m[1])}:${m[2]}${m[3].toLowerCase()}` : value;
};

// Time correction status on a day (the latest one filed for it).
const CORRECTION_STYLES = {
  pending: "bg-amber-100 text-amber-800 border-amber-300",
  approved: "bg-sky-100 text-sky-800 border-sky-300",
  rejected: "bg-red-100 text-red-800 border-red-300",
  cancelled: "bg-gray-100 text-gray-600 border-gray-300",
};
const CORRECTION_LABELS = {
  pending: "Correction pending",
  approved: "Correction approved",
  rejected: "Correction rejected",
  cancelled: "Correction cancelled",
};

const latestCorrectionByDate = (corrections = []) => {
  const map = {};
  for (const c of corrections) {
    if (!map[c.attendance_date] || c.id > map[c.attendance_date].id) map[c.attendance_date] = c;
  }
  return map;
};

function CorrectionBadge({ correction, compact = false }) {
  if (!correction) return null;
  return (
    <span
      title={CORRECTION_LABELS[correction.status] || correction.status}
      className={`inline-block truncate rounded border px-1 text-[9px] font-semibold leading-tight ${
        CORRECTION_STYLES[correction.status] || CORRECTION_STYLES.cancelled
      }`}
    >
      {compact ? `TC ${correction.status}` : CORRECTION_LABELS[correction.status] || correction.status}
    </span>
  );
}

// One day: time in / out selfies and the time correction filed for it.
function DayDetail({ date, record, correction, onClose }) {
  const photos = [
    ["Time in", record?.check_in_time, record?.time_in_photo_url],
    ["Time out", record?.check_out_time, record?.time_out_photo_url],
  ];
  const waitingOn = correction?.approval_steps?.find((s) => s.state === "current")?.name;
  // The app's standard image modal (zoom, pan).
  const [viewing, setViewing] = useState(null);
  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      onClick={onClose}
    >
      <div
        className="max-h-[90vh] w-full max-w-lg space-y-4 overflow-y-auto rounded-t-2xl border border-border bg-surface p-5 text-fg shadow-xl sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3">
          <div>
            <h3 className="text-base font-semibold">{formatDate(date)}</h3>
            <p className="text-xs text-fg-muted">{record ? record.status : "No attendance record"}</p>
          </div>
          <button type="button" onClick={onClose} className="text-fg-muted hover:text-fg" aria-label="Close">
            <X size={18} />
          </button>
        </div>

        {record && (
          <div className="grid grid-cols-2 gap-3">
            {photos.map(([label, time, url]) => (
              <div key={label} className="space-y-1">
                <p className="text-xs font-semibold text-fg-muted">
                  {label}: <span className="text-fg">{time || "--"}</span>
                </p>
                {url ? (
                  <button
                    type="button"
                    onClick={() => setViewing({ src: url, title: `${formatDate(date)} · ${label} ${time || ""}`.trim() })}
                    title="View and zoom"
                    className="block w-full"
                  >
                    <img
                      src={url}
                      alt={`${label} selfie`}
                      className="aspect-square w-full cursor-zoom-in rounded-lg border border-border object-cover"
                    />
                  </button>
                ) : (
                  <div className="flex aspect-square w-full items-center justify-center rounded-lg border border-dashed border-border text-xs text-fg-subtle">
                    No photo
                  </div>
                )}
              </div>
            ))}
          </div>
        )}
        {record?.remarks && <p className="text-xs text-fg-muted">Remarks: {record.remarks}</p>}

        {correction && (
          <div className="space-y-1 rounded-xl border border-border p-3 text-sm">
            <div className="flex items-center justify-between gap-2">
              <p className="font-semibold">Time correction #{correction.id}</p>
              <CorrectionBadge correction={correction} />
            </div>
            <p className="text-xs text-fg-muted">
              {correction.time_in && (
                <>
                  Time in: {correction.from_time_in || "--"} → <b className="text-fg">{correction.time_in}</b>
                  <br />
                </>
              )}
              {correction.time_out && (
                <>
                  Time out: {correction.from_time_out || "--"} → <b className="text-fg">{correction.time_out}</b>
                  <br />
                </>
              )}
              Reason: {correction.reason}
            </p>
            {correction.status === "pending" && waitingOn && (
              <p className="text-xs text-amber-600">Waiting for {waitingOn}</p>
            )}
            {(correction.approval_steps || []).length > 0 && (
              <p className="text-[11px] text-fg-subtle">
                {correction.approval_steps
                  .map((s) => `${s.name}: ${s.state === "current" ? "waiting now" : s.state === "waiting" ? "next" : s.state}`)
                  .join(" → ")}
              </p>
            )}
          </div>
        )}
        {/* Inside the card: its clicks don't reach the backdrop's close. */}
        {viewing && (
          <ImageViewer
            src={viewing.src}
            alt={viewing.title}
            title={viewing.title}
            onClose={() => setViewing(null)}
          />
        )}
      </div>
    </div>
  );
}

function AttendanceCalendar({ records, start, end, correctionsByDate, onOpenDay }) {
  const byDate = Object.fromEntries(records.map((r) => [r.attendance_date, r]));
  const dates = records.map((r) => r.attendance_date).sort();
  const first = parseIso(start || dates[0] || todayPH());
  const last = parseIso(end || dates[dates.length - 1] || todayPH());
  const today = todayPH();

  // Whole weeks, Sunday to Saturday, around the period.
  const gridStart = new Date(first);
  gridStart.setDate(first.getDate() - first.getDay());
  const gridEnd = new Date(last);
  gridEnd.setDate(last.getDate() + (6 - last.getDay()));
  const days = [];
  for (let d = new Date(gridStart); d <= gridEnd; d.setDate(d.getDate() + 1)) {
    days.push(new Date(d));
  }

  const usedStatuses = [...new Set(records.map((r) => r.status).filter(Boolean))];

  return (
    <div className="space-y-2">
      <div className="grid grid-cols-7 gap-1 text-center text-[10px] font-semibold uppercase tracking-wide text-fg-subtle">
        {WEEKDAYS.map((w) => (
          <span key={w}>{w}</span>
        ))}
      </div>
      <div className="grid grid-cols-7 gap-1">
        {days.map((day) => {
          const key = iso(day);
          const inPeriod = day >= first && day <= last;
          const record = inPeriod ? byDate[key] : null;
          const isToday = key === today;
          const timeIn = shortTime(record?.check_in_time);
          const timeOut = shortTime(record?.check_out_time);
          const correction = inPeriod ? correctionsByDate[key] : null;
          const hasPhoto = Boolean(record?.time_in_photo_url || record?.time_out_photo_url);
          return (
            <div
              key={key}
              title={
                record
                  ? `${formatDate(key)} · ${record.status}${record.check_in_time ? ` · In ${record.check_in_time}` : ""}${
                      record.check_out_time ? ` · Out ${record.check_out_time}` : ""
                    }${record.remarks ? ` · ${record.remarks}` : ""}`
                  : formatDate(key)
              }
              className={`flex min-h-14 flex-col rounded-lg p-1 sm:min-h-[4.5rem] sm:p-1.5 ${
                !inPeriod
                  ? "opacity-30"
                  : record
                    ? `${statusColors[record.status] || "bg-gray-100"} text-gray-800`
                    : "border border-border bg-surface-hover text-fg"
              } ${isToday ? "ring-2 ring-primary" : ""}`}
            >
              <span className="flex items-start justify-between gap-1">
                <span className="text-xs font-semibold leading-none">
                  {day.getDate() === 1 || (inPeriod && iso(day) === iso(first))
                    ? day.toLocaleDateString("en-US", { month: "short", day: "numeric" })
                    : day.getDate()}
                </span>
                {(hasPhoto || correction) && (
                  <button
                    type="button"
                    onClick={() => onOpenDay(key)}
                    title="View time in / out photos"
                    aria-label={`View ${formatDate(key)}`}
                    className="-m-0.5 rounded p-0.5 opacity-70 hover:bg-black/10 hover:opacity-100"
                  >
                    <Eye size={13} />
                  </button>
                )}
              </span>
              {correction && (
                <span className="mt-0.5">
                  <CorrectionBadge correction={correction} compact />
                </span>
              )}
              {record && (
                <>
                  <span className="mt-1 truncate text-[10px] font-semibold leading-tight">
                    {record.status}
                  </span>
                  {(timeIn || timeOut) && (
                    <span className="mt-auto hidden truncate text-[10px] leading-tight opacity-80 sm:block">
                      {timeIn || "--"}–{timeOut || "--"}
                    </span>
                  )}
                </>
              )}
            </div>
          );
        })}
      </div>
      {usedStatuses.length > 0 && (
        <div className="flex flex-wrap gap-x-3 gap-y-1 pt-1 text-[11px] text-fg-muted">
          {usedStatuses.map((status) => (
            <span key={status} className="inline-flex items-center gap-1">
              <span className={`h-2.5 w-2.5 rounded-sm ${statusColors[status] || "bg-gray-100"}`} />
              {status}
            </span>
          ))}
          <span className="inline-flex items-center gap-1">
            <span className="h-2.5 w-2.5 rounded-sm border border-border bg-surface-hover" />
            No record
          </span>
        </div>
      )}
    </div>
  );
}

// corrections: my time corrections (getMyTimeCorrections) -- the latest
// one on a day shows its status there.
export default function AttendanceHistoryList({ records, start, end, corrections = [] }) {
  // "cards" = calendar (shared view-type hook), "list" = the plain list.
  const [viewType, setViewType] = useViewType("my_attendance_view", "cards");
  const [openDate, setOpenDate] = useState(null);
  const correctionsByDate = latestCorrectionByDate(corrections);
  const byDate = Object.fromEntries(records.map((r) => [r.attendance_date, r]));
  const detail = openDate && (
    <DayDetail
      date={openDate}
      record={byDate[openDate]}
      correction={correctionsByDate[openDate]}
      onClose={() => setOpenDate(null)}
    />
  );

  const toggle = (
    <div className="mb-3 flex justify-end">
      <div className="inline-flex rounded-lg border border-border bg-surface p-0.5">
        {[
          { key: "cards", icon: CalendarDays, label: "Calendar" },
          { key: "list", icon: List, label: "List" },
        ].map((option) => {
          const { key, label } = option;
          const ToggleIcon = option.icon;
          return (
          <button
            key={key}
            type="button"
            onClick={() => setViewType(key)}
            aria-pressed={viewType === key}
            className={`flex items-center gap-1 rounded-md px-2.5 py-1 text-xs font-semibold ${
              viewType === key ? "bg-primary text-primary-foreground" : "text-fg-muted hover:text-fg"
            }`}
          >
            <ToggleIcon size={13} /> {label}
          </button>
          );
        })}
      </div>
    </div>
  );

  if (!records.length && viewType === "list") {
    return (
      <>
        {toggle}
        <div className="rounded-2xl border border-border bg-surface-hover p-5 text-center text-sm text-fg-muted">
          No attendance records for this period yet.
        </div>
      </>
    );
  }

  if (viewType === "cards") {
    return (
      <>
        {toggle}
        <AttendanceCalendar
          records={records}
          start={start}
          end={end}
          correctionsByDate={correctionsByDate}
          onOpenDay={setOpenDate}
        />
        {detail}
      </>
    );
  }

  return (
    <>
      {toggle}
      <div className="space-y-3">
        {records.map((record) => (
          <div
            key={record.id}
            className="flex items-center justify-between rounded-2xl border border-border bg-surface-hover p-4"
          >
            <div>
              <p className="text-sm font-semibold text-fg">{formatDate(record.attendance_date)}</p>
              <p className="text-xs text-fg-muted">
                In: {record.check_in_time || "--"} &nbsp;•&nbsp; Out: {record.check_out_time || "--"}
              </p>
              {correctionsByDate[record.attendance_date] && (
                <span className="mt-1 inline-block">
                  <CorrectionBadge correction={correctionsByDate[record.attendance_date]} />
                </span>
              )}
            </div>
            <span className="flex-1" />
            <button
              type="button"
              onClick={() => setOpenDate(record.attendance_date)}
              title="View time in / out photos"
              aria-label={`View ${formatDate(record.attendance_date)}`}
              className="mr-2 rounded-lg p-2 text-fg-muted hover:bg-surface hover:text-fg"
            >
              <Eye size={16} />
            </button>
            <span
              className={`shrink-0 rounded-full px-3 py-1 text-xs font-semibold text-gray-800 ${
                statusColors[record.status] || "bg-gray-100"
              }`}
            >
              {record.status}
            </span>
          </div>
        ))}
      </div>
      {detail}
    </>
  );
}
