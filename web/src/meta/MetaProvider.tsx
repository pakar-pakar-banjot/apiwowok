import { useCallback, useEffect, useState, type ReactNode } from 'react';
import { ApiError, getMeta } from '../api/client';
import type { Meta } from '../api/types';
import { MetaContext } from './meta-context';

type State =
  | { status: 'loading' }
  | { status: 'error'; error: ApiError | Error }
  | { status: 'ready'; meta: Meta };

/**
 * Memuat `getMeta` sekali. Isinya (rentang data, provinsi, satelit, default, batas) menentukan
 * nilai bawaan filter dan tidak ditulis ulang di kode UI (spec §2). Selama memuat atau galat, anak
 * tidak dirender; pengguna tidak pernah melihat layar kosong (AC-G8).
 */
export default function MetaProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>({ status: 'loading' });
  const [attempt, setAttempt] = useState(0);

  useEffect(() => {
    const controller = new AbortController();
    getMeta({ signal: controller.signal })
      .then((meta) => setState({ status: 'ready', meta }))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setState({
          status: 'error',
          error: error instanceof Error ? error : new Error('Galat tidak dikenal'),
        });
      });
    return () => controller.abort();
  }, [attempt]);

  const retry = useCallback(() => {
    setState({ status: 'loading' });
    setAttempt((n) => n + 1);
  }, []);

  if (state.status === 'loading') {
    return (
      <p role="status" className="state state--loading">
        Memuat pengaturan data…
      </p>
    );
  }
  if (state.status === 'error') {
    const requestId = state.error instanceof ApiError ? state.error.requestId : null;
    return (
      <div role="alert" className="state state--error">
        <p>{state.error.message}</p>
        {requestId && <p>ID permintaan: {requestId}</p>}
        <button type="button" onClick={retry}>
          Coba lagi
        </button>
      </div>
    );
  }
  return <MetaContext.Provider value={state.meta}>{children}</MetaContext.Provider>;
}
