import 'leaflet/dist/leaflet.css';
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import './index.css';
import { enableMocking } from './mocks/enable';

const root = document.getElementById('root');
if (!root) {
  throw new Error('Elemen #root tidak ditemukan di index.html');
}

// Bila mock gagal menyala, aplikasi tetap dirender (galat dicatat di konsol).
void enableMocking()
  .catch((error: unknown) => console.error('Mock API gagal menyala:', error))
  .finally(() => {
    createRoot(root).render(
      <StrictMode>
        <BrowserRouter>
          <App />
        </BrowserRouter>
      </StrictMode>,
    );
  });
