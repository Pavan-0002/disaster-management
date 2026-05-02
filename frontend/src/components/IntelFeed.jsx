import { useEffect, useState } from 'react';
import { supabase } from '../lib/supabase';
import { ExternalLink, CheckCircle, XCircle, Loader2, AlertTriangle, Globe, Newspaper, MessageSquare } from 'lucide-react';
import toast from 'react-hot-toast';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';

const SOURCE_CONFIG = {
  reliefweb: { label: 'Official', icon: Globe, color: 'text-advisory border-advisory/30 bg-advisory-bg' },
  news: { label: 'News', icon: Newspaper, color: 'text-warning border-warning/30 bg-warning-bg' },
  reddit: { label: 'Social', icon: MessageSquare, color: 'text-critical border-critical/30 bg-critical-bg' }
};

export default function IntelFeed() {
  const [feeds, setFeeds] = useState([]);
  const [loading, setLoading] = useState(true);
  const [actionId, setActionId] = useState(null);

  useEffect(() => {
    fetchFeeds();

    const channel = supabase
      .channel('aggregated_feeds_changes')
      .on('postgres_changes', { event: '*', schema: 'public', table: 'aggregated_feeds' }, (payload) => {
        if (payload.eventType === 'INSERT') {
          if (!payload.new.promoted_to_alert) {
            setFeeds(prev => [payload.new, ...prev].sort((a, b) => b.credibility_score - a.credibility_score));
          }
        } else if (payload.eventType === 'UPDATE') {
          if (payload.new.promoted_to_alert) {
             setFeeds(prev => prev.filter(f => f.id !== payload.new.id));
          } else {
             setFeeds(prev => prev.map(f => f.id === payload.new.id ? payload.new : f).sort((a, b) => b.credibility_score - a.credibility_score));
          }
        } else if (payload.eventType === 'DELETE') {
          setFeeds(prev => prev.filter(f => f.id !== payload.old.id));
        }
      })
      .subscribe();

    return () => supabase.removeChannel(channel);
  }, []);

  async function fetchFeeds() {
    try {
      const res = await fetch(`${BACKEND_URL}/api/feeds`);
      if (res.ok) {
        const data = await res.json();
        setFeeds(data || []);
      }
    } catch (err) {
      console.error('Fetch feeds error:', err);
    } finally {
      setLoading(false);
    }
  }

  async function handlePromote(id) {
    setActionId(id);
    try {
      const res = await fetch(`${BACKEND_URL}/api/feeds/${id}/promote`, { method: 'POST' });
      if (!res.ok) throw new Error('Promotion failed');
      toast.success('Promoted to official alert');
      // Realtime channel will remove it
    } catch (err) {
      toast.error(err.message);
    } finally {
      setActionId(null);
    }
  }

  async function handleDismiss(id) {
    setActionId(id);
    try {
      const res = await fetch(`${BACKEND_URL}/api/feeds/${id}`, { method: 'DELETE' });
      if (!res.ok) throw new Error('Dismiss failed');
      toast.success('Feed item dismissed');
      // Realtime channel will remove it
    } catch (err) {
      toast.error(err.message);
    } finally {
      setActionId(null);
    }
  }

  if (loading) return (
    <div className="space-y-4">
      {[1, 2, 3].map(i => <div key={i} className="skeleton h-32 rounded-xl"></div>)}
    </div>
  );

  const highCredibility = feeds.filter(f => f.credibility_score > 70);
  const mediumCredibility = feeds.filter(f => f.credibility_score > 40 && f.credibility_score <= 70);
  const unverified = feeds.filter(f => f.credibility_score <= 40);

  return (
    <div className="space-y-8 animate-fade-in">
      
      {/* High Credibility Section */}
      <section>
        <h3 className="text-sm font-semibold text-advisory mb-3 flex items-center gap-2">
          <CheckCircle className="w-4 h-4" />
          High Credibility Intel ({highCredibility.length})
        </h3>
        <div className="space-y-3">
          {highCredibility.length === 0 ? <p className="text-xs text-dark-500 italic">No items</p> : 
            highCredibility.map(feed => <FeedCard key={feed.id} feed={feed} onPromote={handlePromote} onDismiss={handleDismiss} actionId={actionId} />)}
        </div>
      </section>

      {/* Medium Credibility Section */}
      <section>
        <h3 className="text-sm font-semibold text-warning mb-3 flex items-center gap-2">
           <AlertTriangle className="w-4 h-4" />
           Medium Credibility Intel ({mediumCredibility.length})
        </h3>
        <div className="space-y-3">
          {mediumCredibility.length === 0 ? <p className="text-xs text-dark-500 italic">No items</p> : 
            mediumCredibility.map(feed => <FeedCard key={feed.id} feed={feed} onPromote={handlePromote} onDismiss={handleDismiss} actionId={actionId} />)}
        </div>
      </section>

      {/* Unverified Section */}
      <section>
        <div className="mb-3 p-3 bg-critical-bg border border-critical/20 rounded-lg flex gap-3">
           <AlertTriangle className="w-5 h-5 text-critical flex-shrink-0" />
           <div>
             <h3 className="text-sm font-semibold text-critical">Unverified / Social Media ({unverified.length})</h3>
             <p className="text-xs text-dark-300 mt-1">These items have low credibility scores and should be manually verified before promotion.</p>
           </div>
        </div>
        <div className="space-y-3">
          {unverified.length === 0 ? <p className="text-xs text-dark-500 italic">No items</p> : 
            unverified.map(feed => <FeedCard key={feed.id} feed={feed} onPromote={handlePromote} onDismiss={handleDismiss} actionId={actionId} />)}
        </div>
      </section>

    </div>
  );
}

