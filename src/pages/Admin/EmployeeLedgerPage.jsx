import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import { ExternalLink, UserRound } from "lucide-react";
import SearchInput from "../../components/ui/searchInput/SearchInput";
import DateRangeFilter from "../../components/ui/datePicker/DateRangeFilter";
import StatusPill from "../../components/ui/statusPill/StatusPill";
import Highlight from "../../components/ui/highlight/Highlight";
import { TABLE_HEAD, TABLE_ROW, TABLE_WRAP } from "../../components/ui/table/tableStyles";
import { getEmployeeLedger, searchLedgerPeople } from "../../api/employeeLedger";

// Superadmin -> Employee Transactions: search a name (matched anywhere,
// e.g. "ian"), pick the person, and see every pay / money record under them
// -- pay rate changes, payslips, adjustments, cash advances, loans, trip
// charges, trip expenses, incentives, fuel, finance expenses, stock issued.
// Read only; each row opens the page that owns it.
// Backend: app/api/admin/employee_ledger.py.

const peso = (v) =>
  v == null ? "" : `₱${Number(v).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const fmtDate = (iso) =>
  iso
    ? new Date(`${iso}T00:00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })
    : "—";

const GOOD = ["released", "paid", "applied", "approved", "completed", "settled", "liquidated", "deducted", "issued", "active"];
const BAD = ["rejected", "cancelled", "voided", "declined", "returned"];
const toneFor = (status = "") => {
  const s = String(status).toLowerCase();
  if (GOOD.includes(s)) return "success";
  if (BAD.includes(s)) return "danger";
  if (!s) return "neutral";
  return "warning";
};
const statusText = (s) => String(s || "").replace(/_/g, " ");

function Amount({ item }) {
  if (item.amount == null) return <span className="text-fg-subtle">—</span>;
  if (item.type === "pay_rate") {
    const up = item.amount > 0;
    return (
      <span className={up ? "text-success" : "text-danger"} title="Change in rate">
        {up ? "+" : "−"}
        {peso(Math.abs(item.amount))}
      </span>
    );
  }
  if (item.flow === "in") return <span className="font-semibold text-success">+{peso(item.amount)}</span>;
  if (item.flow === "out") return <span className="font-semibold text-danger">−{peso(item.amount)}</span>;
  return (
    <span className="text-fg-muted" title="For reference: not money paid to or taken from the employee">
      {peso(item.amount)}
    </span>
  );
}

