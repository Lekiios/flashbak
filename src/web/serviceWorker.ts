/**
 * Registers public/sw.js (Q18). Skipped on localhost unless `?sw` is in the
 * address, so the dev server is never served from a stale cache.
 */
export const registerServiceWorker = () => {
  if (!("serviceWorker" in navigator) || !window.isSecureContext) return;
  const local = location.hostname === "localhost";
  if (local && !new URLSearchParams(location.search).has("sw")) return;
  navigator.serviceWorker.register("/sw.js").catch(() => undefined);
};
