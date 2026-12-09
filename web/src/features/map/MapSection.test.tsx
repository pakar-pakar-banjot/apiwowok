import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { http, HttpResponse } from 'msw';
import { MemoryRouter } from 'react-router-dom';
import { afterAll, afterEach, beforeAll, describe, expect, it } from 'vitest';
import App from '../../App';
import type { DetectionCollection, DetectionFeature } from '../../api/types';
import { examplesFor, getOperation } from '../../mocks/contract';
import { server } from '../../mocks/server';
import { metaExample } from '../../test/fixtures';

beforeAll(() => server.listen({ onUnhandledFrame: 'error' }));
afterEach(() => server.resetHandlers());
afterAll(() => server.close());

const detections = examplesFor(getOperation('getDetections'), 200)[0].body as DetectionCollection;
const meta = metaExample();

function renderDashboard(entry: string) {
  return render(
    <MemoryRouter initialEntries={[entry]}>
      <App />
    </MemoryRouter>,
  );
}

async function mapPanel(): Promise<HTMLElement> {
  const region = await screen.findByRole('region', { name: 'Peta deteksi hotspot' });
  await waitFor(() => expect(region).not.toHaveAttribute('aria-busy', 'true'));
  return region;
}

const markers = (region: HTMLElement) => region.querySelectorAll('.leaflet-interactive');

function recordDetections(body: unknown = detections) {
  const urls: URL[] = [];
  server.use(
    http.get('*/api/v1/detections', ({ request }) => {
      urls.push(new URL(request.url));
      return HttpResponse.json(body as object);
    }),
  );
  return urls;
}

