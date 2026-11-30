import { useEffect, useState } from 'react';

const QUERY = '(prefers-reduced-motion: reduce)';

/**
 * The learner asked for less motion. CSS already stops every animation (styles.css); this lets components also skip
 * their JavaScript pose swaps (the wave, the arena's beats and the turtle's waiting taunt), so no image flips by timer.
 */
export function usePrefersReducedMotion(): boolean {
  const [reduce, setReduce] = useState(() => typeof window.matchMedia === 'function' && window.matchMedia(QUERY).matches);
  useEffect(() => {
    if (typeof window.matchMedia !== 'function') return;
    const media = window.matchMedia(QUERY);
    const changed = () => setReduce(media.matches);
    media.addEventListener('change', changed);
    return () => media.removeEventListener('change', changed);
  }, []);
  return reduce;
}
