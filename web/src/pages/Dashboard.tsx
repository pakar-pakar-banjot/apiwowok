import BaseMap from '../components/BaseMap';
import SummaryOverview from '../features/summary/SummaryOverview';

/** `/`: Dashboard. KPI dan linimasa (D-P6-002); peringkat, peta data, dan status menyusul (D-P6-003…005). */
export default function Dashboard() {
  return (
    <section className="page page--scroll" aria-labelledby="page-dashboard">
      <h2 id="page-dashboard" className="visually-hidden">
        Dashboard
      </h2>
      <SummaryOverview />
      <BaseMap />
    </section>
  );
}
