// Whether this page is the one in front. A native pop-up shows over every page, so a page that stays open under another asks this first.
import { useCallback, useState } from 'react';
import { useFocusEffect } from 'expo-router';

export function useScreenInFront(): boolean {
  const [inFront, setInFront] = useState(false);
  useFocusEffect(
    useCallback(() => {
      setInFront(true);
      return () => setInFront(false);
    }, []),
  );
  return inFront;
}
