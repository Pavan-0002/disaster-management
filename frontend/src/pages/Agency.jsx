import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import AgencyPanel from '../components/AgencyPanel';
import { AlertTriangle } from 'lucide-react';

export default function Agency() {
  const { user, profile, loading, isAgency, isAdmin } = useAuth();

  if (loading) return <div className="flex items-center justify-center h-64"><div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin" /></div>;
  if (!user) return <Navigate to="/login" />;
  if (!isAgency && !isAdmin) return (
    <div className="flex flex-col items-center justify-center h-64 text-dark-500">
      <AlertTriangle className="w-12 h-12 mb-3 text-warning" />
      <p className="text-lg font-medium">Access Denied</p>
      <p className="text-sm mt-1">Agency or Admin role required</p>
    </div>
  );

  return (
    <div className="max-w-6xl mx-auto px-4 py-8">
      <div className="flex items-center gap-3 mb-6">
        <div className="p-2.5 bg-warning-bg rounded-xl">
          <AlertTriangle className="w-6 h-6 text-warning" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-dark-100">Agency Alert Center</h1>
          <p className="text-sm text-dark-400">Publish alerts and notify the public</p>
        </div>
      </div>
      <AgencyPanel />
    </div>
  );
}
