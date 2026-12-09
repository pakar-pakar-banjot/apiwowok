import { describe, expect, it } from 'vitest';
import type { TimelinePoint } from '../../api/types';
import { describePoint, formatDate, formatMonth, formatNumber, niceMax } from './format';

describe('format', () => {
  it('angka memakai pemisah ribuan Indonesia', () => {
    expect(formatNumber(1234567)).toBe('1.234.567');
    expect(formatNumber(0)).toBe('0');
  });

  it('tanggal lokal tidak bergeser hari dan memakai bulan Indonesia', () => {
    expect(formatDate('2026-08-07')).toMatch(/^7 Agu\.? 2026$/);
    expect(formatDate('2026-08-01')).toMatch(/^1 /);
    expect(formatDate('2026-12-31')).toMatch(/^31 Des\.? 2026$/);
    expect(formatMonth('2026-08-01')).toMatch(/^Agu\.? 2026$/);
  });

  it.each([
    [0, 1],
    [1, 1],
    [7, 10],
    [12, 20],
    [45, 50],
    [101, 200],
    [1000, 1000],
  ])('niceMax(%i) = %i', (value, expected) => {
    expect(niceMax(value)).toBe(expected);
  });
});

describe('describePoint', () => {
  const base: TimelinePoint = {
    period_start: '2026-08-07',
    count: 4,
    status: 'COMPLETE',
    processing_level: 'SP',
  };

  it('menyebut jumlah deteksi hotspot', () => {
    expect(describePoint(base, 'daily')).toMatch(/: 4 deteksi hotspot$/);
  });

  it('count null = data tidak lengkap, bukan 0', () => {
    const text = describePoint({ ...base, count: null, status: 'INCOMPLETE' }, 'daily');
    expect(text).toContain('data tidak lengkap');
    expect(text).not.toContain(' 0 ');
  });

  it('menandai sebagian dan sementara dengan teks', () => {
    const text = describePoint({ ...base, status: 'PARTIAL', processing_level: 'MIXED' }, 'daily');
    expect(text).toContain('sebagian');
    expect(text).toContain('sementara');
  });

  it('periode bulanan memakai label bulan', () => {
    expect(describePoint({ ...base, period_start: '2026-08-01' }, 'monthly')).toMatch(
      /^Agu\.? 2026: /,
    );
  });
});
