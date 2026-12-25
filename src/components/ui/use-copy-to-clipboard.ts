"use client";

import { useCallback, useEffect, useRef, useState } from "react";

function useCopyToClipboard(resetMs = 2000) {
  const [copied, setCopied] = useState(false);
  const [copyError, setCopyError] = useState(false);
  const timerRef = useRef<number | null>(null);

  const clearTimer = useCallback(() => {
    if (timerRef.current !== null) {
      window.clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  }, []);

  useEffect(() => clearTimer, [clearTimer]);

  const reset = useCallback(() => {
    clearTimer();
    setCopied(false);
    setCopyError(false);
  }, [clearTimer]);

  const copy = useCallback(
    async (text: string) => {
      try {
        await navigator.clipboard.writeText(text);
        clearTimer();
        setCopyError(false);
        setCopied(true);
        timerRef.current = window.setTimeout(() => {
          setCopied(false);
          timerRef.current = null;
        }, resetMs);
      } catch {
        clearTimer();
        setCopied(false);
        setCopyError(true);
      }
    },
    [clearTimer, resetMs]
  );

  return { copied, copyError, copy, reset };
}

export { useCopyToClipboard };
