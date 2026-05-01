const express = require('express');
const router = express.Router();
const supabase = require('../lib/supabase');
const { verifyReport, detectDisasterType, detectSeverity } = require('../lib/aiVerification');
const { sendPushToAll } = require('../lib/webpush');

const RATE_WINDOW_MS = 10 * 60 * 1000;
const RATE_MAX_REPORTS = 5;
const DUP_WINDOW_MS = 5 * 60 * 1000;
const DUP_RADIUS_KM = 0.5;

const rateBuckets = new Map();

function getClientIp(req) {
  const xf = req.headers['x-forwarded-for'];
  if (typeof xf === 'string' && xf.length > 0) return xf.split(',')[0].trim();
  return req.ip;
}

function allowRateLimit(key) {
  const now = Date.now();
  const bucket = rateBuckets.get(key) || [];
  const recent = bucket.filter((ts) => now - ts < RATE_WINDOW_MS);
  recent.push(now);
  rateBuckets.set(key, recent);
  return recent.length <= RATE_MAX_REPORTS;
}

function normalizeText(value) {
  return `${value || ''}`.toLowerCase().replace(/\s+/g, ' ').trim();
}

function distanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

// POST /api/reports — citizen submits report
router.post('/reports', async (req, res) => {
  try {
    const { submitted_by, title, description, media_url, latitude, longitude, reporter_email, otp_verified } = req.body;

    const ip = getClientIp(req);
    const rateKey = submitted_by || reporter_email || ip;
    if (!allowRateLimit(rateKey)) {
      return res.status(429).json({ error: 'Too many report submissions. Please try again later.' });
    }

    if (!title) {
      return res.status(400).json({ error: 'Title is required' });
    }

    if (!reporter_email || otp_verified !== true) {
      return res.status(403).json({ error: 'Email OTP verification is required before submission' });
    }

    const insertPayload = {
      submitted_by: submitted_by || null,
      title,
      description,
      media_url: media_url || null,
      latitude: latitude || null,
      longitude: longitude || null,
      reporter_email,
      otp_verified: true
    };

    try {
      const cutoffIso = new Date(Date.now() - DUP_WINDOW_MS).toISOString();
      const normTitle = normalizeText(title);
      const normDesc = normalizeText(description);

      let query = supabase
        .from('citizen_reports')
        .select('id, title, description, latitude, longitude, created_at, reporter_email, submitted_by')
        .gte('created_at', cutoffIso)
        .limit(25);

      if (submitted_by) query = query.eq('submitted_by', submitted_by);
      else if (reporter_email) query = query.eq('reporter_email', reporter_email);

      const { data: recentMine, error: dupErr } = await query;
      if (!dupErr && Array.isArray(recentMine) && recentMine.length > 0) {
        const isDup = recentMine.some((r) => {
          const t = normalizeText(r.title);
          const d = normalizeText(r.description);
          const textSimilar = (t && normTitle && t === normTitle) || (d && normDesc && d === normDesc);
          if (!textSimilar) return false;
          if (latitude != null && longitude != null && r.latitude != null && r.longitude != null) {
            const dist = distanceKm(Number(latitude), Number(longitude), Number(r.latitude), Number(r.longitude));
            return Number.isFinite(dist) && dist <= DUP_RADIUS_KM;
          }
          return true;
        });

        if (isDup) {
          return res.status(409).json({ error: 'Duplicate report detected. Please wait a few minutes before submitting again.' });
        }
      }
    } catch (dupCheckErr) {
      console.warn('Duplicate check warning:', dupCheckErr);
    }

    let { data, error } = await supabase
      .from('citizen_reports')
      .insert([insertPayload])
      .select();

    if (error && /reporter_email|otp_verified|column/i.test(error.message || '')) {
      const { reporter_email: _email, otp_verified: _verified, ...legacyPayload } = insertPayload;
      const retry = await supabase
        .from('citizen_reports')
        .insert([legacyPayload])
        .select();
      data = retry.data;
      error = retry.error;
    }

    if (error && /foreign key|submitted_by|profiles|violates/i.test(error.message || '')) {
      const retryPayload = { ...insertPayload, submitted_by: null };
      let retry = await supabase
        .from('citizen_reports')
        .insert([retryPayload])
        .select();

      if (retry.error && /reporter_email|otp_verified|column/i.test(retry.error.message || '')) {
        const { reporter_email: _email, otp_verified: _verified, ...legacyPayload } = retryPayload;
        retry = await supabase
          .from('citizen_reports')
          .insert([legacyPayload])
          .select();
      }

      data = retry.data;
      error = retry.error;
    }

    if (error) {
      console.error('Report create error:', error);
      return res.status(500).json({ error: error.message });
    }

    // Run AI verification scoring
    const report = { ...data[0], reporter_email, otp_verified: true };
    let aiResult = { score: 50, flags: [] };
    try {
      aiResult = await verifyReport(report);
    } catch (aiErr) {
      console.error('AI verification error:', aiErr);
    }

    // Update report with AI scores
    await supabase
      .from('citizen_reports')
      .update({ ai_score: aiResult.score, ai_flags: aiResult.flags })
      .eq('id', report.id);

    res.status(201).json({
      message: 'Report submitted',
      data: { ...report, ai_score: aiResult.score, ai_flags: aiResult.flags }
    });
  } catch (err) {
    console.error('Report error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// GET /api/reports — admin fetches all pending reports
router.get('/reports', async (req, res) => {
  try {
    const status = req.query.status || 'pending';

    let query = supabase
      .from('citizen_reports')
      .select('*')
      .order('created_at', { ascending: false });
    if (status !== 'all') query = query.eq('status', status);
    const { data, error } = await query;

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    const withRecommendations = (data || []).map((r) => {
      const flags = Array.isArray(r.ai_flags) ? r.ai_flags : [];
      const hasMultiSource = flags.some((f) => f && f.type === 'multi_source');
      const credibility = typeof r.ai_score === 'number' ? r.ai_score : null;
      return {
        ...r,
        recommended_alert: (credibility != null && credibility > 80) || hasMultiSource,
      };
    });

    res.json(withRecommendations);
  } catch (err) {
    console.error('Fetch reports error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// PATCH /api/reports/:id — admin verifies or rejects a report
router.patch('/reports/:id', async (req, res) => {
  try {
    const { id } = req.params;
    const { status } = req.body;

    if (!status || !['verified', 'rejected'].includes(status)) {
      return res.status(400).json({ error: 'Status must be "verified" or "rejected"' });
    }

    const { data, error } = await supabase
      .from('citizen_reports')
      .update({ status })
      .eq('id', id)
      .select();

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    if (!data || data.length === 0) {
      return res.status(404).json({ error: 'Report not found' });
    }

    let promotedAlert = null;
    if (status === 'verified') {
      const report = data[0];
      const text = `${report.title || ''} ${report.description || ''}`;
      const severity = detectSeverity(report.ai_score || 30, text);
      const { data: alertData, error: alertError } = await supabase
        .from('alerts')
        .insert([{
          title: report.title,
          description: report.description || 'Verified citizen report',
          type: detectDisasterType(text),
          severity,
          latitude: report.latitude || 19.0760,
          longitude: report.longitude || 72.8777,
          geo_zone: { source: 'citizen_report', report_id: report.id, reporter_email: report.reporter_email },
          verified: true,
          status: 'active'
        }])
        .select();

      if (alertError) {
        return res.status(500).json({ error: alertError.message });
      }

      promotedAlert = alertData?.[0] || null;
      if (promotedAlert?.severity === 'critical') {
        const sentCount = await sendPushToAll(promotedAlert);
        await supabase.from('notification_log').insert([{ alert_id: promotedAlert.id, recipients_count: sentCount }]);
      }
    }

    res.json({ message: `Report ${status}`, data: data[0], promoted_alert: promotedAlert });
  } catch (err) {
    console.error('Update report error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

// DELETE /api/reports/:id — admin deletes a report
router.delete('/reports/:id', async (req, res) => {
  try {
    const { id } = req.params;

    const { data, error } = await supabase
      .from('citizen_reports')
      .delete()
      .eq('id', id)
      .select();

    if (error) {
      return res.status(500).json({ error: error.message });
    }

    if (!data || data.length === 0) {
      return res.status(404).json({ error: 'Report not found' });
    }

    res.json({ message: 'Report deleted', data: data[0] });
  } catch (err) {
    console.error('Delete report error:', err);
    res.status(500).json({ error: 'Internal server error' });
  }
});

module.exports = router;
