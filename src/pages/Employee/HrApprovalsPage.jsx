import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { Hourglass, UserPlus, History, ShieldAlert } from "lucide-react";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import DateInput from "../../components/ui/datePicker/DateInput";
import { alertDialog, confirmDialog, promptDialog } from "../../components/ui/dialog/dialogService";
import { employeeRoleConvert } from "../../constants/employeeRole";
import { getScheduleTemplates } from "../../api/scheduleTemplates";
import {
  approveJobChange,
  convertNewHire,
  getHrApprovals,
  rejectJobChange,
  rejectNewHire,
} from "../../api/hrApprovals";

// HR Approvals (HRIS): what waits on the HR approver -- Fritzie, or anyone
// ticked "Approve new hires and Work History changes" on the Org Chart, and
// superadmins. New hires: HR sent them from Applicants with the department,
// position and start date; the approver fills the rate and converts.
// Work History changes: entered by someone who isn't the approver; the
// approver fills the rate if it's a pay change and approves, or rejects.
// Admin department rates: superadmin only (backend app/services/hr_approvals.py).

const DEPARTMENTS = Object.values(employeeRoleConvert);
const EMPLOYMENT_TYPES = ["Regular", "Probationary", "Contractual", "Project Based"];
const PAYROLL_TYPES = ["Daily", "Weekly", "Monthly"];
const FIELD_LABELS = {
  department: "Department",
  position: "Position",
  employment_type: "Employment type",
  payroll_type: "Payroll type",
  daily_rate: "Daily rate",
  monthly_basic: "Monthly basic",
  monthly_allow: "Monthly allowance",
  schedule_template_id: "Work schedule",
};
const MONEY = ["daily_rate", "monthly_basic", "monthly_allow"];

const errorOf = (e) => e?.response?.data?.detail || "Something went wrong.";
const peso = (v) =>
  v === null || v === undefined || v === ""
    ? "--"
    : `₱${Number(v).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const day = (iso) =>
  iso
    ? new Date(`${iso.slice(0, 10)}T00:00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })
    : "--";
const when = (iso) => (iso ? new Date(iso).toLocaleString("en-PH", { timeZone: "Asia/Manila" }) : "");
const input =
  "mt-1 w-full rounded-lg border border-border bg-surface px-3 py-2 text-sm text-fg focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";
const label = "block text-xs font-medium text-fg-muted";

function RateFields({ payrollType, rates, setRates, idPrefix }) {
  const monthly = payrollType === "Monthly";
  const set = (field) => (e) => setRates({ ...rates, [field]: e.target.value });
  return monthly ? (
    <>
      <label className={label} htmlFor={`${idPrefix}-mbasic`}>
        Monthly basic (₱)
        <input id={`${idPrefix}-mbasic`} type="number" min="0" step="0.01" inputMode="decimal" value={rates.monthly_basic} onChange={set("monthly_basic")} className={input} />
      </label>
      <label className={label} htmlFor={`${idPrefix}-mallow`}>
        Monthly allowance (₱)
        <input id={`${idPrefix}-mallow`} type="number" min="0" step="0.01" inputMode="decimal" value={rates.monthly_allow} onChange={set("monthly_allow")} className={input} />
      </label>
    </>
  ) : (
    <label className={label} htmlFor={`${idPrefix}-daily`}>
      Daily rate (₱)
      <input id={`${idPrefix}-daily`} type="number" min="0" step="0.01" inputMode="decimal" value={rates.daily_rate} onChange={set("daily_rate")} className={input} />
    </label>
  );
}

const ratesPayload = (rates, payrollType) => {
  const shown = payrollType === "Monthly" ? ["monthly_basic", "monthly_allow"] : ["daily_rate"];
  const out = {};
  for (const field of shown) {
    if (rates[field] === "" || rates[field] === undefined) continue;
    const value = Number(rates[field]);
    if (!Number.isFinite(value) || value < 0) throw new Error(`${FIELD_LABELS[field]} can't be negative.`);
    out[field] = value;
  }
  return out;
};

function Badge({ children, tone = "warning" }) {
  const tones = {
    warning: "bg-warning/15 text-warning",
    danger: "bg-danger/10 text-danger",
    success: "bg-success/15 text-success",
    muted: "bg-surface-active text-fg-muted",
  };
  return <span className={`inline-flex items-center gap-1 rounded-full px-2 py-0.5 text-[11px] font-semibold ${tones[tone]}`}>{children}</span>;
}

