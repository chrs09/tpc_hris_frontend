import { useEffect, useMemo, useState } from "react";
import toast from "react-hot-toast";
import { getMinimumWages, wageOn } from "../../api/minimumWages";
import { History, X } from "lucide-react";
import SectionTabs from "../../components/ui/sectionTabs/SectionTabs";
import SearchInput from "../../components/ui/searchInput/SearchInput";
import { confirmDialog } from "../../components/ui/dialog/dialogService";
import { usePageCanEdit } from "../../hooks/usePageCanEdit";
import { matchesSearch } from "../../utils/search";
import {
  bulkUpdateGovContributions,
  getGovContributions,
  getGovNumberHistory,
  getSssBasis,
  saveSssBasis,
  getPhilhealthSettings,
  savePhilhealthSettings,
  searchGovNumbers,
  updateGovContribution,
} from "../../api/govContributions";
import { isMasked } from "../../api/confidential";
import RevealButton from "../../components/confidential/RevealButton";
import useCanReveal from "../../hooks/useCanReveal";

// Every change of one employee's SSS / PhilHealth / Pag-IBIG / TIN.
function NumberHistoryModal({ row, onClose }) {
  const [items, setItems] = useState(null);
  useEffect(() => {
    getGovNumberHistory(row.employee_id)
      .then(setItems)
      .catch(() => {
        toast.error("Couldn't load the history.");
        setItems([]);
      });
  }, [row.employee_id]);
  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && onClose()}
    >
      <div className="flex max-h-[90vh] w-full max-w-2xl flex-col rounded-t-2xl border border-border bg-surface text-fg shadow-2xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <h3 className="text-base font-semibold">Government numbers history</h3>
            <p className="text-xs text-fg-subtle">{row.name} · who encoded or changed each number</p>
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
          {items === null ? (
            <p className="text-sm text-fg-subtle">Loading...</p>
          ) : items.length === 0 ? (
            <p className="rounded-xl border border-dashed border-border p-6 text-center text-sm text-fg-subtle">
              No changes logged yet. Numbers typed before this log started don&apos;t have a name.
            </p>
          ) : (
            <ul className="space-y-2">
              {items.map((c) => (
                <li key={c.id} className="rounded-xl border border-border p-3 text-sm">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <span className="font-semibold">{c.label}</span>
                    <span className="text-xs text-fg-subtle">{c.at}</span>
                  </div>
                  <p className="mt-1 break-all">
                    <span className="text-fg-subtle line-through">{c.old_value || "blank"}</span>
                    {" → "}
                    <span className="font-medium">{c.new_value || "blank (removed)"}</span>
                  </p>
                  <p className="mt-0.5 text-xs text-fg-muted">
                    by <b>{c.by || "unknown"}</b>
                    {c.source ? ` · in ${c.source}` : ""}
                  </p>
                </li>
              ))}
            </ul>
          )}
        </div>
      </div>
    </div>
  );
}

const SSS_BASIS_OPTIONS = [
  { value: "basic", label: "Base Pay" },
  { value: "gross", label: "Gross Pay" },
];

