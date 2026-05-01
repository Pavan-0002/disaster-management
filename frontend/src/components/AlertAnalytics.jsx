import { useEffect, useState } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
  PieChart, Pie, Cell, Legend, AreaChart, Area
} from 'recharts';
import { BarChart3, TrendingUp, AlertTriangle, Users, FileText, Shield, Loader2 } from 'lucide-react';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';

const SEVERITY_COLORS = {
  critical: '#f85149',
  warning: '#d29922',
  advisory: '#3fb950',
};

const TYPE_COLORS = ['#58a6ff', '#f85149', '#d29922', '#3fb950', '#bc8cff', '#8b949e'];

export default function AlertAnalytics() {
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => { fetchStats(); }, []);

  async function fetchStats() {
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/stats`);
      const data = await res.json();
      setStats(data);
    } catch (err) { console.error('Stats fetch error:', err); }
    finally { setLoading(false); }
  }

  if (loading) return (
    <div className="flex items-center justify-center py-20">
      <Loader2 className="w-8 h-8 text-accent animate-spin" />
    </div>
  );

  if (!stats) return (
    <div className="text-center py-12 text-dark-500">
      <BarChart3 className="w-12 h-12 mx-auto mb-3 opacity-30" />
      <p>Could not load analytics</p>
    </div>
  );

  return (
    <div className="space-y-6 animate-fade-in">
      {/* Stat Cards */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <StatCard
          icon={<AlertTriangle className="w-5 h-5" />}
          label="Active Alerts"
          value={stats.activeAlerts}
          color="text-warning"
          bg="bg-warning-bg"
        />
        <StatCard
          icon={<Shield className="w-5 h-5" />}
          label="Critical"
          value={stats.criticalAlerts}
          color="text-critical"
          bg="bg-critical-bg"
          glow="glow-critical"
        />
        <StatCard
          icon={<FileText className="w-5 h-5" />}
          label="Pending Reports"
          value={stats.pendingReports}
          color="text-accent"
          bg="bg-accent/10"
        />
        <StatCard
          icon={<Users className="w-5 h-5" />}
          label="Total Users"
          value={stats.totalUsers}
          color="text-advisory"
          bg="bg-advisory-bg"
        />
      </div>

      {/* Charts Row */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        {/* Alerts by Severity */}
        <div className="card">
          <h3 className="text-sm font-semibold text-dark-200 mb-4 flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-accent" />
            Alerts by Severity
          </h3>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <PieChart>
                <Pie
                  data={stats.alertsBySeverity}
                  dataKey="value"
                  nameKey="name"
                  cx="50%"
                  cy="50%"
                  outerRadius={75}
                  innerRadius={45}
                  strokeWidth={2}
                  stroke="#161b22"
                >
                  {(stats.alertsBySeverity || []).map((entry, idx) => (
                    <Cell key={idx} fill={SEVERITY_COLORS[entry.name] || '#8b949e'} />
                  ))}
                </Pie>
                <Tooltip
                  contentStyle={{
                    background: '#161b22',
                    border: '1px solid #21262d',
                    borderRadius: '8px',
                    color: '#c9d1d9',
                    fontSize: '13px'
                  }}
                />
                <Legend
                  formatter={(value) => <span className="text-dark-300 text-xs capitalize">{value}</span>}
                />
              </PieChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Alerts by Type */}
        <div className="card">
          <h3 className="text-sm font-semibold text-dark-200 mb-4 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-accent" />
            Alerts by Type
          </h3>
          <div className="h-52">
            <ResponsiveContainer width="100%" height="100%">
              <BarChart data={stats.alertsByType} barSize={32}>
                <CartesianGrid strokeDasharray="3 3" stroke="#21262d" />
                <XAxis dataKey="name" tick={{ fill: '#8b949e', fontSize: 11 }} axisLine={{ stroke: '#21262d' }} />
                <YAxis tick={{ fill: '#8b949e', fontSize: 11 }} axisLine={{ stroke: '#21262d' }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    background: '#161b22',
                    border: '1px solid #21262d',
                    borderRadius: '8px',
                    color: '#c9d1d9',
                    fontSize: '13px'
                  }}
                />
                <Bar dataKey="value" radius={[6, 6, 0, 0]}>
                  {(stats.alertsByType || []).map((entry, idx) => (
                    <Cell key={idx} fill={TYPE_COLORS[idx % TYPE_COLORS.length]} />
                  ))}
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Timeline */}
      {stats.timeline && stats.timeline.length > 0 && (
        <div className="card">
          <h3 className="text-sm font-semibold text-dark-200 mb-4 flex items-center gap-2">
            <TrendingUp className="w-4 h-4 text-accent" />
            Alert Timeline (Last 7 Days)
          </h3>
          <div className="h-56">
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={stats.timeline}>
                <CartesianGrid strokeDasharray="3 3" stroke="#21262d" />
                <XAxis dataKey="day" tick={{ fill: '#8b949e', fontSize: 11 }} axisLine={{ stroke: '#21262d' }} />
                <YAxis tick={{ fill: '#8b949e', fontSize: 11 }} axisLine={{ stroke: '#21262d' }} allowDecimals={false} />
                <Tooltip
                  contentStyle={{
                    background: '#161b22',
                    border: '1px solid #21262d',
                    borderRadius: '8px',
                    color: '#c9d1d9',
                    fontSize: '13px'
                  }}
                />
                <Area type="monotone" dataKey="critical" stackId="1" stroke="#f85149" fill="#f8514933" />
                <Area type="monotone" dataKey="warning" stackId="1" stroke="#d29922" fill="#d2992233" />
                <Area type="monotone" dataKey="advisory" stackId="1" stroke="#3fb950" fill="#3fb95033" />
                <Legend
                  formatter={(value) => <span className="text-dark-300 text-xs capitalize">{value}</span>}
                />
              </AreaChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}

function StatCard({ icon, label, value, color, bg, glow }) {
  return (
    <div className={`card ${glow || ''} flex items-center gap-3`}>
      <div className={`p-2.5 rounded-xl ${bg}`}>
        <span className={color}>{icon}</span>
      </div>
      <div>
        <p className="text-2xl font-bold text-dark-100">{value ?? '—'}</p>
        <p className="text-xs text-dark-400">{label}</p>
      </div>
    </div>
  );
}
