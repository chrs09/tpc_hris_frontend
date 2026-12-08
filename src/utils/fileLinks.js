// Uploaded files come with signed links that stop working after about an
// hour (backend app/core/signed_files.py):
//   https://api.../uploads/s/<expires>/<signature>/employees/1/a.pdf
// A page left open longer would show broken images and dead file links,
// so this swaps in a fresh link (GET /files/refresh-link) when:
// - an image from an expired link fails to load (tried once per image);
// - a link to a file is clicked after it expired.
import api from "../api/services/api";

const SIGNED_RE = /\/uploads\/s\/(\d+)\//;

const expiresAt = (url) => {
  const match = SIGNED_RE.exec(url || "");
  return match ? Number(match[1]) * 1000 : null;
};

// A little early, so a link doesn't expire on the way.
export const isExpired = (url) => {
  const at = expiresAt(url);
  return at !== null && at - 30 * 1000 < Date.now();
};

// Keeps the link's ?query (e.g. ?w=160 for a thumbnail).
export const freshFileLink = async (url) => {
  const { data } = await api.get("/files/refresh-link", { params: { url } });
  const query = (url || "").split("#")[0].split("?")[1];
  return query && !data.url.includes("?") ? `${data.url}?${query}` : data.url;
};

// A small copy of an uploaded photo for avatars and list cards (the
// server makes and caches it; phone photos are 2-3 MB). Width is one of
// 96 / 160 / 320. Leaves other links (old S3, bundled images) alone.
export const thumbnailUrl = (url, width = 160) => {
  if (!url || !url.includes("/uploads/") || url.includes("?")) return url;
  return `${url}?w=${width}`;
};

// Open a file in a new tab, refreshing its link first if it expired.
export const openFileLink = (url) => {
  if (!isExpired(url)) return window.open(url, "_blank", "noopener");
  const tab = window.open("", "_blank");
  freshFileLink(url)
    .then((fresh) => {
      if (tab) tab.location.href = fresh;
    })
    .catch(() => tab?.close());
};

const onImageError = async (event) => {
  const img = event.target;
  if (!(img instanceof HTMLImageElement)) return;
  const src = img.currentSrc || img.src;
  if (!SIGNED_RE.test(src) || img.dataset.linkRefreshed) return;
  img.dataset.linkRefreshed = "1";
  try {
    img.src = await freshFileLink(src);
  } catch {
    // Leave the broken image; reopening the page gives fresh links.
  }
};

const onLinkClick = (event) => {
  const anchor = event.target instanceof Element ? event.target.closest("a[href]") : null;
  if (!anchor || !isExpired(anchor.href) || event.defaultPrevented) return;
  event.preventDefault();
  const newTab = anchor.target === "_blank" || event.ctrlKey || event.metaKey;
  // Open the tab right away (inside the click, so it isn't blocked as a
  // pop-up), then point it at the fresh link.
  const tab = newTab ? window.open("", "_blank") : null;
  freshFileLink(anchor.href)
    .then((url) => {
      anchor.href = url;
      if (tab) tab.location.href = url;
      else window.location.href = url;
    })
    .catch(() => {
      if (tab) tab.close();
    });
};

let installed = false;

export const installFileLinkRefresh = () => {
  if (installed || typeof document === "undefined") return;
  installed = true;
  // Image errors don't bubble; listen in the capture phase.
  document.addEventListener("error", onImageError, true);
  document.addEventListener("click", onLinkClick, true);
};
