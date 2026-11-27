/**
 * Registers the offline worker (/sw.js, production builds only: main.tsx checks). After the page has loaded, so the
 * worker's downloads never slow the first visit. A browser without service workers, or a refusal, leaves the site
 * working online as before.
 */
export function registerOfflineWorker(): void {
  if (!('serviceWorker' in navigator)) return;
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  });
}
