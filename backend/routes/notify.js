const express = require('express');
const router = express.Router();
const supabase = require('../lib/supabase');
const { sendPushToAll } = require('../lib/webpush');

// POST /api/notify — manually trigger push notification for an alert
router.post('/notify', async (req, res) => {
  try {
    const { alert_id } = req.body;

    if (!alert_id) {
      return res.status(400).json({ error: 'alert_id is required' });
    }

    const { data: alert, error } = await supabase
      .from('alerts')
      .select('*')
      .eq('id', alert_id)
      .single();

    if (error || !alert) {
      return res.status(404).json({ error: 'Alert not found' });
    }

    const sentCount = await sendPushToAll(alert);

    await supabase.from('notification_log').insert([{
      alert_id: alert.id,
      recipients_count: sentCount
    }]);

    res.json({ message: 'Notifications sent', recipients_count: sentCount });
  } catch (err) {
    console.error('Notify error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// POST /api/notify/sms — Opt-in or opt-out of SMS notifications
const { toggleSubscription, isValidPhone, getSmsLogs } = require('../lib/sms');

const endpointRateLimits = new Map();

router.post('/notify/sms', async (req, res) => {
  // Rate limiting to prevent abuse
  const ip = req.ip || req.connection.remoteAddress;
  const now = Date.now();
  const limitWindow = 60000; // 1 minute
  const maxRequests = 5;

  if (!endpointRateLimits.has(ip)) {
    endpointRateLimits.set(ip, []);
  }

  const timestamps = endpointRateLimits.get(ip).filter(t => now - t < limitWindow);
  timestamps.push(now);
  endpointRateLimits.set(ip, timestamps);

  if (timestamps.length > maxRequests) {
    return res.status(429).json({ error: 'Too many requests. Please wait a minute and try again.' });
  }

  try {
    const { phone, action } = req.body;
    
    if (!phone || !['opt-in', 'opt-out'].includes(action)) {
      return res.status(400).json({ error: 'Valid phone and action (opt-in/opt-out) are required' });
    }

    if (!isValidPhone(phone)) {
      return res.status(400).json({ error: 'Invalid phone number format. Must be E.164 (e.g. +1234567890)' });
    }

    const subscribers = await toggleSubscription(phone, action);
    res.json({ 
      message: `Successfully processed ${action} for ${phone}`,
      subscribers_count: subscribers.length 
    });
  } catch (err) {
    console.error('SMS Notify error:', err);
    res.status(500).json({ error: err.message || 'Internal server error' });
  }
});

// POST /api/notify/sms/webhook — Twilio webhook to receive incoming SMS
router.post('/notify/sms/webhook', async (req, res) => {
  try {
    const { Body, From } = req.body;

    if (!Body || !From) {
      return res.status(400).send('Missing Body or From');
    }

    const message = Body.trim().toLowerCase();
    const phone = From;

    let action = null;
    if (message === 'start' || message === 'subscribe' || message === 'yes') {
      action = 'opt-in';
    } else if (message === 'stop' || message === 'unsubscribe' || message === 'no') {
      action = 'opt-out';
    }

    if (action) {
      await toggleSubscription(phone, action);
      const responseText = action === 'opt-in'
        ? '✅ You have subscribed to disaster alerts. Reply STOP to unsubscribe.'
        : '❌ You have unsubscribed from disaster alerts. Reply START to resubscribe.';
      
      res.type('text/xml');
      res.send(`<Response><Message>${responseText}</Message></Response>`);
    } else {
      res.type('text/xml');
      res.send(`<Response><Message>Reply START to subscribe or STOP to unsubscribe from disaster alerts.</Message></Response>`);
    }
  } catch (err) {
    console.error('Twilio webhook error:', err);
    res.status(500).send('Error');
  }
});

// GET /api/notify/sms/subscribers — List current SMS subscribers
router.get('/notify/sms/subscribers', async (req, res) => {
  try {
    const { data, error } = await supabase.from('sms_subscribers').select('*').eq('status', 'opt-in');
    if (error) throw error;
    res.json({ subscribers: data || [], count: (data || []).length });
  } catch (err) {
    // Fallback: read from JSON file
    const fs = require('fs');
    const path = require('path');
    const dbPath = path.join(__dirname, '..', 'sms_subscribers.json');
    let fallback = [];
    try {
      if (fs.existsSync(dbPath)) {
        const raw = JSON.parse(fs.readFileSync(dbPath, 'utf8'));
        fallback = (raw.subscribers || []).map(phone => ({ phone, status: 'opt-in' }));
      }
    } catch (e) {}
    res.json({ subscribers: fallback, count: fallback.length, source: 'fallback_json' });
  }
});

// GET /api/notify/sms/test — Test Twilio configuration
router.get('/notify/sms/test', async (req, res) => {
  try {
    const TWILIO_SID = process.env.TWILIO_SID;
    const TWILIO_AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN;
    const TWILIO_PHONE = process.env.TWILIO_PHONE;

    res.json({
      twilio_configured: !!(TWILIO_SID && TWILIO_AUTH_TOKEN && TWILIO_PHONE),
      twilio_sid: TWILIO_SID ? `${TWILIO_SID.substring(0, 8)}...` : 'NOT SET',
      twilio_phone: TWILIO_PHONE || 'NOT SET',
      auth_token_set: !!TWILIO_AUTH_TOKEN,
      message: TWILIO_SID && TWILIO_AUTH_TOKEN && TWILIO_PHONE
        ? 'Twilio is configured. Use POST /api/notify/sms/send-test to send a test SMS.'
        : 'Twilio credentials not configured in backend .env'
    });
  } catch (err) {
    res.status(500).json({ error: err.message });
  }
});

// POST /api/notify/sms/send-test — Send a direct test SMS (for debugging)
router.post('/notify/sms/send-test', async (req, res) => {
  try {
    const { phone } = req.body;
    if (!phone) {
      return res.status(400).json({ error: 'Phone number required (E.164 format, e.g. +919876543210)' });
    }

    const TWILIO_SID = process.env.TWILIO_SID;
    const TWILIO_AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN;
    const TWILIO_PHONE = process.env.TWILIO_PHONE;

    if (!TWILIO_SID || !TWILIO_AUTH_TOKEN || !TWILIO_PHONE) {
      return res.status(500).json({ error: 'Twilio credentials not configured' });
    }

    const auth = Buffer.from(`${TWILIO_SID}:${TWILIO_AUTH_TOKEN}`).toString('base64');
    const message = '🧪 Test from CrisisNet: Your SMS system is working!';

    const response = await fetch(`https://api.twilio.com/2010-04-01/Accounts/${TWILIO_SID}/Messages.json`, {
      method: 'POST',
      headers: {
        'Authorization': `Basic ${auth}`,
        'Content-Type': 'application/x-www-form-urlencoded'
      },
      body: new URLSearchParams({
        From: TWILIO_PHONE,
        To: phone,
        Body: message
      })
    });

    const result = await response.json();
    if (result.error_code || result.status === 'failed') {
      return res.status(500).json({ error: result.error_message || 'SMS failed', twilio: result });
    }

    res.json({ message: 'Test SMS sent successfully', sid: result.sid, to: phone });
  } catch (err) {
    console.error('Test SMS error:', err.message);
    res.status(500).json({ error: err.message });
  }
});

// GET /api/notify/sms/logs — Simple Admin HTML View
router.get('/notify/sms/logs', async (req, res) => {
  try {
    const logs = await getSmsLogs();
    
    let html = `
      <!DOCTYPE html>
      <html>
      <head>
        <title>Admin SMS Logs</title>
        <style>
          body { font-family: system-ui, sans-serif; background: #0d1117; color: #c9d1d9; padding: 20px; }
          table { width: 100%; border-collapse: collapse; margin-top: 20px; }
          th, td { padding: 12px; text-align: left; border-bottom: 1px solid #30363d; }
          th { background-color: #161b22; }
          .sent { color: #3fb950; }
          .failed { color: #f85149; }
        </style>
      </head>
      <body>
        <h2>📡 SMS Delivery Logs</h2>
        <table>
          <tr>
            <th>Timestamp</th>
            <th>Phone</th>
            <th>Alert ID</th>
            <th>Status</th>
          </tr>
    `;

    if (logs.length === 0) {
      html += `<tr><td colspan="4" style="text-align: center; color: #8b949e;">No logs found</td></tr>`;
    } else {
      logs.forEach(log => {
        const date = new Date(log.timestamp).toLocaleString();
        const statusClass = log.status === 'sent' ? 'sent' : 'failed';
        html += `
          <tr>
            <td>${date}</td>
            <td>${log.phone}</td>
            <td><code>${log.alert_id}</code></td>
            <td class="${statusClass}"><b>${log.status.toUpperCase()}</b></td>
          </tr>
        `;
      });
    }

    html += `</table></body></html>`;
    res.send(html);
  } catch (err) {
    res.status(500).send('Error loading logs');
  }
});

module.exports = router;
