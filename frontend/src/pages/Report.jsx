import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import ReportForm from '../components/ReportForm';
import { FileText } from 'lucide-react';

export default function Report() {
  const { user, loading } = useAuth();

  if (loading) return <div className="flex items-center justify-center h-64"><div className="w-8 h-8 border-2 border-accent border-t-transparent rounded-full animate-spin" /></div>;
  if (!user) return <Navigate to="/login" />;

  return (
    <div className="max-w-2xl mx-auto px-4 py-8">
      <div className="flex items-center gap-3 mb-6">
        <div className="p-2.5 bg-accent/10 rounded-xl">
          <FileText className="w-6 h-6 text-accent" />
        </div>
        <div>
          <h1 className="text-xl font-bold text-dark-100">Submit Incident Report</h1>
          <p className="text-sm text-dark-400">Help us respond to disasters faster</p>
        </div>
      </div>
      <div className="card">
        <ReportForm />
      </div>
    </div>
  );
}
