import { useState } from 'react';
import { Bell, BellRing, Check } from 'lucide-react';
import { subscribeToPush, checkPushPermission } from '../hooks/usePushNotifications';
import toast from 'react-hot-toast';

const BACKEND_URL = import.meta.env.VITE_BACKEND_URL || 'http://localhost:5000';

export default function NotificationBell() {
  const [subscribed, setSubscribed] = useState(false);
  const [loading, setLoading] = useState(false);

  const handleSubscribe = async () => {
    setLoading(true);
    try {
      const permission = await checkPushPermission();
      if (permission === 'denied') {
        toast.error('Notifications blocked. Please enable in browser settings.');
        return;
      }

      const success = await subscribeToPush(BACKEND_URL);
      if (success) {
        setSubscribed(true);
        toast.success('Push notifications enabled!', {
          icon: '🔔',
          style: {
            background: '#161b22',
            color: '#c9d1d9',
            border: '1px solid #21262d',
          },
        });
      } else {
        toast.error('Failed to enable notifications');
      }
    } catch (err) {
      toast.error('Notification setup failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <button
      onClick={handleSubscribe}
      disabled={subscribed || loading}
      className={`relative p-2.5 rounded-xl transition-all duration-300 ${
        subscribed
          ? 'bg-advisory-bg text-advisory cursor-default'
          : 'hover:bg-dark-800 text-dark-400 hover:text-accent'
      }`}
      title={subscribed ? 'Notifications active' : 'Enable push notifications'}
    >
      {loading ? (
        <div className="w-5 h-5 border-2 border-accent border-t-transparent rounded-full animate-spin" />
      ) : subscribed ? (
        <>
          <BellRing className="w-5 h-5" />
          <span className="absolute -top-0.5 -right-0.5 w-3 h-3 bg-advisory rounded-full border-2 border-dark-900">
            <Check className="w-2 h-2 text-dark-900 absolute top-0 left-0" />
          </span>
        </>
      ) : (
        <>
          <Bell className="w-5 h-5" />
          <span className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 bg-critical rounded-full border-2 border-dark-900 animate-pulse" />
        </>
      )}
    </button>
  );
}
