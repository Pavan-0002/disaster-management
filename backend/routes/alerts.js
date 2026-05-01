const express = require('express');
const router = express.Router();
const supabase = require('../lib/supabase');
const { sendPushToAll } = require('../lib/webpush');

// POST /api/alerts — agency publishes alert, triggers push
router.post('/alerts', async (req, res) => {
  try {
    const { title, description, type, severity, latitude, longitude, geo_zone, issued_by } = req.body;

    if (!title || !severity || latitude == null || longitude == null) {
      return res.status(400).json({ error: 'Missing required fields: title, severity, latitude, longitude' });
    }

    const { data, error } = await supabase
      .from('alerts')
      .insert([{
        title,
        description,
        type: type || 'other',
        severity,
        latitude,
        longitude,
        geo_zone: geo_zone || null,
        issued_by: issued_by || null,
        verified: true,
        status: 'active'
      }])
      .select();

    if (error) {
      console.error('Alert create error:', error);
      return res.status(500).json({ error: error.message });
    }

    // Trigger push notifications
    const alertData = data[0];
    const sentCount = await sendPushToAll(alertData);

    // Log notification
    await supabase.from('notification_log').insert([{
      alert_id: alertData.id,
      recipients_count: sentCount
    }]);

    res.status(201).json({ message: 'Alert published', data: alertData, notifications_sent: sentCount });
  } catch (err) {
    console.error('Alert error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/alerts — fetch all active alerts
router.get('/alerts', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('alerts')
      .select('*')
      .eq('status', 'active')
      .order('created_at', { ascending: false });

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    res.json(data);
  } catch (err) {
    console.error('Fetch alerts error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /api/alerts/:id — delete an alert (admin use)
router.delete('/alerts/:id', async (req, res) => {
  try {
    const { id } = req.params;
    if (!id) return res.status(400).json({ error: 'Missing alert id' });

    // Soft delete to avoid FK constraint issues (e.g., notification_log references alerts)
    const { error } = await supabase
      .from('alerts')
      .update({ status: 'resolved' })
      .eq('id', id);

    if (error) {
      console.error('Alert delete error:', error);
      return res.status(500).json({ error: error.message });
    }

    res.json({ message: 'Alert deleted', id });
  } catch (err) {
    console.error('Alert delete error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
