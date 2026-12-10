import axios from "axios";
import { API_URL } from "../config";
import { isImpersonating } from "../../utils/impersonation";
import { installApiCache } from "./apiCache";
import { isBackgroundUrl } from "./backgroundRequests";

const api = axios.create({
  baseURL: API_URL,
});

// ✅ Attach token automatically
api.interceptors.request.use((config) => {
  const token = localStorage.getItem("access_token");

  if (token) {
    config.headers.Authorization = `Bearer ${token}`;
  }

  return config;
});

/*
 * Global "network is busy" signal.
 *
 * Every request made through this shared axios instance bumps a counter
 * and fires a window event with the new count. <GlobalLoadingBar/> (mounted
 * once in App.jsx) listens for this and shows a top progress bar whenever
 * count > 0 - so any page making a request the user is waiting on gets a
 * loading indicator for free, without each page having to wire up its own.
 * This does not replace a page's own local loading state (e.g. a button's
 * "Saving..." label) - it's a page-wide "something is happening" cue.
 */
let activeRequestCount = 0;
// Of those, the ones someone is waiting on (the blur + dots overlay).
// A request counts as "waited on" when it starts soon after a click / key
// press (opening a page, a filter, a save), during the first app load, or
// while other waited-on requests are still loading (a page's follow-up
// calls). Timer refreshes (Trip Dashboard, truck board, kiosk) and the
// alert bells don't blur the page.
let foregroundCount = 0;
let lastInteraction = 0;
let lastForegroundEnd = 0;
const INTERACTION_MS = 1500;
const FIRST_LOAD_MS = 5000;
if (typeof window !== "undefined") {
  const mark = () => {
    lastInteraction = performance.now();
  };
  window.addEventListener("pointerdown", mark, true);
  window.addEventListener("keydown", mark, true);
  window.addEventListener("popstate", mark);
}
const isWaitedOn = (config) => {
  if (config.background || isBackgroundUrl(config.url)) return false;
  const now = performance.now();
  return (
    now < FIRST_LOAD_MS ||
    now - lastInteraction < INTERACTION_MS ||
    foregroundCount > 0 ||
    now - lastForegroundEnd < 300
  );
};

const notifyLoadingChange = () => {
  window.dispatchEvent(
    new CustomEvent("api-loading-change", {
      detail: { count: activeRequestCount, foreground: foregroundCount },
    }),
  );
};

api.interceptors.request.use((config) => {
  // Answered from the cache (apiCache.js): nothing to wait for.
  if (config.__cacheHit) return config;
  config.__startedAt = performance.now();
  if (config.background || isBackgroundUrl(config.url)) {
    config.__background = true;
    return config;
  }
  config.__foreground = isWaitedOn(config);
  activeRequestCount += 1;
  if (config.__foreground) foregroundCount += 1;
  notifyLoadingChange();

  return config;
});

// How long each request took, for the superadmin speed meter
// (components/PerfMeter.jsx).
const reportTiming = (config, status) => {
  if (!config?.__startedAt) return;
  window.dispatchEvent(
    new CustomEvent("api-timing", {
      detail: {
        method: (config.method || "get").toUpperCase(),
        url: (config.url || "").split("?")[0],
        ms: Math.round(performance.now() - config.__startedAt),
        status,
        startedAt: config.__startedAt,
      },
    }),
  );
};

const settleRequest = (config, status) => {
  if (config?.__cacheHit) return;
  if (config?.__startedAt && !config.__background) {
    activeRequestCount = Math.max(activeRequestCount - 1, 0);
    if (config.__foreground) {
      foregroundCount = Math.max(foregroundCount - 1, 0);
      lastForegroundEnd = performance.now();
    }
    notifyLoadingChange();
  }
  reportTiming(config, status);
};

// While a superadmin is "viewing as" another user, that session is
// strictly read-only: live data loads normally (GET requests pass
// through untouched), but any request that would change something is
// blocked here before it leaves the browser. The rejected error mimics
// the shape backend error responses already have (`err.response.data.detail`)
// so every existing `catch` block's toast shows this message for free,
// with no per-page changes needed.
const READ_ONLY_METHODS = new Set(["get", "head", "options"]);
// Public pages that don't act as the signed-in user (the attendance kiosk
// is keyed by the employee ID typed in) -- a browser left in "View As"
// mustn't block employees from clocking in on it.
const PUBLIC_WRITE_PATHS = ["/attendance/kiosk/", "/public/"];

api.interceptors.request.use((config) => {
  const method = (config.method || "get").toLowerCase();
  const isPublic = PUBLIC_WRITE_PATHS.some((path) => (config.url || "").includes(path));
  if (isImpersonating() && !READ_ONLY_METHODS.has(method) && !isPublic) {
    const blockedError = new Error("Viewing in read-only mode.");
    blockedError.response = {
      status: 403,
      data: {
        detail:
          "You're viewing this account in read-only mode. Return to your own account to make changes.",
      },
    };
    return Promise.reject(blockedError);
  }
  return config;
});

// ✅ Global response interceptor
api.interceptors.response.use(
  (response) => {
    settleRequest(response.config, response.status);
    return response;
  },
  (error) => {
    settleRequest(error.config, error.response?.status || "failed");

    // A 401 from login / password reset is a wrong password or a bad link
    // (shown on that page), not an expired session.
    const isAuthAttempt = /\/auth\/(login|forgot-password|reset-password)/.test(
      error.config?.url || "",
    );
    if (error.response?.status === 401 && !isAuthAttempt) {
      window.dispatchEvent(new Event("session-expired"));
    }

    return Promise.reject(error);
  },
);

// Short-lived cache for HRIS GETs; any save clears it (see apiCache.js).
// Installed last so it runs first on each request.
installApiCache(api);

export default api;
