import BaseMap from '../components/BaseMap';

/** `/`: Dashboard. Panel (KPI, linimasa, peringkat, peta data) ditambahkan di D-P6-002…005. */
export default function Dashboard() {
  return (
    <section className="page" aria-labelledby="page-dashboard">
      <h2 id="page-dashboard" className="visually-hidden">
        Dashboard
      </h2>
      <BaseMap />
    </section>
  );
}
