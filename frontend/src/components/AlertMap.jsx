import { useEffect, useMemo, useState, useRef } from 'react';
import { MapContainer, TileLayer, Marker, Popup, Circle } from 'react-leaflet';
import { useMap } from 'react-leaflet';
import L from 'leaflet';
import { supabase } from '../lib/supabase';
import markerIcon from 'leaflet/dist/images/marker-icon.png';
import markerShadow from 'leaflet/dist/images/marker-shadow.png';

// Fix default Leaflet marker icons broken by Vite
delete L.Icon.Default.prototype._getIconUrl;
L.Icon.Default.mergeOptions({
  iconUrl: markerIcon,
  shadowUrl: markerShadow,
  iconAnchor: [12, 41],
  popupAnchor: [1, -34],
});

const severityColors = { critical: '#f85149', warning: '#d29922', advisory: '#3fb950' };

function createIcon(severity) {
  const color = severityColors[severity] || severityColors.advisory;
  return L.divIcon({
    className: '',
    html: `<div style="position:relative;width:28px;height:28px;display:flex;align-items:center;justify-content:center;">
      <div style="position:absolute;width:28px;height:28px;background:${color}22;border-radius:50%;animation:markerPulse 2s ease-out infinite;"></div>
      <div style="width:14px;height:14px;background:${color};border-radius:50%;border:2.5px solid rgba(255,255,255,0.8);box-shadow:0 0 10px ${color}88;position:relative;z-index:1;"></div>
    </div>`,
    iconSize: [28, 28],
    iconAnchor: [14, 14],
    popupAnchor: [0, -16],
  });
}

function createClusterIcon(count, severity) {
  const color = severityColors[severity] || severityColors.warning;
  return L.divIcon({
    className: '',
    html: `<div style="width:38px;height:38px;border-radius:50%;background:${color};border:3px solid rgba(255,255,255,.85);box-shadow:0 0 0 8px ${color}22,0 8px 18px rgba(0,0,0,.35);display:flex;align-items:center;justify-content:center;color:white;font-weight:800;font-size:13px;">${count}</div>`,
    iconSize: [38, 38],
    iconAnchor: [19, 19],
    popupAnchor: [0, -18],
  });
}

function clusterAlerts(alerts) {
  const buckets = new Map();
  alerts
    .filter(alert => Number.isFinite(Number(alert.latitude)) && Number.isFinite(Number(alert.longitude)))
    .forEach(alert => {
      const key = `${Math.round(Number(alert.latitude) * 10) / 10}:${Math.round(Number(alert.longitude) * 10) / 10}`;
      const bucket = buckets.get(key) || [];
      bucket.push(alert);
      buckets.set(key, bucket);
    });

  return Array.from(buckets.values()).map(group => {
    const severity = group.some(a => a.severity === 'critical') ? 'critical' : group.some(a => a.severity === 'warning') ? 'warning' : 'advisory';
    return {
      id: group.map(a => a.id).join('-'),
      alerts: group,
      severity,
      latitude: group.reduce((sum, a) => sum + Number(a.latitude), 0) / group.length,
      longitude: group.reduce((sum, a) => sum + Number(a.longitude), 0) / group.length,
    };
  });
}

// Fly map to latest new alert
function MapUpdater({ alerts }) {
  const map = useMap();
  const prevLength = useRef(0);
  useEffect(() => {
    if (alerts.length > prevLength.current && alerts.length > 0) {
      const latest = alerts[0];
      if (latest.latitude && latest.longitude) {
        map.flyTo([latest.latitude, latest.longitude], 8, { duration: 1.5 });
      }
    }
    prevLength.current = alerts.length;
  }, [alerts, map]);
  return null;
}

// Theme toggle button using a Leaflet-aware portal
function MapThemeControl({ mapTheme, onToggle }) {
  const map = useMap();
  useEffect(() => {
    const container = L.DomUtil.create('div', 'leaflet-bar leaflet-control');
    container.style.cssText = `
      background:${mapTheme === 'dark' ? '#161b22' : '#fff'};
      border:1px solid #30363d;border-radius:8px;padding:5px 10px;
      cursor:pointer;font-size:12px;font-weight:600;
      color:${mapTheme === 'dark' ? '#e6edf3' : '#0d1117'};
      display:flex;align-items:center;gap:5px;user-select:none;
    `;
    container.innerHTML = mapTheme === 'dark' ? '☀️ Light' : '🌙 Dark';
    L.DomEvent.on(container, 'click', (e) => {
      L.DomEvent.stopPropagation(e);
      onToggle();
    });

    const control = L.control({ position: 'topright' });
    control.onAdd = () => container;
    control.addTo(map);
    return () => control.remove();
  }, [map, mapTheme, onToggle]);
  return null;
}

const darkTile = 'https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png';
const lightTile = 'https://{s}.basemaps.cartocdn.com/light_all/{z}/{x}/{y}{r}.png';
const attribution = '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> &copy; CARTO';
const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';

const severityLabel = {
  critical: { label: '🔴 Critical', bg: '#f851491a', border: '#f85149' },
  warning: { label: '🟠 Warning', bg: '#d299221a', border: '#d29922' },
  advisory: { label: '🟢 Advisory', bg: '#3fb9501a', border: '#3fb950' },
};

