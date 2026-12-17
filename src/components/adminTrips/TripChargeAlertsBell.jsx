import { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { PackageX } from "lucide-react";
import { useNavigate } from "react-router-dom";
import toast from "react-hot-toast";
import useBellPanel from "../../hooks/useBellPanel";
import { getTripChargesWaiting } from "../../api/tripCharges";

const POLL_INTERVAL_MS = 20000;

const STEP_LABELS = {
  note: "To note",
  approve: "To approve",
  returned: "Returned to you",
};

// Trip charges waiting on me: prepared ones for whoever has "Note charges"
// on the Org Chart, noted ones for "Approve & Revise charges", and ones I
// recorded that were returned. Each goes away once acted on. Hidden when
// there's nothing (backend: GET /admin/trip-charges/waiting).
export default function TripChargeAlertsBell() {
  const role = localStorage.getItem("role");
  const polls = role && role !== "driver";
  const navigate = useNavigate();

  const [items, setItems] = useState([]);
  const [open, setOpen] = useBellPanel();
  const [dropdownRect, setDropdownRect] = useState(null);

  const buttonRef = useRef(null);
  const seenIdsRef = useRef(null);
  const fetchingRef = useRef(false);
  const sessionExpiredRef = useRef(false);

  const load = useCallback(async () => {
    if (!polls || fetchingRef.current || sessionExpiredRef.current) return;
    fetchingRef.current = true;
    try {
      const data = (await getTripChargesWaiting()) || [];
      const first = seenIdsRef.current === null;
      const seen = seenIdsRef.current || new Set();
      const newOnes = data.filter((item) => !seen.has(item.id));
      seenIdsRef.current = new Set(data.map((item) => item.id));
      if (!first && newOnes.length > 0) {
        toast(
          newOnes.length === 1 ? newOnes[0].message : `${newOnes.length} trip charges need you.`,
          { icon: "📦" },
        );
      }
      setItems(data);
    } catch (err) {
      if (err.response?.status === 401) sessionExpiredRef.current = true;
    } finally {
      fetchingRef.current = false;
    }
  }, [polls]);

  useEffect(() => {
    if (!polls) return undefined;
    load();
    const interval = setInterval(load, POLL_INTERVAL_MS);
    const handleVisibility = () => {
      if (document.visibilityState === "visible") load();
    };
    document.addEventListener("visibilitychange", handleVisibility);
    return () => {
      clearInterval(interval);
      document.removeEventListener("visibilitychange", handleVisibility);
    };
  }, [polls, load]);

  useEffect(() => {
    if (!open) return undefined;
    const updateRect = () => {
      if (!buttonRef.current) return;
      const rect = buttonRef.current.getBoundingClientRect();
      const width = Math.min(340, window.innerWidth - 32);
      const left = Math.min(Math.max(rect.left, 16), window.innerWidth - width - 16);
      setDropdownRect({ top: rect.bottom + 8, left, width });
    };
    updateRect();
    window.addEventListener("scroll", updateRect, true);
    window.addEventListener("resize", updateRect);
    return () => {
      window.removeEventListener("scroll", updateRect, true);
      window.removeEventListener("resize", updateRect);
    };
  }, [open]);

  if (!polls || items.length === 0) return null;

  const openItem = (item) => {
    setOpen(false);
    navigate(`/dashboard/admin/trip-charges?charge=${item.charge_id}`);
  };

  const count = items.length;

  return (
    <div className="relative">
      <button
        ref={buttonRef}
        onClick={() => setOpen((prev) => !prev)}
        className="relative text-fg-muted hover:text-fg"
        title="Trip charges waiting on you"
      >
        <PackageX size={20} />
        <span className="absolute -right-1.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-danger px-1 text-[10px] font-bold text-danger-foreground">
          {count > 9 ? "9+" : count}
        </span>
      </button>

      {open &&
        dropdownRect &&
        createPortal(
          <>
            <div className="fixed inset-0 z-40" onClick={() => setOpen(false)} />
            <div
              style={{
                position: "fixed",
                top: dropdownRect.top,
                left: dropdownRect.left,
                width: dropdownRect.width,
              }}
              className="z-50 max-h-[70vh] overflow-y-auto rounded-xl border border-border bg-surface shadow-xl"
            >
              <div className="border-b border-border px-4 py-3">
                <p className="text-sm font-semibold text-fg">Trip Charges</p>
                <p className="text-xs text-fg-subtle">
                  Shortages and accidents waiting for you to note or approve, or returned to you.
                  Each one clears once you act on it.
                </p>
              </div>
              {items.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  onClick={() => openItem(item)}
                  className="block w-full border-b border-border px-4 py-3 text-left last:border-b-0 hover:bg-surface-hover"
                >
                  <span className="text-[11px] font-semibold text-primary">
                    {STEP_LABELS[item.step] || item.step}
                  </span>
                  <span className="block text-sm text-fg">{item.message}</span>
                  {item.since && (
                    <span className="text-[11px] text-fg-subtle">
                      {new Date(item.since).toLocaleString("en-PH", { timeZone: "Asia/Manila" })}
                    </span>
                  )}
                </button>
              ))}
            </div>
          </>,
          document.body,
        )}
    </div>
  );
}
