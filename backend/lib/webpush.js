const webpush = require('web-push');
const supabase = require('./supabase');

webpush.setVapidDetails(
  process.env.VAPID_EMAIL || 'mailto:admin@crisisnet.app',
  process.env.VAPID_PUBLIC_KEY,
  process.env.VAPID_PRIVATE_KEY
);

const { sendSmsToAll } = require('./sms');

async function sendPushToAll(alertData) {
  // Trigger SMS sending first; it has its own logic for 'critical'/'high' and confidence rules
  // sendSmsToAll returns 0 (fire-and-forget), not a Promise, so don't await/catch it
  sendSmsToAll(alertData);

  try {
    if (alertData.severity !== 'critical') {
      console.log('Skipping push: only critical alerts trigger browser notifications');
      return 0;
    }

    const { data, error } = await supabase
      .from('push_subscriptions')
      .select('subscription');

    if (error) {
      console.error('Error fetching subscriptions:', error);
      return 0;
    }

    if (!data || data.length === 0) {
      console.log('No push subscriptions found');
      return 0;
    }

    const disasterEmoji = {
      flood: '🌊', earthquake: '⚡', fire: '🔥',
      cyclone: '🌀', landslide: '⛰️', other: '🚨'
    };

    const emoji = disasterEmoji[alertData.type] || '🚨';
    const payload = JSON.stringify({
      id: alertData.id,
      title: `${emoji} ${alertData.severity?.toUpperCase()}: ${alertData.title}`,
      body: alertData.description || `${(alertData.type || 'Disaster').toUpperCase()} alert issued — check the map now.`,
      severity: alertData.severity || 'advisory',
      url: '/',
    });

    let sent = 0;
    const promises = data.map(async (row) => {
      if (!row.subscription) return;
      try {
        await webpush.sendNotification(row.subscription, payload);
        sent++;
      } catch (err) {
        if (err.statusCode === 410 || err.statusCode === 404) {
          // Subscription expired — clean it up
          await supabase
            .from('push_subscriptions')
            .delete()
            .eq('subscription->endpoint', row.subscription.endpoint);
        } else {
          console.error('Push send error:', err.statusCode || err.message);
        }
      }
    });

    await Promise.allSettled(promises);
    console.log(`Push notifications sent: ${sent}/${data.length}`);
    return sent;
  } catch (err) {
    console.error('sendPushToAll error:', err);
    return 0;
  }
}

module.exports = { webpush, sendPushToAll };
