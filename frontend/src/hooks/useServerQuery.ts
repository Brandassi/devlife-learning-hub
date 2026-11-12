import { useCallback, useEffect, useState } from "react";

export interface ServerQuery<T> {
  data: T | undefined;
  error: unknown;
  loading: boolean;
  refresh: () => void;
}

// Reads something from the server, again every `refreshMs` when given. `load`
// must be a stable function (a module-level one): a new one on each render would
// read again on each render. The last good data stays on screen while it reloads
// or when a reload fails.
export function useServerQuery<T>(load: () => Promise<T>, refreshMs?: number): ServerQuery<T> {
  const [data, setData] = useState<T | undefined>(undefined);
  const [error, setError] = useState<unknown>(undefined);
  const [loading, setLoading] = useState(true);
  const [revision, setRevision] = useState(0);

  useEffect(() => {
    let current = true;

    load().then(
      (value) => {
        if (current) {
          setData(value);
          setError(undefined);
          setLoading(false);
        }
      },
      (failure: unknown) => {
        if (current) {
          setError(failure);
          setLoading(false);
        }
      },
    );

    return () => {
      current = false;
    };
  }, [load, revision]);

  useEffect(() => {
    if (!refreshMs) {
      return undefined;
    }

    const timer = window.setInterval(() => setRevision((value) => value + 1), refreshMs);

    return () => window.clearInterval(timer);
  }, [refreshMs]);

  const refresh = useCallback(() => setRevision((value) => value + 1), []);

  return { data, error, loading, refresh };
}
