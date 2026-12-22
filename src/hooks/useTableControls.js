import { useCallback, useMemo, useState } from "react";

// Sort + Excel-style column filters for a table whose rows are already
// in memory. Pair with <SortFilterTh> in the header.
//
//   const tc = useTableControls(rows, {
//     driver:  { value: (r) => r.driver_name },
//     started: { value: (r) => Date.parse(r.start_time), filter: (r) => dayLabel(r.start_time) },
//     helpers: { value: (r) => r.helpers.length, filter: (r) => r.helpers.map((h) => h.name) },
//     actions: { sortable: false, filterable: false },
//   });
//   tc.rows -> filtered + sorted rows (paginate these)
//
// Column options:
//   value(row)   what it sorts by (string / number / null). Default: row[key].
//   filter(row)  the value(s) the filter list shows -- a string or an array
//                (a row matches when any of its values is ticked).
//                Default: value(row) as text.
//   sortable / filterable  default true.
// Blank values show as "(blank)" and sort last.

export const BLANK = "(blank)";

const toText = (v) => (v == null || v === "" ? BLANK : String(v));
const asList = (v) => (Array.isArray(v) ? (v.length ? v.map(toText) : [BLANK]) : [toText(v)]);

const compare = (a, b) => {
  const an = a == null || a === "" || Number.isNaN(a);
  const bn = b == null || b === "" || Number.isNaN(b);
  if (an || bn) return an === bn ? 0 : an ? 1 : -1; // blanks last either way
  if (typeof a === "number" && typeof b === "number") return a - b;
  return String(a).localeCompare(String(b), undefined, { numeric: true, sensitivity: "base" });
};

export default function useTableControls(rows = [], columns = {}, { initialSort = null } = {}) {
  const [sort, setSort] = useState(initialSort); // { key, dir: "asc" | "desc" } | null
  const [filters, setFilters] = useState({}); // key -> Set of ticked values

  const valueOf = useCallback(
    (key, row) => {
      const col = columns[key] || {};
      return col.value ? col.value(row) : row?.[key];
    },
    [columns],
  );
  const filterValues = useCallback(
    (key, row) => {
      const col = columns[key] || {};
      return asList(col.filter ? col.filter(row) : valueOf(key, row));
    },
    [columns, valueOf],
  );

  // Filters only for columns that still exist; a Set means "only these".
  const activeKeys = useMemo(() => Object.keys(filters).filter((k) => filters[k] && columns[k]), [filters, columns]);

  const passes = useCallback(
    (row, skipKey) =>
      activeKeys.every((k) => k === skipKey || filterValues(k, row).some((v) => filters[k].has(v))),
    [activeKeys, filterValues, filters],
  );

  const shown = useMemo(() => {
    const kept = rows.filter((r) => passes(r));
    if (!sort || !columns[sort.key]) return kept;
    const dir = sort.dir === "desc" ? -1 : 1;
    return kept
      .map((r, i) => [r, i])
      .sort(([a, ia], [b, ib]) => {
        const va = valueOf(sort.key, a);
        const vb = valueOf(sort.key, b);
        const blankA = va == null || va === "" || Number.isNaN(va);
        const blankB = vb == null || vb === "" || Number.isNaN(vb);
        if (blankA || blankB) return blankA === blankB ? ia - ib : blankA ? 1 : -1;
        return compare(va, vb) * dir || ia - ib;
      })
      .map(([r]) => r);
  }, [rows, passes, sort, columns, valueOf]);

  // Like Excel: a column's list shows the values left by the OTHER filters.
  const optionsFor = useCallback(
    (key) => {
      const counts = new Map();
      const order = new Map();
      rows.forEach((r) => {
        if (!passes(r, key)) return;
        const sortVal = valueOf(key, r);
        new Set(filterValues(key, r)).forEach((v) => {
          counts.set(v, (counts.get(v) || 0) + 1);
          if (!order.has(v) || compare(sortVal, order.get(v)) < 0) order.set(v, sortVal);
        });
      });
      // Keep ticked values listed even when other filters hide them.
      filters[key]?.forEach((v) => counts.has(v) || counts.set(v, 0));
      return [...counts.entries()]
        .map(([value, count]) => ({ value, label: value, count }))
        .sort((a, b) => {
          if (a.value === BLANK || b.value === BLANK) return a.value === BLANK ? 1 : -1;
          return compare(order.get(a.value), order.get(b.value)) || compare(a.label, b.label);
        });
    },
    [rows, passes, valueOf, filterValues, filters],
  );

  const setFilter = useCallback((key, set) => setFilters((f) => ({ ...f, [key]: set })), []);

  // Click: A→Z, then Z→A, then back to the default order.
  const toggleSort = useCallback(
    (key) =>
      setSort((s) => {
        if (!s || s.key !== key) return { key, dir: "asc" };
        if (s.dir === "asc") return { key, dir: "desc" };
        return initialSort;
      }),
    [initialSort],
  );

  const clear = useCallback(() => setFilters({}), []);

  return {
    rows: shown,
    columns,
    sort,
    toggleSort,
    filters,
    setFilter,
    optionsFor,
    clear,
    filtered: activeKeys.length > 0,
  };
}
