import { createContext, useContext } from 'react';
import type { ApiFilters } from '../api/client';
import type { AppliedFilters } from '../api/types';
import type { Filters } from './filters';

export interface FilterState {
  /** Filter yang ditampilkan dan disimpan di URL. */
  filters: Filters;
  /** Filter yang aman dikirim ke API (`exclude_non_veg` dibuang bila tidak berlaku). */
  apiFilters: ApiFilters;
  /** Pemberitahuan UI untuk nilai URL yang tidak valid (SH-6). */
  notices: string[];
  /** Ubah sebagian filter; URL ikut diperbarui (AC-G6.1). */
  update: (patch: Partial<Filters>) => void;
  /** SH-2f: kembali ke semua nilai bawaan. */
  reset: () => void;
  /** Sinkronkan URL dengan `filters` dari respons API (spec §4 butir 11). */
  adoptApplied: (applied: AppliedFilters) => void;
}

export const FilterContext = createContext<FilterState | null>(null);

export function useFilters(): FilterState {
  const state = useContext(FilterContext);
  if (state === null) throw new Error('useFilters dipakai di luar FilterProvider');
  return state;
}
