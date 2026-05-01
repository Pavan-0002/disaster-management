import { useState } from 'react';
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AdminQueue from '../components/AdminQueue';
import AlertAnalytics from '../components/AlertAnalytics';
import BroadcastTool from '../components/BroadcastTool';
import VerificationPanel from '../components/VerificationPanel';
import IntelFeed from '../components/IntelFeed';
import { Shield, ClipboardList, BarChart3, Megaphone, Brain, Globe } from 'lucide-react';

const TABS = [
  { id: 'queue', label: 'Moderation', icon: ClipboardList, color: 'text-warning' },
  { id: 'analytics', label: 'Analytics', icon: BarChart3, color: 'text-accent' },
  { id: 'broadcast', label: 'Broadcast', icon: Megaphone, color: 'text-critical' },
  { id: 'verification', label: 'AI Verify', icon: Brain, color: 'text-advisory' },
  { id: 'intel', label: 'Intel Feed', icon: Globe, color: 'text-accent' },
];

export default function Admin() {
  const { user, loading, isAdmin } = useAuth();
  const [activeTab, setActiveTab] = useState('queue');

  if (loading) return (
    <div className="flex items-center justify-center h-64">
      <div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin" />
    </div>
  );
  if (!user) return <Navigate to="/login" />;
  if (!isAdmin) return (
    <div className="flex flex-col items-center justify-center h-64 text-dark-500">
      <Shield className="w-12 h-12 mb-3 text-critical" />
      <p className="text-lg font-medium">Access Denied</p>
      <p className="text-sm mt-1">Admin role required</p>
    </div>
  );

  return (
    <div className="max-w-6xl mx-auto px-4 py-8 animate-fade-in">
      {/* Header */}
      <div className="flex items-center gap-3 mb-6">
        <div className="p-2.5 bg-critical-bg rounded-xl">
          <Shield className="w-6 h-6 text-critical" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-dark-100">Admin Command Center</h1>
          <p className="text-sm text-dark-400">Moderate, analyze, broadcast, and verify</p>
        </div>
      </div>

      {/* Tab Navigation */}
      <div className="flex gap-1 mb-6 bg-dark-800 p-1 rounded-xl border border-dark-700 overflow-x-auto">
        {TABS.map(tab => {
          const Icon = tab.icon;
          const isActive = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              onClick={() => setActiveTab(tab.id)}
              className={`flex items-center gap-2 px-4 py-2.5 rounded-lg text-sm font-medium transition-all duration-200 whitespace-nowrap flex-1
                ${isActive
                  ? 'bg-dark-700 text-dark-100 shadow-sm'
                  : 'text-dark-400 hover:text-dark-200 hover:bg-dark-700/50'
                }`}
            >
              <Icon className={`w-4 h-4 ${isActive ? tab.color : ''}`} />
              <span className="hidden sm:inline">{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* Tab Content */}
      <div>
        {activeTab === 'queue' && <AdminQueue />}
        {activeTab === 'analytics' && <AlertAnalytics />}
        {activeTab === 'broadcast' && <BroadcastTool />}
        {activeTab === 'verification' && <VerificationPanel />}
        {activeTab === 'intel' && <IntelFeed />}
      </div>
    </div>
  );
}
