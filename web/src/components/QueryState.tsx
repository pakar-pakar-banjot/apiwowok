import type { ReactNode } from 'react';
import { ApiError } from '../api/client';
import type { QueryResult } from '../api/useApiQuery';

const RETRY_HINT = new Set(['RATE_LIMITED', 'SERVICE_UNAVAILABLE', 'NETWORK_ERROR']);

interface Props<T> {
  /** Judul panel; dipakai juga sebagai nama kawasan (aria-label). */
  title: string;
  result: QueryResult<T>;
  retry: () => void;
  children: (data: T) => ReactNode;
}

/** Tiga state dasar panel (FR-G8): memuat, galat (pesan API + ID permintaan + Coba lagi), dan berisi. */
export default function QueryState<T>({ title, result, retry, children }: Props<T>) {
  if (result.status === 'loading') {
    return (
      <section className="panel" aria-label={title} aria-busy="true">
        <h3>{title}</h3>
        <p role="status" className="state state--loading">
          Memuat data…
        </p>
      </section>
    );
  }
  if (result.status === 'error') {
    const { error } = result;
    const apiError = error instanceof ApiError ? error : null;
    return (
      <section className="panel" aria-label={title}>
        <h3>{title}</h3>
        <div role="alert" className="state state--error">
          <p>Data tidak dapat dimuat.</p>
          <p>{error.message}</p>
          {apiError && RETRY_HINT.has(apiError.code) && <p>Coba lagi beberapa saat lagi.</p>}
          {apiError?.requestId && <p>ID permintaan: {apiError.requestId}</p>}
          <button type="button" onClick={retry}>
            Coba lagi
          </button>
        </div>
      </section>
    );
  }
  return (
    <section className="panel" aria-label={title}>
      <h3>{title}</h3>
      {children(result.data)}
    </section>
  );
}
