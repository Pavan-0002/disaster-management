import { AlertTriangle, Clock, MapPin, CheckCircle2, Flame, Waves, Wind, Mountain, Zap, HelpCircle } from 'lucide-react';

const typeIcons = {
  flood: Waves,
  earthquake: Zap,
  fire: Flame,
  cyclone: Wind,
  landslide: Mountain,
  other: HelpCircle,
};

const severityConfig = {
  critical: {
    badge: 'badge-critical',
    glow: 'glow-critical',
    border: 'border-critical/30',
    bg: 'bg-critical-bg',
    dot: 'bg-critical',
  },
  warning: {
    badge: 'badge-warning',
    glow: 'glow-warning',
    border: 'border-warning/30',
    bg: 'bg-warning-bg',
    dot: 'bg-warning',
  },
  advisory: {
    badge: 'badge-advisory',
    glow: 'glow-advisory',
    border: 'border-advisory/30',
    bg: 'bg-advisory-bg',
    dot: 'bg-advisory',
  },
};

export default function AlertCard({ alert, compact = false }) {
  const config = severityConfig[alert.severity] || severityConfig.advisory;
  const TypeIcon = typeIcons[alert.type] || HelpCircle;
  const timeAgo = getTimeAgo(alert.created_at);

  if (compact) {
    return (
      <div className={`flex items-center gap-3 p-3 rounded-lg border ${config.border} ${config.bg} 
                       hover:border-dark-600 transition-all duration-200 cursor-pointer animate-slide-in-right`}>
        <div className={`w-2 h-2 rounded-full ${config.dot} animate-pulse-slow`} />
        <TypeIcon className="w-4 h-4 text-dark-400 flex-shrink-0" />
        <div className="flex-1 min-w-0">
          <p className="text-sm font-medium text-dark-200 truncate">{alert.title}</p>
          <p className="text-xs text-dark-400">{timeAgo}</p>
        </div>
        <span className={config.badge}>{alert.severity}</span>
      </div>
    );
  }

  return (
    <div className={`card ${config.glow} border ${config.border} animate-slide-up`}>
      <div className="flex items-start justify-between mb-3">
        <div className="flex items-center gap-2">
          <div className={`p-2 rounded-lg ${config.bg}`}>
            <TypeIcon className="w-5 h-5 text-dark-300" />
          </div>
          <div>
            <span className={config.badge}>{alert.severity}</span>
            <span className="badge bg-dark-700 text-dark-300 ml-2">{alert.type}</span>
          </div>
        </div>
        {alert.verified && (
          <CheckCircle2 className="w-5 h-5 text-advisory flex-shrink-0" title="Verified" />
        )}
      </div>

      <h3 className="text-lg font-semibold text-dark-100 mb-2">{alert.title}</h3>
      {alert.description && (
        <p className="text-sm text-dark-400 mb-3 line-clamp-2">{alert.description}</p>
      )}

      <div className="flex items-center gap-4 text-xs text-dark-500">
        <span className="flex items-center gap-1">
          <MapPin className="w-3.5 h-3.5" />
          {alert.latitude?.toFixed(4)}, {alert.longitude?.toFixed(4)}
        </span>
        <span className="flex items-center gap-1">
          <Clock className="w-3.5 h-3.5" />
          {timeAgo}
        </span>
      </div>
    </div>
  );
}

function getTimeAgo(dateString) {
  const now = new Date();
  const date = new Date(dateString);
  const diffMs = now - date;
  const diffMins = Math.floor(diffMs / 60000);
  const diffHours = Math.floor(diffMs / 3600000);
  const diffDays = Math.floor(diffMs / 86400000);

  if (diffMins < 1) return 'Just now';
  if (diffMins < 60) return `${diffMins}m ago`;
  if (diffHours < 24) return `${diffHours}h ago`;
  return `${diffDays}d ago`;
}
