import { peso } from "./format";

// Trip budget -> the trip's lane budget (Lane Budgets snapshot): how the
// request compared when filed, and budget vs actual once liquidated.
// Not shown to the driver (the API leaves `budget` out for them).
const FLAGS = {
  within: { label: "Within lane budget", cls: "bg-success/10 text-success" },
  over: { label: "Above lane budget", cls: "bg-warning/10 text-warning" },
  no_lane: { label: "No lane budget · flagged", cls: "bg-warning/10 text-warning" },
};

export default function LaneBudgetPanel({ expense }) {
  const budget = expense.budget;
  if (!budget) return null;
  const flag = FLAGS[budget.flag] || FLAGS.within;
  const hasActual = expense.actual_lines?.length > 0;

  // Budget vs actual by category.
  const rows = {};
  (budget.lines || []).forEach((l) => {
    rows[l.category] = rows[l.category] || { label: l.category_label, budget: 0, actual: 0 };
    rows[l.category].budget += l.amount;
  });
  (expense.actual_lines || []).forEach((l) => {
    rows[l.category] = rows[l.category] || { label: l.category_label, budget: 0, actual: 0 };
    rows[l.category].actual += l.amount;
  });
  const list = Object.values(rows);

  return (
    <section className="rounded-xl border border-border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="font-semibold">Lane budget</h3>
        <span className={`rounded-full px-2 py-0.5 text-xs font-semibold ${flag.cls}`}>{flag.label}</span>
      </div>
      {budget.lane && <p className="mt-0.5 text-xs text-fg-subtle">{budget.lane}</p>}
      {budget.reason && (
        <p className="mt-2 rounded-lg bg-surface-hover px-3 py-2 text-xs text-fg-muted">Reason: {budget.reason}</p>
      )}
      {budget.total != null && (
        <div className="mt-2 grid grid-cols-3 gap-2 text-xs">
          <div>
            <p className="text-fg-subtle">Budget</p>
            <p className="font-semibold tabular-nums">{peso(budget.total)}</p>
          </div>
          <div>
            <p className="text-fg-subtle">Requested</p>
            <p className="font-semibold tabular-nums">{peso(expense.requested_total)}</p>
          </div>
          <div>
            <p className="text-fg-subtle">Max without approval</p>
            <p className="font-semibold tabular-nums">
              {budget.max_without_approval != null ? peso(budget.max_without_approval) : "-"}
            </p>
          </div>
        </div>
      )}

      {hasActual && budget.lines?.length > 0 && (
        <div className="mt-3 overflow-x-auto">
          <p className="mb-1 text-xs font-semibold text-fg-muted">Budget vs actual</p>
          <table className="w-full text-xs">
            <thead className="text-fg-subtle">
              <tr>
                <th className="py-1 text-left font-medium">Item</th>
                <th className="py-1 text-right font-medium">Budget</th>
                <th className="py-1 text-right font-medium">Actual</th>
                <th className="py-1 text-right font-medium">Difference</th>
              </tr>
            </thead>
            <tbody>
              {list.map((r) => {
                const diff = r.actual - r.budget;
                return (
                  <tr key={r.label} className="border-t border-border">
                    <td className="py-1">{r.label}</td>
                    <td className="py-1 text-right tabular-nums">{peso(r.budget)}</td>
                    <td className="py-1 text-right tabular-nums">{peso(r.actual)}</td>
                    <td className={`py-1 text-right font-semibold tabular-nums ${diff > 0 ? "text-danger" : "text-fg-muted"}`}>
                      {diff > 0 ? "▲ +" : diff < 0 ? "▼ " : ""}
                      {peso(diff)}
                    </td>
                  </tr>
                );
              })}
              <tr className="border-t border-border font-semibold">
                <td className="py-1">Total</td>
                <td className="py-1 text-right tabular-nums">{peso(budget.total)}</td>
                <td className="py-1 text-right tabular-nums">{peso(expense.actual_total)}</td>
                <td className="py-1 text-right tabular-nums">{peso(expense.actual_total - budget.total)}</td>
              </tr>
            </tbody>
          </table>
        </div>
      )}
    </section>
  );
}
