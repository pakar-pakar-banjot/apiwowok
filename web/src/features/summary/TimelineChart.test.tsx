import { render, screen } from '@testing-library/react';
import { describe, expect, it } from 'vitest';
import type { TimelinePoint } from '../../api/types';
import TimelineChart from './TimelineChart';

const points: TimelinePoint[] = [
  { period_start: '2026-08-01', count: 4, status: 'COMPLETE', processing_level: 'SP' },
  { period_start: '2026-08-02', count: null, status: 'INCOMPLETE', processing_level: 'SP' },
  { period_start: '2026-08-03', count: 2, status: 'PARTIAL', processing_level: 'NRT' },
  { period_start: '2026-08-04', count: 0, status: 'COMPLETE', processing_level: 'SP' },
];

describe('TimelineChart (DB-4)', () => {
  it('menggambar satu kelompok per periode dengan nama aksesibel', () => {
    render(<TimelineChart points={points} granularity="daily" />);
    expect(
      screen.getByRole('img', { name: 'Linimasa deteksi hotspot, 4 periode' }),
    ).toBeInTheDocument();
    expect(screen.getAllByTestId('timeline-point')).toHaveLength(4);
  });

  it('data tidak lengkap digambar arsir, tidak pernah batang 0 (AC-G7.1)', () => {
    const { container } = render(<TimelineChart points={points} granularity="daily" />);
    const incomplete = screen.getAllByTestId('timeline-point')[1];
    expect(incomplete.querySelector('.timeline__incomplete')).not.toBeNull();
    expect(incomplete.querySelector('.timeline__bar')).toBeNull();
    expect(incomplete).toHaveAttribute('data-count', '');
    expect(incomplete.querySelector('title')?.textContent).toContain('data tidak lengkap');
    expect(container.querySelectorAll('.timeline__incomplete')).toHaveLength(1);
  });

  it('sebagian bergaris putus dan sementara diberi penanda (bukan hanya warna)', () => {
    render(<TimelineChart points={points} granularity="daily" />);
    const partial = screen.getAllByTestId('timeline-point')[2];
    expect(partial.querySelector('.timeline__bar--partial')).not.toBeNull();
    expect(partial.querySelector('.timeline__provisional')).not.toBeNull();
    expect(partial.querySelector('title')?.textContent).toMatch(/sebagian, sementara$/);
    const complete = screen.getAllByTestId('timeline-point')[0];
    expect(complete.querySelector('.timeline__provisional')).toBeNull();
    expect(complete.querySelector('.timeline__bar--partial')).toBeNull();
  });

  it('periode berjumlah 0 tidak menggambar batang tetapi tetap punya tooltip', () => {
    render(<TimelineChart points={points} granularity="daily" />);
    const zero = screen.getAllByTestId('timeline-point')[3];
    expect(zero.querySelector('.timeline__bar')).toBeNull();
    expect(zero.querySelector('title')?.textContent).toContain('0 deteksi hotspot');
  });

  it('tinggi batang sebanding dengan jumlah', () => {
    const { container } = render(<TimelineChart points={points} granularity="daily" />);
    const heights = [...container.querySelectorAll('.timeline__bar')].map((el) =>
      Number(el.getAttribute('height')),
    );
    expect(heights).toHaveLength(2);
    expect(heights[0]).toBeCloseTo(heights[1] * 2, 5); // 4 vs 2
  });
});
