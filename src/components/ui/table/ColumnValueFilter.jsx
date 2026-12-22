import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { ChevronDown, Filter } from "lucide-react";

// Excel-style filter for a table header: a small button beside the
// column name opens a checkbox list of the column's values ("Select all",
// a search box when the list is long). Rendered in a portal so a
// scrolling table card doesn't clip it.
//
// options:  [{ value, label, count? }]
// selected: Set of values shown, or null = all shown
// onChange: (Set | null) => void  (null when everything is ticked)
// compact:  the trigger is just a funnel icon (for a header that also sorts)
export default function ColumnValueFilter({ label, options, selected, onChange, compact = false }) {
  const [open, setOpen] = useState(false);
  const [find, setFind] = useState("");
  const [pos, setPos] = useState(null);
  const btnRef = useRef(null);
  const panelRef = useRef(null);

  const active = selected != null;
  const isOn = (v) => selected == null || selected.has(v);

  useLayoutEffect(() => {
    if (!open || !btnRef.current) return undefined;
    const place = () => {
      const r = btnRef.current.getBoundingClientRect();
      const width = 240;
      const left = Math.max(8, Math.min(r.left, window.innerWidth - width - 8));
      setPos({ top: r.bottom + 6, left, width });
    };
    place();
    window.addEventListener("resize", place);
    window.addEventListener("scroll", place, true);
    return () => {
      window.removeEventListener("resize", place);
      window.removeEventListener("scroll", place, true);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return undefined;
    const close = (e) => {
      if (panelRef.current?.contains(e.target) || btnRef.current?.contains(e.target)) return;
      setOpen(false);
    };
    const esc = (e) => e.key === "Escape" && setOpen(false);
    document.addEventListener("mousedown", close);
    document.addEventListener("keydown", esc);
    return () => {
      document.removeEventListener("mousedown", close);
      document.removeEventListener("keydown", esc);
    };
  }, [open]);

  const toggle = (value) => {
    const next = new Set(selected ?? options.map((o) => o.value));
    if (next.has(value)) next.delete(value);
    else next.add(value);
    onChange(next.size === options.length ? null : next);
  };

  const only = (value) => onChange(options.length === 1 ? null : new Set([value]));

  const f = find.trim().toLowerCase();
  const shown = f ? options.filter((o) => String(o.label).toLowerCase().includes(f)) : options;
  const allOn = selected == null;
  const noneOn = selected != null && selected.size === 0;

  return (
    <>
      <button
        ref={btnRef}
        type="button"
        onClick={() => {
          setOpen((o) => !o);
          setFind("");
        }}
        aria-haspopup="dialog"
        aria-expanded={open}
        aria-label={`Filter ${label}`}
        title={active ? `Filtered: ${selected.size} shown` : `Filter ${label}`}
        className={`inline-flex items-center gap-1 rounded-md px-1 py-0.5 uppercase tracking-wider hover:bg-surface-hover hover:text-fg focus:outline-none focus-visible:ring-2 focus-visible:ring-primary/40 ${
          active ? "text-primary" : compact ? "opacity-50 hover:opacity-100" : ""
        }`}
      >
        {!compact && label}
        {active || compact ? (
          <Filter size={12} className={active ? "fill-current" : ""} />
        ) : (
          <ChevronDown size={12} />
        )}
        {active && !compact && <span className="normal-case tracking-normal">({selected.size})</span>}
      </button>
      {open &&
        pos &&
        createPortal(
          <div
            ref={panelRef}
            role="dialog"
            aria-label={`Filter ${label}`}
            style={{ position: "fixed", top: pos.top, left: pos.left, width: pos.width }}
            className="z-[60] rounded-xl border border-border bg-surface p-2 text-sm normal-case tracking-normal text-fg shadow-xl"
          >
            {options.length > 8 && (
              <input
                type="search"
                value={find}
                onChange={(e) => setFind(e.target.value)}
                placeholder="Search"
                aria-label={`Search ${label} values`}
                className="mb-1 h-8 w-full rounded-lg border border-border bg-surface px-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary/30"
              />
            )}
            <label className="flex cursor-pointer items-center gap-2 rounded-lg px-2 py-1.5 font-medium hover:bg-surface-hover">
              <input
                type="checkbox"
                checked={allOn}
                ref={(el) => {
                  if (el) el.indeterminate = !allOn && !noneOn;
                }}
                onChange={() => onChange(allOn ? new Set() : null)}
                className="h-4 w-4 accent-primary"
              />
              Select all
            </label>
            <div className="max-h-64 overflow-y-auto border-t border-border pt-1">
              {!shown.length && <p className="px-2 py-1.5 text-xs text-fg-subtle">No match.</p>}
              {shown.map((o) => (
                <div key={o.value} className="group flex items-center rounded-lg hover:bg-surface-hover">
                  <label className="flex min-w-0 flex-1 cursor-pointer items-center gap-2 px-2 py-1.5">
                    <input
                      type="checkbox"
                      checked={isOn(o.value)}
                      onChange={() => toggle(o.value)}
                      className="h-4 w-4 shrink-0 accent-primary"
                    />
                    <span className="truncate">{o.label}</span>
                    {o.count != null && <span className="ml-auto text-xs tabular-nums text-fg-subtle">{o.count}</span>}
                  </label>
                  <button
                    type="button"
                    onClick={() => only(o.value)}
                    className="mr-1 rounded px-1.5 py-0.5 text-xs text-primary opacity-0 hover:underline focus:opacity-100 group-hover:opacity-100"
                  >
                    Only
                  </button>
                </div>
              ))}
            </div>
            {active && (
              <button
                type="button"
                onClick={() => onChange(null)}
                className="mt-1 w-full rounded-lg border-t border-border px-2 py-1.5 text-left text-xs font-medium text-fg-muted hover:bg-surface-hover hover:text-fg"
              >
                Clear filter
              </button>
            )}
          </div>,
          document.body,
        )}
    </>
  );
}