export default function EmployeeLedgerPage() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") || "");
  const [term, setTerm] = useState(q.trim());
  const [people, setPeople] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");
  const employeeId = params.get("employee_id");

  const [range, setRange] = useState({ from: "", to: "" });
  const [ledger, setLedger] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [type, setType] = useState("all");
  const [filter, setFilter] = useState("");

  // Search once typing pauses.
  useEffect(() => {
    const timer = setTimeout(() => setTerm(q.trim()), 300);
    return () => clearTimeout(timer);
  }, [q]);

  useEffect(() => {
    if (term.length < 2) return undefined;
    let cancelled = false;
    const run = async () => {
      setSearching(true);
      setSearchError("");
      try {
        const rows = await searchLedgerPeople(term);
        if (!cancelled) setPeople(rows);
      } catch (err) {
        if (!cancelled) setSearchError(err.response?.data?.detail || "Search failed.");
      } finally {
        if (!cancelled) setSearching(false);
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [term]);

  useEffect(() => {
    if (!employeeId) return undefined;
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      setError("");
      try {
        const data = await getEmployeeLedger(employeeId, range);
        if (!cancelled) setLedger(data);
      } catch (err) {
        if (!cancelled) setError(err.response?.data?.detail || "Couldn't load transactions.");
      } finally {
        if (!cancelled) setLoading(false);
      }
    };
    run();
    return () => {
      cancelled = true;
    };
  }, [employeeId, range]);

  const pick = (id) => {
    const next = new URLSearchParams(params);
    next.set("employee_id", id);
    if (q.trim()) next.set("q", q.trim());
    setParams(next);
    setType("all");
    setFilter("");
  };

  // Shown only for the current search / person (no reset in effects).
  const shownPeople = term.length >= 2 ? people : [];
  const view = employeeId && String(ledger?.employee?.id) === String(employeeId) ? ledger : null;

  const items = useMemo(() => {
    const all = view?.items || [];
    const f = filter.trim().toLowerCase();
    return all.filter(
      (i) =>
        (type === "all" || i.type === type) &&
        (!f || `${i.title} ${i.detail || ""} ${i.status || ""}`.toLowerCase().includes(f)),
    );
  }, [view, type, filter]);

  const labelOf = useMemo(
    () => Object.fromEntries((view?.types || []).map((t) => [t.type, t.label])),
    [view],
  );
  const totals = view?.totals || [];
  const grand = totals.reduce((acc, t) => ({ in: acc.in + t.in, out: acc.out + t.out }), { in: 0, out: 0 });
  const emp = view?.employee;

  return (
    <div className="space-y-5 p-4 sm:p-6">
      <header>
        <h1 className="text-2xl font-bold text-fg">Employee Transactions</h1>
        <p className="text-sm text-fg-muted">
          Search a name, then pick the person to see every pay and money record under them.
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-[18rem_1fr]">
        {/* People */}
        <aside className="space-y-3">
          <SearchInput
            value={q}
            onChange={setQ}
            placeholder="Name, e.g. ian"
            className="sm:w-full"
          />
          <div className="rounded-2xl border border-border bg-surface">
            {term.length < 2 && (
              <p className="p-4 text-sm text-fg-subtle">Type at least 2 letters. Matches anywhere in the name.</p>
            )}
            {searching && <p className="p-4 text-sm text-fg-subtle">Searching...</p>}
            {searchError && <p className="p-4 text-sm text-danger">{searchError}</p>}
            {term.length >= 2 && !searching && !searchError && !shownPeople.length && (
              <p className="p-4 text-sm text-fg-subtle">No one named &quot;{term}&quot;.</p>
            )}
            <ul className="max-h-[60vh] overflow-y-auto">
              {shownPeople.map((p) => {
                const active = String(p.id) === String(employeeId);
                return (
                  <li key={p.id} className="border-b border-border last:border-0">
                    <button
                      type="button"
                      onClick={() => pick(p.id)}
                      aria-current={active ? "true" : undefined}
                      className={`block w-full px-4 py-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                        active ? "bg-primary/10" : "hover:bg-surface-hover"
                      }`}
                    >
                      <span className="block text-sm font-medium text-fg">
                        <Highlight text={p.name} query={term} />
                      </span>
                      <span className="block text-xs text-fg-subtle">
                        {[p.position, p.department, p.is_active ? null : "inactive"].filter(Boolean).join(" · ")}
                      </span>
                    </button>
                  </li>
                );
              })}
            </ul>
          </div>
        </aside>

        {/* Ledger */}
        <section className="min-w-0 space-y-4">
          {!employeeId && (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border p-10 text-center">
              <UserRound className="mb-2 text-fg-subtle" size={28} />
              <p className="text-sm text-fg-muted">Pick someone from the search results to see their transactions.</p>
            </div>
          )}
          {error && <p className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{error}</p>}
          {employeeId && loading && <p className="text-sm text-fg-subtle">Loading...</p>}

          {emp && (
            <>
              <div className="rounded-2xl border border-border bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div>
                    <h2 className="text-lg font-semibold text-fg">{emp.name}</h2>
                    <p className="text-sm text-fg-muted">
                      {[emp.position, emp.department].filter(Boolean).join(" · ")}
                      {!emp.is_active && " · inactive"}
                      {emp.date_hired && ` · hired ${fmtDate(emp.date_hired)}`}
                    </p>
                  </div>
                  <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
                    {emp.daily_rate != null && (
                      <div>
                        <dt className="text-xs text-fg-subtle">Daily rate</dt>
                        <dd className="font-medium text-fg">{peso(emp.daily_rate)}</dd>
                      </div>
                    )}
                    {emp.monthly_basic != null && (
                      <div>
                        <dt className="text-xs text-fg-subtle">Monthly basic</dt>
                        <dd className="font-medium text-fg">{peso(emp.monthly_basic)}</dd>
                      </div>
                    )}
                    <div>
                      <dt className="text-xs text-fg-subtle">Allowance</dt>
                      <dd className="font-medium text-fg">{emp.monthly_allow != null ? peso(emp.monthly_allow) : "—"}</dd>
                    </div>
                    <div>
                      <dt className="text-xs text-fg-subtle">Bank</dt>
                      <dd className="font-medium text-fg">{emp.bank_type || "—"}</dd>
                    </div>
                  </dl>
                </div>
              </div>

              <div className="flex flex-wrap items-center gap-3">
                <DateRangeFilter from={range.from} to={range.to} onChange={setRange} />
                {(range.from || range.to) && (
                  <button
                    type="button"
                    onClick={() => setRange({ from: "", to: "" })}
                    className="text-sm font-medium text-primary hover:underline"
                  >
                    All dates
                  </button>
                )}
                <SearchInput value={filter} onChange={setFilter} placeholder="Filter rows" className="sm:ml-auto sm:w-56" />
              </div>

              {/* Totals per kind -- also the type filter */}
              <div className={TABLE_WRAP}>
                <table className="w-full text-sm">
                  <thead className={TABLE_HEAD}>
                    <tr>
                      <th className="px-4 py-2.5 text-left">Kind</th>
                      <th className="px-4 py-2.5 text-right">Records</th>
                      <th className="px-4 py-2.5 text-right">Received</th>
                      <th className="px-4 py-2.5 text-right">Deducted</th>
                    </tr>
                  </thead>
                  <tbody>
                    {[{ type: "all", label: "All", count: view.items.length, ...grand }, ...totals].map((t) => (
                      <tr
                        key={t.type}
                        className={`${TABLE_ROW} cursor-pointer ${type === t.type ? "bg-primary/10" : ""}`}
                        onClick={() => setType(t.type)}
                      >
                        <td className="px-4 py-2">
                          <button
                            type="button"
                            onClick={() => setType(t.type)}
                            aria-pressed={type === t.type}
                            className={`text-left focus:outline-none focus-visible:underline ${
                              t.type === "all" ? "font-semibold text-fg" : "text-fg"
                            }`}
                          >
                            {t.label}
                          </button>
                        </td>
                        <td className="px-4 py-2 text-right tabular-nums text-fg-muted">{t.count}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-success">{t.in ? peso(t.in) : "—"}</td>
                        <td className="px-4 py-2 text-right tabular-nums text-danger">{t.out ? peso(t.out) : "—"}</td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
              <p className="text-xs text-fg-subtle">
                Received / Deducted count only money actually released, paid or deducted. Grey amounts are for
                reference (rates, company costs, things not released yet).
              </p>

              {view.skipped?.length > 0 && (
                <p className="rounded-xl bg-warning/10 p-3 text-xs text-warning">
                  Couldn&apos;t read: {view.skipped.join("; ")}
                </p>
              )}

              <div className={TABLE_WRAP}>
                <table className="w-full min-w-[720px] text-sm">
                  <thead className={TABLE_HEAD}>
                    <tr>
                      <th className="px-4 py-2.5 text-left">Date</th>
                      <th className="px-4 py-2.5 text-left">Kind</th>
                      <th className="px-4 py-2.5 text-left">Details</th>
                      <th className="px-4 py-2.5 text-right">Amount</th>
                      <th className="px-4 py-2.5 text-left">Status</th>
                      <th className="px-2 py-2.5" aria-label="Open" />
                    </tr>
                  </thead>
                  <tbody>
                    {!items.length && (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-fg-subtle">
                          No transactions{type !== "all" || filter || range.from ? " match these filters" : " yet"}.
                        </td>
                      </tr>
                    )}
                    {items.map((i) => (
                      <tr key={i.key} className={TABLE_ROW}>
                        <td className="whitespace-nowrap px-4 py-2.5 text-fg-muted">{fmtDate(i.date)}</td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-fg-muted">{labelOf[i.type] || i.type}</td>
                        <td className="px-4 py-2.5">
                          <span className="block font-medium text-fg">{i.title}</span>
                          {i.detail && <span className="block text-xs text-fg-subtle">{i.detail}</span>}
                        </td>
                        <td className="whitespace-nowrap px-4 py-2.5 text-right tabular-nums">
                          <Amount item={i} />
                        </td>
                        <td className="px-4 py-2.5">
                          {i.status && <StatusPill tone={toneFor(i.status)}>{statusText(i.status)}</StatusPill>}
                        </td>
                        <td className="px-2 py-2.5">
                          {i.path && (
                            <Link
                              to={i.path}
                              title="Open its page"
                              aria-label={`Open ${i.title}`}
                              className="inline-flex rounded-md p-1.5 text-fg-subtle hover:bg-surface-hover hover:text-primary"
                            >
                              <ExternalLink size={15} />
                            </Link>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </section>
      </div>
    </div>
  );
}
