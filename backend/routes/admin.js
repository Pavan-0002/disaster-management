const express = require('express');
const router = express.Router();
const supabase = require('../lib/supabase');
const { sendPushToAll } = require('../lib/webpush');

// GET /api/admin/stats — dashboard statistics
router.get('/admin/stats', async (req, res) => {
  try {
    // Active alerts count
    const { count: activeAlerts } = await supabase
      .from('alerts')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'active');

    // Critical alerts count
    const { count: criticalAlerts } = await supabase
      .from('alerts')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'active')
      .eq('severity', 'critical');

    // Pending reports count
    const { count: pendingReports } = await supabase
      .from('citizen_reports')
      .select('*', { count: 'exact', head: true })
      .eq('status', 'pending');

    // Total reports
    const { count: totalReports } = await supabase
      .from('citizen_reports')
      .select('*', { count: 'exact', head: true });

    // Total users
    const { count: totalUsers } = await supabase
      .from('profiles')
      .select('*', { count: 'exact', head: true });

    // Alerts by type
    const { data: alertsByType } = await supabase
      .from('alerts')
      .select('type')
      .eq('status', 'active');

    const typeCounts = {};
    (alertsByType || []).forEach(a => {
      typeCounts[a.type] = (typeCounts[a.type] || 0) + 1;
    });

    // Alerts by severity
    const { data: alertsBySeverity } = await supabase
      .from('alerts')
      .select('severity')
      .eq('status', 'active');

    const severityCounts = {};
    (alertsBySeverity || []).forEach(a => {
      severityCounts[a.severity] = (severityCounts[a.severity] || 0) + 1;
    });

    // Recent alerts (last 7 days timeline)
    const weekAgo = new Date(Date.now() - 7 * 86400000).toISOString();
    const { data: recentAlerts } = await supabase
      .from('alerts')
      .select('created_at, severity')
      .gte('created_at', weekAgo)
      .order('created_at', { ascending: true });

    // Group by day
    const timeline = {};
    (recentAlerts || []).forEach(a => {
      const day = new Date(a.created_at).toLocaleDateString('en-US', { weekday: 'short' });
      if (!timeline[day]) timeline[day] = { day, critical: 0, warning: 0, advisory: 0 };
      timeline[day][a.severity] = (timeline[day][a.severity] || 0) + 1;
    });

    res.json({
      activeAlerts: activeAlerts || 0,
      criticalAlerts: criticalAlerts || 0,
      pendingReports: pendingReports || 0,
      totalReports: totalReports || 0,
      totalUsers: totalUsers || 0,
      alertsByType: Object.entries(typeCounts).map(([name, value]) => ({ name, value })),
      alertsBySeverity: Object.entries(severityCounts).map(([name, value]) => ({ name, value })),
      timeline: Object.values(timeline),
    });
  } catch (err) {
    console.error('Stats error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/admin/broadcast — send mass alert to all users
router.post('/admin/broadcast', async (req, res) => {
  try {
    const { title, description, type, severity, latitude, longitude } = req.body;

    if (!title || !severity) {
      return res.status(400).json({ error: 'title and severity are required' });
    }

    // Create the alert
    const { data, error } = await supabase
      .from('alerts')
      .insert([{
        title,
        description: description || '',
        type: type || 'other',
        severity,
        latitude: latitude || 20.5937,
        longitude: longitude || 78.9629,
        verified: true,
        status: 'active'
      }])
      .select();

    if (error) {
      console.error('Alert insert error:', error);
      return res.status(500).json({ error: error.message });
    }

    if (!data || data.length === 0) {
      return res.status(500).json({ error: 'Failed to create alert' });
    }

    // Trigger push to ALL subscribers
    const sentCount = await sendPushToAll(data[0]);

    // Log notification (don't fail broadcast if this fails)
    try {
      await supabase.from('notification_log').insert([{
        alert_id: data[0].id,
        recipients_count: sentCount
      }]);
    } catch (logErr) {
      console.error('Notification log error:', logErr);
    }

    res.status(201).json({
      message: 'Broadcast sent',
      data: data[0],
      notifications_sent: sentCount
    });
  } catch (err) {
    console.error('Broadcast error:', err);
    res.status(500).json({ error: err.message || 'Internal server error' });
  }
});

// GET /api/admin/flagged — flagged/AI-scored reports
router.get('/admin/flagged', async (req, res) => {
  try {
    const { data, error } = await supabase
      .from('citizen_reports')
      .select('*')
      .order('created_at', { ascending: false });

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    res.json(data || []);
  } catch (err) {
    console.error('Flagged reports error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
