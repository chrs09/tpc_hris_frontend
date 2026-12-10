// Requests the app makes on its own, not because someone is waiting on
// them: the alert bells (Sidebar) fetch on every page and poll every
// 20-30 s. The loading overlay ignores them and the speed meter lists them
// apart. A single call can also opt out with `{ background: true }` in its
// axios config.
const BACKGROUND = [
  /(^|\/|-)alerts\/?$/,
  /\/trip-manual-entries\/waiting\/?$/,
  /\/cash-advance-requests\/for-my-approval\/?$/,
];

export const isBackgroundUrl = (url = "") => BACKGROUND.some((re) => re.test(url.split("?")[0]));
