import { useState } from "react";
import { ArrowDown, ArrowUp, Eye, X } from "lucide-react";

// Delivery Summary -> Total Trips Summary -> DAILY:
// Date | CPDC | CDC | ... | 10WV | Total. CPDC / CDC (and any other hub)
// count trips leaving that hub on non-10-wheeler trucks; 10WV counts every
// 10-wheeler trip. The eye on a count lists those trips with when they
// were dispatched.
// Backend: daily_table in GET /admin/delivery-summary.

const shortDate = (iso) => {
  const [, m, d] = iso.split("-");
  return `${Number(m)}/${Number(d)}`;
};
const weekday = (iso) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", { weekday: "short" });
const longDate = (iso) =>
  new Date(`${iso}T00:00:00`).toLocaleDateString("en-US", {
    month: "long",
    day: "numeric",
    year: "numeric",
  });

const STATUS = {
  ASSIGNED: "Assigned",
  ACTIVE: "On trip",
  PENDING_MANUAL_APPROVAL: "Awaiting Superadmin",
  PENDING_APPROVAL: "Pending Approval",
  PENDING_OFFICE_REVIEW: "Pending Office",
  PENDING_FINANCE_REVIEW: "Pending Finance",
  COMPLETED: "Completed",
};

function Count({ n, onOpen, label }) {
  if (!n) return <span className="text-fg-subtle">0</span>;
  return (
    <button
      type="button"
      onClick={onOpen}
      title={`See the ${n} trip${n === 1 ? "" : "s"}`}
      aria-label={`See ${label}`}
      className="group inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-semibold tabular-nums hover:bg-primary/10 hover:text-primary"
    >
      {n}
      <Eye size={12} className="text-fg-subtle group-hover:text-primary" />
    </button>
  );
}