// What payroll looks up the SSS bracket from, per payroll type.
function SssBasisCard({ canEdit }) {
  const [basis, setBasis] = useState(null);
  const [saving, setSaving] = useState(null);

  useEffect(() => {
    getSssBasis()
      .then(setBasis)
      .catch(() => setBasis({ Monthly: "basic", Daily: "basic", Weekly: "basic" }));
  }, []);

  const pick = async (type, value) => {
    if (!canEdit || basis?.[type] === value) return;
    try {
      setSaving(type);
      setBasis(await saveSssBasis({ [type]: value }));
      toast.success(`${type}: SSS now based on ${value === "gross" ? "Gross Pay" : "Base Pay"}.`);
    } catch (err) {
      toast.error(errorText(err, "Couldn't save."));
    } finally {
      setSaving(null);
    }
  };

  return (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <p className="text-sm font-semibold text-fg">SSS deduction basis</p>
      <p className="text-xs text-fg-subtle">
        What payroll matches against the SSS table. Base Pay = basic for the cutoff only (no
        allowance, OT, holiday or Others). Gross Pay = everything earned. Applies the next time a
        payroll is generated.
      </p>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-3">
        {["Monthly", "Daily", "Weekly"].map((type) => (
          <div key={type} className="rounded-xl border border-border p-3">
            <p className="mb-2 text-xs font-medium text-fg-muted">{type}</p>
            <div className="flex gap-1 rounded-lg bg-surface-hover p-1">
              {SSS_BASIS_OPTIONS.map((opt) => {
                const on = basis?.[type] === opt.value;
                return (
                  <button
                    key={opt.value}
                    type="button"
                    disabled={!canEdit || !basis || saving === type}
                    onClick={() => pick(type, opt.value)}
                    className={`flex-1 rounded-md px-3 py-1.5 text-xs font-semibold transition ${
                      on ? "bg-primary text-primary-foreground" : "text-fg-muted hover:text-fg"
                    } disabled:cursor-not-allowed`}
                  >
                    {opt.label}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const todayISO = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

const PHIC_FIELDS = [
  { key: "rate", label: "Premium rate (%)", step: "0.1" },
  { key: "floor", label: "MBS floor (₱)", step: "0.01" },
  { key: "ceiling", label: "MBS ceiling (₱)", step: "0.01" },
  { key: "factor", label: "Days factor", step: "1" },
];

const PHIC_DEFAULT = { rate: 5, floor: 10000, ceiling: 100000, factor: 313, min_wage: 582 };

// PhilHealth table payroll uses (see utils/payroll/philhealth.js).
function PhilhealthCard({ canEdit }) {
  const [saved, setSaved] = useState(null);
  const [form, setForm] = useState(null);
  const [saving, setSaving] = useState(false);
  const [wages, setWages] = useState([]);

  useEffect(() => {
    getMinimumWages().then(setWages).catch(() => {});
    const run = async () => {
      let data = PHIC_DEFAULT;
      try {
        data = await getPhilhealthSettings();
      } catch {
        /* defaults */
      }
      setSaved(data);
      setForm(Object.fromEntries(Object.entries(data).map(([k, v]) => [k, String(v)])));
    };
    run();
  }, []);

  const dirty = saved && form && PHIC_FIELDS.some((f) => Number(form[f.key]) !== Number(saved[f.key]));
  const n = (k) => Number(form?.[k] || 0);
  const minWage = Number(wageOn(wages, todayISO())?.daily_wage || 0);
  const exampleMbs = (minWage * n("factor")) / 12;
  const exampleBase = Math.min(Math.max(exampleMbs, n("floor")), n("ceiling") || Infinity);
  const exampleEe = (exampleBase * n("rate")) / 100 / 2;

  const save = async () => {
    try {
      setSaving(true);
      const data = await savePhilhealthSettings(
        Object.fromEntries(PHIC_FIELDS.map((f) => [f.key, Number(form[f.key])])),
      );
      setSaved(data);
      toast.success("PhilHealth table saved.");
    } catch (err) {
      toast.error(errorText(err, "Couldn't save."));
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="rounded-2xl border border-border bg-surface p-4">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <p className="text-sm font-semibold text-fg">PhilHealth premium</p>
          <p className="text-xs text-fg-subtle">
            Monthly Basic Salary (MBS): monthly-paid = monthly basic; daily / weekly-paid = daily
            rate × factor ÷ 12; per trip = minimum daily wage × factor ÷ 12. MBS is kept between
            the floor and ceiling. Premium = MBS × rate, half employee and half employer. The
            employee half is split over the two cutoffs; weekly pay runs take it in the month's last
            week. Applies the next time a payroll is generated.
          </p>
        </div>
        {canEdit && (
          <button
            type="button"
            onClick={save}
            disabled={!dirty || saving}
            className="rounded-lg bg-primary px-4 py-1.5 text-xs font-semibold text-primary-foreground disabled:opacity-40"
          >
            {saving ? "Saving..." : "Save"}
          </button>
        )}
      </div>
      <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-4">
        {PHIC_FIELDS.map((f) => (
          <label key={f.key} className="block">
            <span className="mb-1 block text-xs font-medium text-fg-muted">{f.label}</span>
            <input
              type="number"
              step={f.step}
              min="0"
              disabled={!canEdit || !form}
              value={form?.[f.key] ?? ""}
              onChange={(e) => setForm((p) => ({ ...p, [f.key]: e.target.value }))}
              className="w-full rounded-lg border border-border bg-surface px-3 py-1.5 text-sm text-fg disabled:opacity-60"
            />
          </label>
        ))}
      </div>
      {form && (
        <p className="mt-2 text-xs text-fg-subtle">
          Minimum wage comes from Administrator → Minimum Wage
          {minWage ? "" : " (none added yet)"}. Per trip today: {minWage} × {n("factor")} ÷ 12 = ₱{exampleMbs.toFixed(2)} MBS →
          employee ₱{exampleEe.toFixed(2)}/month (₱{(exampleEe / 2).toFixed(2)} per cutoff), employer
          ₱{exampleEe.toFixed(2)}/month.
        </p>
      )}
    </div>
  );
}

// HRIS -> Government Contributions: every employee, their SSS /
// PhilHealth / Pag-IBIG / TIN numbers (same as Employee Details ->
// Government & Legal), and which contributions payroll deducts. Unticked =
// payroll doesn't deduct it (PayrollList.jsx reads the ticks).

const CONTRIBUTIONS = [
  { flag: "has_sss", number: "sss_number", label: "SSS" },
  { flag: "has_philhealth", number: "philhealth_number", label: "PhilHealth" },
  { flag: "has_pagibig", number: "pagibig_number", label: "Pag-IBIG" },
  { flag: "has_tax", number: "tin_number", label: "Tax", numberLabel: "TIN" },
];

const errorText = (err, fallback) => err?.response?.data?.detail || fallback;

export default function GovContributionsPage() {
  const canEdit = usePageCanEdit();
  const [rows, setRows] = useState(null);
  const [search, setSearch] = useState("");
  const [department, setDepartment] = useState("All");
  const [missing, setMissing] = useState("all"); // all | no_number
  const [saving, setSaving] = useState({}); // `${id}:${field}` -> true
  const [drafts, setDrafts] = useState({}); // `${id}:${number}` -> text
  const [historyRow, setHistoryRow] = useState(null);
  // Numbers come masked (••••1234). Revealed ones: id -> {field: number}.
  const canReveal = useCanReveal();
  const [revealed, setRevealed] = useState({});
  // The numbers are encrypted, so a search with 4+ digits is matched on
  // the server: {query, ids} of employees whose number contains them.
  const [numberMatches, setNumberMatches] = useState({ query: "", ids: new Set() });
  const searchDigits = search.replace(/\D/g, "");
  useEffect(() => {
    if (searchDigits.length < 4) return undefined;
    const timer = setTimeout(() => {
      searchGovNumbers(searchDigits)
        .then((ids) => setNumberMatches({ query: searchDigits, ids: new Set(ids) }))
        .catch(() => setNumberMatches({ query: searchDigits, ids: new Set() }));
    }, 300);
    return () => clearTimeout(timer);
  }, [searchDigits]);

  useEffect(() => {
    getGovContributions()
      .then(setRows)
      .catch((err) => {
        toast.error(errorText(err, "Couldn't load employees."));
        setRows([]);
      });
  }, []);

  const departments = useMemo(() => {
    const counts = {};
    (rows || []).forEach((r) => {
      const d = r.department || "No department";
      counts[d] = (counts[d] || 0) + 1;
    });
    return Object.entries(counts).sort((a, b) => a[0].localeCompare(b[0]));
  }, [rows]);

  const shown = useMemo(
    () =>
      (rows || []).filter(
        (r) =>
          (department === "All" || (r.department || "No department") === department) &&
          (missing === "all" ||
            CONTRIBUTIONS.some((c) => r[c.flag] && !(r[c.number] || "").trim())) &&
          (matchesSearch(search, r.name, r.department, r.position) ||
            (searchDigits.length >= 4 &&
              numberMatches.query === searchDigits &&
              numberMatches.ids.has(r.employee_id))),
      ),
    [rows, department, missing, search, searchDigits, numberMatches],
  );

  const replaceRow = (updated) =>
    setRows((prev) => prev.map((r) => (r.employee_id === updated.employee_id ? updated : r)));

  const save = async (row, field, value) => {
    const key = `${row.employee_id}:${field}`;
    setSaving((prev) => ({ ...prev, [key]: true }));
    // Show the tick right away.
    replaceRow({ ...row, [field]: value });
    try {
      replaceRow(await updateGovContribution(row.employee_id, { [field]: value }));
    } catch (err) {
      replaceRow(row);
      toast.error(errorText(err, "Couldn't save."));
    } finally {
      setSaving((prev) => {
        const next = { ...prev };
        delete next[key];
        return next;
      });
    }
  };

  const saveNumber = (row, field) => {
    const key = `${row.employee_id}:${field}`;
    const text = drafts[key];
    if (text === undefined) return;
    setDrafts((prev) => {
      const next = { ...prev };
      delete next[key];
      return next;
    });
    const current = revealed[row.employee_id]?.[field] ?? row[field] ?? "";
    if ((text || "").trim() === current || isMasked(text)) return;
    save(row, field, text.trim());
  };

  const tickAll = async (contribution, value) => {
    const ids = shown.map((r) => r.employee_id);
    if (!ids.length) return;
    const ok = await confirmDialog(
      `${value ? "Tick" : "Untick"} ${contribution.label} for the ${ids.length} employee${ids.length === 1 ? "" : "s"} shown?`,
    );
    if (!ok) return;
    try {
      await bulkUpdateGovContributions(ids, contribution.flag, value);
      const idSet = new Set(ids);
      setRows((prev) => prev.map((r) => (idSet.has(r.employee_id) ? { ...r, [contribution.flag]: value } : r)));
      toast.success(`${contribution.label} ${value ? "ticked" : "unticked"} for ${ids.length}.`);
    } catch (err) {
      toast.error(errorText(err, "Couldn't update."));
    }
  };

  const counts = CONTRIBUTIONS.map((c) => shown.filter((r) => r[c.flag]).length);

  return (
    <div className="space-y-5">
      <SectionTabs group="HRIS" />

      <div>
        <h1 className="text-xl font-semibold text-fg">Government Contributions</h1>
        <p className="mt-1 max-w-3xl text-sm text-fg-subtle">
          Tick the contributions payroll should deduct for each employee. Unticked means payroll
          doesn&apos;t deduct it. The numbers are the same as Employee Details &rarr; Government &amp;
          Legal.
        </p>
      </div>

      <SssBasisCard canEdit={canEdit} />
      <PhilhealthCard canEdit={canEdit} />

      <div className="flex flex-wrap gap-2">
        {[["All", (rows || []).length], ...departments].map(([name, count]) => (
          <button
            key={name}
            type="button"
            onClick={() => setDepartment(name)}
            className={`rounded-xl border px-3 py-1.5 text-sm ${
              department === name
                ? "border-primary bg-primary/10 font-semibold text-primary"
                : "border-border text-fg-muted hover:bg-surface-hover"
            }`}
          >
            {name} <span className="text-xs text-fg-subtle">({count})</span>
          </button>
        ))}
      </div>

      <div className="flex flex-wrap items-center justify-between gap-2">
        <div className="flex rounded-lg border border-border p-0.5 text-sm">
          {[
            ["all", "All"],
            ["no_number", "Ticked but no number"],
          ].map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setMissing(key)}
              className={`rounded-md px-3 py-1.5 ${
                missing === key ? "bg-surface-active font-semibold text-fg" : "text-fg-muted"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
        <SearchInput
          value={search}
          onChange={setSearch}
          placeholder="Search name, department, number (4+ digits)..."
        />
      </div>

      <div className="overflow-x-auto rounded-2xl border border-border bg-surface">
        <table className="w-full min-w-[1000px] text-sm">
          <thead className="bg-surface-hover text-xs uppercase tracking-wide text-fg-muted">
            <tr>
              <th className="px-4 py-3 text-left font-medium">Employee</th>
              <th className="px-4 py-3 text-left font-medium">Pay</th>
              {CONTRIBUTIONS.map((c, i) => (
                <th key={c.flag} className="px-4 py-3 text-left font-medium">
                  <div className="flex items-center gap-2">
                    {c.label}
                    <span className="font-normal normal-case text-fg-subtle">
                      {counts[i]}/{shown.length}
                    </span>
                  </div>
                  {canEdit && shown.length > 0 && (
                    <div className="mt-1 flex gap-2 font-normal normal-case">
                      <button type="button" onClick={() => tickAll(c, true)} className="text-primary hover:underline">
                        Tick all
                      </button>
                      <button type="button" onClick={() => tickAll(c, false)} className="text-fg-subtle hover:underline">
                        Untick all
                      </button>
                    </div>
                  )}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {rows === null ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-fg-subtle">
                  Loading...
                </td>
              </tr>
            ) : shown.length === 0 ? (
              <tr>
                <td colSpan={6} className="px-4 py-8 text-center text-fg-subtle">
                  No employees match.
                </td>
              </tr>
            ) : (
              shown.map((row) => (
                <tr key={row.employee_id} className="border-t border-border align-top hover:bg-surface-hover/50">
                  <td className="px-4 py-3">
                    <p className="font-medium text-fg">{row.name}</p>
                    <p className="text-xs text-fg-subtle">
                      {[row.department, row.position].filter(Boolean).join(" · ") || "—"}
                    </p>
                    <button
                      type="button"
                      onClick={() => setHistoryRow(row)}
                      className="mt-1 inline-flex items-center gap-1 text-[11px] font-medium text-primary hover:underline"
                    >
                      <History size={12} /> History
                    </button>
                    {canReveal &&
                      !revealed[row.employee_id] &&
                      CONTRIBUTIONS.some((c) => isMasked(row[c.number])) && (
                        <RevealButton
                          className="mt-1 ml-2"
                          subjectType="employee"
                          subjectId={row.employee_id}
                          what="government"
                          source="Government Contributions"
                          onRevealed={(values) =>
                            setRevealed((prev) => ({ ...prev, [row.employee_id]: values }))
                          }
                        />
                      )}
                  </td>
                  <td className="px-4 py-3 text-xs text-fg-muted">{row.payroll_type || "—"}</td>
                  {CONTRIBUTIONS.map((c) => {
                    const numberKey = `${row.employee_id}:${c.number}`;
                    const number =
                      drafts[numberKey] ?? revealed[row.employee_id]?.[c.number] ?? row[c.number] ?? "";
                    const noNumber = row[c.flag] && !(row[c.number] || "").trim();
                    return (
                      <td key={c.flag} className="px-4 py-3">
                        <label className="flex items-center gap-2 text-sm text-fg">
                          <input
                            id={`gc-${row.employee_id}-${c.flag}`}
                            type="checkbox"
                            checked={Boolean(row[c.flag])}
                            disabled={!canEdit || saving[`${row.employee_id}:${c.flag}`]}
                            onChange={(e) => save(row, c.flag, e.target.checked)}
                          />
                          Deduct
                        </label>
                        <input
                          id={`gc-${row.employee_id}-${c.number}`}
                          value={number}
                          disabled={!canEdit}
                          placeholder={`${c.numberLabel || c.label} no.`}
                          onChange={(e) => setDrafts((prev) => ({ ...prev, [numberKey]: e.target.value }))}
                          onBlur={() => saveNumber(row, c.number)}
                          onKeyDown={(e) => e.key === "Enter" && e.currentTarget.blur()}
                          className={`mt-1 w-40 rounded-md border bg-background px-2 py-1 text-xs text-fg disabled:opacity-70 ${
                            noNumber ? "border-warning" : "border-border"
                          }`}
                        />
                        {noNumber && <p className="mt-0.5 text-[10px] text-warning">No number yet</p>}
                        {row.encoded?.[c.number] && (
                          <p
                            className="mt-0.5 w-40 truncate text-[10px] text-fg-subtle"
                            title={`Last changed by ${row.encoded[c.number].by || "unknown"} on ${row.encoded[c.number].at}`}
                          >
                            by {row.encoded[c.number].by || "unknown"} · {row.encoded[c.number].at}
                          </p>
                        )}
                      </td>
                    );
                  })}
                </tr>
              ))
            )}
          </tbody>
        </table>
      </div>
      <p className="text-xs text-fg-subtle">
        Changes save right away. Payroll uses them the next time a pay run is generated; runs
        already generated keep their figures (fix them at the pay run&apos;s Contributions step).
      </p>
      {historyRow && <NumberHistoryModal row={historyRow} onClose={() => setHistoryRow(null)} />}
    </div>
  );
}
