import BaseMap from '../components/BaseMap';
import RankingPanel from '../features/ranking/RankingPanel';
import SummaryOverview from '../features/summary/SummaryOverview';

/** `/`: Dashboard. KPI dan linimasa (D-P6-002), peringkat dan drill-down (D-P6-003); peta data dan status menyusul (D-P6-004, 005). */
export default function Dashboard() {
  return (
    <section className="page page--scroll" aria-labelledby="page-dashboard">
      <h2 id="page-dashboard" className="visually-hidden">
        Dashboard
      </h2>
      <SummaryOverview />
      <div className="overview">
        <RankingPanel />
      </div>
      <BaseMap />
    </section>
  );
}
