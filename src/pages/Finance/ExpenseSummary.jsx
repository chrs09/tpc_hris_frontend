import { useEffect, useMemo, useState } from "react";
import { Link } from "react-router-dom";
import { CheckCircle2, ChevronRight } from "lucide-react";
import { getExpenseSummary } from "../../api/expenseSetup";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import { TABLE_HEAD, TABLE_ROW, TABLE_WRAP } from "../../components/ui/table/tableStyles";

// Finance -> Expense Summary: one month of spending (backend
// app/services/expense_summary.py) -- totals, trip costs vs lane budgets,
// by category, by cost center and the open exceptions.

const errorText = (error) =>
  error.response?.data?.detail || error.message || "Something went wrong.";

const peso = (n, digits = 0) =>
  `₱${Number(n || 0).toLocaleString("en-PH", {
    minimumFractionDigits: digits,
    maximumFractionDigits: digits,
  })}`;

// The last 18 months, newest first: { value: "YYYY-MM", label: "November 2026" }.
const monthOptions = () => {
  const now = new Date();
  return Array.from({ length: 18 }, (_, i) => {
    const d = new Date(now.getFullYear(), now.getMonth() - i, 1);
    return {
      value: `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`,
      label: d.toLocaleDateString("en-US", { month: "long", year: "numeric" }),
    };
  });
};

// Where each open exception is worked on.
const EXCEPTION_LINKS = {
  receipts_missing: "/dashboard/finance/expenses",
  waiting_receive: "/dashboard/finance/expenses",
  cash_advances_overdue: "/dashboard/approvals?tab=trip_expense",
  liquidations_review: "/dashboard/approvals?tab=trip_expense",
};

function StatCard({ label, value, valueClass = "text-fg", children }) {
  return (
    <div className="rounded-xl border border-border bg-surface p-4">
      <p className="text-sm text-fg-muted">{label}</p>
      <p className={`mt-2 text-2xl font-semibold tabular-nums ${valueClass}`}>{value}</p>
      <div className="mt-1 text-xs text-fg-subtle">{children}</div>
    </div>
  );
}

function Panel({ title, note, children }) {
  return (
    <section className="rounded-xl border border-border bg-surface p-4">
      <div className="mb-3 flex items-baseline justify-between gap-2">
        <h2 className="text-sm font-semibold text-fg">{title}</h2>
        {note && <span className="text-xs text-fg-subtle">{note}</span>}
      </div>
      {children}
    </section>
  );
}

function Empty({ children }) {
  return <p className="py-6 text-center text-sm text-fg-subtle">{children}</p>;
}

// Horizontal bars, longest first; the widest category fills the track.
function CategoryBars({ rows }) {
  const top = rows[0]?.amount || 0;
  return (
    <ul className="space-y-3">
      {rows.map((r) => (
        <li key={r.name} title={`${r.name}: ${peso(r.amount, 2)} (${r.share}% of the month)`}>
          <div className="flex items-baseline justify-between gap-3 text-sm">
            <span className="min-w-0 truncate text-fg">{r.name}</span>
            <span className="shrink-0 tabular-nums text-fg-muted">{peso(r.amount)}</span>
          </div>
          <div className="mt-1 h-2 rounded-full bg-surface-hover">
            <div
              className="h-2 rounded-full bg-primary"
              style={{ width: `${top ? Math.max((r.amount / top) * 100, 1) : 0}%` }}
            />
          </div>
        </li>
      ))}
    </ul>
  );
}

function TripCostNote({ trip }) {
  if (!trip.trips) return "No trip costs this month";
  if (!trip.budgeted_trips) return "None of these trips has a lane budget";
  const over = trip.over;
  const partial =
    trip.budgeted_trips < trip.trips
      ? ` (${trip.budgeted_trips} of ${trip.trips} trips have a lane budget)`
      : "";
  if (over > 0)
    return (
      <>
        <span className="font-medium text-danger">{peso(over)} over</span> the {peso(trip.budget)} budget
        {partial}
      </>
    );
  return (
    <>
      <span className="font-medium text-success">{peso(-over)} under</span> the {peso(trip.budget)} budget
      {partial}
    </>
  );
}

