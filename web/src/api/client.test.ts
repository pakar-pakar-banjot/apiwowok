import { http, HttpResponse } from 'msw';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import { server } from '../mocks/server';
import { metaExample } from '../test/fixtures';
import {
  ApiError,
  PARAMS,
  buildQuery,
  getDetections,
  getFrpDistribution,
  getMeta,
  getPipelineStatus,
  getProvince,
  getProvinceRanking,
  getSummary,
  getTimeline,
  type ApiFilters,
} from './client';

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const filters: ApiFilters = {
  date_from: '2026-08-01',
  date_to: '2026-08-07',
  province_code: '14',
  satellite: ['N20', 'N21'],
  confidence: ['l', 'n', 'h'],
  exclude_non_veg: false,
};

/** Catat URL yang diminta klien, lalu jawab 422 supaya tidak perlu isi respons. */
function recordRequests(): URL[] {
  const urls: URL[] = [];
  server.use(
    http.get('*/api/v1/*', ({ request }) => {
      urls.push(new URL(request.url));
      return HttpResponse.json({ ok: true });
    }),
  );
  return urls;
}

describe('buildQuery', () => {
  it('hanya memuat nama parameter yang diizinkan', () => {
    const qs = buildQuery(['date_from'], { date_from: '2026-08-01', utm_source: 'x' });
    expect(qs).toBe('date_from=2026-08-01');
  });

  it('memisahkan daftar dengan koma dan membuang nilai kosong', () => {
    const qs = buildQuery(['satellite', 'province_code', 'limit'], {
      satellite: ['N20', 'N21'],
      province_code: null,
      limit: undefined,
    });
    expect(qs).toBe('satellite=N20%2CN21');
  });

  it('mengirim exclude_non_veg hanya bila true', () => {
    expect(buildQuery(['exclude_non_veg'], { exclude_non_veg: false })).toBe('');
    expect(buildQuery(['exclude_non_veg'], { exclude_non_veg: true })).toBe('exclude_non_veg=true');
  });
});

describe('klien memakai parameter menurut kontrak', () => {
  it('ranking dan detail provinsi tidak mengirim province_code', async () => {
    const urls = recordRequests();
    await getProvinceRanking(filters, 5);
    await getProvince('14', filters);
    expect(urls[0].pathname).toBe('/api/v1/provinces/ranking');
    expect(urls[0].searchParams.has('province_code')).toBe(false);
    expect(urls[0].searchParams.get('limit')).toBe('5');
    expect(urls[1].pathname).toBe('/api/v1/provinces/14');
    expect(urls[1].searchParams.has('province_code')).toBe(false);
  });

  it('status pipeline tidak mengirim filter global', async () => {
    const urls = recordRequests();
    await getPipelineStatus({ limit: 1 });
    expect(urls[0].search).toBe('?limit=1');
  });

  it('summary, timeline, peta, dan histogram mengirim filter lengkap', async () => {
    const urls = recordRequests();
    await getSummary(filters);
    await getTimeline(filters, 'daily');
    await getDetections({ ...filters, province_code: '14' }, 100);
    await getFrpDistribution(filters);
    for (const url of urls) {
      expect(url.searchParams.get('date_from')).toBe('2026-08-01');
      expect(url.searchParams.get('date_to')).toBe('2026-08-07');
      expect(url.searchParams.get('satellite')).toBe('N20,N21');
      expect(url.searchParams.get('confidence')).toBe('l,n,h');
      expect(url.searchParams.get('province_code')).toBe('14');
    }
    expect(urls[1].searchParams.get('granularity')).toBe('daily');
    expect(urls[2].searchParams.get('limit')).toBe('100');
  });

  it('daftar parameter per operasi tidak memuat nama di luar kontrak', () => {
    const known = new Set([
      'date_from',
      'date_to',
      'province_code',
      'satellite',
      'confidence',
      'exclude_non_veg',
      'granularity',
      'limit',
      'mode',
      'status',
    ]);
    for (const names of Object.values(PARAMS)) {
      for (const name of names) expect(known.has(name)).toBe(true);
    }
  });
});

describe('klien terhadap mock kontrak', () => {
  it('getMeta mengembalikan contoh kontrak', async () => {
    expect(await getMeta()).toEqual(metaExample());
  });

  it('galat API menjadi ApiError dengan kode, pesan, dan request_id', async () => {
    const error = await getProvince('99', filters).catch((e: unknown) => e);
    expect(error).toBeInstanceOf(ApiError);
    const apiError = error as ApiError;
    expect(apiError.status).toBe(404);
    expect(apiError.code).toBe('NOT_FOUND');
    expect(apiError.requestId).toBeTruthy();
  });

  it('galat 422 membawa kode dari API', async () => {
    const error = await getDetections(
      { ...filters, province_code: '14', date_from: '2026-08-01', date_to: '2026-08-31' },
      10,
    ).catch((e: unknown) => e);
    expect((error as ApiError).status).toBe(422);
    expect((error as ApiError).code).toBe('DATE_RANGE_TOO_LONG');
  });

  it('jaringan putus menjadi ApiError NETWORK_ERROR', async () => {
    server.use(http.get('*/api/v1/meta', () => HttpResponse.error()));
    const error = await getMeta().catch((e: unknown) => e);
    expect((error as ApiError).code).toBe('NETWORK_ERROR');
  });

  it('respons non-JSON atau galat tanpa skema menjadi UNEXPECTED_RESPONSE', async () => {
    server.use(http.get('*/api/v1/meta', () => new HttpResponse('<html>', { status: 502 })));
    const error = await getMeta().catch((e: unknown) => e);
    expect((error as ApiError).code).toBe('UNEXPECTED_RESPONSE');
    expect((error as ApiError).status).toBe(502);
  });
});
