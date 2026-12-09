import { describe, expect, it } from 'vitest';
import { formatLocal, formatUtc } from './format';

describe('format waktu peta', () => {
  it('UTC ditulis dengan akhiran UTC', () => {
    expect(formatUtc('2026-08-01T04:21:00Z')).toBe('2026-08-01 04:21 UTC');
  });

  it.each([
    ['WIB', '2026-08-01 11:21 WIB'],
    ['WITA', '2026-08-01 12:21 WITA'],
    ['WIT', '2026-08-01 13:21 WIT'],
  ] as const)('waktu lokal %s memakai offset tetap', (zone, expected) => {
    expect(formatLocal('2026-08-01T04:21:00Z', zone)).toBe(expected);
  });

  it('melewati tengah malam menggeser tanggal lokal', () => {
    expect(formatLocal('2026-08-01T20:30:00Z', 'WIT')).toBe('2026-08-02 05:30 WIT');
  });
});
