import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";
import { Copy, Gauge, Trash2, X } from "lucide-react";
import toast from "react-hot-toast";

// Speed meter (top right, on every screen -- mounted in App.jsx):
// frames per second, and how long the current page's requests took -- to find the pages
// that need optimizing. Click it for each request and for the pages
// visited this session, slowest first (Copy puts that list on the
// clipboard). Alt+P shows / hides it. Request times come from the shared
// axios client (api/services/api.js, "api-timing" event).

const HISTORY_KEY = "perfMeter.pages";
const HIDDEN_KEY = "perfMeter.hidden";
// Set once a superadmin has used this browser, so the meter also shows
// on screens without a login (sign-in, kiosk) and after logging out.
const ENABLED_KEY = "perfMeter.enabled";
const MAX_HISTORY = 60;

// Alert bells (Sidebar) fetch and poll on every page -- not the page's own
// work, so they're listed apart and left out of the load time.
const BACKGROUND = [
  /(^|\/|-)alerts\/?$/,
  /\/trip-manual-entries\/waiting\/?$/,
  /\/cash-advance-requests\/for-my-approval\/?$/,
];
const isBackground = (url) => BACKGROUND.some((re) => re.test(url));
// The page has loaded once nothing new starts within this long of the
// previous request finishing; anything later (a click, a refresh) is
// listed under "After load".
const QUIET_MS = 1000;

const tone = (ms) =>
  ms == null ? "text-fg-subtle" : ms < 500 ? "text-success" : ms < 1500 ? "text-warning" : "text-danger";
const fpsTone = (fps) => (fps >= 50 ? "text-success" : fps >= 30 ? "text-warning" : "text-danger");
const secs = (ms) => (ms == null ? "—" : ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);

const loadHistory = () => {
  try {
    return JSON.parse(sessionStorage.getItem(HISTORY_KEY) || "[]");
  } catch {
    return [];
  }
};

