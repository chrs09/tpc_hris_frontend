import { useCallback, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import toast from "react-hot-toast";
import { Lock, LockOpen } from "lucide-react";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import DateInput from "../../components/ui/datePicker/DateInput";
import StatusPill from "../../components/ui/statusPill/StatusPill";
import { confirmDialog } from "../../components/ui/dialog/dialogService";
import { TABLE_HEAD, TABLE_ROW, TABLE_WRAP } from "../../components/ui/table/tableStyles";
import {
  closeMonth,
  getClosingChecklist,
  getClosingLog,
  getClosingStatus,
  reopenMonth,
} from "../../api/closingPeriod";

// Finance -> Closing Period: one closing date for the whole company.
// Finance or a superadmin closes a month after it ends; transactions dated
// on or before the closing date are locked for everyone until it's
// reopened with a reason.

const errorText = (error) => error?.response?.data?.detail || "Something went wrong.";

const longDate = (iso) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", { month: "long", day: "numeric", year: "numeric" });

const monthName = (value) =>
  new Date(`${value.slice(0, 7)}-01T00:00:00`).toLocaleDateString("en-US", { month: "long", year: "numeric" });

const ym = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`;

const lastMonth = () => {
  const d = new Date();
  return ym(new Date(d.getFullYear(), d.getMonth() - 1, 1));
};

const inputStyles =
  "w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary/30";

const LOCKED = [
  "Expenses and their payment dates",
  "Trips, trip approvals, rates and corrections",
  "Trip expenses and trip charges",
  "Stock issuance and inventory",
  "Loans and cash advance releases",
  "Corrections to completed fuel requests",
];
const STILL_OPEN = [
  "Paying an old expense with a payment date in an open month",
  "Finishing a fuel request already issued",
  "Attendance, overtime and leave, until their payroll is locked",
];

export default function ClosingPeriod() {
  const [status, setStatus] = useState(null);
  const [log, setLog] = useState([]);
  const [failed, setFailed] = useState(false);
  const [month, setMonth] = useState(lastMonth());
  const [checklist, setChecklist] = useState({ month: null, items: [], failed: false });
  const [note, setNote] = useState("");
  const [reopening, setReopening] = useState(null); // { month, reason }
  const [saving, setSaving] = useState(false);

  const load = useCallback(async () => {
    try {
      const [s, l] = await Promise.all([getClosingStatus(), getClosingLog()]);
      setStatus(s);
      setLog(l);
      setFailed(false);
    } catch {
      setFailed(true);
    }
  }, []);

  useEffect(() => {
    const run = async () => {
      await load();
    };
    run();
  }, [load]);

  const closedMonth = status?.closed_through?.slice(0, 7) || null;
  const over = Boolean(month) && month <= lastMonth();
  const alreadyClosed = Boolean(month && closedMonth && month <= closedMonth);
  const canPick = Boolean(status) && over && !alreadyClosed;

  useEffect(() => {
    if (!canPick) return undefined;
    let live = true;
    getClosingChecklist(month)
      .then((items) => live && setChecklist({ month, items, failed: false }))
      .catch(() => live && setChecklist({ month, items: [], failed: true }));
    return () => {
      live = false;
    };
  }, [month, canPick, status]);

  const checked = checklist.month === month;
  const open = checked ? checklist.items.filter((i) => i.count > 0) : [];

  const done = async (message) => {
    toast.success(message);
    window.dispatchEvent(new Event("closing-period-changed"));
    await load();
  };

  const close = async () => {
    const ok = await confirmDialog(
      `Close ${monthName(month)}? Nobody can add, edit or delete transactions dated in ${monthName(month)} or earlier until it's reopened.` +
        (open.length ? ` ${open.length} item(s) on the checklist are still unfinished.` : ""),
      { danger: open.length > 0 },
    );
    if (!ok) return;
    try {
      setSaving(true);
      await closeMonth(month, note);
      setNote("");
      await done(`${monthName(month)} is closed.`);
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  const reopen = async () => {
    try {
      setSaving(true);
      await reopenMonth(reopening.month, reopening.reason);
      const name = monthName(reopening.month);
      setReopening(null);
      await done(`${name} is open again. Close it once the fix is done.`);
    } catch (error) {
      toast.error(errorText(error));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <SectionTabs group="Finance" />

      <div>
        <h1 className="text-2xl font-bold text-fg">Closing Period</h1>
        <p className="max-w-2xl text-sm text-fg-subtle">
          Close a month once its records are final. Everything dated on or before the closing date
          is locked for the whole company, superadmin included, until the month is reopened.
        </p>
      </div>

      {failed && (
        <p className="rounded-xl border border-danger/40 bg-danger/10 p-3 text-sm text-danger">
          Couldn&apos;t load the closing period.{" "}
          <button type="button" onClick={load} className="font-semibold underline">
            Try again
          </button>
        </p>
      )}

      {status && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-surface p-4">
          <div>
            <p className="text-sm text-fg-muted">Closing date</p>
            <p className="text-2xl font-bold text-fg">
              {status.closed_through ? longDate(status.closed_through) : "No month closed yet"}
            </p>
            {status.due && (
              <p className="mt-1 text-sm font-medium text-warning">{monthName(status.due)} isn&apos;t closed yet.</p>
            )}
          </div>
          {status.can_close && closedMonth && (
            <button
              type="button"
              onClick={() => setReopening({ month: closedMonth, reason: "" })}
              className="inline-flex items-center gap-1.5 rounded-lg border border-border px-4 py-2 text-sm font-semibold text-fg hover:bg-surface-hover"
            >
              <LockOpen size={16} /> Reopen a month
            </button>
          )}
        </div>
      )}

      {status?.can_close && (
        <div className="space-y-4 rounded-2xl border border-border bg-surface p-4">
          <div className="flex flex-wrap items-end gap-3">
            <label className="block w-48">
              <span className="mb-1 block text-xs font-medium text-fg-muted">Month to close</span>
              <DateInput mode="month" value={month} onChange={setMonth} className={inputStyles} />
            </label>
            <label className="block min-w-[220px] flex-1">
              <span className="mb-1 block text-xs font-medium text-fg-muted">Note (optional)</span>
              <input value={note} onChange={(e) => setNote(e.target.value)} className={inputStyles} />
            </label>
            <button
              type="button"
              onClick={close}
              disabled={!canPick || !checked || saving}
              className="inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2.5 text-sm font-semibold text-primary-foreground disabled:opacity-50"
            >
              <Lock size={16} /> {month ? `Close ${monthName(month)}` : "Close month"}
            </button>
          </div>

          {!month ? null : alreadyClosed ? (
            <p className="text-sm text-fg-subtle">{monthName(month)} is already closed.</p>
          ) : !over ? (
            <p className="text-sm text-fg-subtle">{monthName(month)} isn&apos;t over yet.</p>
          ) : !checked ? (
            <p className="text-sm text-fg-subtle">Checking what&apos;s unfinished...</p>
          ) : checklist.failed ? (
            <p className="text-sm text-danger">
              Couldn&apos;t check what&apos;s unfinished. You can still close the month.
            </p>
          ) : open.length === 0 ? (
            <p className="text-sm font-medium text-success">Nothing unfinished up to {monthName(month)}.</p>
          ) : (
            <div>
              <p className="text-sm font-semibold text-fg">Unfinished up to {monthName(month)}</p>
              <p className="text-xs text-fg-subtle">
                Finish these first. You can close anyway, but most can&apos;t be finished until the month is reopened.
              </p>
              <ul className="mt-2 divide-y divide-border rounded-xl border border-border">
                {open.map((i) => (
                  <li key={i.key} className="flex items-center justify-between gap-3 px-3 py-2 text-sm">
                    <Link to={i.path} className="text-fg hover:text-primary hover:underline">
                      {i.label}
                    </Link>
                    <StatusPill tone="warning">{i.count}</StatusPill>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>
      )}

      <div className="grid gap-4 md:grid-cols-2">
        {[
          ["Locked once a month is closed", LOCKED],
          ["Still allowed", STILL_OPEN],
        ].map(([title, items]) => (
          <div key={title} className="rounded-2xl border border-border bg-surface p-4">
            <p className="text-sm font-semibold text-fg">{title}</p>
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-fg-muted">
              {items.map((item) => (
                <li key={item}>{item}</li>
              ))}
            </ul>
          </div>
        ))}
      </div>

      <div>
        <h2 className="mb-2 text-base font-semibold text-fg">History</h2>
        <div className={TABLE_WRAP}>
          <table className="w-full text-sm">
            <thead className={TABLE_HEAD}>
              <tr>
                <th className="px-4 py-3 text-left">When</th>
                <th className="px-4 py-3 text-left">Action</th>
                <th className="px-4 py-3 text-left">Closing date</th>
                <th className="px-4 py-3 text-left">By</th>
                <th className="px-4 py-3 text-left">Reason / note</th>
                <th className="px-4 py-3 text-left">Unfinished when closed</th>
              </tr>
            </thead>
            <tbody>
              {log.length === 0 ? (
                <tr>
                  <td colSpan={6} className="px-4 py-8 text-center text-fg-subtle">
                    {status ? "Closes and reopens will be listed here." : "Loading..."}
                  </td>
                </tr>
              ) : (
                log.map((r) => (
                  <tr key={r.id} className={TABLE_ROW}>
                    <td className="whitespace-nowrap px-4 py-3 text-fg-muted">
                      {new Date(r.at).toLocaleString("en-PH", {
                        timeZone: "Asia/Manila",
                        dateStyle: "medium",
                        timeStyle: "short",
                      })}
                    </td>
                    <td className="px-4 py-3">
                      <StatusPill tone={r.action === "close" ? "success" : "warning"}>
                        {r.action === "close" ? "Closed" : "Reopened"}
                      </StatusPill>
                    </td>
                    <td className="whitespace-nowrap px-4 py-3 font-medium text-fg">
                      {longDate(r.closed_through)}
                      {r.closed_before && (
                        <span className="block text-xs font-normal text-fg-subtle">
                          was {longDate(r.closed_before)}
                        </span>
                      )}
                    </td>
                    <td className="px-4 py-3 text-fg-muted">{r.by || "—"}</td>
                    <td className="whitespace-pre-wrap px-4 py-3 text-fg-muted">{r.note || "—"}</td>
                    <td className="px-4 py-3 text-xs text-fg-subtle">
                      {r.open_items.length
                        ? r.open_items.map((i) => <span key={i.key} className="block">{`${i.label}: ${i.count}`}</span>)
                        : "—"}
                    </td>
                  </tr>
                ))
              )}
            </tbody>
          </table>
        </div>
      </div>

      {reopening && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4">
          <div role="dialog" aria-modal="true" aria-label="Reopen a month" className="w-full max-w-md rounded-2xl border border-border bg-surface p-5 shadow-xl">
            <h2 className="text-lg font-semibold text-fg">Reopen a month</h2>
            <p className="mt-1 text-sm text-fg-subtle">
              This month and every month after it will be open again. Close them once the fix is done.
            </p>
            <div className="mt-4 space-y-3">
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-fg-muted">Reopen from</span>
                <DateInput
                  mode="month"
                  value={reopening.month}
                  onChange={(v) => setReopening((p) => ({ ...p, month: v }))}
                  className={inputStyles}
                />
              </label>
              <label className="block">
                <span className="mb-1 block text-xs font-medium text-fg-muted">Reason</span>
                <textarea
                  rows={3}
                  value={reopening.reason}
                  onChange={(e) => setReopening((p) => ({ ...p, reason: e.target.value }))}
                  placeholder="What needs fixing"
                  className={inputStyles}
                />
              </label>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setReopening(null)}
                className="rounded-lg border border-border px-4 py-2 text-sm text-fg-muted"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={reopen}
                disabled={saving || !reopening.month || !reopening.reason.trim()}
                className="rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground disabled:opacity-50"
              >
                {saving ? "Reopening..." : "Reopen"}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