function FeedCard({ feed, onPromote, onDismiss, actionId }) {
  const config = SOURCE_CONFIG[feed.source_type] || SOURCE_CONFIG.news;
  const Icon = config.icon;

  let scoreColor = 'bg-critical';
  if (feed.credibility_score > 70) scoreColor = 'bg-advisory';
  else if (feed.credibility_score > 40) scoreColor = 'bg-warning';

  return (
    <div className="card p-4 animate-slide-up">
      <div className="flex flex-col md:flex-row gap-4">
        <div className="flex-1 min-w-0">
           <div className="flex items-center gap-2 mb-2">
             <span className={`px-2 py-1 rounded-md border text-[10px] font-bold uppercase flex items-center gap-1 w-max ${config.color}`}>
               <Icon className="w-3 h-3" />
               {config.label}
             </span>
             <span className="px-2 py-1 rounded-md border border-dark-700 text-[10px] font-bold uppercase text-dark-200 bg-dark-900/40">
               Score {feed.credibility_score}%
             </span>
             <span className="text-xs text-dark-400">
               {new Date(feed.published_at || feed.created_at).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', dateStyle: 'medium', timeStyle: 'short' })}
             </span>
           </div>
           <h4 className="text-sm font-semibold text-dark-100 mb-1">{feed.title}</h4>
           {feed.summary && <p className="text-xs text-dark-400 line-clamp-2 mb-2">{feed.summary}</p>}
           
           <a href={feed.source_url} target="_blank" rel="noopener noreferrer" className="text-xs text-accent hover:text-accent-light flex items-center gap-1 w-max">
             View Original Source <ExternalLink className="w-3 h-3" />
           </a>
        </div>

        <div className="w-full md:w-48 flex flex-col justify-between gap-3 shrink-0">
          <div>
            <div className="flex justify-between text-xs mb-1">
              <span className="text-dark-300">Credibility</span>
              <span className="font-bold text-dark-100">{feed.credibility_score}%</span>
            </div>
            <div className="w-full h-1.5 bg-dark-700 rounded-full overflow-hidden">
               <div className={`h-full ${scoreColor} transition-all`} style={{ width: `${feed.credibility_score}%` }}></div>
            </div>
          </div>
          
          <div className="flex gap-2">
             <button onClick={() => onPromote(feed.id)} disabled={actionId === feed.id} className="btn-success flex-1 py-1.5 px-2 text-xs flex justify-center items-center gap-1">
                {actionId === feed.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <CheckCircle className="w-3 h-3" />}
                Promote
             </button>
             <button onClick={() => onDismiss(feed.id)} disabled={actionId === feed.id} className="btn-danger flex-1 py-1.5 px-2 text-xs flex justify-center items-center gap-1">
                {actionId === feed.id ? <Loader2 className="w-3 h-3 animate-spin" /> : <XCircle className="w-3 h-3" />}
                Dismiss
             </button>
          </div>
        </div>
      </div>
    </div>
  );
}
