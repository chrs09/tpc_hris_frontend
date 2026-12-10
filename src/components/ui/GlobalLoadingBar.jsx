import { useEffect, useState } from "react";

/*
 * Page-wide loading cue for requests made through the shared axios
 * instance (src/api/services/api.js, "api-loading-change" event).
 *
 * - Someone is waiting (opening a page, a filter, a save): after a short
 *   delay the page blurs behind a layer with three bouncing dots, and
 *   clicks wait until it's done. Quick requests never show it.
 * - Timer refreshes in the background: only the slim bar at the top, so
 *   an auto-refreshing page doesn't blur every few seconds.
 * The alert bells show neither.
 *
 * Mounted once in App.jsx. A page's own cues (a button's "Saving...")
 * still apply.
 */
const SHOW_AFTER_MS = 300;

export default function GlobalLoadingBar() {
  const [busy, setBusy] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [showOverlay, setShowOverlay] = useState(false);

  useEffect(() => {
    const handleLoadingChange = (event) => {
      setBusy((event.detail?.count || 0) > 0);
      setWaiting((event.detail?.foreground || 0) > 0);
    };
    window.addEventListener("api-loading-change", handleLoadingChange);
    return () => window.removeEventListener("api-loading-change", handleLoadingChange);
  }, []);

  // Wait a moment before blurring; drop it as soon as loading ends.
  useEffect(() => {
    const timer = setTimeout(() => setShowOverlay(waiting), waiting ? SHOW_AFTER_MS : 0);
    return () => clearTimeout(timer);
  }, [waiting]);

  return (
    <>
      <div
        aria-hidden={!busy}
        className={`fixed left-0 top-0 z-[9999] h-1 w-full overflow-hidden bg-transparent transition-opacity duration-200 ${
          busy && !showOverlay ? "opacity-100" : "opacity-0"
        }`}
      >
        <div className="global-loading-bar h-full w-1/3 bg-linear-to-r from-primary/70 via-primary to-primary/70" />
      </div>

      {showOverlay && (
        <div
          role="status"
          aria-live="polite"
          className="global-loading-overlay fixed inset-0 z-[9998] flex items-center justify-center bg-background/15 backdrop-blur-[1px]"
        >
          <div className="flex items-center gap-2 rounded-full border border-border bg-surface/90 px-5 py-3 shadow-lg">
            <span className="global-loading-dot h-2.5 w-2.5 rounded-full bg-primary" />
            <span className="global-loading-dot h-2.5 w-2.5 rounded-full bg-primary [animation-delay:0.15s]" />
            <span className="global-loading-dot h-2.5 w-2.5 rounded-full bg-primary [animation-delay:0.3s]" />
            <span className="sr-only">Loading</span>
          </div>
        </div>
      )}

      <style>{`
        .global-loading-bar { animation: global-loading-bar 1.1s ease-in-out infinite; }
        @keyframes global-loading-bar {
          0% { transform: translateX(-100%); }
          50%, 100% { transform: translateX(150%); }
        }
        .global-loading-overlay { animation: global-loading-fade 0.15s ease-out; }
        @keyframes global-loading-fade { from { opacity: 0; } to { opacity: 1; } }
        .global-loading-dot { animation: global-loading-dot 0.9s ease-in-out infinite; }
        @keyframes global-loading-dot {
          0%, 80%, 100% { transform: translateY(0); opacity: 0.45; }
          40% { transform: translateY(-7px); opacity: 1; }
        }
        @media (prefers-reduced-motion: reduce) {
          .global-loading-bar, .global-loading-overlay { animation: none; }
          .global-loading-dot { animation: global-loading-pulse 1.4s ease-in-out infinite; }
          @keyframes global-loading-pulse { 0%, 100% { opacity: 0.4; } 50% { opacity: 1; } }
        }
      `}</style>
    </>
  );
}
