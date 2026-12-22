import { useCallback, useEffect, useState } from "react";
import { getInventoryMeta } from "../../api/inventory";

// Bits shared by the Inventory pages.

export const errorText = (error) => {
  const d = error?.response?.data?.detail;
  if (Array.isArray(d)) return d.map((x) => x.msg || String(x)).join("; ");
  return d || error?.message || "Something went wrong.";
};

export const peso = (n, digits = 2) =>
  n === null || n === undefined || n === ""
    ? "--"
    : `₱${Number(n).toLocaleString("en-PH", { minimumFractionDigits: digits, maximumFractionDigits: digits })}`;

export const dateText = (d) =>
  d
    ? new Date(`${String(d).slice(0, 10)}T00:00:00`).toLocaleDateString("en-US", {
        month: "short",
        day: "numeric",
        year: "numeric",
      })
    : "--";

export const today = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

export const inputClass =
  "w-full rounded-lg border border-border bg-background px-3 py-2 text-sm text-fg focus:outline-none focus:ring-2 focus:ring-primary/30 disabled:opacity-60";
export const labelClass = "mb-1.5 block text-xs font-medium text-fg-subtle";
export const btnPrimary =
  "inline-flex items-center gap-1.5 rounded-lg bg-primary px-4 py-2 text-sm font-semibold text-white hover:bg-primary/90 disabled:opacity-50";
export const btnGhost =
  "inline-flex items-center gap-1.5 rounded-lg border border-border bg-surface px-3 py-2 text-sm font-medium text-fg hover:bg-surface-hover disabled:opacity-50";
export const btnDanger =
  "inline-flex items-center gap-1.5 rounded-lg border border-danger/40 px-3 py-2 text-sm font-medium text-danger hover:bg-danger/10 disabled:opacity-50";

export const PURPOSE_LABEL = { sale: "For sale", storage: "Storage only" };

// "99 case + 22 pc" for a count of pieces.
export const qtyText = (pcs, item) => {
  const pack = item?.pack_size || 1;
  const caseL = item?.case_label || "case";
  const pcL = item?.piece_label || "pc";
  const n = Number(pcs || 0);
  if (pack <= 1) return `${n.toLocaleString()} ${pcL}`;
  const sign = n < 0 ? "-" : "";
  const cases = Math.floor(Math.abs(n) / pack);
  const rest = Math.abs(n) % pack;
  const parts = [];
  if (cases) parts.push(`${cases.toLocaleString()} ${caseL}`);
  if (rest) parts.push(`${rest} ${pcL}`);
  return sign + (parts.join(" + ") || `0 ${pcL}`);
};

// The lookups every page needs (items, locations, owners, suppliers...).
export function useInventoryMeta() {
  const [meta, setMeta] = useState(null);
  const [error, setError] = useState("");
  const reload = useCallback(async () => {
    try {
      setMeta(await getInventoryMeta());
      setError("");
    } catch (e) {
      setError(errorText(e));
    }
  }, []);
  useEffect(() => {
    const run = async () => {
      await reload();
    };
    run();
  }, [reload]);
  return { meta, error, reload };
}

// Owner choices: TPC itself (null) then the companies.
export const ownerOptions = (meta) => [
  { id: "", name: "TPC (own)" },
  ...(meta?.companies || []).map((c) => ({ id: String(c.id), name: c.name })),
];
