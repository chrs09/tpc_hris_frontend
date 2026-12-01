import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { ReceiptText, X } from "lucide-react";
import { getMyPayslips } from "../../api/payroll/payrollRuns";
import MyPayslipsList from "./MyPayslipsList";

// "My Payslips (n)" for anyone whose dashboard has no My Payslips card
// (admins, coordinators, payroll...) and on My Profile: shows once at
// least one of their payslips is released, and opens the list.
export default function MyPayslipsButton({ className = "" }) {
  const [count, setCount] = useState(0);
  const [open, setOpen] = useState(false);

  useEffect(() => {
    getMyPayslips()
      .then((list) => setCount(Array.isArray(list) ? list.length : 0))
      .catch(() => setCount(0));
  }, []);

  if (!count) return null;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen(true)}
        className={`inline-flex items-center gap-2 rounded-xl border border-primary bg-primary/10 px-3 py-2 text-sm font-semibold text-primary hover:bg-primary/15 ${className}`}
      >
        <ReceiptText size={16} />
        My Payslips ({count})
      </button>

      {open &&
        createPortal(
        <div
          className="fixed inset-0 z-[90] flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
          onMouseDown={(e) => e.target === e.currentTarget && setOpen(false)}
        >
          <div className="flex max-h-[85vh] w-full max-w-lg flex-col rounded-t-2xl border border-border bg-surface text-fg shadow-2xl sm:rounded-2xl">
            <div className="flex items-center justify-between border-b border-border px-5 py-4">
              <h3 className="flex items-center gap-2 text-base font-semibold">
                <ReceiptText size={18} className="text-primary" /> My Payslips
              </h3>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="rounded-lg p-1.5 text-fg-muted hover:bg-surface-hover hover:text-fg"
              >
                <X size={18} />
              </button>
            </div>
            <div className="overflow-y-auto p-4">
              <MyPayslipsList />
            </div>
          </div>
        </div>,
          document.body,
        )}
    </>
  );
}
