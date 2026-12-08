// Marks the searched words inside a piece of text (case-insensitive, any
// spacing), like a browser's find. Used by list search boxes and global
// search. Non-text values are shown as they are.
const escape = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");

export default function Highlight({ text, query }) {
  if (text === null || text === undefined || text === "") return text ?? null;
  const value = String(text);
  const q = (query || "").trim();
  if (!q) return value;
  const pattern = new RegExp(`(${q.split(/\s+/).map(escape).join("\\s+")})`, "ig");
  const parts = value.split(pattern);
  if (parts.length === 1) return value;
  return parts.map((part, i) =>
    i % 2 === 1 ? (
      <mark key={i} className="rounded bg-warning/35 px-0.5 text-inherit">
        {part}
      </mark>
    ) : (
      part
    ),
  );
}
