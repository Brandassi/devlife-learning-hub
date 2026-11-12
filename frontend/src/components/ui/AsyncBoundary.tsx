import type { ReactNode } from "react";
import type { AsyncState } from "../../hooks/useAsyncData";
import NotFound from "./NotFound";

interface AsyncBoundaryProps<T> {
  state: AsyncState<T | null>;
  children: (data: T) => ReactNode;
}

export default function AsyncBoundary<T>({
  state,
  children,
}: AsyncBoundaryProps<T>) {
  if (state.loading) {
    return null;
  }

  if (state.error) {
    return <NotFound message="Não foi possível carregar o conteúdo" />;
  }

  if (state.data === undefined || state.data === null) {
    return <NotFound />;
  }

  return <>{children(state.data)}</>;
}
