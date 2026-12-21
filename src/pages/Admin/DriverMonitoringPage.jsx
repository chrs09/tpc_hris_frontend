import { useCallback, useEffect, useMemo, useState } from "react";
import { createPortal } from "react-dom";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { ClipboardCheck, ShieldAlert, TriangleAlert, X } from "lucide-react";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import DateInput from "../../components/ui/datePicker/DateInput";
import StatusPill from "../../components/ui/statusPill/StatusPill";
import SearchSelect from "../../components/SearchSelect";
import { confirmDialog, promptDialog } from "../../components/ui/dialog/dialogService";
import DriverAvailabilityBoard from "../../components/driverMonitoring/DriverAvailabilityBoard";
import {
  createDriverIncident,
  getDailyMonitoring,
  getDriverAvailability,
  getDriverHolds,
  getDriverIncidents,
  getRecentTrips,
  placeDriverHold,
  releaseDriverHold,
  resolveDriverIncident,
  routeIncidentToCharges,
  setDriverMonitoringCutoff,
  submitHrDecision,
  submitOpsAction,
  updateDriverIncident,
} from "../../api/adminTripManagement/driverMonitoring";

// Trip Management -> Driver Monitoring (backend app/api/admin/driver_monitoring.py):
// - Daily: everyone expected that day. After the cutoff, Operations acts on
//   no check-out (Absent / No load / Hold + reason) -> HR verifies
//   (Confirm / Return / Incident). Confirm only marks it verified.
// - Holds: can't be dispatched until released (or the incident resolved).
// - Incidents: date, plate, particulars, estimated damage, actual damage
//   later, route to Trip Charges.

const errorOf = (e) => e?.response?.data?.detail || "Something went wrong.";
const input =
  "mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";
const label = "block text-xs font-medium text-fg-muted";
const btn = "rounded-lg px-3 py-1.5 text-xs font-semibold disabled:opacity-50";
const peso = (v) =>
  v === null || v === undefined ? "--" : `₱${Number(v).toLocaleString("en-PH", { minimumFractionDigits: 2 })}`;
const when = (iso) =>
  iso ? new Date(iso).toLocaleString("en-PH", { timeZone: "Asia/Manila", dateStyle: "medium", timeStyle: "short" }) : "";
const longDay = (d) =>
  d ? new Date(`${d}T00:00:00`).toLocaleDateString("en-PH", { weekday: "short", month: "short", day: "numeric", year: "numeric" }) : "";
const timeOf = (iso) => (iso ? new Date(iso).toLocaleTimeString("en-PH", { hour: "numeric", minute: "2-digit" }) : "");

const ACTIVITY = {
  checked_out: ["success", "Checked out"],
  no_check_out: ["warning", "No check-out"],
  assigned: ["primary", "Assigned, not started"],
  leave: ["neutral", "Approved leave"],
};
const CHECK_STATUS = {
  for_hr: ["warning", "Waiting for HR"],
  confirmed: ["success", "Confirmed by HR"],
  returned: ["danger", "Returned by HR"],
  incident: ["danger", "Incident"],
};
const HOLD_REASONS = [
  { key: "incident", label: "Incident" },
  { key: "license", label: "License issue" },
  { key: "management", label: "Management restriction" },
  { key: "others", label: "Others" },
];

function Modal({ title, onClose, children }) {
  return createPortal(
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4" onClick={onClose}>
      <div
        className="max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-2xl border border-border bg-surface p-5 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-base font-semibold text-fg">{title}</h2>
          <button type="button" onClick={onClose} className="text-fg-muted hover:text-fg" aria-label="Close">
            <X size={18} />
          </button>
        </div>
        {children}
      </div>
    </div>,
    document.body,
  );
}