describe('MapSection (DB-6)', () => {
  it('tampilan nasional tidak memuat titik dan mengajak memilih provinsi (O-UI-3)', async () => {
    const urls = recordDetections();
    renderDashboard('/');
    const region = await mapPanel();
    expect(
      within(region).getByText('Pilih provinsi untuk melihat titik deteksi hotspot.'),
    ).toBeInTheDocument();
    expect(within(region).getByLabelText('Peta dasar Indonesia')).toBeInTheDocument();
    expect(urls).toHaveLength(0);
  });

  it('provinsi dipilih: meminta titik dengan province_code dan 7 hari terakhir di rentang filter', async () => {
    const urls = recordDetections();
    renderDashboard('/?date_from=2026-08-01&date_to=2026-08-31&province_code=93&satellite=N20');
    await mapPanel();
    const params = urls[0].searchParams;
    expect(params.get('province_code')).toBe('93');
    expect(params.get('date_from')).toBe('2026-08-25');
    expect(params.get('date_to')).toBe('2026-08-31');
    expect(params.get('satellite')).toBe('N20');
    expect(params.has('limit')).toBe(false);
  });

  it('rentang filter ≤ batas peta dipakai apa adanya', async () => {
    const urls = recordDetections();
    renderDashboard('/?date_from=2026-08-01&date_to=2026-08-03&province_code=93');
    await mapPanel();
    expect(urls[0].searchParams.get('date_from')).toBe('2026-08-01');
    expect(urls[0].searchParams.get('date_to')).toBe('2026-08-03');
  });

  it('menggambar satu titik per fitur dan atribusi basemap tetap tampil (FR-G5)', async () => {
    recordDetections();
    renderDashboard('/?province_code=93');
    const region = await mapPanel();
    await waitFor(() => expect(markers(region)).toHaveLength(detections.features.length));
    expect(within(region).getByRole('link', { name: 'OpenStreetMap' })).toBeInTheDocument();
  });

  it('terpotong: notice dengan jumlah tampil dan jumlah total (AC-03.2)', async () => {
    recordDetections();
    renderDashboard('/?province_code=93');
    const region = await mapPanel();
    expect(within(region).getByRole('status')).toHaveTextContent(
      `Menampilkan ${detections.returned_count} dari ${detections.total_count} deteksi hotspot`,
    );
  });

  it('tidak terpotong: tanpa notice pemotongan (AC-03.1)', async () => {
    recordDetections({ ...detections, truncated: false, total_count: detections.returned_count });
    renderDashboard('/?province_code=93');
    const region = await mapPanel();
    expect(within(region).queryByText(/Menampilkan/)).not.toBeInTheDocument();
  });

  it('"Tampilkan hingga N titik" memakai batas maksimum dari getMeta', async () => {
    const urls = recordDetections();
    renderDashboard('/?province_code=93');
    const region = await mapPanel();
    fireEvent.click(within(region).getByRole('button', { name: /Tampilkan hingga/ }));
    await waitFor(() => expect(urls).toHaveLength(2));
    expect(urls[1].searchParams.get('limit')).toBe(String(meta.limits.detections_max));
  });

  it('tanpa titik: state kosong (AC-03.4)', async () => {
    recordDetections({
      ...detections,
      features: [],
      truncated: false,
      returned_count: 0,
      total_count: 0,
    });
    renderDashboard('/?province_code=93');
    const region = await mapPanel();
    expect(
      within(region).getByText('Tidak ada deteksi hotspot untuk provinsi dan rentang ini.'),
    ).toBeInTheDocument();
    expect(markers(region)).toHaveLength(0);
  });

  it('galat: pesan, Coba lagi, dan peta dasar tetap tampil', async () => {
    server.use(http.get('*/api/v1/detections', () => HttpResponse.error(), { once: true }));
    renderDashboard('/?province_code=93');
    const region = await mapPanel();
    expect(await within(region).findByRole('alert')).toHaveTextContent(
      'Tidak dapat menghubungi server.',
    );
    expect(within(region).getByLabelText('Peta dasar Indonesia')).toBeInTheDocument();
    fireEvent.click(within(region).getByRole('button', { name: 'Coba lagi' }));
    await waitFor(() => expect(markers(region).length).toBeGreaterThan(0));
  });

  it('sub-rentang peta: lebih dari batas hari ditolak dengan pesan, tidak dikirim (AC-03.3)', async () => {
    const urls = recordDetections();
    renderDashboard('/?date_from=2026-08-01&date_to=2026-08-31&province_code=93');
    const region = await mapPanel();
    const from = within(region).getByLabelText(/Rentang peta: dari/);
    fireEvent.change(from, { target: { value: '2026-08-10' } });
    expect(within(region).getByRole('alert')).toHaveTextContent(
      `Rentang peta maksimum ${meta.limits.detections_max_days} hari.`,
    );
    expect(urls).toHaveLength(1);
  });

  it('sub-rentang peta valid dikirim ke API', async () => {
    const urls = recordDetections();
    renderDashboard('/?date_from=2026-08-01&date_to=2026-08-31&province_code=93');
    const region = await mapPanel();
    fireEvent.change(within(region).getByLabelText(/Rentang peta: dari/), {
      target: { value: '2026-08-27' },
    });
    await waitFor(() => expect(urls).toHaveLength(2));
    expect(urls[1].searchParams.get('date_from')).toBe('2026-08-27');
    expect(urls[1].searchParams.get('date_to')).toBe('2026-08-31');
  });

  it('exclude_non_veg dikirim hanya bila berlaku untuk sub-rentang peta', async () => {
    const sp = meta.satellites[0].sp_end_date;
    const urls = recordDetections();
    renderDashboard(`/?date_from=${sp}&date_to=${sp}&province_code=93&exclude_non_veg=true`);
    await mapPanel();
    expect(urls[0].searchParams.get('exclude_non_veg')).toBe('true');
  });

  it('klik titik membuka detail dengan waktu UTC dan lokal (DB-7)', async () => {
    recordDetections();
    renderDashboard('/?province_code=93');
    const region = await mapPanel();
    await waitFor(() => expect(markers(region)).toHaveLength(detections.features.length));
    fireEvent.click(markers(region)[0]);
    const popup = await screen.findByLabelText('Detail deteksi hotspot');
    expect(popup).toHaveTextContent('UTC');
    expect(popup).toHaveTextContent('WIT');
    expect(popup).toHaveTextContent('tidak tersedia');
    expect(popup).toHaveTextContent(detections.boundary_version);
  });

  it('tetap responsif pada jumlah titik maksimum (NFR-06)', { timeout: 60_000 }, async () => {
    const template = detections.features[0];
    const many: DetectionFeature[] = Array.from({ length: meta.limits.detections_max }, (_, i) => ({
      ...template,
      id: i.toString(16).padStart(64, '0'),
      geometry: {
        type: 'Point',
        coordinates: [137 + (i % 100) / 100, -8 + Math.floor(i / 100) / 100],
      },
    }));
    recordDetections({
      ...detections,
      features: many,
      truncated: false,
      returned_count: many.length,
      total_count: many.length,
    });
    const started = performance.now();
    renderDashboard('/?province_code=93');
    const region = await mapPanel();
    await waitFor(() => expect(markers(region)).toHaveLength(many.length), { timeout: 30_000 });
    expect(performance.now() - started).toBeLessThan(30_000);
  });

  it('tidak memakai kata "kebakaran" pada panel peta (FR-G1)', async () => {
    recordDetections();
    renderDashboard('/?province_code=93');
    const region = await mapPanel();
    expect(region.textContent?.toLowerCase()).not.toContain('kebakaran');
  });
});
