import { useEffect, useState } from 'react';

/**
 * DEV-only test hook: the `handson:dev-crash` window event makes this component throw while rendering, so E2E can
 * check the crash screen. main.tsx renders it behind a literal DEV check, so production builds drop it.
 */
export function DevCrash() {
  const [crashed, setCrashed] = useState(false);
  useEffect(() => {
    const crash = () => setCrashed(true);
    window.addEventListener('handson:dev-crash', crash);
    return () => window.removeEventListener('handson:dev-crash', crash);
  }, []);
  if (crashed) throw new Error('DEV_CRASH: forced by a test');
  return null;
}
