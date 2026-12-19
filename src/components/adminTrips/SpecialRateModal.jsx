import { useState } from "react";
import toast from "react-hot-toast";
import { X } from "lucide-react";
import { setSpecialTripRate } from "../../api/tripManagement";
import SpecialRateFields from "./SpecialRateFields";

// Trip View -> any trip (special ST- ones too): set or change a one-off rate,
// any step (completed included) until the crew's payroll is locked.
// Logged on the trip's Remarks.

const inputClass =
  "h-10 w-full rounded-xl border border-border bg-surface px-3 text-sm text-fg focus:border-primary focus:outline-none focus:ring-2 focus:ring-primary/20";

const asText = (v) => (v == null ? "" : String(v));

// trip: { id, trip_code, special_driver_rate, special_helper_rate,
//   special_rate_note, helper_count }
export default function SpecialRateModal({ trip, onClose, onSaved }) {
  const [driverRate, setDriverRate] = useState(asText(trip.special_driver_rate));
  const [helperRate, setHelperRate] = useState(asText(trip.special_helper_rate));
  const [note, setNote] = useState(trip.special_rate_note || "");
  const [saving, setSaving] = useState(false);

  const save = async () => {
    if (!note.trim()) {
      toast.error("Give a reason for the rate.");
      return;
    }
    try {
      setSaving(true);
      await setSpecialTripRate(trip.id, { driverRate, helperRate, note: note.trim() });
      toast.success("One-off rate saved.");
      await onSaved?.();
      onClose();
    } catch (error) {
      toast.error(error?.response?.data?.detail || "Couldn't save the rate.");
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      className="fixed inset-0 z-[80] flex items-end justify-center bg-black/50 sm:items-center sm:p-4"
      onMouseDown={(e) => e.target === e.currentTarget && !saving && onClose()}
    >
      <div className="flex max-h-[90vh] w-full max-w-lg flex-col rounded-t-2xl border border-border bg-surface text-fg shadow-2xl sm:rounded-2xl">
        <div className="flex items-start justify-between gap-3 border-b border-border px-5 py-4">
          <div>
            <h3 className="text-base font-semibold">
              {trip.is_special ? "Special trip rate" : "One-off rate"}
            </h3>
            <p className="text-xs text-fg-subtle">{trip.trip_code}</p>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close"
            className="rounded-lg p-1.5 text-fg-muted hover:bg-surface-hover hover:text-fg disabled:opacity-50"
          >
            <X size={18} />
          </button>
        </div>
        <div className="flex-1 space-y-3 overflow-y-auto px-5 py-4">
          <SpecialRateFields
            title={trip.is_special ? "Special trip rate" : "One-off rate"}
            driverRate={driverRate}
            onDriverRate={setDriverRate}
            helperRate={helperRate}
            onHelperRate={setHelperRate}
            note={note}
            onNote={setNote}
            showHelper={trip.helper_count > 0 || trip.special_helper_rate != null}
            inputClassName={inputClass}
          />
          <p className="text-xs text-fg-subtle">
            Clear a rate to go back to the category / lane rate. Can&apos;t be changed once
            the payroll for this trip&apos;s day is locked.
          </p>
        </div>
        <div className="flex justify-end gap-2 border-t border-border px-5 py-3">
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            className="rounded-xl border border-border px-4 py-2 text-sm font-medium hover:bg-surface-hover disabled:opacity-50"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={save}
            disabled={saving}
            className="rounded-xl bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground hover:bg-primary-hover disabled:opacity-50"
          >
            {saving ? "Saving..." : "Save rate"}
          </button>
        </div>
      </div>
    </div>
  );
}
