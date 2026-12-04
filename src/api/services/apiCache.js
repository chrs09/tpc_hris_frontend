/*
 * Short-lived GET cache for the HRIS module pages (and the lookups they use).
 *
 * - Only GETs whose path matches a rule below are cached, each for its TTL.
 *   Everything else (self-service "my ..." data, approvals, alerts, kiosk,
 *   trips, payroll, ...) always goes to the server.
 * - Any successful save (POST / PUT / PATCH / DELETE) clears the whole cache,
 *   so a page re-fetching after its own save always gets fresh data.
 * - Keyed by the access token + full URL, so logging in as someone else or
 *   "View As" never sees another session's data.
 * - Two pages asking for the same URL at once share one request.
 * - A request can skip the cache with `{ fresh: true }` in its axios config,
 *   or a page can drop entries with clearApiCache(prefix) before re-loading.
 */

const SEC = 1000;
const MIN = 60 * SEC;

// First matching rule wins; `path` is tested against the URL path (no query).
const RULES = [
  // Never cached: the signed-in person's own data.
  { path: /^\/employees\/me(\/|$)/, ttl: 0 },

  // Employees (the list is also every page's employee picker).
  { path: /^\/employees\/?$/, ttl: 2 * MIN },
  { path: /^\/employees\/\d+\/?$/, ttl: 2 * MIN },
  { path: /^\/employees\/\d+\/(separation|job-history|files\/history)\/?$/, ttl: 2 * MIN },

  // HR Dashboard (201 compliance).
  { path: /^\/hr-dashboard\/?$/, ttl: 2 * MIN },

  // Attendance list: time-ins keep coming in, so short.
  { path: /^\/attendance\/list\/?$/, ttl: 30 * SEC },
  { path: /^\/schedule-changes\/approved\/?$/, ttl: 1 * MIN },
  { path: /^\/overtime-requests\/(filed|approved)\/?$/, ttl: 1 * MIN },

  // Applicants: new ones arrive from the public form.
  { path: /^\/admin\/applicants(\/\d+(\/(onboarding|remarks))?)?\/?$/, ttl: 1 * MIN },
  { path: /^\/?admin\/applicant-questions\/?$/, ttl: 10 * MIN },

  // Settings-like lists that rarely change.
  { path: /^\/schedule-templates(\/\d+|\/no-schedule-label)?\/?$/, ttl: 10 * MIN },
  { path: /^\/attendance-locations(\/settings|\/employees)?\/?$/, ttl: 10 * MIN },
  { path: /^\/government-contributions(\/settings\/sss-basis|\/\d+\/history)?\/?$/, ttl: 5 * MIN },
  { path: /^\/holidays\/?$/, ttl: 10 * MIN },
  { path: /^\/companies\/?$/, ttl: 10 * MIN },
];

const MAX_ENTRIES = 300;
const store = new Map(); // key -> { expires, response }
const inFlight = new Map(); // key -> Promise<response>

const pathOf = (url = "") => url.split("?")[0].replace(/^https?:\/\/[^/]+\/api/, "");

const ttlFor = (url) => {
  const path = pathOf(url);
  const rule = RULES.find((r) => r.path.test(path));
  return rule ? rule.ttl : 0;
};

const keyFor = (config) => {
  const token = localStorage.getItem("access_token") || "";
  const params = config.params ? JSON.stringify(config.params) : "";
  return `${token.slice(-24)}|${config.url}|${params}`;
};

/**
 * What's cached for a GET right now, without a request -- so a page can
 * draw it on the first render instead of a spinner. `fresh` is false once
 * the TTL has passed (the page should still load in the background); null
 * when nothing is cached (or a save has cleared it).
 */
export const peekApiCache = (url, params) => {
  if (ttlFor(url) <= 0) return null;
  const hit = store.get(keyFor({ url, params }));
  if (!hit) return null;
  return { data: structuredClone(hit.response.data), fresh: hit.expires > Date.now() };
};

const cacheable = (config) =>
  (config.method || "get").toLowerCase() === "get" &&
  !config.fresh &&
  (!config.responseType || config.responseType === "json") &&
  ttlFor(config.url) > 0;

/** Drop cached entries whose URL starts with `prefix` (all of them if none). */
export const clearApiCache = (prefix) => {
  if (!prefix) {
    store.clear();
    return;
  }
  for (const key of store.keys()) {
    const url = key.split("|")[1] || "";
    if (url.replace(/^\//, "").startsWith(prefix.replace(/^\//, ""))) store.delete(key);
  }
};

// The response handed back from cache: a copy, so a page changing the data
// it got can't change what the next page receives.
const copyOf = (response, config) => ({
  ...response,
  data: structuredClone(response.data),
  config,
  cached: true,
});

/**
 * Hook the cache into an axios instance. Install it after the other
 * interceptors: axios runs request interceptors last-installed first, so
 * the cache decides before the loading bar counts the request (cache hits
 * set config.__cacheHit and are not counted).
 */
export const installApiCache = (api) => {
  api.interceptors.request.use((config) => {
    if (!cacheable(config)) return config;
    const key = keyFor(config);
    const hit = store.get(key);
    if (hit && hit.expires > Date.now()) {
      config.adapter = () => Promise.resolve(copyOf(hit.response, config));
      config.__cacheHit = true; // no loading bar
      return config;
    }
    // An expired entry stays until the new answer replaces it, so pages can
    // still draw it (peekApiCache) while this request runs.
    const pending = inFlight.get(key);
    if (pending) {
      config.adapter = () => pending.then((res) => copyOf(res, config));
      config.__cacheHit = true; // the first request already shows the bar
      return config;
    }
    // First request for this URL: run it with the normal adapter and let
    // others wait on it.
    let resolve, reject;
    const promise = new Promise((res, rej) => {
      resolve = res;
      reject = rej;
    });
    promise.catch(() => {});
    inFlight.set(key, promise);
    config.__cacheKey = key;
    config.__cacheDone = { resolve, reject };
    return config;
  });

  api.interceptors.response.use(
    (response) => {
      const config = response.config || {};
      const method = (config.method || "get").toLowerCase();
      if (method !== "get") {
        // A save: anything cached may now be out of date.
        store.clear();
      } else if (config.__cacheKey) {
        if (store.size >= MAX_ENTRIES) store.delete(store.keys().next().value);
        store.set(config.__cacheKey, {
          expires: Date.now() + ttlFor(config.url),
          response: { ...response, data: structuredClone(response.data) },
        });
        inFlight.delete(config.__cacheKey);
        config.__cacheDone.resolve(response);
      }
      return response;
    },
    (error) => {
      const config = error.config || {};
      if (config.__cacheKey) {
        inFlight.delete(config.__cacheKey);
        config.__cacheDone.reject(error);
      }
      return Promise.reject(error);
    },
  );
};
