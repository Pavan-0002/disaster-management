import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { ExternalLink, ShieldAlert, Globe } from 'lucide-react';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';

export default function DashboardIntel() {
  const [intel, setIntel] = useState([]);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    fetchIntel();
    const channel = supabase
      .channel('public_intel_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'aggregated_feeds' }, (payload) => {
        if (payload.eventType === 'INSERT') {
          setIntel(prev => [payload.new, ...prev].slice(0, 10));
        }
      })
      .subscribe();
    return () => supabase.removeChannel(channel);
  }, []);

  async function fetchIntel() {
    try {
      const res = await fetch(`${BACKEND_URL}/api/feeds`);
      if (res.ok) {
        const data = await res.json();
        setIntel(data.slice(0, 10));
      }
    } catch (err) {
      console.error('Fetch intel error:', err);
    } finally {
      setLoading(false);
    }
  }

  return (
    <div className="flex flex-col h-full bg-dark-800">
      <div className="px-4 py-3 border-b border-dark-700 flex items-center gap-2">
        <ShieldAlert className="w-4 h-4 text-warning" />
        <h3 className="text-sm font-semibold text-dark-200">Unverified External Reports</h3>
        <span className="ml-auto text-xs text-warning font-medium uppercase tracking-wider">Unverified</span>
      </div>

      <div className="flex-1 overflow-y-auto px-3 py-2 space-y-2">
        {loading ? (
          Array.from({ length: 3 }).map((_, i) => (
            <div key={i} className="skeleton h-14 rounded-lg" />
          ))
        ) : intel.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-full py-8 text-dark-500">
            <Globe className="w-8 h-8 mb-2 opacity-30" />
            <p className="text-xs">Aggregator running... check back soon</p>
          </div>
        ) : intel.map(item => (
          <a
            key={item.id}
            href={item.source_url}
            target="_blank"
            rel="noopener noreferrer"
            className="block p-2.5 rounded-lg border border-dark-700 bg-dark-900/50 hover:border-accent/40 hover:bg-dark-900 transition-all duration-200 group"
          >
            <div className="flex justify-between items-start mb-1 gap-2">
              <span className="text-[10px] font-bold text-accent uppercase tracking-wider truncate">{item.source_name}</span>
              <span className="text-[10px] text-dark-500 whitespace-nowrap">
                {new Date(item.published_at || item.created_at).toLocaleTimeString('en-IN', { timeZone: 'Asia/Kolkata', hour: '2-digit', minute: '2-digit' })}
              </span>
            </div>
            <h4 className="text-xs font-medium text-dark-200 mb-1.5 line-clamp-2 group-hover:text-dark-100">{item.title}</h4>
            <div className="flex items-center gap-2 text-[10px] text-dark-500">
              <div className="flex-1 bg-dark-700 rounded-full h-1">
                <div
                  className="h-1 rounded-full"
                  style={{
                    width: `${item.credibility_score}%`,
                    background: item.credibility_score > 70 ? '#3fb950' : item.credibility_score > 40 ? '#d29922' : '#f85149'
                  }}
                />
              </div>
              <span>{item.credibility_score}%</span>
              <ExternalLink className="w-3 h-3" />
            </div>
          </a>
        ))}
      </div>

      <div className="px-3 py-2 border-t border-dark-700/50 bg-dark-900/30">
        <p className="text-[10px] text-dark-500 italic">Sources aggregated from news, Reddit & ReliefWeb. Not officially verified.</p>
      </div>
    </div>
  );
}
