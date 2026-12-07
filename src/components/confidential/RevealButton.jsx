import { useState } from "react";
import toast from "react-hot-toast";
import { Eye } from "lucide-react";
import { revealConfidential } from "../../api/confidential";

// Shows the full bank / ID numbers behind a masked "••••1234" (backend
// app/api/confidential.py). Each reveal is logged, so it's a deliberate
// click, not automatic. onRevealed gets { field: full value }.
export default function RevealButton({ subjectType, subjectId, what, source, onRevealed, className = "" }) {
  const [busy, setBusy] = useState(false);

  const reveal = async () => {
    setBusy(true);
    try {
      onRevealed(await revealConfidential({ subjectType, subjectId, what, source }));
    } catch (err) {
      toast.error(err?.response?.data?.detail || "Couldn't reveal the numbers.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={reveal}
      disabled={busy}
      title="Show the full numbers. Each reveal is logged."
      className={`inline-flex items-center gap-1 rounded-lg border border-border px-2 py-1 text-xs font-medium text-fg-muted hover:bg-surface-hover disabled:opacity-60 ${className}`}
    >
      <Eye size={14} />
      {busy ? "Revealing..." : "Reveal"}
    </button>
  );
}

// The line above a group of masked numbers: why they're hidden, and the
// Reveal button for people allowed to use it.
export function MaskedNotice({ canReveal, isEditing, children }) {
  return (
    <div className="flex flex-wrap items-center gap-2 rounded-lg bg-surface-hover px-3 py-2 text-xs text-fg-muted">
      <span className="flex-1">
        Numbers are hidden (••••1234).
        {canReveal ? " Reveal shows them; each reveal is logged." : " You don't have access to reveal them."}
        {isEditing && " To change one, type the new number; leaving ••••1234 keeps it."}
      </span>
      {canReveal && children}
    </div>
  );
}