export default function ExpenseSummary() {
  const months = useMemo(() => monthOptions(), []);
  const [month, setMonth] = useState(months[0].value);
  // The last answer: { month, data, error }. The month it was for tells
  // whether a newer month is still loading (the old numbers stay, dimmed).
  const [result, setResult] = useState({ month: null, data: null, error: "" });

  useEffect(() => {
    let live = true;
    getExpenseSummary(month)
      .then((res) => live && setResult({ month, data: res, error: "" }))
      .catch((e) => live && setResult({ month, data: null, error: errorText(e) }));
    return () => {
      live = false;
    };
  }, [month]);

  const { data, error } = result;
  const loading = result.month !== month;
  const trip = data?.trip;

  return (
    <div className="space-y-5">
      <SectionTabs group="Finance" />

      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold text-fg">Expense Summary</h1>
          <p className="mt-1 max-w-[70ch] text-sm text-fg-subtle">
            Received expenses, issued stock, settled trip expenses and fuel for the month. Stock
            counts when it's issued, not when it's bought.
          </p>
        </div>
        <label className="flex items-center gap-2 text-sm text-fg-muted">
          Period
          <select
            value={month}
            onChange={(e) => setMonth(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary/30"
          >
            {months.map((m) => (
              <option key={m.value} value={m.value}>
                {m.label}
              </option>
            ))}
          </select>
        </label>
      </div>

      {error && (
        <p className="rounded-lg border border-danger/30 bg-danger/5 px-4 py-3 text-sm text-danger">{error}</p>
      )}

      {!data && loading && <p className="py-10 text-center text-sm text-fg-subtle">Loading the summary…</p>}

      {data && (
        <div className={`space-y-5 transition-opacity ${loading ? "opacity-60" : ""}`}>
          <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
            <StatCard label="Total expenses (posted)" value={peso(data.total)}>
              {data.label}
            </StatCard>
            <StatCard label="Trip costs vs budget" value={peso(trip.cost)}>
              <TripCostNote trip={trip} />
            </StatCard>
            <StatCard
              label="Average cost per trip"
              value={trip.average == null ? "—" : peso(trip.average)}
            >
              {trip.trips} {trip.trips === 1 ? "trip" : "trips"}
            </StatCard>
            <StatCard
              label="Open exceptions"
              value={data.exception_count}
              valueClass={data.exception_count ? "text-danger" : "text-fg"}
            >
              Open right now, for any month
            </StatCard>
          </div>

          <div className="grid gap-5 lg:grid-cols-5">
            <div className="lg:col-span-3">
              <Panel title="By category" note={data.by_category.length ? `${data.by_category.length} categories` : null}>
                {data.by_category.length ? (
                  <CategoryBars rows={data.by_category} />
                ) : (
                  <Empty>No posted expenses in {data.label}.</Empty>
                )}
              </Panel>
            </div>

            <div className="space-y-5 lg:col-span-2">
              <Panel title="By cost center">
                {data.by_cost_center.length ? (
                  <div className={TABLE_WRAP}>
                    <table className="w-full text-sm">
                      <thead className={TABLE_HEAD}>
                        <tr>
                          <th className="px-3 py-2 text-left">Cost center</th>
                          <th className="px-3 py-2 text-right">Amount</th>
                          <th className="px-3 py-2 text-right">Share</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.by_cost_center.map((r) => (
                          <tr key={r.name} className={TABLE_ROW}>
                            <td className="px-3 py-2 text-fg">{r.name}</td>
                            <td className="px-3 py-2 text-right tabular-nums text-fg">{peso(r.amount)}</td>
                            <td className="px-3 py-2 text-right tabular-nums text-fg-muted">{Math.round(r.share)}%</td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                ) : (
                  <Empty>Nothing to show for {data.label}.</Empty>
                )}
              </Panel>

              <Panel title="Open exceptions">
                <ul className="divide-y divide-border">
                  {data.exceptions.map((e) => {
                    const to = EXCEPTION_LINKS[e.key];
                    const body = (
                      <>
                        <span className="min-w-0">
                          <span className="block text-sm text-fg">{e.label}</span>
                          <span className="block text-xs text-fg-subtle">
                            {e.detail}
                            {e.amount ? ` (${peso(e.amount)})` : ""}
                          </span>
                        </span>
                        <span className="flex shrink-0 items-center gap-1">
                          <span
                            className={`min-w-7 rounded-full px-2 py-0.5 text-center text-xs font-semibold tabular-nums ${
                              e.count ? "bg-danger/10 text-danger" : "bg-surface-hover text-fg-subtle"
                            }`}
                          >
                            {e.count}
                          </span>
                          {to && <ChevronRight className="h-4 w-4 text-fg-subtle" aria-hidden="true" />}
                        </span>
                      </>
                    );
                    return (
                      <li key={e.key}>
                        {to ? (
                          <Link
                            to={to}
                            className="-mx-2 flex items-center justify-between gap-3 rounded-lg px-2 py-2.5 hover:bg-surface-hover focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/30"
                          >
                            {body}
                          </Link>
                        ) : (
                          <div className="flex items-center justify-between gap-3 py-2.5">{body}</div>
                        )}
                      </li>
                    );
                  })}
                </ul>
                {data.exception_count === 0 && (
                  <p className="mt-2 flex items-center gap-1.5 text-xs text-fg-subtle">
                    <CheckCircle2 className="h-3.5 w-3.5 text-success" aria-hidden="true" />
                    Nothing open right now.
                  </p>
                )}
              </Panel>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
