"use client";

import { useCallback, useSyncExternalStore } from "react";

const INTRO_SEEN_STORAGE_KEY = "fridgematch:intro-seen";
const INCLUDE_SPICES_STORAGE_KEY = "fridgematch:include-herbs-spices";

const includeSpicesListeners = new Set<() => void>();

function subscribeIncludeHerbsAndSpices(callback: () => void): () => void {
  includeSpicesListeners.add(callback);
  const onStorage = (event: StorageEvent) => {
    if (event.key === INCLUDE_SPICES_STORAGE_KEY || event.key === null) {
      callback();
    }
  };
  window.addEventListener("storage", onStorage);
  return () => {
    includeSpicesListeners.delete(callback);
    window.removeEventListener("storage", onStorage);
  };
}

function getIncludeHerbsAndSpicesSnapshot(): boolean {
  try {
    return window.localStorage.getItem(INCLUDE_SPICES_STORAGE_KEY) === "1";
  } catch {
    return false;
  }
}

function getIncludeHerbsAndSpicesServerSnapshot(): boolean {
  return false;
}

export function useIncludeHerbsAndSpices(): [boolean, () => void] {
  const includeHerbsAndSpices = useSyncExternalStore(
    subscribeIncludeHerbsAndSpices,
    getIncludeHerbsAndSpicesSnapshot,
    getIncludeHerbsAndSpicesServerSnapshot
  );

  const toggleIncludeHerbsAndSpices = useCallback(() => {
    const next = !getIncludeHerbsAndSpicesSnapshot();
    try {
      window.localStorage.setItem(INCLUDE_SPICES_STORAGE_KEY, next ? "1" : "0");
    } catch {
      // Ignore storage access errors in restricted privacy modes
    }
    includeSpicesListeners.forEach((listener) => listener());
  }, []);

  return [includeHerbsAndSpices, toggleIncludeHerbsAndSpices];
}

export function markIntroSeen(): void {
  try {
    window.localStorage.setItem(INTRO_SEEN_STORAGE_KEY, "1");
  } catch {
    // Ignore storage access errors in restricted privacy modes
  }
}

export function scheduleFirstVisitIntro(
  onOpen: () => void,
  isActive: () => boolean
): number {
  return window.setTimeout(() => {
    if (!isActive()) {
      return;
    }
    try {
      if (!window.localStorage.getItem(INTRO_SEEN_STORAGE_KEY)) {
        onOpen();
      }
    } catch {
      // Ignore storage access errors in restricted privacy modes
    }
  }, 140);
}
