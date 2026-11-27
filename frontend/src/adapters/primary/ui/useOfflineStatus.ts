import { useEffect, useState } from 'react';

export interface OfflineStatus {
  /** The offline worker is active: the site opens on this device without internet. */
  ready: boolean;
  online: boolean;
}

/**
 * Offline use on this device (never ready in DEV, which registers no worker), and whether it has internet now: the
 * browser's own guess, or the offline worker's mark on a page it served from the cache because the internet failed
 * (Chrome on Windows says "online" while any network adapter is up, with or without internet).
 */
export function useOfflineStatus(): OfflineStatus {
  const [ready, setReady] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine && !document.querySelector('meta[name="handson-offline"]'));
  useEffect(() => {
    let live = true;
    navigator.serviceWorker?.ready.then(() => live && setReady(true));
    const update = (event: Event) => setOnline(event.type === 'online');
    window.addEventListener('online', update);
    window.addEventListener('offline', update);
    return () => {
      live = false;
      window.removeEventListener('online', update);
      window.removeEventListener('offline', update);
    };
  }, []);
  return { ready, online };
}
