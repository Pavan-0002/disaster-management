import { useState } from 'react';
import { MapContainer, TileLayer, Marker, useMapEvents } from 'react-leaflet';
import L from 'leaflet';
import { Send, Loader2, Megaphone, Radio } from 'lucide-react';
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

export default function BroadcastTool() {
  const [form, setForm] = useState({ title: '', description: '', type: 'other', severity: 'critical' });
  const [position, setPosition] = useState(null);
  const [submitting, setSubmitting] = useState(false);

  const handleBroadcast = async (e) => {
    e.preventDefault();
    if (!form.title) { toast.error('Title is required'); return; }
    setSubmitting(true);
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/broadcast`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...form,
          latitude: position?.lat || 20.5937,
          longitude: position?.lng || 78.9629,
        })
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Broadcast failed');
      toast.success(`🚨 Broadcast sent! ${data.notifications_sent || 0} notifications delivered.`);
      setForm({ title: '', description: '', type: 'other', severity: 'critical' });
      setPosition(null);
    } catch (err) { toast.error(err.message); }
    finally { setSubmitting(false); }
  };

  return (
    <div className="grid grid-cols-1 lg:grid-cols-2 gap-6 animate-fade-in">
      {/* Form */}
      <div className="card">
        <div className="flex items-center gap-2 mb-5">
          <div className="p-2 bg-critical-bg rounded-lg">
            <Megaphone className="w-5 h-5 text-critical" />
          </div>
          <div>
            <h2 className="text-lg font-bold text-dark-100">Emergency Broadcast</h2>
            <p className="text-xs text-dark-400">Send alert to all subscribers</p>
          </div>
        </div>

        <form onSubmit={handleBroadcast} className="space-y-4">
          <div>
            <label className="block text-sm font-medium text-dark-300 mb-1.5">Alert Title *</label>
            <input type="text" value={form.title} onChange={e => setForm(f => ({ ...f, title: e.target.value }))}
              className="input-field" placeholder="e.g., Severe Cyclone Warning — Evacuate Now" />
          </div>
          <div>
            <label className="block text-sm font-medium text-dark-300 mb-1.5">Message</label>
            <textarea value={form.description} onChange={e => setForm(f => ({ ...f, description: e.target.value }))}
              className="input-field min-h-[100px]" placeholder="Detailed instructions for the public..." />
          </div>
          <div className="grid grid-cols-2 gap-3">
            <div>
              <label className="block text-sm font-medium text-dark-300 mb-1.5">Type</label>
              <select value={form.type} onChange={e => setForm(f => ({ ...f, type: e.target.value }))} className="select-field">
                <option value="flood">🌊 Flood</option>
                <option value="earthquake">⚡ Earthquake</option>
                <option value="fire">🔥 Fire</option>
                <option value="cyclone">🌀 Cyclone</option>
                <option value="landslide">⛰️ Landslide</option>
                <option value="other">📢 General</option>
              </select>
            </div>
            <div>
              <label className="block text-sm font-medium text-dark-300 mb-1.5">Severity</label>
              <select value={form.severity} onChange={e => setForm(f => ({ ...f, severity: e.target.value }))} className="select-field">
                <option value="critical">🔴 Critical</option>
                <option value="warning">🟠 Warning</option>
                <option value="advisory">🟢 Advisory</option>
              </select>
            </div>
          </div>

          {position && (
            <div className="p-3 bg-dark-900 rounded-lg text-sm text-dark-300 flex items-center gap-2">
              <Radio className="w-4 h-4 text-critical animate-pulse" />
              📍 Broadcast origin: {position.lat.toFixed(4)}, {position.lng.toFixed(4)}
            </div>
          )}

          <button type="submit" disabled={submitting}
            className="btn-danger w-full flex items-center justify-center gap-2 text-base py-3">
            {submitting ? <Loader2 className="w-5 h-5 animate-spin" /> : <Send className="w-5 h-5" />}
            {submitting ? 'Broadcasting...' : '🚨 Broadcast Alert'}
          </button>
        </form>
      </div>

      {/* Map */}
      <div className="card p-0 overflow-hidden h-[520px]">
        <div className="px-4 py-3 border-b border-dark-700 flex items-center gap-2">
          <Radio className="w-4 h-4 text-critical animate-pulse-slow" />
          <p className="text-sm text-dark-400">Click map to set broadcast origin (optional)</p>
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
