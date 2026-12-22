import { ArrowDown, ArrowUp, ArrowUpDown } from "lucide-react";
import ColumnValueFilter from "./ColumnValueFilter";

// A table header cell with click-to-sort on the label and an Excel-style
// filter button beside it. `tc` comes from useTableControls; `col` is the
// column's key there. Columns marked sortable / filterable: false in the
// hook just show the label.
export default function SortFilterTh({ tc, col, children, align = "left", className = "px-4 py-3" }) {
  const def = tc.columns[col] || {};
  const sortable = def.sortable !== false;
  const filterable = def.filterable !== false;
  const dir = tc.sort?.key === col ? tc.sort.dir : null;
  const label = typeof children === "string" ? children : col;

  return (
    <th
      className={`${className} font-semibold ${align === "right" ? "text-right" : "text-left"}`}
      aria-sort={dir === "asc" ? "ascending" : dir === "desc" ? "descending" : undefined}
    >
      <span className={`inline-flex items-center gap-0.5 ${align === "right" ? "flex-row-reverse" : ""}`}>
        {sortable ? (
          <button
            type="button"
            onClick={() => tc.toggleSort(col)}
            title={dir === "asc" ? "Sorted A→Z (click for Z→A)" : dir === "desc" ? "Sorted Z→A (click to clear)" : "Sort"}
            className={`group inline-flex items-center gap-1 rounded-md px-1 py-0.5 uppercase tracking-wider hover:bg-surface-hover hover:text-fg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
              dir ? "text-primary" : ""
            }`}
          >
            {children}
            {dir === "asc" ? (
              <ArrowUp size={12} />
            ) : dir === "desc" ? (
              <ArrowDown size={12} />
            ) : (
              <ArrowUpDown size={12} className="opacity-0 transition-opacity group-hover:opacity-60" />
            )}
          </button>
        ) : (
          <span className="px-1">{children}</span>
        )}
        {filterable && (
          <ColumnValueFilter
            compact
            label={label}
            options={tc.optionsFor(col)}
            selected={tc.filters[col] ?? null}
            onChange={(set) => tc.setFilter(col, set)}
          />
        )}
      </span>
    </th>
  );
}
