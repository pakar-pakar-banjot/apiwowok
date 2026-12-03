import 'leaflet/dist/leaflet.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import App from './App';
import './index.css';
import { enableMocking } from './mocks/enable';

const root = document.getElementById('root');
if (!root) {
  throw new Error('Elemen #root tidak ditemukan di index.html');
}

void enableMocking().then(() => {
  createRoot(root).render(
    <StrictMode>
      <App />
    </StrictMode>,
  );
});
