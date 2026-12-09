import type {
  ConfidenceRaw,
  DetectionCollection,
  ErrorBody,
  ErrorCode,
  FrpDistribution,
  Granularity,
  Meta,
  PipelineStatus,
  ProvinceCode,
  ProvinceDetail,
  Ranking,
  RunStatus,
  SatelliteCode,
  Summary,
  Timeline,
} from './types';

/**
 * Klien API bertipe (D-P6-001). Satu daftar parameter per operasi (`PARAMS`): parameter di luar
 * daftar itu tidak pernah dikirim, karena API menjawab 422 untuk nama parameter yang tidak dikenal
 * (01-api-notes §3; UI spec §4 butir 10). Misalnya `province_code` tidak dikirim ke ranking dan
 * detail provinsi, dan filter dasar tidak dikirim ke status pipeline.
 */

/** Filter global (UI spec §4). `province_code` kosong = nasional. */
export interface ApiFilters {
  date_from: string;
  date_to: string;
  province_code: ProvinceCode | null;
  satellite: SatelliteCode[];
  confidence: ConfidenceRaw[];
  exclude_non_veg: boolean;
}

const FILTER_PARAMS = [
  'date_from',
  'date_to',
  'province_code',
  'satellite',
  'confidence',
  'exclude_non_veg',
] as const;

type QueryValue = string | number | boolean | readonly string[] | null | undefined;
type Query = Record<string, QueryValue>;

/** Nama parameter query yang boleh dikirim per operasi (sesuai `openapi.yaml`). */
export const PARAMS = {
  getMeta: [],
  getSummary: FILTER_PARAMS,
  getTimeline: [...FILTER_PARAMS, 'granularity'],
  getProvinceRanking: [
    'date_from',
    'date_to',
    'satellite',
    'confidence',
    'exclude_non_veg',
    'limit',
  ],
  getProvince: ['date_from', 'date_to', 'satellite', 'confidence', 'exclude_non_veg'],
  getDetections: [...FILTER_PARAMS, 'limit'],
  getFrpDistribution: FILTER_PARAMS,
  getPipelineStatus: ['limit', 'mode', 'status'],
} as const satisfies Record<string, readonly string[]>;

export type OperationId = keyof typeof PARAMS;

/** Galat dari API (skema `Error`) atau dari jaringan (`NETWORK_ERROR`, tanpa respons). */
export class ApiError extends Error {
  readonly status: number;
  readonly code: ErrorCode | 'NETWORK_ERROR' | 'UNEXPECTED_RESPONSE';
  readonly details: Record<string, unknown>;
  readonly requestId: string | null;

  constructor(
    status: number,
    code: ApiError['code'],
    message: string,
    details: Record<string, unknown> = {},
    requestId: string | null = null,
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }
}

/** Alamat dasar API. Kosong = origin yang sama dengan halaman (mis. proksi Vite/Nginx). */
function baseUrl(): string {
  return (import.meta.env.VITE_API_BASE_URL ?? '').replace(/\/+$/, '');
}

/**
 * Susun query string: hanya nama di `allowed`, nilai kosong dibuang, daftar dipisah koma,
 * `exclude_non_veg` hanya dikirim bila `true` (default API false).
 */
export function buildQuery(allowed: readonly string[], query: Query): string {
  const search = new URLSearchParams();
  for (const name of allowed) {
    const value = query[name];
    if (value === null || value === undefined || value === '') continue;
    if (name === 'exclude_non_veg' && value !== true) continue;
    if (Array.isArray(value)) {
      if (value.length > 0) search.set(name, value.join(','));
    } else {
      search.set(name, String(value));
    }
  }
  return search.toString();
}

function urlFor(path: string, allowed: readonly string[], query: Query): string {
  const qs = buildQuery(allowed, query);
  return `${baseUrl()}${path}${qs ? `?${qs}` : ''}`;
}

function isErrorBody(body: unknown): body is ErrorBody {
  if (typeof body !== 'object' || body === null || !('error' in body)) return false;
  const error = (body as { error: unknown }).error;
  return typeof error === 'object' && error !== null && 'code' in error && 'message' in error;
}

async function request<T>(url: string, signal?: AbortSignal): Promise<T> {
  let response: Response;
  try {
    response = await fetch(url, { headers: { Accept: 'application/json' }, signal });
  } catch (cause) {
    if (signal?.aborted) throw cause; // dibatalkan pemanggil: bukan galat jaringan
    throw new ApiError(0, 'NETWORK_ERROR', 'Tidak dapat menghubungi server.');
  }

  let body: unknown = null;
  try {
    body = await response.json();
  } catch {
    // badan bukan JSON; ditangani di bawah
  }

  if (!response.ok) {
    if (isErrorBody(body)) {
      const { code, message, details, request_id: requestId } = body.error;
      throw new ApiError(response.status, code, message, details, requestId);
    }
    throw new ApiError(response.status, 'UNEXPECTED_RESPONSE', 'Respons server tidak dikenali.');
  }
  if (body === null) {
    throw new ApiError(response.status, 'UNEXPECTED_RESPONSE', 'Respons server tidak dikenali.');
  }
  return body as T;
}

interface Options {
  signal?: AbortSignal;
}

export function getMeta(options: Options = {}): Promise<Meta> {
  return request(urlFor('/api/v1/meta', PARAMS.getMeta, {}), options.signal);
}

export function getSummary(filters: ApiFilters, options: Options = {}): Promise<Summary> {
  return request(urlFor('/api/v1/summary', PARAMS.getSummary, { ...filters }), options.signal);
}

export function getTimeline(
  filters: ApiFilters,
  granularity?: Granularity,
  options: Options = {},
): Promise<Timeline> {
  return request(
    urlFor('/api/v1/timeline', PARAMS.getTimeline, { ...filters, granularity }),
    options.signal,
  );
}

export function getProvinceRanking(
  filters: ApiFilters,
  limit?: number,
  options: Options = {},
): Promise<Ranking> {
  return request(
    urlFor('/api/v1/provinces/ranking', PARAMS.getProvinceRanking, { ...filters, limit }),
    options.signal,
  );
}

/** Kode provinsi ada di path; `filters.province_code` diabaikan. */
export function getProvince(
  code: ProvinceCode,
  filters: ApiFilters,
  options: Options = {},
): Promise<ProvinceDetail> {
  return request(
    urlFor(`/api/v1/provinces/${encodeURIComponent(code)}`, PARAMS.getProvince, { ...filters }),
    options.signal,
  );
}

/** `province_code` wajib di API (peta per provinsi, HD-21). */
export function getDetections(
  filters: ApiFilters & { province_code: ProvinceCode },
  limit?: number,
  options: Options = {},
): Promise<DetectionCollection> {
  return request(
    urlFor('/api/v1/detections', PARAMS.getDetections, { ...filters, limit }),
    options.signal,
  );
}

export function getFrpDistribution(
  filters: ApiFilters,
  options: Options = {},
): Promise<FrpDistribution> {
  return request(
    urlFor('/api/v1/frp/distribution', PARAMS.getFrpDistribution, { ...filters }),
    options.signal,
  );
}

export function getPipelineStatus(
  query: { limit?: number; mode?: 'backfill' | 'incremental'; status?: RunStatus } = {},
  options: Options = {},
): Promise<PipelineStatus> {
  return request(
    urlFor('/api/v1/pipeline/status', PARAMS.getPipelineStatus, { ...query }),
    options.signal,
  );
}
