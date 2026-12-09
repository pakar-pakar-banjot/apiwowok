import type { DetectionFeature, LocalTz } from '../../api/types';
import { formatNumber } from '../summary/format';
import { CONFIDENCE_LABELS, TYPE_LABELS, formatLocal, formatUtc } from './format';

interface Props {
  feature: DetectionFeature;
  satelliteName: string;
  zone: LocalTz;
  boundaryVersion: string;
}

const UNAVAILABLE = 'tidak tersedia';

/** DB-7: detail satu titik deteksi hotspot (FR-04). Nilai kosong ditulis "tidak tersedia", bukan "null" (AC-04.2). */
export default function PointPopup({ feature, satelliteName, zone, boundaryVersion }: Props) {
  const p = feature.properties;
  const type = p.type === null ? UNAVAILABLE : `${p.type} (${TYPE_LABELS[p.type]})`;
  const rows: [string, string][] = [
    ['Waktu akuisisi (UTC)', formatUtc(p.acq_datetime_utc)],
    ['Waktu akuisisi (lokal)', formatLocal(p.acq_datetime_utc, zone)],
    ['Satelit', satelliteName],
    ['Confidence', CONFIDENCE_LABELS[p.confidence_raw]],
    ['FRP', `${formatNumber(p.frp)} MW`],
    ['Siang/malam', p.daynight === 'D' ? 'siang' : 'malam'],
    ['Pemrosesan', p.processing_level],
    ['Versi produk', p.version_raw],
    ['Tipe', type],
    ['Versi batas wilayah', boundaryVersion || UNAVAILABLE],
  ];
  return (
    <dl className="point-popup" aria-label="Detail deteksi hotspot">
      {rows.map(([term, value]) => (
        <div key={term}>
          <dt>{term}</dt>
          <dd>{value}</dd>
        </div>
      ))}
    </dl>
  );
}
