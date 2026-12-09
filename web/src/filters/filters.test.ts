import { describe, expect, it } from 'vitest';
import { metaExample } from '../test/fixtures';
import {
  addDays,
  dayCount,
  defaultFilters,
  fromApplied,
  isRealDate,
  nonVegAvailable,
  parseFilters,
  serializeFilters,
  toApiFilters,
} from './filters';

const meta = metaExample();
const parse = (qs: string) => parseFilters(new URLSearchParams(qs), meta);

describe('default filter dari getMeta', () => {
  it('rentang berakhir di max_date sepanjang period_days, satelit dan confidence dari defaults', () => {
    const d = defaultFilters(meta);
    expect(d.date_to).toBe(meta.data_range.max_date);
    expect(dayCount(d.date_from, d.date_to)).toBe(meta.defaults.period_days);
    expect(d.satellite).toEqual(meta.defaults.satellite);
    expect(d.confidence).toEqual(meta.defaults.confidence);
    expect(d.province_code).toBeNull();
    expect(d.exclude_non_veg).toBe(false);
  });

  it('tidak mendahului min_date', () => {
    const short = { ...meta, data_range: { min_date: '2026-09-10', max_date: '2026-09-19' } };
    expect(defaultFilters(short).date_from).toBe('2026-09-10');
  });
});

describe('tanggal', () => {
  it('isRealDate menolak format salah dan tanggal tidak ada', () => {
    expect(isRealDate('2026-02-28')).toBe(true);
    expect(isRealDate('2026-02-30')).toBe(false);
    expect(isRealDate('2026-2-3')).toBe(false);
    expect(isRealDate('abc')).toBe(false);
  });

  it('addDays dan dayCount konsisten', () => {
    expect(addDays('2026-03-01', -1)).toBe('2026-02-28');
    expect(dayCount('2026-08-01', '2026-08-07')).toBe(7);
  });
});

describe('parseFilters (spec §4)', () => {
  it('URL kosong memberi default tanpa pemberitahuan', () => {
    const { filters, notices } = parse('');
    expect(filters).toEqual(defaultFilters(meta));
    expect(notices).toEqual([]);
  });

  it('membaca semua parameter yang valid', () => {
    const { filters, notices } = parse(
      'date_from=2026-08-01&date_to=2026-08-07&province_code=14&satellite=N21,N20&confidence=h,l&exclude_non_veg=false',
    );
    expect(notices).toEqual([]);
    expect(filters).toEqual({
      date_from: '2026-08-01',
      date_to: '2026-08-07',
      province_code: '14',
      satellite: ['N20', 'N21'],
      confidence: ['l', 'h'],
      exclude_non_veg: false,
    });
  });

  it.each([
    ['tanggal rusak', 'date_from=2026-02-30&date_to=2026-03-01', 'rentang tanggal'],
    ['awal setelah akhir', 'date_from=2026-08-07&date_to=2026-08-01', 'rentang tanggal'],
    ['di luar data_range', 'date_from=2020-01-01&date_to=2026-08-01', 'rentang tanggal'],
    ['provinsi tidak dikenal', 'province_code=99', 'provinsi'],
    ['satelit tidak dikenal', 'satellite=N19', 'satelit'],
    ['satelit berulang', 'satellite=N20,N20', 'satelit'],
    ['confidence kosong', 'confidence=', 'confidence'],
    ['confidence tidak dikenal', 'confidence=x', 'confidence'],
    ['exclude_non_veg bukan boolean', 'exclude_non_veg=1', 'tipe non-vegetasi'],
  ])('%s → default untuk nilai itu + pemberitahuan (AC-G6.3)', (_name, qs, label) => {
    const { filters, notices } = parse(qs);
    expect(filters).toEqual(defaultFilters(meta));
    expect(notices).toHaveLength(1);
    expect(notices[0]).toContain(label);
  });

  it('nilai valid lain tetap dipakai walau satu nilai rusak', () => {
    const { filters, notices } = parse('province_code=14&satellite=N19');
    expect(filters.province_code).toBe('14');
    expect(filters.satellite).toEqual(meta.defaults.satellite);
    expect(notices).toHaveLength(1);
  });

  it('hanya date_from valid dilengkapi date_to default', () => {
    const { filters } = parse('date_from=2026-09-01');
    expect(filters.date_from).toBe('2026-09-01');
    expect(filters.date_to).toBe(meta.data_range.max_date);
  });

  it('parameter tak dikenal diabaikan tanpa pemberitahuan', () => {
    const { filters, notices } = parse('utm_source=x&foo=bar');
    expect(filters).toEqual(defaultFilters(meta));
    expect(notices).toEqual([]);
  });
});

describe('serializeFilters', () => {
  it('selalu menulis tanggal; nilai default lain tidak ditulis', () => {
    const d = defaultFilters(meta);
    expect(serializeFilters(d, meta).toString()).toBe(
      `date_from=${d.date_from}&date_to=${d.date_to}`,
    );
  });

  it('bolak-balik parse(serialize(f)) = f', () => {
    const f = {
      date_from: '2026-08-01',
      date_to: '2026-08-07',
      province_code: '14',
      satellite: ['N20', 'N21'] as const,
      confidence: ['n', 'h'] as const,
      exclude_non_veg: true,
    };
    const filters = { ...f, satellite: [...f.satellite], confidence: [...f.confidence] };
    const { filters: back, notices } = parseFilters(serializeFilters(filters, meta), meta);
    expect(notices).toEqual([]);
    expect(back).toEqual(filters);
  });
});

describe('filter tipe non-vegetasi (spec §4 butir 6)', () => {
  const base = defaultFilters(meta);
  const sp = meta.satellites[0].sp_end_date;

  it('berlaku bila date_to ≤ sp_end_date untuk semua satelit terpilih', () => {
    expect(nonVegAvailable({ ...base, date_to: sp }, meta)).toBe(true);
  });

  it('tidak berlaku bila date_to melewati sp_end_date', () => {
    expect(nonVegAvailable({ ...base, date_to: addDays(sp, 1) }, meta)).toBe(false);
  });

  it('tidak dikirim ke API saat tidak berlaku', () => {
    const f = { ...base, date_to: addDays(sp, 1), exclude_non_veg: true };
    expect(toApiFilters(f, meta).exclude_non_veg).toBe(false);
    const ok = { ...base, date_from: sp, date_to: sp, exclude_non_veg: true };
    expect(toApiFilters(ok, meta).exclude_non_veg).toBe(true);
  });
});

describe('fromApplied', () => {
  it('menyalin filter dari respons API (spec §4 butir 11)', () => {
    const applied = {
      date_from: '2026-08-01',
      date_to: '2026-08-07',
      province_code: null,
      satellite: ['N20' as const],
      confidence: ['l' as const],
      exclude_non_veg: false,
    };
    const f = fromApplied(applied);
    expect(f).toEqual(applied);
    expect(f.satellite).not.toBe(applied.satellite);
  });
});
