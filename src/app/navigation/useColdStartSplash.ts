import { useCallback, useEffect, useState } from 'react';

const MIN_SPLASH_MS = 1500;
// Only used if the artwork never reports itself, so the app cannot stay behind the splash.
const ARTWORK_TIMEOUT_MS = 3000;

// Module scope lives as long as the JS runtime: resuming, signing in or out and
// remounting the navigator never hold the splash a second time.
let coldStartHeld = false;

export function resetColdStartSplashForTests(): void {
  coldStartHeld = false;
}

export function useColdStartSplash(isReady: boolean) {
  const [isHolding, setIsHolding] = useState(() => !coldStartHeld);
  const [artworkShown, setArtworkShown] = useState(false);

  useEffect(() => {
    if (!isHolding) return;
    // Counted from when the artwork is on screen, not from launch or mount.
    const timer = setTimeout(
      () => {
        coldStartHeld = true;
        setIsHolding(false);
      },
      artworkShown ? MIN_SPLASH_MS : ARTWORK_TIMEOUT_MS,
    );
    return () => clearTimeout(timer);
  }, [isHolding, artworkShown]);

  const onArtworkShown = useCallback(() => setArtworkShown(true), []);

  return { showSplash: !isReady || isHolding, onArtworkShown };
}
