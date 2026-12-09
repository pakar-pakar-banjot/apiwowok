import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { DetectionFeature } from '../../api/types';
import PointPopup from './PointPopup';

const feature: DetectionFeature = {
  type: 'Feature',
  id: 'a'.repeat(64),
  geometry: { type: 'Point', coordinates: [137.93, -7.95] },
  properties: {
    acq_datetime_utc: '2026-08-01T04:21:00Z',
    local_date: '2026-08-01',
    satellite: 'N20',
    processing_level: 'NRT',
    version_raw: '2.0NRT',
    confidence_raw: 'l',
    frp: 8.66,
    daynight: 'D',
    type: null,
    dq_flags: [],
  },
};

const renderPopup = (f: DetectionFeature = feature) =>
  render(
    <PointPopup feature={f} satelliteName="NOAA-20" zone="WIT" boundaryVersion="BIG-2026-06" />,
  );

const value = (term: string) => screen.getByText(term, { selector: 'dt' }).nextElementSibling;

describe('PointPopup (DB-7, FR-04)', () => {
  it('memuat waktu UTC dan lokal, satelit, confidence, FRP, siang/malam, SP/NRT, versi produk, versi batas', () => {
    renderPopup();
    expect(value('Waktu akuisisi (UTC)')).toHaveTextContent('2026-08-01 04:21 UTC');
    expect(value('Waktu akuisisi (lokal)')).toHaveTextContent('2026-08-01 13:21 WIT');
    expect(value('Satelit')).toHaveTextContent('NOAA-20');
    expect(value('Confidence')).toHaveTextContent('low');
    expect(value('FRP')).toHaveTextContent('8,66 MW');
    expect(value('Siang/malam')).toHaveTextContent('siang');
    expect(value('Pemrosesan')).toHaveTextContent('NRT');
    expect(value('Versi produk')).toHaveTextContent('2.0NRT');
    expect(value('Versi batas wilayah')).toHaveTextContent('BIG-2026-06');
  });

  it('nilai kosong ditulis "tidak tersedia", bukan "null" (AC-04.2)', () => {
    const { container } = renderPopup();
    expect(value('Tipe')).toHaveTextContent('tidak tersedia');
    expect(container.textContent).not.toContain('null');
  });

  it('tipe terisi diberi keterangan', () => {
    renderPopup({ ...feature, properties: { ...feature.properties, type: 0 } });
    expect(value('Tipe')).toHaveTextContent('0 (dugaan vegetasi)');
  });

  it('malam dan label confidence lain', () => {
    renderPopup({
      ...feature,
      properties: { ...feature.properties, daynight: 'N', confidence_raw: 'h' },
    });
    expect(value('Siang/malam')).toHaveTextContent('malam');
    expect(value('Confidence')).toHaveTextContent('high');
  });
});
