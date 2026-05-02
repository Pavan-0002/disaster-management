import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { CheckCircle, XCircle, Clock, ExternalLink, Loader2, Image, Trash2 } from 'lucide-react';
import toast from 'react-hot-toast';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';

export default function AdminQueue() {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState(null);

  useEffect(() => {
    fetchReports();
    const channel = supabase
      .channel('admin_reports_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'citizen_reports' }, fetchReports)
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, []);

  async function fetchReports() {
    try {
      const res = await fetch(`${BACKEND_URL}/api/reports?status=all`);
      const data = await res.json();
      setReports(Array.isArray(data) ? data : []);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }

  async function handleAction(id, status) {
    setActionId(id);
    try {
      const res = await fetch(`${BACKEND_URL}/api/reports/${id}`, {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status })
      });
      if (!res.ok) throw new Error('Action failed');
      toast.success(`Report ${status}`);
      setReports(prev => prev.filter(r => r.id !== id));
    } catch (err) { toast.error(err.message); }
    finally { setActionId(null); }
  }

  async function handleDelete(id) {
    if (!confirm('Are you sure you want to delete this report? This action cannot be undone.')) {
      return;
    }
    setActionId(id);
    try {
      const res = await fetch(`${BACKEND_URL}/api/reports/${id}`, {
        method: 'DELETE',
        headers: { 'Content-Type': 'application/json' }
      });
      if (!res.ok) throw new Error('Delete failed');
      toast.success('Report deleted');
      setReports(prev => prev.filter(r => r.id !== id));
    } catch (err) { toast.error(err.message); }
    finally { setActionId(null); }
  }

  if (loading) return (
    <div className="space-y-3">
      {Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-24 rounded-xl" />)}
    </div>
  );

  if (reports.length === 0) return (
    <div className="flex flex-col items-center justify-center py-16 text-dark-500">
      <CheckCircle className="w-16 h-16 mb-4 opacity-30" />
      <p className="text-lg font-medium">All caught up!</p>
      <p className="text-sm mt-1">No pending reports to review</p>
    </div>
  );

  const recommended = reports.filter((r) => r.status === 'pending' && r.recommended_alert);
  const remaining = reports.filter((r) => !recommended.includes(r));

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between mb-4">
        <h2 className="text-lg font-bold text-dark-100">Citizen Reports</h2>
        <span className="badge bg-warning-bg text-warning">{reports.filter(r => r.status === 'pending').length} pending</span>
      </div>

      {recommended.length > 0 && (
        <div className="card">
          <div className="flex items-center justify-between">
            <h3 className="text-base font-semibold text-dark-100">Recommended Alerts</h3>
            <span className="badge bg-advisory-bg text-advisory">{recommended.length}</span>
          </div>
          <div className="mt-3 space-y-2">
            {recommended.map((report) => (
              <div key={report.id} className="p-3 rounded-xl bg-dark-900/40 border border-dark-700">
                <div className="flex items-start justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-dark-100 truncate">{report.title}</p>
                    <div className="mt-1 flex items-center gap-2 flex-wrap">
                      <span className="badge bg-advisory-bg text-advisory">Recommended Alert</span>
                      {typeof report.ai_score === 'number' && (
                        <span className="text-xs text-dark-400">AI {Math.round(report.ai_score)}%</span>
                      )}
                    </div>
                    <p className="text-xs text-dark-500 mt-1">{new Date(report.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}</p>
                  </div>
                  <button
                    onClick={() => handleAction(report.id, 'verified')}
                    disabled={actionId === report.id}
                    className="btn-success flex items-center justify-center gap-2 text-sm px-4"
                    title="Promote to verified alert"
                  >
                    {actionId === report.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />} Promote
                  </button>
                </div>
              </div>
            ))}
          </div>
        </div>
      )}

      {(recommended.length > 0 ? remaining : reports).map((report) => (
        <div key={report.id} className="card animate-slide-up">
          <div className="flex items-start justify-between">
            <div className="flex-1 min-w-0">
              <div className="flex items-center gap-2 mb-1">
                <Clock className="w-4 h-4 text-warning" />
                <span className={report.status === 'verified' ? 'badge-success' : report.status === 'rejected' ? 'badge-danger' : 'badge-warning'}>{report.status}</span>
                {typeof report.ai_score === 'number' && (
                  <span className="text-xs text-dark-300">AI {Math.round(report.ai_score)}%</span>
                )}
                {report.recommended_alert && (
                  <span className="badge bg-advisory-bg text-advisory">Recommended</span>
                )}
              </div>
              <h3 className="text-base font-semibold text-dark-100 mt-2">{report.title}</h3>
              {report.description && <p className="text-sm text-dark-400 mt-1 line-clamp-2">{report.description}</p>}
              {report.latitude && (
                <p className="text-xs text-dark-500 mt-2">📍 {report.latitude?.toFixed(4)}, {report.longitude?.toFixed(4)}</p>
              )}
              <p className="text-xs text-dark-500 mt-1">{new Date(report.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}</p>
            </div>
            {report.media_url && (
              <a href={report.media_url} target="_blank" rel="noopener noreferrer" className="flex-shrink-0 ml-4">
                <div className="w-20 h-20 rounded-lg overflow-hidden border border-dark-700 hover:border-accent transition-colors">
                  <img src={report.media_url} alt="Evidence" className="w-full h-full object-cover" />
                </div>
              </a>
            )}
          </div>
          {typeof report.ai_score === 'number' && (
            <div className="mt-3">
              <div className="h-1.5 bg-dark-700 rounded-full overflow-hidden">
                <div
                  className={report.ai_score >= 70 ? 'bg-advisory h-full' : report.ai_score >= 45 ? 'bg-warning h-full' : 'bg-critical h-full'}
                  style={{ width: `${Math.max(0, Math.min(100, report.ai_score))}%` }}
                />
              </div>
            </div>
          )}
          <div className="flex gap-2 mt-4">
            {report.status === 'pending' && (
              <>
                <button onClick={() => handleAction(report.id, 'verified')} disabled={actionId === report.id} className="btn-success flex-1 flex items-center justify-center gap-2 text-sm">
                  {actionId === report.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />} Verify
                </button>
                <button onClick={() => handleAction(report.id, 'rejected')} disabled={actionId === report.id} className="btn-danger flex-1 flex items-center justify-center gap-2 text-sm">
                  {actionId === report.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />} Reject
                </button>
              </>
            )}
            <button onClick={() => handleDelete(report.id)} disabled={actionId === report.id} className="px-3 py-2 rounded-lg bg-dark-700 hover:bg-critical/20 text-critical hover:text-critical flex items-center justify-center gap-2 text-sm transition-colors" title="Delete report">
              {actionId === report.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <Trash2 className="w-4 h-4" />}
            </button>
          </div>
        </div>
      ))}
    </div>
  );
}