function NewHireCard({ item, schedules, onDone }) {
  const [form, setForm] = useState({
    department: item.department || "",
    position: item.position || "",
    start_date: item.start_date || "",
    employment_type: item.employment_type || "",
    payroll_type: item.payroll_type || "Daily",
    schedule_template_id: item.schedule_template_id ?? "",
  });
  const [rates, setRates] = useState({ daily_rate: "", monthly_basic: "", monthly_allow: "" });
  const [busy, setBusy] = useState(false);
  const set = (field) => (e) => setForm({ ...form, [field]: e.target.value });
  // Moving the hire into Admin hides the rate unless you're a superadmin.
  const isSuperAdmin = localStorage.getItem("role") === "superadmin";
  const showRates = item.can_set_rate && (isSuperAdmin || form.department !== "Admin");

  const convert = async () => {
    let pay = {};
    try {
      pay = showRates ? ratesPayload(rates, form.payroll_type) : {};
    } catch (e) {
      return toast.error(e.message);
    }
    if (!form.start_date) return toast.error("Pick the start date.");
    if (showRates && !Object.keys(pay).length && !/driver|helper/i.test(form.department)) {
      if (!(await confirmDialog("No rate entered. Convert without a rate? It can be set later in Work History."))) return;
    }
    if (!(await confirmDialog(`Convert ${item.name} to an employee (${form.department}, starts ${day(form.start_date)})?`))) return;
    try {
      setBusy(true);
      const result = await convertNewHire(item.id, {
        ...form,
        schedule_template_id: form.schedule_template_id ? Number(form.schedule_template_id) : null,
        employment_type: form.employment_type || null,
        ...pay,
      });
      const account = result?.account;
      await alertDialog(
        account
          ? `${item.name} is now an employee.\n\nLogin credentials:\nUsername: ${account.username}\nTemporary password: ${account.temporary_password}\n\n${
              result.login_email_sent
                ? `These were emailed to ${result.login_email}.`
                : result.login_email
                  ? `Couldn't email ${result.login_email} -- share these with the new hire directly.`
                  : "No email on file -- share these with the new hire directly."
            } The password won't be shown again.`
          : `${item.name} is now an employee.`,
      );
      onDone();
    } catch (e) {
      toast.error(errorOf(e), { duration: 6000 });
    } finally {
      setBusy(false);
    }
  };

  const reject = async () => {
    const note = await promptDialog(`Why reject ${item.name}? HR sees this and can send it again.`);
    if (note === null) return;
    if (!note.trim()) return toast.error("Give the reason.");
    try {
      setBusy(true);
      await rejectNewHire(item.id, note.trim());
      toast.success("Rejected. HR was told why.");
      onDone();
    } catch (e) {
      toast.error(errorOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="rounded-2xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-base font-semibold text-fg">{item.name}</p>
          <p className="text-xs text-fg-subtle">
            Applied as {item.position_applied || "--"} · sent by {item.requested_by || "--"} {when(item.requested_at)}
          </p>
        </div>
        {item.needs_superadmin && (
          <Badge tone="muted">
            <ShieldAlert size={12} /> Admin department · superadmin converts
          </Badge>
        )}
      </div>
      {item.note && <p className="mt-2 rounded-lg bg-surface-hover px-3 py-2 text-sm text-fg">“{item.note}”</p>}

      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-3">
        <label className={label} htmlFor={`nh-${item.id}-dept`}>
          Department
          <select id={`nh-${item.id}-dept`} value={form.department} onChange={set("department")} disabled={!item.can_decide} className={input}>
            {DEPARTMENTS.map((d) => (
              <option key={d} value={d}>{d}</option>
            ))}
          </select>
        </label>
        <label className={label} htmlFor={`nh-${item.id}-pos`}>
          Position
          <input id={`nh-${item.id}-pos`} value={form.position} onChange={set("position")} disabled={!item.can_decide} className={input} />
        </label>
        <label className={label} htmlFor={`nh-${item.id}-start`}>
          Start date
          <DateInput id={`nh-${item.id}-start`} value={form.start_date} onChange={(v) => setForm({ ...form, start_date: v })} disabled={!item.can_decide} className={input} />
        </label>
        <label className={label} htmlFor={`nh-${item.id}-emp`}>
          Employment type
          <select id={`nh-${item.id}-emp`} value={form.employment_type} onChange={set("employment_type")} disabled={!item.can_decide} className={input}>
            <option value="">--</option>
            {EMPLOYMENT_TYPES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </label>
        <label className={label} htmlFor={`nh-${item.id}-pay`}>
          Payroll type
          <select id={`nh-${item.id}-pay`} value={form.payroll_type} onChange={set("payroll_type")} disabled={!item.can_decide} className={input}>
            {PAYROLL_TYPES.map((t) => (
              <option key={t} value={t}>{t}</option>
            ))}
          </select>
        </label>
        <label className={label} htmlFor={`nh-${item.id}-sched`}>
          Work schedule
          <select id={`nh-${item.id}-sched`} value={form.schedule_template_id} onChange={set("schedule_template_id")} disabled={!item.can_decide} className={input}>
            <option value="">None (per trip)</option>
            {schedules.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        </label>
        {showRates && item.can_decide && (
          <RateFields payrollType={form.payroll_type} rates={rates} setRates={setRates} idPrefix={`nh-${item.id}`} />
        )}
      </div>
      {!showRates && (
        <p className="mt-2 text-xs text-fg-subtle">The rate for the Admin department is filled by a superadmin.</p>
      )}

      {item.can_decide ? (
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" disabled={busy} onClick={reject} className="rounded-lg border border-border px-4 py-2 text-sm text-danger hover:bg-danger/10 disabled:opacity-50">
            Reject
          </button>
          <button type="button" disabled={busy} onClick={convert} className="rounded-lg bg-success px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
            {busy ? "Converting..." : "Convert to employee"}
          </button>
        </div>
      ) : (
        <p className="mt-3 text-sm text-fg-subtle">Waiting for a superadmin.</p>
      )}
    </li>
  );
}

function JobChangeCard({ item, schedules, onDone }) {
  const [rates, setRates] = useState({ daily_rate: "", monthly_basic: "", monthly_allow: "" });
  const [busy, setBusy] = useState(false);
  const after = item.after || {};
  const before = item.before || {};
  const scheduleName = (id) => (id ? schedules.find((s) => s.id === Number(id))?.name || `#${id}` : "None");
  const show = (field, value) =>
    MONEY.includes(field) ? peso(value) : field === "schedule_template_id" ? scheduleName(value) : value || "--";
  const rows = Object.keys(FIELD_LABELS).filter(
    (f) => item.requested.includes(f) || (item.can_set_rate && MONEY.includes(f) && String(before[f] ?? "") !== String(after[f] ?? "")),
  );
  const showRates = item.can_set_rate && item.can_decide;

  const approve = async () => {
    let pay = {};
    try {
      pay = showRates ? ratesPayload(rates, after.payroll_type) : {};
    } catch (e) {
      return toast.error(e.message);
    }
    if (item.pay_change && showRates && !Object.keys(pay).length) {
      return toast.error("This is a pay change -- fill the new rate first.");
    }
    try {
      setBusy(true);
      const res = await approveJobChange(item.id, pay);
      toast.success(res.status === "SCHEDULED" ? `Approved. Applies on ${day(item.effective_date)}.` : "Approved. The 201 is updated.");
      onDone();
    } catch (e) {
      toast.error(errorOf(e), { duration: 6000 });
    } finally {
      setBusy(false);
    }
  };

  const reject = async () => {
    const note = await promptDialog(`Why reject this change for ${item.name}?`);
    if (note === null) return;
    if (!note.trim()) return toast.error("Give the reason.");
    try {
      setBusy(true);
      await rejectJobChange(item.id, note.trim());
      toast.success("Rejected.");
      onDone();
    } catch (e) {
      toast.error(errorOf(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <li className="rounded-2xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <Link to={`/dashboard/employees?q=${encodeURIComponent(item.name)}`} className="text-base font-semibold text-fg hover:text-primary">
            {item.name}
          </Link>
          <p className="text-xs text-fg-subtle">
            From {day(item.effective_date)} · sent by {item.requested_by || "--"} {when(item.requested_at)}
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          {item.pay_change && <Badge>Pay change · rate to fill</Badge>}
          {item.needs_superadmin && (
            <Badge tone="muted">
              <ShieldAlert size={12} /> Admin rate · superadmin
            </Badge>
          )}
        </div>
      </div>
      {item.reason && <p className="mt-2 text-sm italic text-fg-muted">“{item.reason}”</p>}

      {rows.length > 0 && (
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="text-left text-xs text-fg-subtle">
              <th className="py-1 pr-3 font-medium">What</th>
              <th className="py-1 pr-3 font-medium">Now</th>
              <th className="py-1 font-medium">After approval</th>
            </tr>
          </thead>
          <tbody>
            {rows.map((f) => (
              <tr key={f} className="border-t border-border">
                <td className="py-1.5 pr-3 text-fg-muted">{FIELD_LABELS[f]}</td>
                <td className="py-1.5 pr-3 text-fg-muted">{show(f, before[f])}</td>
                <td className="py-1.5 font-semibold text-fg">{show(f, after[f])}</td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      {showRates && (
        <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
          <p className="text-xs text-fg-subtle sm:col-span-3">
            {item.pay_change ? "New rate" : "New rate (optional)"} -- current:{" "}
            {after.payroll_type === "Monthly"
              ? `${peso(before.monthly_basic)}/month + ${peso(before.monthly_allow)} allowance`
              : `${peso(before.daily_rate)}/day`}
          </p>
          <RateFields payrollType={after.payroll_type} rates={rates} setRates={setRates} idPrefix={`jc-${item.id}`} />
        </div>
      )}
      {!item.can_set_rate && item.pay_change && (
        <p className="mt-2 text-xs text-fg-subtle">The rate for the Admin department is filled by a superadmin.</p>
      )}

      {item.can_decide ? (
        <div className="mt-4 flex flex-wrap justify-end gap-2">
          <button type="button" disabled={busy} onClick={reject} className="rounded-lg border border-border px-4 py-2 text-sm text-danger hover:bg-danger/10 disabled:opacity-50">
            Reject
          </button>
          <button type="button" disabled={busy} onClick={approve} className="rounded-lg bg-success px-4 py-2 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-50">
            {busy ? "Approving..." : "Approve"}
          </button>
        </div>
      ) : (
        <p className="mt-3 text-sm text-fg-subtle">Waiting for a superadmin (Admin department rate).</p>
      )}
    </li>
  );
}

export default function HrApprovalsPage() {
  const [data, setData] = useState(null);
  const [schedules, setSchedules] = useState([]);

  const load = () =>
    getHrApprovals()
      .then(setData)
      .catch((e) => {
        toast.error(errorOf(e));
        setData({ new_hires: [], job_changes: [], recent: [], denied: true });
      });

  useEffect(() => {
    load();
    getScheduleTemplates()
      .then(setSchedules)
      .catch(() => setSchedules([]));
  }, []);

  const empty = (text) => <p className="rounded-2xl border border-dashed border-border px-4 py-6 text-center text-sm text-fg-subtle">{text}</p>;

  return (
    <div className="space-y-6">
      <SectionTabs group="HRIS" />
      <div>
        <h1 className="text-xl font-semibold text-fg">HR Approvals</h1>
        <p className="mt-1 max-w-3xl text-sm text-fg-subtle">
          New hires sent from Applicants and Work History changes wait here. Fill the rate, then convert or approve.
          Admin department rates are filled by a superadmin.
        </p>
      </div>

      {data === null ? (
        <p className="text-sm text-fg-subtle">Loading...</p>
      ) : data.denied ? (
        empty("You need HRIS → Employees → Approve new hires and Work History changes on the Org Chart.")
      ) : (
        <>
          <section className="space-y-3">
            <h2 className="flex items-center gap-2 text-base font-semibold text-fg">
              <UserPlus size={18} /> New hires <span className="text-fg-subtle">({data.new_hires.length})</span>
            </h2>
            {data.new_hires.length === 0 ? (
              empty("No new hires waiting. HR sends them from Applicants → Send for approval.")
            ) : (
              <ul className="space-y-3">
                {data.new_hires.map((item) => (
                  <NewHireCard key={item.id} item={item} schedules={schedules} onDone={load} />
                ))}
              </ul>
            )}
          </section>

          <section className="space-y-3">
            <h2 className="flex items-center gap-2 text-base font-semibold text-fg">
              <Hourglass size={18} /> Work History changes <span className="text-fg-subtle">({data.job_changes.length})</span>
            </h2>
            {data.job_changes.length === 0 ? (
              empty("No Work History changes waiting.")
            ) : (
              <ul className="space-y-3">
                {data.job_changes.map((item) => (
                  <JobChangeCard key={item.id} item={item} schedules={schedules} onDone={load} />
                ))}
              </ul>
            )}
          </section>

          {data.recent.length > 0 && (
            <section className="space-y-3">
              <h2 className="flex items-center gap-2 text-base font-semibold text-fg">
                <History size={18} /> Recently decided
              </h2>
              <ul className="divide-y divide-border rounded-2xl border border-border bg-surface">
                {data.recent.map((item) => (
                  <li key={`${item.kind}-${item.id}`} className="flex flex-wrap items-center gap-x-3 gap-y-1 px-4 py-2.5 text-sm">
                    <span className="font-medium text-fg">{item.name}</span>
                    <span className="text-fg-subtle">{item.kind === "new_hire" ? "New hire" : `Work History from ${day(item.effective_date)}`}</span>
                    {item.status === "REJECTED" ? (
                      <Badge tone="danger">Rejected</Badge>
                    ) : (
                      <Badge tone="success">{item.kind === "new_hire" ? "Converted" : "Approved"}</Badge>
                    )}
                    <span className="text-xs text-fg-subtle">
                      by {item.decided_by || "--"} {when(item.decided_at)}
                      {item.decision_note ? ` · ${item.decision_note}` : ""}
                    </span>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}
    </div>
  );
}
