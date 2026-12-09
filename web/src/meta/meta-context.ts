import { createContext, useContext } from 'react';
import type { Meta } from '../api/types';

export const MetaContext = createContext<Meta | null>(null);

/** `getMeta` yang sudah dimuat; hanya dipakai di bawah `MetaProvider` (saat siap). */
export function useMeta(): Meta {
  const meta = useContext(MetaContext);
  if (meta === null) throw new Error('useMeta dipakai di luar MetaProvider');
  return meta;
}
