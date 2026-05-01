import { useState } from 'react';
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { useAuth } from '../context/AuthContext';
import { AlertTriangle, Send, Loader2 } from 'lucide-react';
import toast from 'react-hot-toast';
import 'leaflet/dist/leaflet.css';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';

const pinIcon = L.divIcon({
  className: 'custom-pin',
  html: `<div style="width:20px;height:20px;background:#f85149;border-radius:50%;border:3px solid #fff;box-shadow:0 0 15px rgba(248,81,73,0.6);"></div>`,
  iconSize: [20, 20], iconAnchor: [10, 10],
});

function LocationPicker({ position, setPosition }) {
  useMapEvents({ click(e) { setPosition(e.latlng); } });
  return position ? <Marker position={position} icon={pinIcon} /> : null;
}

export default function AgencyPanel() {
  const { user } = useAuth();
  const [form, setForm] = useState({ title: '', description: '', type: 'flood', severity: 'warning' });
  const [position, setPosition] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e) => {
    e.preventDefault();
    if (!form.title) { toast.error('Title is required'); return; }
    if (!position) { toast.error('Click on the map to set location'); return; }
    setSubmitting(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/alerts`, {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, latitude: position.lat, longitude: position.lng, issued_by: user?.id })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed');
      toast.success(`Alert published! ${data.notifications_sent || 0} notifications sent.`);
      setForm({ title: '', description: '', type: 'flood', severity: 'warning' }); setPosition(null);
    } catch (err) { toast.error(err.message); }
    finally { setSubmitting(false); }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
      <div className="card">
        <div className="flex items-center gap-2 mb-5">
          <AlertTriangle className="w-5 h-5 text-warning" />
          <h2 className="text-lg font-bold text-dark-100">Publish Alert</h2>
        </div>
        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-dark-300 mb-1.5">Alert Title *</label>
            <input type="text" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))} className="input-field" placeholder="e.g., Flash Flood Warning" />
          </div>
          <div>
            <label className="block text-sm font-medium text-dark-300 mb-1.5">Description</label>
            <textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))} className="input-field min-h-[80px]" placeholder="Alert details and instructions..." />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-dark-300 mb-1.5">Type</label>
              <select value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))} className="select-field">
                <option value="flood">🌊 Flood</option><option value="earthquake">⚡ Earthquake</option>
                <option value="fire">🔥 Fire</option><option value="cyclone">🌀 Cyclone</option>
                <option value="landslide">⛰️ Landslide</option><option value="other">❓ Other</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-dark-300 mb-1.5">Severity</label>
              <select value={form.severity} onChange={e => setForm(f => ({ ...f, severity: e.target.value }))} className="select-field">
                <option value="critical">🔴 Critical</option><option value="warning">🟠 Warning</option>
                <option value="advisory">🟢 Advisory</option>
              </select>
            </div>
          </div>
          {position && (
            <div className="p-3 bg-dark-900 rounded-lg text-sm text-dark-300">
              📍 Location: {position.lat.toFixed(4)}, {position.lng.toFixed(4)}
            </div>
          )}
          <button type="submit" disabled={submitting} className="btn-danger w-full flex items-center justify-center gap-2">
            {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
            {submitting ? 'Publishing...' : 'Publish Alert'}
          </button>
        </form>
      </div>
      <div className="card p-0 overflow-hidden h-[500px]">
        <div className="px-4 py-3 border-b border-dark-700">
          <p className="text-sm text-dark-400">Click on the map to set alert location</p>
        </div>
        <div className="h-[calc(100%-44px)]">
          <MapContainer center={[20.5937, 78.9629]} zoom={5} className="w-full h-full" style={{ background: '#0d1117' }}>
            <TileLayer url="https://{s}.basemaps.cartocdn.com/dark_all/{z}/{x}/{y}{r}.png" attribution='&copy; OpenStreetMap' />
            <LocationPicker position={position} setPosition={setPosition} />
          </MapContainer>
        </div>
      </div>
    </div>
  );
}
