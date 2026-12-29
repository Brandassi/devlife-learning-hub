import { useCallback, useEffect, useState } from "react";
import { useProgressRevision } from "./useProgressRevision";

interface Settled<T, A> {
  loader: (arg: A) => Promise<T>;
  arg: A | undefined;
  reloadToken: number;
  data?: T;
  error?: unknown;
}

export interface AsyncState<T> {
  data: T | undefined;
  loading: boolean;
  error: unknown;
  reload: () => void;
}

export function useAsyncData<T, A = undefined>(
  loader: (arg: A) => Promise<T>,
  arg?: A,
): AsyncState<T> {
  const [reloadToken, setReloadToken] = useState(0);
  const [settled, setSettled] = useState<Settled<T, A> | null>(null);
  // Loaders derive from learning progress, so they run again whenever it changes.
  // The previous data stays visible meanwhile: no loading flash on completion.
  const progressRevision = useProgressRevision();

  const reload = useCallback(() => {
    setReloadToken((current) => current + 1);
  }, []);

  useEffect(() => {
    let cancelled = false;

    loader(arg as A).then(
      (data) => {
        if (!cancelled) setSettled({ loader, arg, reloadToken, data });
      },
      (error: unknown) => {
        if (!cancelled) setSettled({ loader, arg, reloadToken, error });
      },
    );

    return () => {
      cancelled = true;
    };
  }, [loader, arg, progressRevision, reloadToken]);

  const isCurrent =
    settled !== null &&
    settled.loader === loader &&
    settled.arg === arg &&
    settled.reloadToken === reloadToken;

  return {
    data: isCurrent ? settled.data : undefined,
    loading: !isCurrent,
    error: isCurrent ? settled.error : undefined,
    reload,
  };
}
