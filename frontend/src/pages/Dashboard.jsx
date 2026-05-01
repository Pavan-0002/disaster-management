import { useEffect, useState } from 'react';
import AlertMap from '../components/AlertMap';
import AlertFeed from '../components/AlertFeed';
import DashboardIntel from '../components/DashboardIntel';
import { Shield, AlertTriangle, Users, FileText, Activity, Zap } from 'lucide-react';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';

export default function Dashboard() {
  const [stats, setStats] = useState(null);

  useEffect(() => {
    fetchStats();
    const interval = setInterval(fetchStats, 30000); // refresh every 30s
    return () => clearInterval(interval);
  }, []);

  async function fetchStats() {
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/stats`);
      if (res.ok) {
        const data = await res.json();
        setStats(data);
      }
    } catch (err) {
      console.warn('Stats fetch failed:', err);
    }
  }

  return (
    <div className="min-h-[calc(100vh-64px)] p-4 sm:p-6 overflow-x-hidden bg-dark-900 text-dark-100">
      <div className="max-w-[1600px] mx-auto space-y-6">
        
        {/* Header & Stats Banner */}
        <div className="flex flex-col lg:flex-row items-start lg:items-center justify-between gap-6 glass-card animate-fade-in">
          <div className="flex items-center gap-4">
            <div className="relative">
              <div className="w-12 h-12 bg-gradient-to-br from-critical to-warning rounded-xl flex items-center justify-center shadow-lg shadow-critical/20">
                <Shield className="w-6 h-6 text-white" />
              </div>
              <div className="absolute -inset-1 bg-gradient-to-br from-critical/20 to-warning/20 rounded-xl blur-lg -z-10 animate-pulse-slow" />
            </div>
            <div>
              <h1 className="text-2xl font-extrabold bg-clip-text text-transparent bg-gradient-to-r from-white via-dark-200 to-dark-400">
                Command Center
              </h1>
              <p className="text-sm text-dark-400 mt-1 flex items-center gap-2">
                <span className="relative flex h-2.5 w-2.5">
                  <span className="animate-ping absolute inline-flex h-full w-full rounded-full bg-advisory opacity-75"></span>
                  <span className="relative inline-flex rounded-full h-2.5 w-2.5 bg-advisory"></span>
                </span>
                Live Crisis Monitoring
              </p>
            </div>
          </div>

          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 w-full lg:w-auto">
            <StatCard icon={<AlertTriangle />} label="Active" value={stats?.activeAlerts} color="text-warning" bg="bg-warning/10 border-warning/20" />
            <StatCard icon={<Zap />} label="Critical" value={stats?.criticalAlerts} color="text-critical" bg="bg-critical/10 border-critical/20" pulse={stats?.criticalAlerts > 0} />
            <StatCard icon={<FileText />} label="Reports" value={stats?.pendingReports} color="text-accent" bg="bg-accent/10 border-accent/20" />
            <StatCard icon={<Users />} label="Users" value={stats?.totalUsers} color="text-advisory" bg="bg-advisory/10 border-advisory/20" />
          </div>
        </div>

        {/* Main Grid Layout */}
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 h-[800px] max-h-[calc(100vh-200px)]">
          
          {/* Map Section */}
          <div className="lg:col-span-8 glass-card p-0 overflow-hidden flex flex-col relative group animate-slide-up" style={{ animationDelay: '0.1s' }}>
            <div className="p-4 border-b border-dark-700/50 bg-dark-800/80 backdrop-blur-sm relative z-10 flex items-center justify-between">
              <h2 className="font-semibold text-dark-200 flex items-center gap-2">
                <Activity className="w-4 h-4 text-accent" />
                Live Map
              </h2>
              <span className="text-[10px] font-bold text-dark-500 uppercase tracking-wider">Real-time</span>
            </div>
            <div className="flex-1 relative z-10">
              <AlertMap />
            </div>
          </div>

          {/* Right Column (Feed & Intel) */}
          <div className="lg:col-span-4 flex flex-col gap-6 h-full">
            
            {/* Live Feed */}
            <div className="flex-1 glass-card p-0 overflow-hidden flex flex-col animate-slide-up" style={{ animationDelay: '0.2s' }}>
              <div className="flex-1 overflow-hidden relative">
                <AlertFeed />
              </div>
            </div>

            {/* Intel Section */}
            <div className="h-1/3 min-h-[250px] glass-card p-0 overflow-hidden flex flex-col animate-slide-up" style={{ animationDelay: '0.3s' }}>
              <div className="flex-1 overflow-hidden">
                <DashboardIntel />
              </div>
            </div>

          </div>
        </div>

      </div>
    </div>
  );
}

function StatCard({ icon, label, value, color, bg, pulse }) {
  return (
    <div className={`flex flex-col p-3 rounded-xl border ${bg} transition-all duration-300 hover:-translate-y-0.5 hover:shadow-lg`}>
      <div className="flex items-center gap-2 mb-1">
        <span className={`${color} ${pulse ? 'animate-pulse' : ''} w-4 h-4 flex items-center justify-center`}>{icon}</span>
        <span className="text-xs font-medium text-dark-300 uppercase tracking-wider">{label}</span>
      </div>
      <span className={`text-2xl font-extrabold ${color} ml-1`}>
        {value !== undefined ? value : <div className="w-4 h-4 border-2 border-current border-t-transparent rounded-full animate-spin mt-1" />}
      </span>
    </div>
  );
}
