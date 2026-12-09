import L from 'leaflet';
import { useEffect, useState } from 'react';
import { CircleMarker, Popup, useMap } from 'react-leaflet';
import type { DetectionCollection, DetectionFeature } from '../../api/types';
import { useMeta } from '../../meta/meta-context';
import PointPopup from './PointPopup';

/** Arahkan peta ke sebaran titik; dilewati bila peta belum punya ukuran (mis. di test). */
function FitToPoints({ features }: { features: DetectionFeature[] }) {
  const map = useMap();
  useEffect(() => {
    if (features.length === 0 || map.getSize().x === 0) return;
    const bounds = L.latLngBounds(
      features.map(
        (f) => [f.geometry.coordinates[1], f.geometry.coordinates[0]] as [number, number],
      ),
    );
    map.fitBounds(bounds, { maxZoom: 9, padding: [24, 24] });
  }, [features, map]);
  return null;
}

/** DB-6/DB-7: titik deteksi satu provinsi; klik titik membuka detailnya. */
export default function DetectionLayer({ data }: { data: DetectionCollection }) {
  const meta = useMeta();
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const selected = data.features.find((f) => f.id === selectedId) ?? null;
  const satelliteName = (code: string) =>
    meta.satellites.find((s) => s.satellite === code)?.name ?? code;

  return (
    <>
      <FitToPoints features={data.features} />
      {data.features.map((feature) => (
        <CircleMarker
          key={feature.id}
          center={[feature.geometry.coordinates[1], feature.geometry.coordinates[0]]}
          radius={4}
          pathOptions={{ color: '#7c2d12', weight: 1, fillColor: '#ea580c', fillOpacity: 0.7 }}
          eventHandlers={{ click: () => setSelectedId(feature.id) }}
        />
      ))}
      {selected && (
        <Popup
          position={[selected.geometry.coordinates[1], selected.geometry.coordinates[0]]}
          eventHandlers={{ remove: () => setSelectedId(null) }}
        >
          <PointPopup
            feature={selected}
            satelliteName={satelliteName(selected.properties.satellite)}
            zone={data.province.local_tz}
            boundaryVersion={data.boundary_version}
          />
        </Popup>
      )}
    </>
  );
}
