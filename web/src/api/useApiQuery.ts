import { useCallback, useEffect, useState } from 'react';

export type QueryResult<T> =
  { status: 'loading' } | { status: 'success'; data: T } | { status: 'error'; error: Error };

interface Settled<T> {
  fetcher: unknown;
  attempt: number;
  outcome: { data: T } | { error: Error };
}

/**
 * Memuat data panel dari satu fungsi `fetcher`. Ganti `fetcher` (bungkus dengan `useCallback` dan
 * parameter sebagai dependensi) = permintaan baru: panel kembali ke `loading` dan permintaan lama
 * dibatalkan. `retry` mengulang permintaan yang sama.
 */
export function useApiQuery<T>(fetcher: (signal: AbortSignal) => Promise<T>): {
  result: QueryResult<T>;
  retry: () => void;
} {
  const [settled, setSettled] = useState<Settled<T> | null>(null);
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    fetcher(controller.signal).then(
      (data) => {
        if (!controller.signal.aborted) setSettled({ fetcher, attempt, outcome: { data } });
      },
      (error: unknown) => {
        if (controller.signal.aborted) return;
        const wrapped = error instanceof Error ? error : new Error('Galat tidak dikenal');
        setSettled({ fetcher, attempt, outcome: { error: wrapped } });
      },
    );
    return () => controller.abort();
  }, [fetcher, attempt]);

  const retry = useCallback(() => setAttempt((n) => n + 1), []);

  const current =
    settled && settled.fetcher === fetcher && settled.attempt === attempt ? settled : null;
  let result: QueryResult<T> = { status: 'loading' };
  if (current) {
    result =
      'data' in current.outcome
        ? { status: 'success', data: current.outcome.data }
        : { status: 'error', error: current.outcome.error };
  }
  return { result, retry };
}
