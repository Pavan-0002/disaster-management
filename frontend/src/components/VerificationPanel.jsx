import { useEffect, useState } from 'react';
import { Brain, Shield, AlertTriangle, CheckCircle, XCircle, MapPin, Clock, Loader2, Image } from 'lucide-react';
import toast from 'react-hot-toast';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';

const FLAG_ICONS = {
  corroborated: { icon: '✅', color: 'text-advisory' },
  near_official_alert: { icon: '📍', color: 'text-accent' },
  potential_spam: { icon: '🚫', color: 'text-critical' },
  low_quality: { icon: '⚠️', color: 'text-warning' },
  no_media: { icon: '📷', color: 'text-dark-400' },
  no_location: { icon: '🗺️', color: 'text-dark-400' },
  no_nearby_alert: { icon: '❓', color: 'text-warning' },
  anonymous: { icon: '👤', color: 'text-dark-400' },
};

function getScoreColor(score) {
  if (score >= 75) return 'text-advisory';
  if (score >= 50) return 'text-warning';
  return 'text-critical';
}

function getScoreBg(score) {
  if (score >= 75) return 'bg-advisory-bg border-advisory/20';
  if (score >= 50) return 'bg-warning-bg border-warning/20';
  return 'bg-critical-bg border-critical/20';
}

function getScoreLabel(score) {
  if (score >= 80) return 'High Confidence';
  if (score >= 60) return 'Moderate';
  if (score >= 40) return 'Low Confidence';
  return 'Suspicious';
}

export default function VerificationPanel() {
  const [reports, setReports] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState(null);

  useEffect(() => { fetchFlagged(); }, []);

  async function fetchFlagged() {
    try {
      const res = await fetch(`${BACKEND_URL}/api/admin/flagged`);
      const data = await res.json();
      setReports(Array.isArray(data) ? data : []);
    } catch (err) { console.error(err); }
    finally { setLoading(false); }
  }

  async function handleAction(id, status) {
    setActionId(id);
    try {
      const res = await fetch(`${BACKEND_URL}/api/reports/${id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ status })
      });
      if (!res.ok) throw new Error('Action failed');
      toast.success(`Report ${status}`);
      setReports(prev => prev.filter(r => r.id !== id));
    } catch (err) { toast.error(err.message); }
    finally { setActionId(null); }
  }

  if (loading) return (
    <div className="space-y-3">
      {Array.from({ length: 4 }).map((_, i) => <div key={i} className="skeleton h-32 rounded-xl" />)}
    </div>
  );

  if (reports.length === 0) return (
    <div className="flex flex-col items-center justify-center py-16 text-dark-500 animate-fade-in">
      <Brain className="w-16 h-16 mb-4 opacity-30" />
      <p className="text-lg font-medium">No reports to analyze</p>
      <p className="text-sm mt-1">AI verification queue is empty</p>
    </div>
  );

  return (
    <div className="space-y-4 animate-fade-in">
      <div className="flex items-center justify-between">
        <div className="flex items-center gap-2">
          <Brain className="w-5 h-5 text-accent" />
          <h2 className="text-lg font-bold text-dark-100">AI Verification</h2>
        </div>
        <span className="badge bg-accent/10 text-accent">{reports.length} reports</span>
      </div>

      {reports.map((report) => {
        const score = report.ai_score ?? 50;
        const flags = report.ai_flags || [];
        const scoreColor = getScoreColor(score);
        const scoreBg = getScoreBg(score);

        return (
          <div key={report.id} className="card animate-slide-up">
            {/* Header */}
            <div className="flex items-start justify-between mb-3">
              <div className="flex-1 min-w-0">
                <div className="flex items-center gap-2 mb-1.5">
                  <span className={`badge ${report.status === 'pending' ? 'badge-warning' : report.status === 'verified' ? 'badge-advisory' : 'badge-critical'}`}>
                    {report.status}
                  </span>
                  <span className="text-xs text-dark-500">
                    {new Date(report.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}
                  </span>
                </div>
                <h3 className="text-base font-semibold text-dark-100">{report.title}</h3>
                {report.description && (
                  <p className="text-sm text-dark-400 mt-1 line-clamp-2">{report.description}</p>
                )}
              </div>

              {/* AI Score Badge */}
              <div className={`flex-shrink-0 ml-4 px-3 py-2 rounded-xl border ${scoreBg} text-center min-w-[80px]`}>
                <p className={`text-2xl font-bold ${scoreColor}`}>{score}</p>
                <p className="text-[10px] text-dark-400 uppercase tracking-wide">{getScoreLabel(score)}</p>
              </div>
            </div>

            {/* Score Bar */}
            <div className="mb-3">
              <div className="w-full h-1.5 bg-dark-700 rounded-full overflow-hidden">
                <div
                  className={`h-full rounded-full transition-all duration-500 ${
                    score >= 75 ? 'bg-advisory' : score >= 50 ? 'bg-warning' : 'bg-critical'
                  }`}
                  style={{ width: `${score}%` }}
                />
              </div>
            </div>

            {/* AI Flags */}
            {flags.length > 0 && (
              <div className="mb-3 space-y-1.5">
                {flags.map((flag, idx) => {
                  const config = FLAG_ICONS[flag.type] || { icon: '🔍', color: 'text-dark-300' };
                  return (
                    <div key={idx} className="flex items-center gap-2 text-xs">
                      <span>{config.icon}</span>
                      <span className={config.color}>{flag.message}</span>
                    </div>
                  );
                })}
              </div>
            )}

            {/* Location + Media */}
            <div className="flex items-center gap-4 text-xs text-dark-500 mb-3">
              {report.latitude && (
                <span className="flex items-center gap-1">
                  <MapPin className="w-3.5 h-3.5" />
                  {report.latitude?.toFixed(4)}, {report.longitude?.toFixed(4)}
                </span>
              )}
              {report.media_url && (
                <a href={report.media_url} target="_blank" rel="noopener noreferrer"
                  className="flex items-center gap-1 text-accent hover:text-accent-light transition-colors">
                  <Image className="w-3.5 h-3.5" />
                  View Photo
                </a>
              )}
            </div>

            {/* Actions */}
            {report.status === 'pending' && (
              <div className="flex gap-2">
                <button onClick={() => handleAction(report.id, 'verified')} disabled={actionId === report.id}
                  className="btn-success flex-1 flex items-center justify-center gap-2 text-sm">
                  {actionId === report.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <CheckCircle className="w-4 h-4" />}
                  Verify
                </button>
                <button onClick={() => handleAction(report.id, 'rejected')} disabled={actionId === report.id}
                  className="btn-danger flex-1 flex items-center justify-center gap-2 text-sm">
                  {actionId === report.id ? <Loader2 className="w-4 h-4 animate-spin" /> : <XCircle className="w-4 h-4" />}
                  Reject
                </button>
              </div>
            )}
          </div>
        );
      })}
    </div>
  );
}
