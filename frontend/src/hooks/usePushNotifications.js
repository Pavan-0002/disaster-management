function urlBase64ToUint8Array(base64String) {
  const padding = '='.repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, '+').replace(/_/g, '/');
  const rawData = atob(base64);
  const outputArray = new Uint8Array(rawData.length);
  for (let i = 0; i < rawData.length; ++i) {
    outputArray[i] = rawData.charCodeAt(i);
  }
  return outputArray;
}

export async function subscribeToPush(backendUrl) {
  try {
    if (!('serviceWorker' in navigator) || !('PushManager' in window)) {
      console.warn('Push notifications not supported in this browser');
      return false;
    }

    const registration = await navigator.serviceWorker.ready;

    const permission = await Notification.requestPermission();
    if (permission !== 'granted') {
      console.warn('Push notification permission denied');
      return false;
    }

    const vapidKey = import.meta.env.VITE_VAPID_PUBLIC_KEY;
    if (!vapidKey) {
      console.error('VITE_VAPID_PUBLIC_KEY is not configured');
      return false;
    }

    // Unsubscribe any existing subscription first (handles VAPID key rotation)
    const existingSub = await registration.pushManager.getSubscription();
    if (existingSub) {
      await existingSub.unsubscribe();
      console.log('Unsubscribed old push subscription');
    }

    // Subscribe with current VAPID key
    const subscription = await registration.pushManager.subscribe({
      userVisibleOnly: true,
      applicationServerKey: urlBase64ToUint8Array(vapidKey),
    });

    // Save subscription to backend
    const res = await fetch(`${backendUrl}/api/subscribe`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(subscription),
    });

    if (!res.ok) {
      console.error('Failed to save push subscription on server:', await res.text());
      return false;
    }

    console.log('✅ Push notifications subscribed successfully');
    return true;
  } catch (err) {
    console.error('Push subscription error:', err);
    return false;
  }
}

export async function checkPushPermission() {
  if (!('Notification' in window)) return 'unsupported';
  return Notification.permission;
}

export async function unsubscribeFromPush() {
  try {
    if (!('serviceWorker' in navigator)) return;
    const registration = await navigator.serviceWorker.ready;
    const sub = await registration.pushManager.getSubscription();
    if (sub) {
      await sub.unsubscribe();
      console.log('Unsubscribed from push notifications');
    }
  } catch (err) {
    console.error('Unsubscribe error:', err);
  }
}
