/**
 * Tipe respons API. Hanya field yang ada di `docs/03-specs/api/openapi.yaml` (AGENTS.md §7:
 * dilarang menambah atau menebak field; butuh data baru → CR ke Role C).
 */

export type ProvinceCode = string;
export type SatelliteCode = 'N20' | 'N21';
export type ConfidenceRaw = 'l' | 'n' | 'h';
export type LocalTz = 'WIB' | 'WITA' | 'WIT';
export type ProcessingLevel = 'SP' | 'NRT';
export type PeriodProcessingLevel = 'SP' | 'NRT' | 'MIXED';
export type UtcTimestamp = string;
export type DateString = string;

export type NoticeCode =
  | 'COMBINED_SATELLITES'
  | 'SATELLITE_NOT_AVAILABLE'
  | 'PROVISIONAL_NRT'
  | 'INCOMPLETE_DAYS'
  | 'PARTIAL_DAYS';

export interface Notice {
  code: NoticeCode;
  message: string;
}

export interface AppliedFilters {
  date_from: DateString;
  date_to: DateString;
  province_code: ProvinceCode | null;
  satellite: SatelliteCode[];
  confidence: ConfidenceRaw[];
  exclude_non_veg: boolean;
}

export interface ByConfidence {
  l: number;
  n: number;
  h: number;
}

export interface Province {
  code: ProvinceCode;
  name: string;
  local_tz: LocalTz;
}

export interface FrpBin {
  bin: string;
  lower_mw: number;
  upper_mw: number | null;
}

export interface FrpBinCount extends FrpBin {
  count: number;
}

export interface MetaSatellite {
  satellite: SatelliteCode;
  name: string;
  available_from: DateString;
  sp_end_date: DateString;
  latest_acq_datetime_utc: UtcTimestamp | null;
}

export interface Meta {
  provinces: Province[];
  data_range: { min_date: DateString; max_date: DateString };
  satellites: MetaSatellite[];
  boundary_version: string;
  defaults: { satellite: SatelliteCode[]; confidence: ConfidenceRaw[]; period_days: number };
  limits: {
    detections_default: number;
    detections_max: number;
    detections_max_days: number;
    timeline_daily_max_days: number;
    timeline_monthly_max_months: number;
    ranking_max: number;
    pipeline_runs_max: number;
  };
  frp_bins: FrpBin[];
  incomplete_dates: DateString[];
  data_updated_at: UtcTimestamp;
}

export interface Summary {
  filters: AppliedFilters;
  total_detections: number;
  active_provinces: number;
  by_confidence: ByConfidence;
  outside_count: number | null;
  incomplete_dates: DateString[];
  partial_dates: DateString[];
  notices: Notice[];
  data_updated_at: UtcTimestamp;
}

export type Granularity = 'daily' | 'monthly';

export interface TimelinePoint {
  period_start: DateString;
  count: number | null;
  status: 'COMPLETE' | 'INCOMPLETE' | 'PARTIAL';
  processing_level: PeriodProcessingLevel;
}

export interface Timeline {
  filters: AppliedFilters;
  granularity: Granularity;
  scope: 'NATIONAL' | ProvinceCode;
  points: TimelinePoint[];
  limit: number;
  truncated: false;
  notices: Notice[];
  data_updated_at: UtcTimestamp;
}

export interface RankingItem {
  rank: number;
  province_code: ProvinceCode;
  province_name: string;
  count: number;
}

export interface Ranking {
  filters: AppliedFilters;
  items: RankingItem[];
  limit: number;
  truncated: boolean;
  provinces_with_detections: number;
  notices: Notice[];
  data_updated_at: UtcTimestamp;
}

export interface ProvinceDetail {
  province: Province;
  filters: AppliedFilters;
  total_detections: number;
  by_confidence: ByConfidence;
  rank: number | null;
  incomplete_dates: DateString[];
  partial_dates: DateString[];
  notices: Notice[];
  data_updated_at: UtcTimestamp;
}

export interface DetectionProperties {
  acq_datetime_utc: UtcTimestamp;
  local_date: DateString;
  satellite: SatelliteCode;
  processing_level: ProcessingLevel;
  version_raw: '2' | '2.0NRT';
  confidence_raw: ConfidenceRaw;
  frp: number;
  daynight: 'D' | 'N';
  type: 0 | 1 | 2 | 3 | null;
  dq_flags: ('TI4_SATURATED' | 'FRP_ZERO' | 'NON_VEGETATION_TYPE' | 'MULTI_POLYGON')[];
}

export interface DetectionFeature {
  type: 'Feature';
  id: string;
  geometry: { type: 'Point'; coordinates: [longitude: number, latitude: number] };
  properties: DetectionProperties;
}

export interface DetectionCollection {
  type: 'FeatureCollection';
  province: Province;
  boundary_version: string;
  features: DetectionFeature[];
  filters: AppliedFilters;
  limit: number;
  truncated: boolean;
  returned_count: number;
  total_count: number;
  ordering: string[];
  notices: Notice[];
  data_updated_at: UtcTimestamp;
}

export interface FrpDistribution {
  filters: AppliedFilters;
  unit: 'MW';
  bins: FrpBinCount[];
  total_detections: number;
  notices: Notice[];
  data_updated_at: UtcTimestamp;
}

export type SourceId =
  'VIIRS_NOAA20_SP' | 'VIIRS_NOAA21_SP' | 'VIIRS_NOAA20_NRT' | 'VIIRS_NOAA21_NRT';
export type RunStatus = 'SUCCESS' | 'NO_CHANGE' | 'SKIPPED' | 'FAILED';

export interface SourceStatus {
  source_id: SourceId;
  satellite: SatelliteCode;
  processing_level: ProcessingLevel;
  state: 'ok' | 'degraded';
  freshness: 'ok' | 'warning' | 'stale' | 'unknown';
  last_poll_at_utc: UtcTimestamp | null;
  last_success_at_utc: UtcTimestamp | null;
  consecutive_failures: number;
  latest_acq_datetime_utc: UtcTimestamp | null;
  data_age_hours: number | null;
}

export interface Run {
  run_id: string;
  mode: 'backfill' | 'incremental';
  source_id: SourceId;
  status: RunStatus;
  started_at_utc: UtcTimestamp;
  finished_at_utc: UtcTimestamp | null;
  window_start: DateString;
  window_days: number;
  rows_read: number;
  events_loaded: number;
  outside_count: number;
  rejected_count: number;
  duplicate_rows: number;
  rejected_by_reason: Record<string, number>;
  error_code: string | null;
  error_detail: string | null;
  warnings: string[];
}

export interface PipelineStatus {
  server_time_utc: UtcTimestamp;
  thresholds: { warning_hours: number; stale_hours: number };
  sources: SourceStatus[];
  runs: Run[];
  limit: number;
  truncated: boolean;
}

export type ErrorCode =
  | 'VALIDATION_ERROR'
  | 'DATE_RANGE_TOO_LONG'
  | 'FILTER_NOT_APPLICABLE'
  | 'NOT_FOUND'
  | 'METHOD_NOT_ALLOWED'
  | 'RATE_LIMITED'
  | 'INTERNAL_ERROR'
  | 'SERVICE_UNAVAILABLE';

export interface ErrorBody {
  error: { code: ErrorCode; message: string; details: Record<string, unknown>; request_id: string };
}
