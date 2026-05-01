const express = require('express');
const router = express.Router();
const supabase = require('../lib/supabase');
const { detectDisasterType, detectSeverity } = require('../lib/aiVerification');
const { sendPushToAll } = require('../lib/webpush');

// GET /api/feeds — returns latest aggregated items sorted by credibility score
router.get('/feeds', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('aggregated_feeds')
      .select('*')
      .eq('promoted_to_alert', false)
      .order('credibility_score', { ascending: false })
      .order('created_at', { ascending: false })
      .limit(100);

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    const indiaOnly = (data || []).filter(item => {
      const text = `${item.title || ''} ${item.summary || ''} ${item.location_name || ''}`.toLowerCase();
      const isIndia = text.includes('india') || text.includes('mumbai') || text.includes('maharashtra');
      const isDisaster = ['flood', 'fire', 'earthquake', 'cyclone', 'landslide'].some(keyword => text.includes(keyword));
      return isIndia && isDisaster;
    });

    res.json(indiaOnly.slice(0, 50));
  } catch (err) {
    console.error('Feeds error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/feeds/:id/promote — admin promotes a feed item into an official verified alert
router.post('/feeds/:id/promote', async (req, res) => {
  try {
    const { id } = req.params;

    // Get the feed item
    const { data: feedData, error: fetchError } = await supabase
      .from('aggregated_feeds')
      .select('*')
      .eq('id', id)
      .single();

    if (fetchError || !feedData) {
      return res.status(404).json({ error: 'Feed item not found' });
    }

    const severity = detectSeverity(feedData.credibility_score, `${feedData.title} ${feedData.summary || ''}`);
    const coordinates = feedData.location_name?.toLowerCase().includes('mumbai')
      ? { latitude: 19.0760, longitude: 72.8777 }
      : feedData.location_name?.toLowerCase().includes('maharashtra')
        ? { latitude: 19.7515, longitude: 75.7139 }
        : { latitude: 20.5937, longitude: 78.9629 };

    // Insert into alerts table
    const { data: alertData, error: insertError } = await supabase
      .from('alerts')
      .insert([{
        title: feedData.title,
        description: feedData.summary + `\n\nSource: ${feedData.source_url}`,
        type: feedData.disaster_type || detectDisasterType(`${feedData.title} ${feedData.summary || ''}`),
        severity,
        latitude: coordinates.latitude,
        longitude: coordinates.longitude,
        geo_zone: { source: 'aggregated_feed', feed_id: feedData.id, location_name: feedData.location_name },
        verified: true,
        status: 'active'
      }])
      .select();

    if (insertError) {
      return res.status(500).json({ error: insertError.message });
    }

    // Mark as promoted
    const { error: updateError } = await supabase
      .from('aggregated_feeds')
      .update({ promoted_to_alert: true })
      .eq('id', id);

    if (updateError) {
      return res.status(500).json({ error: updateError.message });
    }

    const promotedAlert = alertData?.[0] || null;
    let notificationsSent = 0;
    if (promotedAlert?.severity === 'critical') {
      notificationsSent = await sendPushToAll(promotedAlert);
      await supabase.from('notification_log').insert([{ alert_id: promotedAlert.id, recipients_count: notificationsSent }]);
    }

    res.status(200).json({ message: 'Promoted to alert successfully', data: promotedAlert, notifications_sent: notificationsSent });
  } catch (err) {
    console.error('Promote error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /api/feeds/:id — admin dismisses/removes a feed item
router.delete('/feeds/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { error } = await supabase
      .from('aggregated_feeds')
      .delete()
      .eq('id', id);

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    res.status(200).json({ message: 'Feed item dismissed' });
  } catch (err) {
    console.error('Dismiss error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
