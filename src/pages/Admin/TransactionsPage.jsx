import { useEffect, useMemo, useState } from "react";
import { Link, useSearchParams } from "react-router-dom";
import {
  Building2,
  ExternalLink,
  Fuel,
  LifeBuoy,
  Receipt,
  Route,
  Search,
  Store,
  Truck,
  UserRound,
  Wallet,
} from "lucide-react";
import SearchInput from "../../components/ui/searchInput/SearchInput";
import DateRangeFilter from "../../components/ui/datePicker/DateRangeFilter";
import StatusPill from "../../components/ui/statusPill/StatusPill";
import Highlight from "../../components/ui/highlight/Highlight";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import ColumnValueFilter from "../../components/ui/table/ColumnValueFilter";
import { TABLE_HEAD, TABLE_ROW, TABLE_WRAP } from "../../components/ui/table/tableStyles";
import { getTimeline, searchTransactions } from "../../api/employeeLedger";

// Administrator -> Transactions (superadmin). One search box across the
// modules -- results grouped like the sidebar (HRIS, Trip Management,
// Customers, Suppliers, Fleet Management, Cash Advance, Finance,
// Tickets). Search a name, plate number, trip ticket / shipment number,
// customer, supplier, CA reference, expense / receipt / PO number or a
// ticket. Pick a result to see everything recorded under it on one
// timeline; rows that point at another record (e.g. a person's trip)
// open that record's timeline here. The Kind and Status headers filter
// like Excel. Read only.
// Backend: app/api/admin/transactions.py (+ employee_ledger.py).

// The URL keeps what's open as ?<kind>_id=<id>, e.g. ?trip_id=12.
const KINDS = ["employee", "trip", "customer", "supplier", "vehicle", "cash_advance", "expense", "ticket"];

const ICONS = {
  employee: UserRound,
  trip: Route,
  customer: Store,
  supplier: Building2,
  vehicle: Truck,
  cash_advance: Wallet,
  expense: Receipt,
  ticket: LifeBuoy,
  fuel: Fuel,
};

function KindIcon({ kind, size = 14, className = "" }) {
  const Icon = ICONS[kind] || Search;
  return <Icon size={size} className={className} />;
}