function useFps() {
  const [fps, setFps] = useState(60);
  useEffect(() => {
    let frames = 0;
    let last = performance.now();
    let raf;
    const tick = (now) => {
      frames += 1;
      if (now - last >= 1000) {
        setFps(Math.round((frames * 1000) / (now - last)));
        frames = 0;
        last = now;
      }
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, []);
  return fps;
}

// Requests in the order they started: when (from opening the page), how long.
function RequestList({ items, start0 }) {
  return (
    <ul className="space-y-0.5">
      {items.map((r, i) => (
        <li key={`${r.url}-${r.startedAt}-${i}`} className="flex items-center gap-2">
          <span className="w-12 shrink-0 text-right tabular-nums text-fg-subtle" title="Started, from opening the page">
            +{((r.startedAt - start0) / 1000).toFixed(1)}s
          </span>
          <span className={`w-14 shrink-0 text-right tabular-nums ${tone(r.ms)}`}>{secs(r.ms)}</span>
          <span className="w-10 shrink-0 text-fg-subtle">{r.method}</span>
          <span className="min-w-0 flex-1 truncate text-fg" title={r.url}>
            {r.url}
          </span>
          {(typeof r.status !== "number" || r.status >= 400) && <span className="shrink-0 text-danger">{r.status}</span>}
        </li>
      ))}
    </ul>
  );
}

export default function PerfMeter() {
  const isSuperAdmin = localStorage.getItem("role") === "superadmin";
  if (isSuperAdmin) localStorage.setItem(ENABLED_KEY, "1");
  const enabled = isSuperAdmin || localStorage.getItem(ENABLED_KEY) === "1";
  const [hidden, setHidden] = useState(() => localStorage.getItem(HIDDEN_KEY) === "1");
  const [open, setOpen] = useState(false);
  const location = useLocation();
  const page = location.pathname + (location.search || "");

  // This page: when it was opened and the requests it made.
  const pageStartRef = useRef(performance.now());
  const [requests, setRequests] = useState([]);
  const [history, setHistory] = useState(loadHistory);

  useEffect(() => {
    pageStartRef.current = performance.now();
    setRequests([]);
  }, [page]);

  useEffect(() => {
    const onTiming = (e) => {
      const r = e.detail;
      if (r.startedAt < pageStartRef.current) return; // from the page before
      setRequests((prev) => [...prev, { ...r, endAt: r.startedAt + r.ms }]);
    };
    window.addEventListener("api-timing", onTiming);
    return () => window.removeEventListener("api-timing", onTiming);
  }, []);

  useEffect(() => {
    const onKey = (e) => {
      if (e.altKey && (e.key === "p" || e.key === "P")) {
        setHidden((prev) => {
          localStorage.setItem(HIDDEN_KEY, prev ? "0" : "1");
          return !prev;
        });
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, []);

  const fps = useFps();

  // Split: background (bells) / the page's load / after load.
  const start0 = pageStartRef.current;
  const background = requests.filter((r) => isBackground(r.url));
  const own = requests.filter((r) => !isBackground(r.url)).sort((a, b) => a.startedAt - b.startedAt);
  const loadReqs = [];
  const later = [];
  let windowEnd = null;
  for (const r of own) {
    if (windowEnd === null || r.startedAt <= windowEnd + QUIET_MS) {
      loadReqs.push(r);
      windowEnd = Math.max(windowEnd ?? 0, r.endAt);
    } else {
      later.push(r);
    }
  }
  // Page ready: from opening the page until its load requests finished.
  const readyMs = windowEnd === null ? null : Math.round(windowEnd - start0);
  const slowest = loadReqs.reduce((a, r) => (!a || r.ms > a.ms ? r : a), null);

  // Keep this page's numbers in the session list (one row per page).
  useEffect(() => {
    if (!loadReqs.length) return;
    setHistory((prev) => {
      const row = {
        page: location.pathname,
        readyMs,
        count: loadReqs.length,
        slowestUrl: slowest ? `${slowest.method} ${slowest.url}` : null,
        slowestMs: slowest?.ms ?? null,
      };
      const others = prev.filter((h) => h.page !== row.page);
      const old = prev.find((h) => h.page === row.page);
      // Keep the worst visit of each page.
      const next = [old && old.readyMs > row.readyMs ? old : row, ...others].slice(0, MAX_HISTORY);
      sessionStorage.setItem(HISTORY_KEY, JSON.stringify(next));
      return next;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [requests]);

  if (!enabled || hidden) return null;

  const sortedHistory = [...history].sort((a, b) => (b.readyMs || 0) - (a.readyMs || 0));

  const copy = async () => {
    const lines = [
      "Page | Load time | Requests | Slowest request",
      ...sortedHistory.map(
        (h) => `${h.page} | ${secs(h.readyMs)} | ${h.count} | ${h.slowestUrl || "-"} (${secs(h.slowestMs)})`,
      ),
    ];
    try {
      await navigator.clipboard.writeText(lines.join("\n"));
      toast.success("Page speeds copied.");
    } catch {
      toast.error("Couldn't copy.");
    }
  };

  const clear = () => {
    sessionStorage.removeItem(HISTORY_KEY);
    setHistory([]);
  };

  return (
    <div className="fixed right-2 top-[4.25rem] z-[60] md:right-3 md:top-2">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        title="Speed meter (Alt+P to hide)"
        className="flex items-center gap-2 rounded-lg border border-border bg-surface/95 px-2.5 py-1 text-[11px] font-medium tabular-nums text-fg-muted shadow-sm backdrop-blur hover:bg-surface-hover"
      >
        <Gauge size={13} />
        <span className={fpsTone(fps)}>{fps} fps</span>
        <span className="text-fg-subtle">|</span>
        <span>
          Load <span className={tone(readyMs)}>{secs(readyMs)}</span>
        </span>
        <span className="text-fg-subtle">|</span>
        <span title={`${background.length} background (alert bells)`}>
          {loadReqs.length} req
          {background.length > 0 && <span className="text-fg-subtle"> +{background.length} bg</span>}
        </span>
      </button>

      {open && (
        <div className="absolute right-0 mt-1.5 w-[420px] max-w-[calc(100vw-2rem)] rounded-xl border border-border bg-surface text-xs shadow-xl">
          <div className="flex items-center justify-between border-b border-border px-3 py-2">
            <p className="font-semibold text-fg">Speed meter</p>
            <div className="flex items-center gap-1">
              <button
                type="button"
                onClick={() => {
                  localStorage.setItem(HIDDEN_KEY, "1");
                  setHidden(true);
                }}
                className="rounded px-1.5 py-0.5 text-[11px] text-fg-subtle hover:bg-surface-hover hover:text-fg"
              >
                Hide (Alt+P)
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close"
                className="rounded p-1 text-fg-subtle hover:bg-surface-hover hover:text-fg"
              >
                <X size={14} />
              </button>
            </div>
          </div>

          <div className="max-h-[60vh] overflow-y-auto">
            <div className="px-3 py-2">
              <p className="mb-1 font-semibold text-fg">This page</p>
              <p className="mb-1.5 text-fg-subtle">
                {location.pathname} · loaded in <span className={tone(readyMs)}>{secs(readyMs)}</span>
              </p>
              {loadReqs.length === 0 ? (
                <p className="text-fg-subtle">No page requests yet.</p>
              ) : (
                <RequestList items={loadReqs} start0={start0} />
              )}
            </div>

            {later.length > 0 && (
              <div className="border-t border-border px-3 py-2">
                <p className="mb-1 font-semibold text-fg">After load ({later.length})</p>
                <p className="mb-1.5 text-fg-subtle">Clicks, filters and refreshes after the page was ready.</p>
                <RequestList items={later} start0={start0} />
              </div>
            )}

            {background.length > 0 && (
              <details className="border-t border-border px-3 py-2">
                <summary className="cursor-pointer font-semibold text-fg">
                  Background: alert bells ({background.length})
                </summary>
                <p className="my-1.5 text-fg-subtle">
                  Sent by the bells on every page and every 20–30 s. Not counted in Load.
                </p>
                <RequestList items={[...background].sort((a, b) => a.startedAt - b.startedAt)} start0={start0} />
              </details>
            )}

            <div className="border-t border-border px-3 py-2">
              <div className="mb-1 flex items-center justify-between">
                <p className="font-semibold text-fg">Pages this session (slowest first)</p>
                <div className="flex gap-1">
                  <button
                    type="button"
                    onClick={copy}
                    disabled={!history.length}
                    className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[11px] text-fg-muted hover:bg-surface-hover disabled:opacity-50"
                  >
                    <Copy size={11} /> Copy
                  </button>
                  <button
                    type="button"
                    onClick={clear}
                    disabled={!history.length}
                    className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 text-[11px] text-fg-muted hover:bg-surface-hover disabled:opacity-50"
                  >
                    <Trash2 size={11} /> Clear
                  </button>
                </div>
              </div>
              {sortedHistory.length === 0 ? (
                <p className="text-fg-subtle">Open some pages to compare them.</p>
              ) : (
                <ul className="space-y-0.5">
                  {sortedHistory.map((h) => (
                    <li key={h.page} className="flex items-center gap-2">
                      <span className={`w-14 shrink-0 text-right tabular-nums ${tone(h.readyMs)}`}>
                        {secs(h.readyMs)}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-fg" title={h.slowestUrl || ""}>
                        {h.page}
                      </span>
                      <span className="shrink-0 text-fg-subtle">{h.count} req</span>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          </div>
          <p className="border-t border-border px-3 py-1.5 text-[10px] text-fg-subtle">
            Green under 0.5 s · amber under 1.5 s · red slower. Load = until the page&apos;s own requests finished (bells and later clicks left out). Each row: started at, took, request.
          </p>
        </div>
      )}
    </div>
  );
}
