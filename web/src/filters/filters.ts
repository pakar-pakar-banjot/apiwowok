import type { ApiFilters } from '../api/client';
import type { AppliedFilters, ConfidenceRaw, Meta } from '../api/types';

/**
 * Filter global (UI spec §4) dan sinkronisasinya dengan URL. Nama parameter URL sama dengan parameter
 * API (FR-G6). Semua nilai default dibaca dari `getMeta`, tidak ditulis ulang di sini (spec §2).
 */

export type Filters = ApiFilters;

const CONFIDENCE_ORDER: ConfidenceRaw[] = ['l', 'n', 'h'];
const DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;
const DAY_MS = 86_400_000;

/** `YYYY-MM-DD` yang benar-benar ada di kalender (2026-02-30 ditolak). */
export function isRealDate(value: string): boolean {
  if (!DATE_PATTERN.test(value)) return false;
  const date = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(value);
}

export function addDays(value: string, days: number): string {
  return new Date(Date.parse(`${value}T00:00:00Z`) + days * DAY_MS).toISOString().slice(0, 10);
}

/** Jumlah hari inklusif dari `from` sampai `to`. */
export function dayCount(from: string, to: string): number {
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / DAY_MS) + 1;
}

/** SH-2a/2b/2c/2d: default dari `getMeta` (rentang berakhir di `data_range.max_date`). */
export function defaultFilters(meta: Meta): Filters {
  const date_to = meta.data_range.max_date;
  const rawFrom = addDays(date_to, -(meta.defaults.period_days - 1));
  return {
    date_from: rawFrom < meta.data_range.min_date ? meta.data_range.min_date : rawFrom,
    date_to,
    province_code: null,
    satellite: [...meta.defaults.satellite],
    confidence: [...meta.defaults.confidence],
    exclude_non_veg: false,
  };
}

function parseList<T extends string>(raw: string, allowed: readonly T[]): T[] | null {
  const parts = raw.split(',');
  if (parts.length === 0 || parts.some((part) => !allowed.includes(part as T))) return null;
  if (new Set(parts).size !== parts.length) return null;
  return allowed.filter((value) => parts.includes(value)); // urutan kanonis seperti API
}

export interface ParsedFilters {
  filters: Filters;
  /** Pemberitahuan UI untuk nilai URL yang tidak valid (SH-6, AC-G6.3); kosong bila semuanya valid. */
  notices: string[];
}

/**
 * Baca filter dari URL. Nilai tidak valid diganti default untuk nilai itu dan dilaporkan di `notices`;
 * tidak pernah melempar atau menghasilkan filter yang menolak diri sendiri (AC-G6.3).
 */
export function parseFilters(search: URLSearchParams, meta: Meta): ParsedFilters {
  const defaults = defaultFilters(meta);
  const filters: Filters = { ...defaults };
  const notices: string[] = [];
  const invalid = (label: string) =>
    notices.push(`Nilai ${label} pada tautan tidak valid; memakai nilai bawaan.`);

  const { min_date, max_date } = meta.data_range;
  const dateOk = (value: string) => isRealDate(value) && value >= min_date && value <= max_date;
  const from = search.get('date_from');
  const to = search.get('date_to');
  if (from !== null || to !== null) {
    const nextFrom = from ?? defaults.date_from;
    const nextTo = to ?? defaults.date_to;
    if (dateOk(nextFrom) && dateOk(nextTo) && nextFrom <= nextTo) {
      filters.date_from = nextFrom;
      filters.date_to = nextTo;
    } else {
      invalid('rentang tanggal');
    }
  }

  const province = search.get('province_code');
  if (province !== null && province !== '') {
    if (meta.provinces.some((p) => p.code === province)) filters.province_code = province;
    else invalid('provinsi');
  }

  const satellite = search.get('satellite');
  if (satellite !== null) {
    const list = parseList(
      satellite,
      meta.satellites.map((s) => s.satellite),
    );
    if (list) filters.satellite = list;
    else invalid('satelit');
  }

  const confidence = search.get('confidence');
  if (confidence !== null) {
    const list = parseList(confidence, CONFIDENCE_ORDER);
    if (list) filters.confidence = list;
    else invalid('confidence');
  }

  const nonVeg = search.get('exclude_non_veg');
  if (nonVeg !== null) {
    if (nonVeg === 'true' || nonVeg === 'false') filters.exclude_non_veg = nonVeg === 'true';
    else invalid('tipe non-vegetasi');
  }

  return { filters, notices };
}

function sameList(a: readonly string[], b: readonly string[]): boolean {
  return a.length === b.length && a.every((value, index) => value === b[index]);
}

/**
 * Tulis filter ke URL. Tanggal selalu ditulis (tautan yang sama = rentang yang sama kapan pun dibuka,
 * AC-G6.2); nilai lain hanya bila berbeda dari default.
 */
export function serializeFilters(filters: Filters, meta: Meta): URLSearchParams {
  const defaults = defaultFilters(meta);
  const search = new URLSearchParams();
  search.set('date_from', filters.date_from);
  search.set('date_to', filters.date_to);
  if (filters.province_code) search.set('province_code', filters.province_code);
  if (!sameList(filters.satellite, defaults.satellite)) {
    search.set('satellite', filters.satellite.join(','));
  }
  if (!sameList(filters.confidence, defaults.confidence)) {
    search.set('confidence', filters.confidence.join(','));
  }
  if (filters.exclude_non_veg) search.set('exclude_non_veg', 'true');
  return search;
}

/** Filter yang dikembalikan API (`filters`, API-01) → state UI (spec §4 butir 11). */
export function fromApplied(applied: AppliedFilters): Filters {
  return {
    date_from: applied.date_from,
    date_to: applied.date_to,
    province_code: applied.province_code,
    satellite: [...applied.satellite],
    confidence: [...applied.confidence],
    exclude_non_veg: applied.exclude_non_veg,
  };
}

export function sameFilters(a: Filters, b: Filters): boolean {
  return (
    a.date_from === b.date_from &&
    a.date_to === b.date_to &&
    a.province_code === b.province_code &&
    sameList(a.satellite, b.satellite) &&
    sameList(a.confidence, b.confidence) &&
    a.exclude_non_veg === b.exclude_non_veg
  );
}

/**
 * SH-2e / spec §4 butir 6: filter tipe non-vegetasi hanya berlaku bila `date_to` ≤ `sp_end_date` untuk
 * semua satelit terpilih (tanpa NRT).
 */
export function nonVegAvailable(filters: Filters, meta: Meta): boolean {
  return filters.satellite.every((code) => {
    const sat = meta.satellites.find((s) => s.satellite === code);
    return sat !== undefined && filters.date_to <= sat.sp_end_date;
  });
}

/** Filter yang aman dikirim ke API: `exclude_non_veg` dibuang bila tidak berlaku (API menjawab 422). */
export function toApiFilters(filters: Filters, meta: Meta): ApiFilters {
  return {
    ...filters,
    exclude_non_veg: filters.exclude_non_veg && nonVegAvailable(filters, meta),
  };
}