function TripsModal({ title, subtitle, trips, onClose }) {
  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="flex max-h-[90vh] w-full max-w-4xl flex-col rounded-t-2xl border border-border bg-surface text-fg shadow-2xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <h3 className="text-base font-semibold">{title}</h3>
            <p className="text-xs text-fg-subtle">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close"
            className="rounded-lg p-1.5 text-fg-muted hover:bg-surface-hover hover:text-fg"
          >
            <X size={18} />
          </button>
        </div>
        <div className="overflow-auto px-5 py-4">
          <table className="w-full min-w-[760px] text-sm">
            <thead className="bg-surface-hover text-xs text-fg-muted">
              <tr>
                {[
                  "#",
                  "Shipment",
                  "Driver · plate",
                  "Origin",
                  "Dispatched",
                  "Status",
                ].map((h) => (
                  <th
                    key={h}
                    className="whitespace-nowrap px-3 py-2 text-left font-semibold"
                  >
                    {h}
                  </th>
                ))}
              </tr>
            </thead>
            <tbody>
              {trips.map((t, i) => (
                <tr
                  key={t.trip_id}
                  className="border-t border-border align-top"
                >
                  <td className="px-3 py-2 tabular-nums text-fg-subtle">
                    {i + 1}
                  </td>
                  <td className="px-3 py-2">
                    <p className="font-medium">{t.shipment || "-"}</p>
                    <p className="text-xs text-fg-subtle">{t.trip_code}</p>
                  </td>
                  <td className="px-3 py-2">
                    {t.driver || "-"}
                    <span className="block text-xs text-fg-subtle">
                      {[t.plate, t.truck_type].filter(Boolean).join(" · ")}
                    </span>
                  </td>
                  <td className="px-3 py-2 text-xs text-fg-muted">
                    {t.origin}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-xs">
                    {t.dispatched_at || "-"}
                  </td>
                  <td className="whitespace-nowrap px-3 py-2 text-xs text-fg-muted">
                    {STATUS[t.status] || t.status}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>
    </div>
  );
}

// bodyClass: the scroll area's height (the Summary tab gives all three
// tables the same one so they line up).
export default function DailyHubTable({ table, bodyClass = "max-h-[60vh]" }) {
  const [open, setOpen] = useState(null); // { date, key }
  // Click the Date header to flip: newest first (today on top) / oldest first.
  const [newestFirst, setNewestFirst] = useState(true);
  if (!table) return null;
  const { columns } = table;
  const rows = [...table.rows].sort((a, b) =>
    newestFirst ? b.date.localeCompare(a.date) : a.date.localeCompare(b.date),
  );
  const today = new Date().toLocaleDateString("en-CA", { timeZone: "Asia/Manila" });
  const colTotals = Object.fromEntries(
    columns.map((c) => [
      c.key,
      rows.reduce((s, r) => s + (r.counts[c.key] || 0), 0),
    ]),
  );
  const grand = rows.reduce((s, r) => s + r.total, 0);

  const openTrips = open
    ? open.key === "__all"
      ? columns.flatMap((c) => table.trips[open.date]?.[c.key] || [])
      : table.trips[open.date]?.[open.key] || []
    : [];
  const openColumn = columns.find((c) => c.key === open?.key);

  return (
    <>
      <div className="overflow-hidden rounded-xl border border-border">
        <div className={`${bodyClass} overflow-auto`}>
          <table className="w-full text-sm text-fg">
            <thead className="sticky top-0">
              <tr>
                <th
                  className="bg-green-500 px-2 py-2 text-center text-xs font-bold text-black"
                  aria-sort={newestFirst ? "descending" : "ascending"}
                >
                  <button
                    type="button"
                    onClick={() => setNewestFirst((v) => !v)}
                    title={newestFirst ? "Newest first -- click for oldest first" : "Oldest first -- click for newest first"}
                    className="inline-flex items-center gap-1 rounded px-1 hover:bg-black/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-black/40"
                  >
                    Date
                    {newestFirst ? <ArrowDown size={12} /> : <ArrowUp size={12} />}
                  </button>
                </th>
                {columns.map((c) => (
                  <th
                    key={c.key}
                    title={c.title}
                    className="bg-green-500 px-2 py-2 text-center text-xs font-bold text-black"
                  >
                    {c.label}
                  </th>
                ))}
                <th className="bg-green-500 px-2 py-2 text-center text-xs font-bold text-black">
                  Total
                </th>
              </tr>
            </thead>
            <tbody>
              {rows.map((r) => (
                <tr
                  key={r.date}
                  className={`border-t border-border ${r.total ? "bg-green-500/10" : ""} ${
                    r.date === today ? "outline outline-2 -outline-offset-2 outline-primary" : ""
                  }`}
                >
                  <td className="whitespace-nowrap px-2 py-1 text-center">
                    <b>{shortDate(r.date)}</b>{" "}
                    {r.date === today && (
                      <span className="rounded bg-primary px-1 text-[10px] font-semibold text-primary-foreground">
                        Today
                      </span>
                    )}{" "}
                    <span className="text-[11px] text-fg-subtle">
                      {weekday(r.date)}
                    </span>
                  </td>
                  {columns.map((c) => (
                    <td key={c.key} className="px-2 py-1 text-center">
                      <Count
                        n={r.counts[c.key]}
                        label={`${c.label} trips on ${shortDate(r.date)}`}
                        onOpen={() => setOpen({ date: r.date, key: c.key })}
                      />
                    </td>
                  ))}
                  <td className="px-2 py-1 text-center">
                    <Count
                      n={r.total}
                      label={`all trips on ${shortDate(r.date)}`}
                      onOpen={() => setOpen({ date: r.date, key: "__all" })}
                    />
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot className="sticky bottom-0">
              <tr className="bg-green-600 font-bold text-white">
                <td className="px-2 py-1.5 text-center">Total</td>
                {columns.map((c) => (
                  <td
                    key={c.key}
                    className="px-2 py-1.5 text-center tabular-nums"
                  >
                    {colTotals[c.key]}
                  </td>
                ))}
                <td className="px-2 py-1.5 text-center tabular-nums">
                  {grand}
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      </div>
      <p className="mt-1 text-[11px] text-fg-subtle">
        {columns
          .filter((c) => c.title && c.title !== c.label)
          .map((c) => `${c.label} = ${c.title}`)
          .join(" · ")}
        {" · "}Click a count to see its trips.
      </p>

      {open && (
        <TripsModal
          title={`${open.key === "__all" ? "All trips" : `${openColumn?.label} trips`} · ${longDate(open.date)}`}
          subtitle={`${openTrips.length} trip${openTrips.length === 1 ? "" : "s"}${
            openColumn && openColumn.title !== openColumn.label
              ? ` · ${openColumn.title}`
              : ""
          }`}
          trips={openTrips}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}
