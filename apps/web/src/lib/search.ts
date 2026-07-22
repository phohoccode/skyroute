'use client';

import { useEffect, useState } from 'react';
import type { Dispatch, SetStateAction } from 'react';

export const SEARCH_DEBOUNCE_MS = 300;

export function useDebouncedValue<T>(
  value: T,
  delay = SEARCH_DEBOUNCE_MS,
  options: Readonly<{ immediate?: boolean }> = {},
): T {
  const [debouncedValue, setDebouncedValue] = useState(value);
  const immediate = options.immediate ?? false;

  useEffect(() => {
    if (immediate) {
      // Clearing flushes the backing value before later input can expose stale search text.
      // eslint-disable-next-line react-hooks/set-state-in-effect
      setDebouncedValue(value);
      return;
    }
    const timeout = window.setTimeout(() => setDebouncedValue(value), delay);
    return () => window.clearTimeout(timeout);
  }, [delay, immediate, value]);

  return immediate ? value : debouncedValue;
}

export function useDebouncedSearchValue(searchInput: string): string {
  const normalizedInput = searchInput.trim();
  return useDebouncedValue(normalizedInput, SEARCH_DEBOUNCE_MS, {
    immediate: normalizedInput.length === 0,
  });
}

export function useFirstPageOnDebouncedChange(
  debouncedKey: string,
  page: number,
  setPage: Dispatch<SetStateAction<number>>,
): number {
  const [appliedKey, setAppliedKey] = useState(debouncedKey);
  const searchChanged = appliedKey !== debouncedKey;

  useEffect(() => {
    if (!searchChanged) return;
    const timeout = window.setTimeout(() => {
      setAppliedKey(debouncedKey);
      setPage(1);
    }, 0);
    return () => window.clearTimeout(timeout);
  }, [debouncedKey, searchChanged, setPage]);

  return searchChanged ? 1 : page;
}