// New incident (from HR's Incident button, or the Incidents tab), or edit
// one (actual damage later, trip, plate).
function IncidentModal({ initial, people, onClose, onSave }) {
  const editing = Boolean(initial?.id);
  const [form, setForm] = useState({
    employee_id: initial?.employee_id || null,
    incident_date: initial?.incident_date || "",
    trip_id: initial?.trip_id || "",
    plate_number: initial?.plate_number || "",
    particulars: initial?.particulars || "",
    estimated_damage: initial?.estimated_damage ?? "",
    actual_damage: initial?.actual_damage ?? "",
    hold: true,
  });
  const [trips, setTrips] = useState([]);
  const [saving, setSaving] = useState(false);
  const set = (key) => (e) => setForm((f) => ({ ...f, [key]: e.target.value }));

  useEffect(() => {
    if (!form.employee_id) return;
    getRecentTrips(form.employee_id)
      .then(setTrips)
      .catch(() => setTrips([]));
  }, [form.employee_id]);

  const pickTrip = (e) => {
    const id = e.target.value;
    const trip = trips.find((t) => String(t.id) === id);
    setForm((f) => ({
      ...f,
      trip_id: id,
      plate_number: trip?.plate_number || f.plate_number,
      incident_date: f.incident_date || trip?.date || "",
    }));
  };

  const save = async () => {
    if (!form.employee_id) return toast.error("Pick the driver or helper.");
    if (!form.incident_date) return toast.error("Give the date of the incident.");
    if (!form.particulars.trim()) return toast.error("Describe what happened (particulars).");
    const num = (v) => (v === "" || v === null ? null : Number(v));
    setSaving(true);
    try {
      await onSave({
        employee_id: form.employee_id,
        incident_date: form.incident_date,
        trip_id: form.trip_id ? Number(form.trip_id) : null,
        plate_number: form.plate_number,
        particulars: form.particulars,
        estimated_damage: num(form.estimated_damage),
        actual_damage: num(form.actual_damage),
        ...(editing ? {} : { hold: form.hold }),
      });
    } finally {
      setSaving(false);
    }
  };

  const fixedPerson = editing || initial?.employee_id;
  return (
    <Modal title={editing ? "Edit incident" : "Record an incident"} onClose={onClose}>
      <div className="space-y-3">
        <div>
          <span className={label}>Driver / helper</span>
          {fixedPerson ? (
            <p className="mt-1 text-sm font-medium text-fg">{initial?.name}</p>
          ) : (
            <div className="mt-1">
              <SearchSelect
                value={form.employee_id}
                options={people.map((p) => ({ value: p.employee_id, label: `${p.name} (${p.kind})` }))}
                onChange={(o) => setForm((f) => ({ ...f, employee_id: o?.value || null, trip_id: "" }))}
                placeholder="Pick a person"
              />
            </div>
          )}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className={label} htmlFor="inc-date">
            Date of incident
            <DateInput id="inc-date" value={form.incident_date} onChange={(v) => setForm((f) => ({ ...f, incident_date: v }))} className={input} />
          </label>
          <label className={label} htmlFor="inc-trip">
            Trip (needed to route to charges)
            <select id="inc-trip" value={form.trip_id} onChange={pickTrip} className={input}>
              <option value="">None</option>
              {trips.map((t) => (
                <option key={t.id} value={t.id}>
                  {t.trip_code} · {t.date}
                  {t.plate_number ? ` · ${t.plate_number}` : ""}
                </option>
              ))}
            </select>
          </label>
          <label className={label} htmlFor="inc-plate">
            Plate number
            <input id="inc-plate" value={form.plate_number} onChange={set("plate_number")} className={input} />
          </label>
          <label className={label} htmlFor="inc-est">
            Estimated damage (₱)
            <input id="inc-est" type="number" min="0" step="0.01" inputMode="decimal" value={form.estimated_damage} onChange={set("estimated_damage")} className={input} />
          </label>
        </div>
        <label className={label} htmlFor="inc-part">
          Particulars
          <textarea id="inc-part" rows={3} value={form.particulars} onChange={set("particulars")} className={input} />
        </label>
        <label className={label} htmlFor="inc-actual">
          Actual damage (₱) -- can be filled later
          <input id="inc-actual" type="number" min="0" step="0.01" inputMode="decimal" value={form.actual_damage} onChange={set("actual_damage")} className={input} />
        </label>
        {!editing && (
          <label className="flex items-center gap-2 text-sm text-fg" htmlFor="inc-hold">
            <input id="inc-hold" type="checkbox" checked={form.hold} onChange={(e) => setForm((f) => ({ ...f, hold: e.target.checked }))} />
            Put on hold until resolved or they can drive again
          </label>
        )}
        <div className="flex justify-end gap-2 pt-2">
          <button type="button" onClick={onClose} className={`${btn} border border-border text-fg-muted`}>
            Cancel
          </button>
          <button type="button" onClick={save} disabled={saving} className={`${btn} bg-primary text-primary-foreground`}>
            {saving ? "Saving..." : editing ? "Save" : "Record incident"}
          </button>
        </div>
      </div>
    </Modal>
  );
}

