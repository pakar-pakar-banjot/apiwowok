import type { Granularity, TimelinePoint } from '../../api/types';

const NUMBER = new Intl.NumberFormat('id-ID');
// Tanggal lokal dari API berupa `YYYY-MM-DD` tanpa zona; format dengan zona UTC agar tidak bergeser hari.
const DAY = new Intl.DateTimeFormat('id-ID', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});
const MONTH = new Intl.DateTimeFormat('id-ID', {
  month: 'short',
  year: 'numeric',
  timeZone: 'UTC',
});

export const formatNumber = (value: number): string => NUMBER.format(value);

/** `2026-08-07` → "7 Agu 2026". */
export const formatDate = (date: string): string => DAY.format(new Date(`${date}T00:00:00Z`));

/** `2026-08-01` (awal bulan) → "Agu 2026". */
export const formatMonth = (date: string): string => MONTH.format(new Date(`${date}T00:00:00Z`));

/** Skala sumbu: batas atas "bulat" (1, 2, 5 × 10ⁿ) yang ≥ nilai terbesar; minimal 1. */
export function niceMax(value: number): number {
  if (value <= 1) return 1;
  const magnitude = 10 ** Math.floor(Math.log10(value));
  const step = [1, 2, 5, 10].find((m) => m * magnitude >= value) ?? 10;
  return step * magnitude;
}

/** Teks tooltip dan nama aksesibel satu periode (tidak bergantung pada warna). */
export function describePoint(point: TimelinePoint, granularity: Granularity): string {
  const label =
    granularity === 'monthly' ? formatMonth(point.period_start) : formatDate(point.period_start);
  const parts = [
    point.count === null
      ? `${label}: data tidak lengkap`
      : `${label}: ${formatNumber(point.count)} deteksi hotspot`,
  ];
  if (point.status === 'PARTIAL') parts.push('sebagian');
  if (point.processing_level !== 'SP') parts.push('sementara');
  return parts.join(', ');
}