const peso = (v) =>
  v == null ? "" : `₱${Number(v).toLocaleString("en-PH", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const fmtDate = (iso) =>
  iso
    ? new Date(`${iso}T00:00:00`).toLocaleDateString("en-PH", { month: "short", day: "numeric", year: "numeric" })
    : "—";

const GOOD = [
  "released", "paid", "applied", "approved", "completed", "settled", "liquidated", "deducted",
  "issued", "active", "done", "repaired", "renewed", "available", "resolved", "unblocked",
];
const BAD = [
  "rejected", "cancelled", "voided", "declined", "returned", "breakdown", "retired", "blocked", "on hold",
];
const toneFor = (status = "") => {
  const s = String(status).toLowerCase().replace(/_/g, " ");
  if (GOOD.includes(s)) return "success";
  if (BAD.includes(s)) return "danger";
  if (!s) return "neutral";
  return "warning";
};
const statusText = (s) => String(s || "").replace(/_/g, " ");
const NO_STATUS = "__none__";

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
  if (item.flow === "cost")
    return (
      <span className="font-semibold text-fg" title="Money spent">
        {peso(item.amount)}
      </span>
    );
  return (
    <span className="text-fg-muted" title="For reference: not money paid, deducted or spent">
      {peso(item.amount)}
    </span>
  );
}

const linkTo = (kind, id, q) => `/dashboard/transactions?${kind}_id=${id}${q ? `&q=${encodeURIComponent(q)}` : ""}`;

export default function TransactionsPage() {
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") || "");
  const [term, setTerm] = useState(q.trim());
  const [groups, setGroups] = useState([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState("");

  const openKind = KINDS.find((k) => params.get(`${k}_id`));
  const openId = openKind ? params.get(`${openKind}_id`) : null;

  const [range, setRange] = useState({ from: "", to: "" });
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [kinds, setKinds] = useState(null); // Set of types shown, null = all
  const [statuses, setStatuses] = useState(null); // Set of statuses shown, null = all
  const [filter, setFilter] = useState("");
  // Filters belong to the record they were set on.
  const [filtersFor, setFiltersFor] = useState("");
  const openKey = openKind ? `${openKind}:${openId}` : "";
  if (filtersFor !== openKey) {
    setFiltersFor(openKey);
    setKinds(null);
    setStatuses(null);
    setFilter("");
  }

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
        const rows = await searchTransactions(term);
        if (!cancelled) setGroups(rows);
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
    if (!openKind) return undefined;
    let cancelled = false;
    const run = async () => {
      setLoading(true);
      setError("");
      try {
        const res = await getTimeline(openKind, openId, range);
        if (!cancelled) setData(res);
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
  }, [openKind, openId, range]);

  const pick = (row) => {
    const next = new URLSearchParams();
    next.set(`${row.kind}_id`, row.id);
    if (q.trim()) next.set("q", q.trim());
    setParams(next);
  };

  // Shown only for the current search / pick (no reset in effects).
  const shownGroups = term.length >= 2 ? groups : [];
  const view = data && data.kind === openKind && String(data.id) === String(openId) ? data : null;
  const money = view?.money || "none";

  const labelOf = useMemo(() => Object.fromEntries((view?.types || []).map((t) => [t.type, t.label])), [view]);
  const allItems = useMemo(() => view?.items || [], [view]);

  // Excel-style choices: only values that appear, with counts.
  const kindOptions = useMemo(
    () => (view?.totals || []).map((t) => ({ value: t.type, label: t.label, count: t.count })),
    [view],
  );
  const statusOptions = useMemo(() => {
    const counts = new Map();
    allItems.forEach((i) => {
      const k = i.status ? String(i.status).toLowerCase() : NO_STATUS;
      counts.set(k, (counts.get(k) || 0) + 1);
    });
    return [...counts.entries()]
      .map(([value, count]) => ({ value, count, label: value === NO_STATUS ? "(no status)" : statusText(value) }))
      .sort((a, b) => a.label.localeCompare(b.label));
  }, [allItems]);

  const items = useMemo(() => {
    const f = filter.trim().toLowerCase();
    return allItems.filter(
      (i) =>
        (!kinds || kinds.has(i.type)) &&
        (!statuses || statuses.has(i.status ? String(i.status).toLowerCase() : NO_STATUS)) &&
        (!f || `${i.title} ${i.detail || ""} ${i.status || ""}`.toLowerCase().includes(f)),
    );
  }, [allItems, kinds, statuses, filter]);

  const totals = view?.totals || [];
  const grand = totals.reduce(
    (acc, t) => ({ in: acc.in + t.in, out: acc.out + t.out, cost: acc.cost + (t.cost || 0) }),
    { in: 0, out: 0, cost: 0 },
  );
  const head = view?.header;
  const onlyKind = kinds && kinds.size === 1 ? [...kinds][0] : null;
  const filtered = kinds || statuses || filter || range.from || range.to;
  const isActive = (r) => r.kind === openKind && String(r.id) === String(openId);

  return (
    <div className="space-y-5">
      <SectionTabs group="Administrator" />

      <header>
        <h1 className="text-xl font-semibold text-fg">Transactions</h1>
        <p className="text-sm text-fg-muted">
          Search anything: a name, plate number, trip ticket or shipment, customer, supplier, CA reference, expense
          or receipt number, or a ticket. Pick a result to see everything recorded under it.
        </p>
      </header>

      <div className="grid gap-5 lg:grid-cols-[19rem_1fr]">
        {/* Results, grouped by module like the sidebar */}
        <aside className="space-y-3">
          <SearchInput value={q} onChange={setQ} placeholder="e.g. ian, NAB 1234, TK-1023" className="sm:w-full" />
          <div className="overflow-hidden rounded-2xl border border-border bg-surface">
            {term.length < 2 && <p className="p-4 text-sm text-fg-subtle">Type at least 2 letters.</p>}
            {searching && <p className="p-4 text-sm text-fg-subtle">Searching...</p>}
            {searchError && <p className="p-4 text-sm text-danger">{searchError}</p>}
            {term.length >= 2 && !searching && !searchError && !shownGroups.length && (
              <p className="p-4 text-sm text-fg-subtle">Nothing matches &quot;{term}&quot;.</p>
            )}
            <div className="max-h-[65vh] overflow-y-auto">
              {shownGroups.map((g) => (
                <div key={g.kind}>
                  <p className="flex items-center gap-1.5 border-b border-border bg-surface-hover/70 px-4 py-1.5 text-xs font-semibold text-fg-subtle">
                    <KindIcon kind={g.kind} size={13} />
                    {g.module}
                    {g.label !== g.module && <span className="font-normal">/ {g.label}</span>}
                    <span className="ml-auto tabular-nums">{g.rows.length}</span>
                  </p>
                  <ul>
                    {g.rows.map((r) => {
                      const active = isActive(r);
                      return (
                        <li key={`${r.kind}-${r.id}`} className="border-b border-border last:border-0">
                          <button
                            type="button"
                            onClick={() => pick(r)}
                            aria-current={active ? "true" : undefined}
                            className={`block w-full px-4 py-2.5 text-left focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
                              active ? "bg-primary/10" : "hover:bg-surface-hover"
                            }`}
                          >
                            <span className="block text-sm font-medium text-fg">
                              <Highlight text={r.name} query={term} />
                            </span>
                            {(r.subtitle || !r.is_active) && (
                              <span className="block text-xs text-fg-subtle">
                                <Highlight
                                  text={[r.subtitle, r.is_active ? null : "inactive"].filter(Boolean).join(" · ")}
                                  query={term}
                                />
                              </span>
                            )}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </aside>

        {/* Timeline */}
        <section className="min-w-0 space-y-4">
          {!openKind && (
            <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-border p-10 text-center">
              <Search className="mb-2 text-fg-subtle" size={28} />
              <p className="text-sm text-fg-muted">Pick something from the search results.</p>
            </div>
          )}
          {error && <p className="rounded-xl bg-danger/10 p-3 text-sm text-danger">{error}</p>}
          {openKind && loading && <p className="text-sm text-fg-subtle">Loading...</p>}

          {view && head && (
            <>
              <div className="rounded-2xl border border-border bg-surface p-4">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="min-w-0">
                    <h2 className="flex flex-wrap items-center gap-2 text-lg font-semibold text-fg">
                      <KindIcon kind={view.kind} size={18} className="text-fg-subtle" />
                      {head.title}
                      {head.status && <StatusPill tone={toneFor(head.status)}>{statusText(head.status)}</StatusPill>}
                    </h2>
                    {head.subtitle && <p className="text-sm text-fg-muted">{head.subtitle}</p>}
                    {head.links?.length > 0 && (
                      <p className="mt-1 flex flex-wrap gap-2 text-xs">
                        {head.links.map((l) => (
                          <Link
                            key={`${l.kind}-${l.id}`}
                            to={linkTo(l.kind, l.id, q.trim())}
                            className="inline-flex items-center gap-1 rounded-md border border-border px-2 py-0.5 font-medium text-primary hover:bg-surface-hover"
                          >
                            <KindIcon kind={l.kind} size={12} />
                            {l.label}
                          </Link>
                        ))}
                      </p>
                    )}
                  </div>
                  {head.facts?.length > 0 && (
                    <dl className="grid grid-cols-2 gap-x-6 gap-y-1 text-sm sm:grid-cols-4">
                      {head.facts.map((f) => (
                        <div key={f.label} className="min-w-0">
                          <dt className="text-xs text-fg-subtle">{f.label}</dt>
                          <dd className="truncate font-medium text-fg" title={String(f.value)}>
                            {f.value}
                          </dd>
                        </div>
                      ))}
                    </dl>
                  )}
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

              {/* Totals per kind -- click a row to show only that kind */}
              <div className={TABLE_WRAP}>
                <table className="w-full text-sm">
                  <thead className={TABLE_HEAD}>
                    <tr>
                      <th className="px-4 py-2.5 text-left">Kind</th>
                      <th className="px-4 py-2.5 text-right">Records</th>
                      {money === "inout" && (
                        <>
                          <th className="px-4 py-2.5 text-right">Received</th>
                          <th className="px-4 py-2.5 text-right">Deducted</th>
                        </>
                      )}
                      {money === "cost" && <th className="px-4 py-2.5 text-right">Spent</th>}
                    </tr>
                  </thead>
                  <tbody>
                    {[{ type: "all", label: "All", count: allItems.length, ...grand }, ...totals].map((t) => {
                      const on = t.type === "all" ? !kinds : onlyKind === t.type;
                      const choose = () => setKinds(t.type === "all" ? null : new Set([t.type]));
                      return (
                        <tr
                          key={t.type}
                          className={`${TABLE_ROW} cursor-pointer ${on ? "bg-primary/10" : ""}`}
                          onClick={choose}
                        >
                          <td className="px-4 py-2">
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                choose();
                              }}
                              aria-pressed={on}
                              className={`text-left focus:outline-none focus-visible:underline ${
                                t.type === "all" ? "font-semibold text-fg" : "text-fg"
                              }`}
                            >
                              {t.label}
                            </button>
                          </td>
                          <td className="px-4 py-2 text-right tabular-nums text-fg-muted">{t.count}</td>
                          {money === "inout" && (
                            <>
                              <td className="px-4 py-2 text-right tabular-nums text-success">{t.in ? peso(t.in) : "—"}</td>
                              <td className="px-4 py-2 text-right tabular-nums text-danger">{t.out ? peso(t.out) : "—"}</td>
                            </>
                          )}
                          {money === "cost" && (
                            <td className="px-4 py-2 text-right tabular-nums text-fg">{t.cost ? peso(t.cost) : "—"}</td>
                          )}
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
              {money !== "none" && (
                <p className="text-xs text-fg-subtle">
                  {money === "inout"
                    ? "Received / Deducted count only money actually released, paid or deducted."
                    : "Spent counts only money actually paid or released."}{" "}
                  Grey amounts are for reference (rates, charges, damage, things not released yet).
                </p>
              )}

              {view.notes?.map((n) => (
                <p key={n} className="text-xs text-fg-subtle">
                  {n}
                </p>
              ))}
              {view.skipped?.length > 0 && (
                <p className="rounded-xl bg-warning/10 p-3 text-xs text-warning">
                  Couldn&apos;t read: {view.skipped.join("; ")}
                </p>
              )}

              <div className="flex items-center justify-between text-xs text-fg-subtle">
                <span>
                  {items.length} of {allItems.length} records
                </span>
                {(kinds || statuses) && (
                  <button
                    type="button"
                    onClick={() => {
                      setKinds(null);
                      setStatuses(null);
                    }}
                    className="font-medium text-primary hover:underline"
                  >
                    Clear column filters
                  </button>
                )}
              </div>

              <div className={TABLE_WRAP}>
                <table className="w-full min-w-[720px] text-sm">
                  <thead className={TABLE_HEAD}>
                    <tr>
                      <th className="px-4 py-2.5 text-left">Date</th>
                      <th className="px-3 py-2 text-left">
                        <ColumnValueFilter label="Kind" options={kindOptions} selected={kinds} onChange={setKinds} />
                      </th>
                      <th className="px-4 py-2.5 text-left">Details</th>
                      <th className="px-4 py-2.5 text-right">Amount</th>
                      <th className="px-3 py-2 text-left">
                        <ColumnValueFilter
                          label="Status"
                          options={statusOptions}
                          selected={statuses}
                          onChange={setStatuses}
                        />
                      </th>
                      <th className="px-2 py-2.5" aria-label="Open" />
                    </tr>
                  </thead>
                  <tbody>
                    {!items.length && (
                      <tr>
                        <td colSpan={6} className="px-4 py-8 text-center text-fg-subtle">
                          No records{filtered ? " match these filters" : " yet"}.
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
                              title={i.path.startsWith("/dashboard/transactions") ? "Open its timeline" : "Open its page"}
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
