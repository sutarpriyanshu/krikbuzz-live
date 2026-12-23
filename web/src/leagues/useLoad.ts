import { useCallback, useEffect, useState } from 'react';
import { request } from '../api';

/** Pages that were open before appear at once when a fan goes back. */
const seen = new Map<string, unknown>();
const MAX_SEEN = 40;

export interface Loaded<T> {
  data: T | null;
  /** What was shown before, to keep on the screen while something else on the same page loads. */
  previous: T | null;
  error: string;
  retry: () => void;
}

export function useLoad<T>(path: string): Loaded<T> {
  const [state, setState] = useState<{ path: string; data: T | null; error: string }>({ path, data: null, error: '' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    let isCurrent = true;
    request<T>(path).then(
      (data) => {
        if (seen.size >= MAX_SEEN) seen.clear();
        seen.set(path, data);
        if (isCurrent) setState({ path, data, error: '' });
      },
      (error: Error) => isCurrent && setState({ path, data: null, error: error.message }),
    );
    return () => void (isCurrent = false);
  }, [path, attempt]);

  const retry = useCallback(() => {
    setState({ path, data: null, error: '' });
    setAttempt((n) => n + 1);
  }, [path]);

  const isFresh = state.path === path;
  const data = (isFresh && state.data) || (seen.get(path) as T | undefined) || null;
  return { data, previous: state.data, error: isFresh ? state.error : '', retry };
}
