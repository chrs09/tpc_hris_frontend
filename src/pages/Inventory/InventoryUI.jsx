import { inputClass } from "./inventoryShared";

// Small layout pieces shared by the Inventory pages.

export function Panel({ title, right, children, className = "" }) {
  return (
    <section className={`rounded-xl border border-border bg-surface p-4 sm:p-5 ${className}`}>
      {(title || right) && (
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          {title && <h2 className="text-base font-semibold text-fg">{title}</h2>}
          {right}
        </div>
      )}
      {children}
    </section>
  );
}

export function PageHeader({ title, subtitle, right }) {
  return (
    <div className="flex flex-wrap items-end justify-between gap-3">
      <div>
        <h1 className="text-xl font-semibold text-fg">{title}</h1>
        {subtitle && <p className="mt-1 max-w-[75ch] text-sm text-fg-subtle">{subtitle}</p>}
      </div>
      {right}
    </div>
  );
}

// Cases + pieces entry for an item; reports the total in pieces.
export function CasePieceInput({ item, pieces, onChange, disabled }) {
  const pack = item?.pack_size || 1;
  const n = Math.max(0, Number(pieces || 0));
  const cases = Math.floor(n / pack);
  const rest = n % pack;
  const set = (c, p) => onChange(Math.max(0, (Number(c) || 0) * pack + (Number(p) || 0)));
  if (pack <= 1) {
    return (
      <input
        type="number"
        min="0"
        className={inputClass}
        value={n || ""}
        disabled={disabled}
        onChange={(e) => onChange(Math.max(0, Math.floor(Number(e.target.value) || 0)))}
        aria-label={`Quantity (${item?.piece_label || "pc"})`}
      />
    );
  }
  return (
    <div className="flex items-center gap-1.5">
      <input
        type="number"
        min="0"
        className={`${inputClass} w-20`}
        value={cases || ""}
        disabled={disabled}
        onChange={(e) => set(e.target.value, rest)}
        aria-label={`Quantity (${item?.case_label || "case"})`}
      />
      <span className="text-xs text-fg-subtle">{item?.case_label || "case"}</span>
      <input
        type="number"
        min="0"
        max={pack - 1}
        className={`${inputClass} w-16`}
        value={rest || ""}
        disabled={disabled}
        onChange={(e) => set(cases, Math.min(pack - 1, Math.floor(Number(e.target.value) || 0)))}
        aria-label={`Quantity (${item?.piece_label || "pc"})`}
      />
      <span className="text-xs text-fg-subtle">{item?.piece_label || "pc"}</span>
    </div>
  );
}
