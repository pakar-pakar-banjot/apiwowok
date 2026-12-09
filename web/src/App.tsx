import { Navigate, Route, Routes } from 'react-router-dom';
import Layout from './layout/Layout';
import Bandingkan from './pages/Bandingkan';
import Dashboard from './pages/Dashboard';
import Status from './pages/Status';

/**
 * Tiga rute (spec §3): `/` Dashboard, `/bandingkan` Perbandingan periode, `/status` Status pipeline.
 * Router dipasang di `main.tsx` (BrowserRouter) atau di test (MemoryRouter).
 */
export default function App() {
  return (
    <Routes>
      <Route element={<Layout />}>
        <Route index element={<Dashboard />} />
        <Route path="bandingkan" element={<Bandingkan />} />
        <Route path="status" element={<Status />} />
        <Route path="*" element={<Navigate to="/" replace />} />
      </Route>
    </Routes>
  );
}
