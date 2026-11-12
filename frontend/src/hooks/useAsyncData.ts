import { useEffect, useState } from "react";
import { useProgressRevision } from "./useProgressRevision";

interface Settled<T, A> {
  loader: (arg: A) => Promise<T>;
  arg: A | undefined;
  data?: T;
  error?: unknown;
}

export interface AsyncState<T> {
  data: T | undefined;
  loading: boolean;
  error: unknown;
}

export function useAsyncData<T, A = undefined>(
  loader: (arg: A) => Promise<T>,
  arg?: A,
): AsyncState<T> {
  const [settled, setSettled] = useState<Settled<T, A> | null>(null);
  // Loaders derive from learning progress, so they run again whenever it changes.
  // The previous data stays visible meanwhile: no loading flash on completion.
  const progressRevision = useProgressRevision();

  useEffect(() => {
    let cancelled = false;

    loader(arg as A).then(
      (data) => {
        if (!cancelled) setSettled({ loader, arg, data });
      },
      (error: unknown) => {
        if (!cancelled) setSettled({ loader, arg, error });
      },
    );

    return () => {
      cancelled = true;
    };
  }, [loader, arg, progressRevision]);

  const isCurrent =
    settled !== null && settled.loader === loader && settled.arg === arg;

  return {
    data: isCurrent ? settled.data : undefined,
    loading: !isCurrent,
    error: isCurrent ? settled.error : undefined,
  };
}
