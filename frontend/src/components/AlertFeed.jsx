import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import AlertCard from './AlertCard';
import { Activity, Wifi, WifiOff } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import toast from 'react-hot-toast';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';

const SEVERITY_FILTERS = [
  { key: 'all', label: 'All', color: 'text-dark-300 border-dark-600 hover:bg-dark-700' },
  { key: 'critical', label: 'Critical', color: 'text-critical border-critical/30 bg-critical-bg hover:bg-critical/20' },
  { key: 'warning', label: 'Warning', color: 'text-warning border-warning/30 bg-warning-bg hover:bg-warning/20' },
  { key: 'advisory', label: 'Advisory', color: 'text-advisory border-advisory/30 bg-advisory-bg hover:bg-advisory/20' },
];

export default function AlertFeed() {
  const [alerts, setAlerts] = useState([]);
  const [loading, setLoading] = useState(true);
  const [connected, setConnected] = useState(true);
  const [filter, setFilter] = useState('all');
  const { isAdmin } = useAuth();

  useEffect(() => {
    fetchAlerts();
    const channel = supabase.channel('custom-feed-channel')
      .on(
        'postgres_changes',
        { event: '*', schema: 'public', table: 'alerts' },
        (payload) => {
          if (payload.eventType === 'INSERT') setAlerts(prev => [payload.new, ...prev]);
          if (payload.eventType === 'UPDATE') setAlerts(prev => prev.map(a => a.id === payload.new.id ? payload.new : a));
          if (payload.eventType === 'DELETE') setAlerts(prev => prev.filter(a => a.id !== payload.old.id));
        }
      )
      .subscribe((status) => {
        setConnected(status === 'SUBSCRIBED');
      });
    return () => { supabase.removeChannel(channel); };
  }, []);

  async function fetchAlerts() {
    try {
      const res = await fetch(`${BACKEND_URL}/api/alerts`);
      if (!res.ok) throw new Error(`Alerts API failed with ${res.status}`);
      const data = await res.json();
      setAlerts(Array.isArray(data) ? data : []);
    } catch (err) { console.error('Error fetching alerts:', err); }
    finally { setLoading(false); }
  }

  async function handleDeleteAlert(alertId) {
    if (!alertId) return;
    const ok = window.confirm('Delete this alert? This will remove it for all users.');
    if (!ok) return;

    try {
      const res = await fetch(`${BACKEND_URL}/api/alerts/${alertId}`, { method: 'DELETE' });
      const data = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(data.error || 'Failed to delete alert');
      setAlerts(prev => prev.filter(a => a.id !== alertId));
      toast.success('Alert deleted');
    } catch (err) {
      toast.error(err.message);
    }
  }

  const filteredAlerts = filter === 'all' ? alerts : alerts.filter(a => a.severity === filter);

  return (
    <div className="flex flex-col h-full">
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-dark-700">
        <div className="flex items-center gap-2">
          <Activity className="w-5 h-5 text-accent" />
          <h2 className="text-base font-semibold text-dark-100">Live Alerts</h2>
          <span className="badge bg-dark-700 text-dark-300">{filteredAlerts.length}</span>
        </div>
        <div className="flex items-center gap-1.5">
          {connected
            ? <><Wifi className="w-4 h-4 text-advisory" /><span className="text-xs text-advisory">Live</span></>
            : <><WifiOff className="w-4 h-4 text-critical" /><span className="text-xs text-critical">Offline</span></>
          }
        </div>
      </div>

      {/* Severity Filters */}
      <div className="px-3 py-2 border-b border-dark-700/50 flex gap-1.5 overflow-x-auto">
        {SEVERITY_FILTERS.map(sf => (
          <button
            key={sf.key}
            onClick={() => setFilter(sf.key)}
            className={`px-2.5 py-1 rounded-lg text-xs font-medium border transition-all duration-200 whitespace-nowrap
              ${filter === sf.key
                ? sf.color + ' ring-1 ring-current/20'
                : 'text-dark-500 border-transparent hover:text-dark-300'
              }`}
          >
            {sf.label}
          </button>
        ))}
      </div>

      {/* Alert List */}
      <div className="flex-1 overflow-y-auto px-3 py-3 space-y-2">
        {loading
          ? Array.from({ length: 5 }).map((_, i) => <div key={i} className="skeleton h-16 rounded-lg" />)
          : filteredAlerts.length === 0
            ? (
              <div className="flex flex-col items-center justify-center py-12 text-dark-500">
                <Activity className="w-12 h-12 mb-3 opacity-30" />
                <p className="text-sm font-medium">
                  {filter === 'all' ? 'No active alerts' : `No ${filter} alerts`}
                </p>
                <p className="text-xs mt-1">
                  {filter === 'all' ? 'All clear for now' : 'Try a different filter'}
                </p>
              </div>
            )
            : filteredAlerts.map((alert) => (
              <div key={alert.id} className="flex items-start gap-2">
                <div className="flex-1 min-w-0">
                  <AlertCard alert={alert} compact />
                </div>
                {isAdmin && (
                  <button
                    type="button"
                    onClick={() => handleDeleteAlert(alert.id)}
                    className="px-2 py-1 rounded-md text-[11px] font-medium bg-critical/10 text-critical border border-critical/20 hover:bg-critical/20 whitespace-nowrap"
                    title="Delete alert"
                  >
                    Delete
                  </button>
                )}
              </div>
            ))
        }
      </div>
    </div>
  );
}
