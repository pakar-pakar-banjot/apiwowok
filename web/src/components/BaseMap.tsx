import type { ReactNode } from 'react';
import { MapContainer, TileLayer } from 'react-leaflet';
import { BASEMAP_ATTRIBUTION, BASEMAP_URL, INDONESIA_CENTER, INDONESIA_ZOOM } from '../constants';

/** Canvas dipakai hanya bila konteks 2D benar-benar tersedia; bila tidak, Leaflet memakai SVG. */
function canvasSupported(): boolean {
  try {
    return document.createElement('canvas').getContext('2d') !== null;
  } catch {
    return false;
  }
}

const PREFER_CANVAS = canvasSupported();

/**
 * Peta dasar dengan atribusi penyedia basemap (FR-G5). `children` = lapisan di atasnya (mis. titik deteksi).
 * Penggambaran memakai canvas bila tersedia, supaya ribuan titik tetap ringan.
 */
export default function BaseMap({ children }: { children?: ReactNode }) {
  return (
    <section className="base-map" aria-label="Peta dasar Indonesia">
      <MapContainer
        center={INDONESIA_CENTER}
        zoom={INDONESIA_ZOOM}
        className="base-map__canvas"
        preferCanvas={PREFER_CANVAS}
      >
        <TileLayer url={BASEMAP_URL} attribution={BASEMAP_ATTRIBUTION} />
        {children}
      </MapContainer>
    </section>
  );
}