// Operations: action + reason (+ note) for someone with no check-out.
function OpsForm({ row, actions, onDone }) {
  const [action, setAction] = useState(row.check?.action || "");
  const [reason, setReason] = useState("");
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const reasons = actions.find((a) => a.key === action)?.reasons || [];

  const send = async () => {
    if (!action) return toast.error("Pick an action.");
    if (!reason) return toast.error("Pick a reason.");
    if (!note.trim()) return toast.error(reason === "others" ? "Say what the other reason is." : "Add a note.");
    setBusy(true);
    try {
      await submitOpsAction(row.employee_id, { day: row.day, action, reason, note });
      toast.success("Sent to HR for verification.");
      onDone();
    } catch (e) {
      toast.error(errorOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex flex-wrap items-end gap-2">
      <select
        aria-label="Action"
        value={action}
        onChange={(e) => {
          setAction(e.target.value);
          setReason("");
        }}
        className={`${input} mt-0 w-auto`}
      >
        <option value="">Action...</option>
        {actions.map((a) => (
          <option key={a.key} value={a.key}>
            {a.label}
          </option>
        ))}
      </select>
      <select aria-label="Reason" value={reason} onChange={(e) => setReason(e.target.value)} disabled={!action} className={`${input} mt-0 w-auto`}>
        <option value="">Reason...</option>
        {reasons.map((r) => (
          <option key={r.key} value={r.key}>
            {r.label}
          </option>
        ))}
      </select>
      <input
        aria-label="Note (required)"
        required
        placeholder={reason === "others" ? "Other reason (required)" : "Note (required)"}
        value={note}
        onChange={(e) => setNote(e.target.value)}
        className={`${input} mt-0 w-44`}
      />
      <button type="button" onClick={send} disabled={busy} className={`${btn} bg-primary text-primary-foreground`}>
        {busy ? "Sending..." : "Send to HR"}
      </button>
    </div>
  );
}

function DailyTab({ onIncident }) {
  const [day, setDay] = useState("");
  const [data, setData] = useState(null);
  const [filter, setFilter] = useState("all");
  // Location: "" = everyone, "cpdc" / "cdc" = that hub's drivers and
  // helpers (by department: CpdcDriver / CpdcHelper, CdcDriver / CdcHelper).
  const [loc, setLoc] = useState("");

  const load = useCallback(() => {
    getDailyMonitoring(day || undefined)
      .then((d) => {
        setData(d);
        if (!day) setDay(d.day);
      })
      .catch((e) => {
        toast.error(errorOf(e));
        setData({ denied: true });
      });
  }, [day]);

  useEffect(() => {
    load();
  }, [load]);

  if (!data) return <p className="text-sm text-fg-subtle">Loading...</p>;
  if (data.denied) return <p className="text-sm text-fg-subtle">You don't have access to Daily Driver Monitoring.</p>;

  const hrDecide = async (row, decision) => {
    try {
      if (decision === "confirm") {
        await submitHrDecision(row.check.id, { decision });
        toast.success("Confirmed.");
      } else if (decision === "return") {
        const note = await promptDialog(`Return ${row.name}'s ${row.check.action_label.toLowerCase()} to Operations. Why?`, "", {
          title: "Return to Operations",
        });
        if (note === null) return;
        await submitHrDecision(row.check.id, { decision, note });
        toast.success("Returned to Operations.");
      }
      load();
    } catch (e) {
      toast.error(errorOf(e));
    }
  };

  const changeCutoff = async () => {
    const value = await promptDialog("Cutoff time (HH:MM, 24-hour). After it, drivers with no check-out need an action.", data.cutoff, {
      title: "Daily cutoff",
    });
    if (value === null) return;
    try {
      await setDriverMonitoringCutoff(value);
      toast.success("Cutoff saved.");
      load();
    } catch (e) {
      toast.error(errorOf(e));
    }
  };

  const atLoc = (r) => !loc || (r.department || "").toLowerCase().startsWith(loc);
  const people = data.people.filter(atLoc);
  const rows = people
    .map((r) => ({ ...r, day: data.day }))
    .filter((r) =>
      filter === "all"
        ? true
        : filter === "action"
          ? r.needs_action
          : filter === "hr"
            ? r.check?.status === "for_hr"
            : filter === "no_check_out"
              ? ["no_check_out", "assigned"].includes(r.activity) // same as its count
              : r.activity === filter,
    );
  // Counts for the location picked (the server's summary when everyone).
  const count = (fn) => people.filter(fn).length;
  const s = loc
    ? {
        expected: people.length,
        needs_action: count((r) => r.needs_action),
        for_hr: count((r) => r.check?.status === "for_hr"),
        checked_out: count((r) => r.activity === "checked_out"),
        no_check_out: count((r) => ["no_check_out", "assigned"].includes(r.activity)),
        leave: count((r) => r.activity === "leave"),
      }
    : data.summary;
  const chips = [
    ["all", "Everyone", s.expected],
    ["action", "Needs action", s.needs_action],
    ["hr", "Waiting for HR", s.for_hr],
    ["checked_out", "Checked out", s.checked_out],
    ["no_check_out", "No check-out", s.no_check_out],
    ["leave", "Leave", s.leave],
  ];
  const locations = [
    ["", "All"],
    ["cpdc", "CPDC"],
    ["cdc", "CDC"],
  ];

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <label className={label} htmlFor="dm-day">
          Date
          <DateInput id="dm-day" value={day} max={data.today} onChange={setDay} className={input} />
        </label>
        <div className={label}>
          Location
          <div role="group" aria-label="Location" className="flex overflow-hidden rounded-lg border border-border">
            {locations.map(([key, text]) => (
              <button
                key={key || "all"}
                type="button"
                onClick={() => setLoc(key)}
                aria-pressed={loc === key}
                className={`px-3.5 py-2 text-sm font-semibold ${
                  loc === key ? "bg-primary/15 text-primary" : "text-fg-muted hover:bg-surface-hover"
                }`}
              >
                {text}
              </button>
            ))}
          </div>
        </div>
        <p className="pb-2 text-sm text-fg-subtle">
          {longDay(data.day)}
          {data.day === data.today ? " (today)" : ""} · Cutoff {data.cutoff}
          {data.day === data.today && !data.past_cutoff ? " -- actions open after the cutoff" : ""}
          {data.holiday ? ` · ${data.holiday}` : ""}
          {data.me.is_superadmin && (
            <button type="button" onClick={changeCutoff} className="ml-2 font-semibold text-primary hover:underline">
              Change
            </button>
          )}
        </p>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {chips.map(([key, text, count]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${
              filter === key ? "border-primary bg-primary/10 text-primary" : "border-border text-fg-muted hover:bg-surface-hover"
            }`}
          >
            {text} <span className="tabular-nums">{count}</span>
          </button>
        ))}
      </div>

      {rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border px-4 py-6 text-center text-sm text-fg-subtle">No one here.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border">
          <table className="w-full min-w-[900px] text-sm">
            <thead className="bg-surface-hover text-xs uppercase tracking-wide text-fg-subtle">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Driver / helper</th>
                <th className="px-3 py-2 text-left font-medium">Dispatch activity</th>
                <th className="px-3 py-2 text-left font-medium">Operations: action and reason</th>
                <th className="px-3 py-2 text-left font-medium">HR</th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => {
                const [tone, text] = ACTIVITY[r.activity] || ["neutral", r.activity];
                const check = r.check;
                const opsOpen = data.me.is_ops && r.needs_action;
                return (
                  <tr key={r.employee_id} className={`border-t border-border align-top ${r.needs_action ? "bg-warning/5" : ""}`}>
                    <td className="px-3 py-2.5">
                      <p className="font-medium text-fg">{r.name}</p>
                      <p className="text-xs text-fg-subtle">
                        {r.kind} · {r.department}
                        {r.on_hold && <span className="ml-1 font-semibold text-danger">· On hold</span>}
                      </p>
                    </td>
                    <td className="px-3 py-2.5">
                      <StatusPill tone={tone}>{text}</StatusPill>
                      {r.trip_code && (
                        <p className="mt-1 text-xs text-fg-subtle">
                          Trip {r.trip_code}
                          {r.checked_out_at ? ` · ${timeOf(r.checked_out_at)}` : ""}
                        </p>
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      {check && (
                        <div className="mb-2">
                          <p className="font-medium text-fg">
                            {check.action_label} · {check.reason_label}
                          </p>
                          {check.reason_note && <p className="text-xs italic text-fg-muted">“{check.reason_note}”</p>}
                          <p className="text-xs text-fg-subtle">
                            by {check.ops_by || "--"} {when(check.ops_at)}
                          </p>
                        </div>
                      )}
                      {opsOpen ? (
                        <OpsForm row={r} actions={data.actions} onDone={load} />
                      ) : (
                        !check &&
                        (r.activity === "no_check_out" || r.activity === "assigned") && (
                          <p className="text-xs text-fg-subtle">
                            {data.past_cutoff ? "Operations to act" : `Waiting for the ${data.cutoff} cutoff`}
                          </p>
                        )
                      )}
                    </td>
                    <td className="px-3 py-2.5">
                      {check ? (
                        <div className="space-y-1.5">
                          <StatusPill tone={CHECK_STATUS[check.status]?.[0]}>{CHECK_STATUS[check.status]?.[1] || check.status}</StatusPill>
                          {check.hr_note && <p className="text-xs italic text-fg-muted">“{check.hr_note}”</p>}
                          {check.hr_by && (
                            <p className="text-xs text-fg-subtle">
                              by {check.hr_by} {when(check.hr_at)}
                            </p>
                          )}
                          {check.status === "for_hr" && data.me.is_hr && (
                            <div className="flex flex-wrap gap-1.5">
                              <button type="button" onClick={() => hrDecide(r, "confirm")} className={`${btn} bg-success text-white`}>
                                Confirm
                              </button>
                              <button type="button" onClick={() => hrDecide(r, "return")} className={`${btn} border border-border text-fg`}>
                                Return
                              </button>
                              <button
                                type="button"
                                onClick={() => onIncident(r, () => load())}
                                className={`${btn} border border-danger/40 text-danger`}
                              >
                                Incident
                              </button>
                            </div>
                          )}
                        </div>
                      ) : (
                        <span className="text-xs text-fg-subtle">-</span>
                      )}
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function HoldsTab({ people, canAct, reload }) {
  const [active, setActive] = useState(null);
  const [past, setPast] = useState([]);
  const [form, setForm] = useState({ employee_id: null, reason: "", note: "" });

  const load = useCallback(() => {
    getDriverHolds(true).then(setActive).catch(() => setActive([]));
    getDriverHolds(false).then(setPast).catch(() => setPast([]));
  }, []);
  useEffect(() => {
    load();
  }, [load, reload]);

  const place = async () => {
    if (!form.employee_id) return toast.error("Pick a person.");
    if (!form.reason) return toast.error("Pick a reason.");
    try {
      const res = await placeDriverHold(form);
      toast.success(res.message);
      setForm({ employee_id: null, reason: "", note: "" });
      load();
    } catch (e) {
      toast.error(errorOf(e));
    }
  };
  const release = async (hold) => {
    const note = await promptDialog(`Release ${hold.name}? They can be dispatched again. Note (optional):`, "", { title: "Release hold" });
    if (note === null) return;
    try {
      await releaseDriverHold(hold.id, note);
      toast.success("Released.");
      load();
    } catch (e) {
      toast.error(errorOf(e));
    }
  };

  return (
    <div className="space-y-4">
      {canAct && (
        <div className="flex flex-wrap items-end gap-2 rounded-2xl border border-border bg-surface p-4">
          <div className="min-w-[220px]">
            <span className={label}>Put on hold</span>
            <div className="mt-1">
              <SearchSelect
                value={form.employee_id}
                options={people.map((p) => ({ value: p.employee_id, label: `${p.name} (${p.kind})` }))}
                onChange={(o) => setForm((f) => ({ ...f, employee_id: o?.value || null }))}
                placeholder="Pick a person"
              />
            </div>
          </div>
          <select aria-label="Hold reason" value={form.reason} onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))} className={`${input} mt-0 w-auto`}>
            <option value="">Reason...</option>
            {HOLD_REASONS.map((r) => (
              <option key={r.key} value={r.key}>
                {r.label}
              </option>
            ))}
          </select>
          <input
            aria-label="Hold note"
            placeholder="Note"
            value={form.note}
            onChange={(e) => setForm((f) => ({ ...f, note: e.target.value }))}
            className={`${input} mt-0 w-56`}
          />
          <button type="button" onClick={place} className={`${btn} bg-danger text-white`}>
            Put on hold
          </button>
        </div>
      )}
      {active === null ? (
        <p className="text-sm text-fg-subtle">Loading...</p>
      ) : active.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border px-4 py-6 text-center text-sm text-fg-subtle">No one is on hold.</p>
      ) : (
        <ul className="divide-y divide-border rounded-2xl border border-border bg-surface">
          {active.map((h) => (
            <li key={h.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-3 text-sm">
              <span className="font-medium text-fg">{h.name}</span>
              <StatusPill tone="danger">{h.reason_label}</StatusPill>
              {h.note && <span className="text-fg-muted">{h.note}</span>}
              <span className="text-xs text-fg-subtle">
                since {when(h.started_at)} by {h.started_by || "--"}
                {h.incident_id ? ` · incident #${h.incident_id}` : ""}
              </span>
              {canAct && (
                <button type="button" onClick={() => release(h)} className={`${btn} ml-auto border border-border text-fg`}>
                  Release
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {past.length > 0 && (
        <details className="rounded-2xl border border-border bg-surface px-4 py-3 text-sm">
          <summary className="cursor-pointer font-medium text-fg">Released holds ({past.length})</summary>
          <ul className="mt-2 space-y-1.5">
            {past.map((h) => (
              <li key={h.id} className="text-fg-muted">
                {h.name} · {h.reason_label} · {when(h.started_at)} → released {when(h.released_at)} by {h.released_by || "--"}
                {h.release_note ? ` · ${h.release_note}` : ""}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  );
}

function IncidentsTab({ people, canAct, onNew, onEdit, reload }) {
  const [rows, setRows] = useState(null);
  const [status, setStatus] = useState("open");

  const load = useCallback(() => {
    getDriverIncidents(status || undefined)
      .then(setRows)
      .catch(() => setRows([]));
  }, [status]);
  useEffect(() => {
    load();
  }, [load, reload]);

  const act = async (fn, ok) => {
    try {
      await fn();
      toast.success(ok);
      load();
    } catch (e) {
      toast.error(errorOf(e));
    }
  };
  const resolve = async (i) => {
    const note = await promptDialog(`Resolve incident #${i.id} for ${i.name}?${i.on_hold ? " Their hold is released too." : ""} Note (optional):`, "", {
      title: "Resolve incident",
    });
    if (note === null) return;
    act(() => resolveDriverIncident(i.id, { note, release_hold: true }), "Resolved.");
  };
  const charge = async (i) => {
    if (!(await confirmDialog(`Start an accident charge in Trip Charges for ${i.name} (${peso(i.actual_damage ?? i.estimated_damage)})? Who pays what is filled there.`))) return;
    act(() => routeIncidentToCharges(i.id), "Sent to Trip Charges.");
  };

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        {[
          ["open", "Open"],
          ["resolved", "Resolved"],
          ["", "All"],
        ].map(([key, text]) => (
          <button
            key={key || "all"}
            type="button"
            onClick={() => setStatus(key)}
            className={`rounded-full border px-3 py-1 text-xs font-semibold ${
              status === key ? "border-primary bg-primary/10 text-primary" : "border-border text-fg-muted hover:bg-surface-hover"
            }`}
          >
            {text}
          </button>
        ))}
        {canAct && (
          <button type="button" onClick={onNew} className={`${btn} ml-auto bg-primary text-primary-foreground`} disabled={!people.length}>
            + Record incident
          </button>
        )}
      </div>
      {rows === null ? (
        <p className="text-sm text-fg-subtle">Loading...</p>
      ) : rows.length === 0 ? (
        <p className="rounded-2xl border border-dashed border-border px-4 py-6 text-center text-sm text-fg-subtle">No incidents.</p>
      ) : (
        <div className="overflow-x-auto rounded-2xl border border-border">
          <table className="w-full min-w-[860px] text-sm">
            <thead className="bg-surface-hover text-xs uppercase tracking-wide text-fg-subtle">
              <tr>
                <th className="px-3 py-2 text-left font-medium">Date</th>
                <th className="px-3 py-2 text-left font-medium">Driver / helper</th>
                <th className="px-3 py-2 text-left font-medium">Plate · trip</th>
                <th className="px-3 py-2 text-left font-medium">Particulars</th>
                <th className="px-3 py-2 text-right font-medium">Estimated</th>
                <th className="px-3 py-2 text-right font-medium">Actual</th>
                <th className="px-3 py-2 text-left font-medium">Status</th>
                <th className="px-3 py-2" />
              </tr>
            </thead>
            <tbody>
              {rows.map((i) => (
                <tr key={i.id} className="border-t border-border align-top">
                  <td className="px-3 py-2.5 whitespace-nowrap">{longDay(i.incident_date)}</td>
                  <td className="px-3 py-2.5">
                    <p className="font-medium text-fg">{i.name}</p>
                    {i.on_hold && <p className="text-xs font-semibold text-danger">On hold</p>}
                  </td>
                  <td className="px-3 py-2.5 text-fg-muted">
                    {i.plate_number || "--"}
                    {i.trip_code && <p className="text-xs text-fg-subtle">Trip {i.trip_code}</p>}
                  </td>
                  <td className="px-3 py-2.5 text-fg-muted">
                    {i.particulars}
                    <p className="text-xs text-fg-subtle">
                      by {i.created_by || "--"} {when(i.created_at)}
                    </p>
                  </td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{peso(i.estimated_damage)}</td>
                  <td className="px-3 py-2.5 text-right tabular-nums">{peso(i.actual_damage)}</td>
                  <td className="px-3 py-2.5">
                    <StatusPill tone={i.status === "open" ? "warning" : "success"}>{i.status === "open" ? "Open" : "Resolved"}</StatusPill>
                    {i.trip_charge_id && (
                      <Link to="/dashboard/admin/trip-charges" className="mt-1 block text-xs font-medium text-primary hover:underline">
                        In Trip Charges
                      </Link>
                    )}
                    {i.resolution_note && <p className="mt-1 text-xs italic text-fg-muted">“{i.resolution_note}”</p>}
                  </td>
                  <td className="px-3 py-2.5">
                    {canAct && (
                      <div className="flex flex-col items-end gap-1.5">
                        <button type="button" onClick={() => onEdit(i, load)} className={`${btn} border border-border text-fg`}>
                          Edit / actual damage
                        </button>
                        {!i.trip_charge_id && (
                          <button
                            type="button"
                            onClick={() => charge(i)}
                            disabled={!i.trip_id}
                            title={i.trip_id ? "" : "Pick the trip first (Edit)"}
                            className={`${btn} border border-border text-fg`}
                          >
                            Route to charges
                          </button>
                        )}
                        {i.status === "open" && (
                          <button type="button" onClick={() => resolve(i)} className={`${btn} bg-success text-white`}>
                            Resolve
                          </button>
                        )}
                      </div>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

const TABS = [
  { key: "daily", text: "Daily monitoring", Icon: ClipboardCheck },
  { key: "holds", text: "Holds", Icon: ShieldAlert },
  { key: "incidents", text: "Incidents", Icon: TriangleAlert },
];

export default function DriverMonitoringPage() {
  const [tab, setTab] = useState("daily");
  const [people, setPeople] = useState([]);
  const [me, setMe] = useState({ is_ops: false, is_hr: false });
  const [modal, setModal] = useState(null);
  const [reload, setReload] = useState(0);

  useEffect(() => {
    getDriverAvailability()
      .then((d) => setPeople(d.people))
      .catch(() => setPeople([]));
    getDailyMonitoring()
      .then((d) => setMe(d.me))
      .catch(() => {});
  }, [reload]);

  const canAct = me.is_ops || me.is_hr;
  const closeModal = () => setModal(null);
  const done = () => {
    setModal(null);
    setReload((n) => n + 1);
  };

  const modalProps = useMemo(() => {
    if (!modal) return null;
    if (modal.kind === "hr") {
      return {
        initial: { employee_id: modal.row.employee_id, name: modal.row.name, incident_date: modal.row.day },
        onSave: async (payload) => {
          try {
            await submitHrDecision(modal.row.check.id, { decision: "incident", incident: payload });
            toast.success("Incident recorded.");
            modal.after?.();
            done();
          } catch (e) {
            toast.error(errorOf(e));
          }
        },
      };
    }
    if (modal.kind === "edit") {
      return {
        initial: modal.incident,
        onSave: async (payload) => {
          try {
            await updateDriverIncident(modal.incident.id, payload);
            toast.success("Saved.");
            modal.after?.();
            done();
          } catch (e) {
            toast.error(errorOf(e));
          }
        },
      };
    }
    return {
      initial: null,
      onSave: async (payload) => {
        try {
          await createDriverIncident(payload);
          toast.success("Incident recorded.");
          done();
        } catch (e) {
          toast.error(errorOf(e));
        }
      },
    };
  }, [modal]);

  return (
    <div className="space-y-6">
      <SectionTabs group="Trip Management" />
      <div>
        <h1 className="text-xl font-semibold text-fg">Driver Monitoring</h1>
        <p className="mt-1 max-w-3xl text-sm text-fg-subtle">
          Who can be dispatched now, and each day's drivers and helpers with no check-out. After the cutoff, Operations
          gives an action and reason; HR confirms, returns it, or records an incident.
        </p>
      </div>

      <DriverAvailabilityBoard key={reload} />

      <div className="flex flex-wrap gap-1 border-b border-border">
        {TABS.map((t) => (
          <button
            key={t.key}
            type="button"
            onClick={() => setTab(t.key)}
            className={`-mb-px flex items-center gap-1.5 border-b-2 px-3 py-2 text-sm font-semibold ${
              tab === t.key ? "border-primary text-primary" : "border-transparent text-fg-muted hover:text-fg"
            }`}
          >
            <t.Icon size={16} /> {t.text}
          </button>
        ))}
      </div>

      {tab === "daily" && <DailyTab onIncident={(row, after) => setModal({ kind: "hr", row, after })} />}
      {tab === "holds" && <HoldsTab people={people} canAct={canAct} reload={reload} />}
      {tab === "incidents" && (
        <IncidentsTab
          people={people}
          canAct={canAct}
          reload={reload}
          onNew={() => setModal({ kind: "new" })}
          onEdit={(incident, after) => setModal({ kind: "edit", incident, after })}
        />
      )}

      {modal && modalProps && <IncidentModal {...modalProps} people={people} onClose={closeModal} />}
    </div>
  );
}
