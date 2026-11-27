import { useEffect, useState } from 'react';

export interface OfflineStatus {
  /** The offline worker is active: the site opens on this device without internet. */
  ready: boolean;
  online: boolean;
}

/** Offline use on this device (never ready in DEV, which registers no worker), and whether it has internet now. */
export function useOfflineStatus(): OfflineStatus {
  const [ready, setReady] = useState(false);
  const [online, setOnline] = useState(() => navigator.onLine);
  useEffect(() => {
    let live = true;
    navigator.serviceWorker?.ready.then(() => live && setReady(true));
    const update = () => setOnline(navigator.onLine);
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