export default function AlertMap() {
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [mapTheme, setMapTheme] = useState(
    () => localStorage.getItem('map-theme') || 'dark'
  );
  const clusters = useMemo(() => clusterAlerts(alerts), [alerts]);

  const toggleTheme = () => {
    const next = mapTheme === 'dark' ? 'light' : 'dark';
    setMapTheme(next);
    localStorage.setItem('map-theme', next);
  };

  useEffect(() => {
    fetchAlerts();
    const channel = supabase
      .channel('map-alerts-live')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'alerts' }, (payload) => {
        if (payload.eventType === 'INSERT') setAlerts(prev => [payload.new, ...prev]);
        if (payload.eventType === 'UPDATE') setAlerts(prev => prev.map(a => a.id === payload.new.id ? payload.new : a));
        if (payload.eventType === 'DELETE') setAlerts(prev => prev.filter(a => a.id !== payload.old.id));
      })
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, []);

  async function fetchAlerts() {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 8000);
    try {
      const res = await fetch(`${BACKEND_URL}/api/alerts`, { signal: controller.signal });
      if (!res.ok) throw new Error(`Alerts API failed with ${res.status}`);
      const data = await res.json();
      setAlerts(Array.isArray(data) ? data : []);
    } catch (err) {
      console.error('fetchAlerts error:', err);
      setAlerts([]);
    } finally {
      clearTimeout(timeout);
      setLoading(false);
    }
  }

  return (
    <div className="relative w-full h-full rounded-xl overflow-hidden">
      <style>{`
        @keyframes markerPulse {
          0% { transform: scale(0.5); opacity: 1; }
          100% { transform: scale(2); opacity: 0; }
        }
        .leaflet-popup-content-wrapper {
          background: #161b22 !important;
          border: 1px solid #30363d !important;
          border-radius: 10px !important;
          color: #c9d1d9 !important;
          box-shadow: 0 8px 30px rgba(0,0,0,0.5) !important;
        }
        .leaflet-popup-tip { background: #161b22 !important; }
        .leaflet-popup-close-button { color: #8b949e !important; }
      `}</style>

      {loading && (
        <div className="absolute inset-0 z-[1000] flex items-center justify-center bg-dark-900/80 rounded-xl">
          <div className="flex flex-col items-center gap-3">
            <div className="w-10 h-10 border-4 border-accent border-t-transparent rounded-full animate-spin" />
            <p className="text-sm text-dark-400">Loading map...</p>
          </div>
        </div>
      )}

      <MapContainer
        center={[20.5937, 78.9629]}
        zoom={5}
        className="w-full h-full"
        zoomControl={true}
        style={{ background: mapTheme === 'dark' ? '#0d1117' : '#f0f6fc' }}
      >
        <TileLayer
          key={mapTheme}
          attribution={attribution}
          url={mapTheme === 'dark' ? darkTile : lightTile}
        />
        <MapUpdater alerts={alerts} />
        <MapThemeControl mapTheme={mapTheme} onToggle={toggleTheme} />
        <Circle
          center={[19.0760, 72.8777]}
          radius={35000}
          pathOptions={{
            color: '#58a6ff',
            fillColor: '#58a6ff',
            fillOpacity: 0.08,
            weight: 2,
            dashArray: '6 6',
          }}
        >
          <Popup>Mumbai priority monitoring region</Popup>
        </Circle>

        {clusters.map((cluster) => {
          const isCluster = cluster.alerts.length > 1;
          const first = cluster.alerts[0];
          return (
            <Marker
              key={cluster.id}
              position={[cluster.latitude, cluster.longitude]}
              icon={isCluster ? createClusterIcon(cluster.alerts.length, cluster.severity) : createIcon(first.severity)}
            >
              <Popup minWidth={240}>
                <div style={{ fontFamily: 'Inter, sans-serif', padding: '4px' }}>
                  {isCluster && <h3 style={{ fontSize: '13px', fontWeight: '800', color: '#f0f6fc', marginBottom: '8px' }}>{cluster.alerts.length} alerts in this area</h3>}
                  {cluster.alerts.slice(0, 5).map(alert => (
                    <div key={alert.id} style={{ borderBottom: '1px solid #30363d', paddingBottom: '8px', marginBottom: '8px' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '8px', marginBottom: '6px' }}>
                        <span style={{
                          padding: '2px 8px', borderRadius: '20px', fontSize: '10px', fontWeight: '700',
                          textTransform: 'uppercase',
                          background: severityLabel[alert.severity]?.bg,
                          border: `1px solid ${severityLabel[alert.severity]?.border}`,
                          color: severityLabel[alert.severity]?.border
                        }}>
                          {severityLabel[alert.severity]?.label || alert.severity}
                        </span>
                        <span style={{ fontSize: '10px', color: '#8b949e', textTransform: 'uppercase' }}>{alert.type}</span>
                      </div>
                      <h4 style={{ fontSize: '13px', fontWeight: '700', color: '#f0f6fc', marginBottom: '4px' }}>{alert.title}</h4>
                      {alert.description && <p style={{ fontSize: '11px', color: '#8b949e', marginBottom: '6px' }}>{alert.description}</p>}
                      <p style={{ fontSize: '10px', color: '#484f58' }}>{new Date(alert.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}</p>
                    </div>
                  ))}
                </div>
              </Popup>
            </Marker>
          );
        })}
      </MapContainer>

      {/* Alert count badge */}
      <div className="absolute bottom-3 left-3 z-[1000] flex gap-2">
        {Object.entries(
          alerts.reduce((acc, a) => ({ ...acc, [a.severity]: (acc[a.severity] || 0) + 1 }), {})
        ).map(([sev, count]) => (
          <span key={sev} style={{
            padding: '3px 10px', borderRadius: '20px', fontSize: '11px', fontWeight: '700',
            background: severityLabel[sev]?.bg, border: `1px solid ${severityLabel[sev]?.border}`,
            color: severityLabel[sev]?.border, backdropFilter: 'blur(8px)'
          }}>
            {count} {sev}
          </span>
        ))}
      </div>
    </div>
  );
}
