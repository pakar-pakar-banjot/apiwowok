import type { ConfidenceRaw, LocalTz } from '../../api/types';

/** Offset tetap zona waktu Indonesia (tanpa DST; spek §7 catatan pemakaian field, G-6). */
const OFFSET_HOURS: Record<LocalTz, number> = { WIB: 7, WITA: 8, WIT: 9 };

export const CONFIDENCE_LABELS: Record<ConfidenceRaw, string> = {
  l: 'low',
  n: 'nominal',
  h: 'high',
};

export const TYPE_LABELS: Record<number, string> = {
  0: 'dugaan vegetasi',
  1: 'gunung api',
  2: 'sumber statis darat',
  3: 'lepas pantai',
};

/** `2026-08-01T05:46:00Z` → "2026-08-01 05:46 UTC". */
export function formatUtc(timestamp: string): string {
  return `${new Date(timestamp).toISOString().slice(0, 16).replace('T', ' ')} UTC`;
}

/** Waktu akuisisi dalam waktu lokal provinsi, mis. "2026-08-01 12:46 WIB". */
export function formatLocal(timestamp: string, zone: LocalTz): string {
  const shifted = new Date(Date.parse(timestamp) + OFFSET_HOURS[zone] * 3_600_000);
  return `${shifted.toISOString().slice(0, 16).replace('T', ' ')} ${zone}`;
}
