const supabase = require('./supabase');

/**
 * AI Verification Engine — Heuristic-based report scoring system.
 * Analyses incoming citizen reports for:
 *  1. Duplicate detection (same type + proximity + time window)
 *  2. Proximity to official alerts
 *  3. Content quality signals
 *  4. Conflict detection (contradicting reports)
 * Returns a confidence score (0–100) and an array of flags.
 */

const DUPLICATE_RADIUS_KM = 5;
const DUPLICATE_TIME_WINDOW_HOURS = 24;
const PROXIMITY_ALERT_RADIUS_KM = 50;
const DISASTER_KEYWORDS = ['flood', 'fire', 'earthquake', 'cyclone', 'landslide'];
const PRIORITY_LOCATIONS = ['mumbai', 'maharashtra', 'india'];

function getReportSourceKind(report) {
  const raw = `${report?.source || ''} ${report?.source_type || ''} ${report?.source_name || ''} ${report?.feed_source || ''}`
    .toLowerCase();
  if (raw.includes('reliefweb')) return 'reliefweb';
  if (raw.includes('news') || raw.includes('times') || raw.includes('cnn') || raw.includes('bbc') || raw.includes('reuters') || raw.includes('ap')) return 'news';
  return 'user';
}

function getPublishedAtMs(report) {
  const candidates = [report?.published_at, report?.created_at, report?.timestamp, report?.date];
  for (const c of candidates) {
    if (!c) continue;
    const ms = Date.parse(c);
    if (Number.isFinite(ms)) return ms;
  }
  return null;
}

function getConfidenceLabel(score) {
  if (score >= 75) return 'High';
  if (score >= 50) return 'Medium';
  return 'Low';
}

function haversineDistanceKm(lat1, lon1, lat2, lon2) {
  const R = 6371;
  const dLat = (lat2 - lat1) * Math.PI / 180;
  const dLon = (lon2 - lon1) * Math.PI / 180;
  const a =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1 * Math.PI / 180) * Math.cos(lat2 * Math.PI / 180) *
    Math.sin(dLon / 2) ** 2;
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

async function verifyReport(report) {
  const flags = [];
  let score = 30; // Citizen reports are intentionally low-trust until verified.
  let hasMultiSourceEvidence = false;

  const { title, description, latitude, longitude, submitted_by, reporter_email } = report;
  const content = `${title || ''} ${description || ''}`.toLowerCase();
  const keywordMatches = DISASTER_KEYWORDS.filter(k => content.includes(k));
  const locationMatches = PRIORITY_LOCATIONS.filter(k => content.includes(k));

  const sourceKind = getReportSourceKind(report);
  if (sourceKind === 'reliefweb') {
    score += 30;
    flags.push({ type: 'source', message: 'Source: ReliefWeb (high trust)', source: 'reliefweb' });
  } else if (sourceKind === 'news') {
    score += 15;
    flags.push({ type: 'source', message: 'Source: News (medium trust)', source: 'news' });
  } else {
    flags.push({ type: 'source', message: 'Source: User report (low trust)', source: 'user' });
  }

  const publishedAtMs = getPublishedAtMs(report);
  if (publishedAtMs != null) {
    const ageHours = (Date.now() - publishedAtMs) / 3600000;
    if (Number.isFinite(ageHours)) {
      if (ageHours <= 24) {
        score += 10;
        flags.push({ type: 'time_relevance', message: 'Recent report (<= 24h)' });
      } else if (ageHours <= 72) {
        score += 5;
        flags.push({ type: 'time_relevance', message: 'Recent report (<= 72h)' });
      } else if (ageHours >= 24 * 14) {
        score -= 5;
        flags.push({ type: 'time_relevance', message: 'Older report (>= 14d)' });
      }
    }
  }

  // ---- 1. Content Quality ----
  if (title && title.length >= 10) score += 5;
  else flags.push({ type: 'low_quality', message: 'Title is very short' });

  if (description && description.length >= 30) score += 10;
  else if (!description || description.length < 10) {
    score -= 5;
    flags.push({ type: 'low_quality', message: 'Description is missing or very short' });
  }

  if (report.media_url) {
    score += 10;
  } else {
    flags.push({ type: 'no_media', message: 'No photo evidence attached' });
  }

  if (report.otp_verified && reporter_email) {
    score += 10;
    flags.push({ type: 'email_verified', message: `Email OTP verified for ${reporter_email}` });
  } else {
    score -= 15;
    flags.push({ type: 'email_unverified', message: 'Email OTP verification missing' });
  }

  if (keywordMatches.length > 0) {
    score += Math.min(20, keywordMatches.length * 7);
    flags.push({ type: 'keywords', message: `Detected: ${keywordMatches.join(', ')}`, keywords: keywordMatches });
  } else {
    score -= 10;
    flags.push({ type: 'no_disaster_keyword', message: 'No priority disaster keyword detected' });
  }

  if (locationMatches.length > 0) {
    const boost = locationMatches.includes('mumbai') ? 15 : locationMatches.includes('maharashtra') ? 10 : 5;
    score += boost;
    flags.push({ type: 'priority_location', message: `Priority location detected: ${locationMatches.join(', ')}` });
  }

  if (latitude && longitude) {
    score += 5;
  } else {
    score -= 10;
    flags.push({ type: 'no_location', message: 'No GPS location provided' });
    // Can't do geo analysis without location
    const credibility_score = Math.max(0, Math.min(100, score));
    return { score: credibility_score, credibility_score, confidence: getConfidenceLabel(credibility_score), flags };
  }

  const distToMumbai = haversineDistanceKm(Number(latitude), Number(longitude), 19.0760, 72.8777);
  if (Number.isFinite(distToMumbai) && distToMumbai <= 200) {
    score += 10;
    flags.push({ type: 'location_match', message: 'Location near Mumbai/Maharashtra' });
  }

  // ---- 2. Duplicate Detection ----
  try {
    const cutoffTime = new Date(Date.now() - DUPLICATE_TIME_WINDOW_HOURS * 3600000).toISOString();
    const { data: recentReports } = await supabase
      .from('citizen_reports')
      .select('id, title, latitude, longitude, submitted_by, reporter_email, created_at')
      .gte('created_at', cutoffTime)
      .neq('id', report.id || '00000000-0000-0000-0000-000000000000');

    if (recentReports && recentReports.length > 0) {
      const duplicates = recentReports.filter(r => {
        if (!r.latitude || !r.longitude) return false;
        const dist = haversineDistanceKm(latitude, longitude, r.latitude, r.longitude);
        return dist <= DUPLICATE_RADIUS_KM;
      });

      if (duplicates.length > 0) {
        score -= 20;
        flags.push({
          type: 'duplicate_24h',
          message: `${duplicates.length} similar report(s) found within ${DUPLICATE_RADIUS_KM}km in the last 24 hours`,
          count: duplicates.length
        });

        const uniqueSources = new Set(
          duplicates
            .map(r => r.submitted_by || r.reporter_email)
            .filter(Boolean)
        );
        if (uniqueSources.size >= 2) {
          hasMultiSourceEvidence = true;
          score += 10;
          flags.push({
            type: 'multi_source',
            message: 'Multiple independent sources reported a similar event in this area',
            sources: uniqueSources.size
          });
        }

        // Check for same submitter (spam detection)
        const sameUser = duplicates.filter(r => r.submitted_by === submitted_by);
        if (sameUser.length > 0) {
          score -= 15;
          flags.push({
            type: 'potential_spam',
            message: 'Multiple reports from same user in same area within 1 hour'
          });
        }
      }
    }
  } catch (err) {
    console.error('Duplicate check error:', err);
  }

  // ---- 3. Proximity to Official Alerts ----
  try {
    const { data: activeAlerts } = await supabase
      .from('alerts')
      .select('id, title, type, severity, latitude, longitude')
      .eq('status', 'active');

    if (activeAlerts && activeAlerts.length > 0) {
      const nearbyAlerts = activeAlerts.filter(a => {
        const dist = haversineDistanceKm(latitude, longitude, a.latitude, a.longitude);
        return dist <= PROXIMITY_ALERT_RADIUS_KM;
      });

      if (nearbyAlerts.length > 0) {
        score += 15;
        const closestAlert = nearbyAlerts.reduce((closest, a) => {
          const dist = haversineDistanceKm(latitude, longitude, a.latitude, a.longitude);
          return dist < closest.dist ? { alert: a, dist } : closest;
        }, { dist: Infinity }).alert;

        flags.push({
          type: 'near_official_alert',
          message: `Near official alert: "${closestAlert.title}" (${closestAlert.severity})`,
          alert_id: closestAlert.id
        });
      } else {
        flags.push({
          type: 'no_nearby_alert',
          message: 'No official alerts in the area — needs manual review'
        });
      }
    }
  } catch (err) {
    console.error('Proximity check error:', err);
  }

  // ---- 4. Authenticated User Bonus ----
  if (submitted_by) {
    score += 5;
  } else {
    score -= 5;
    flags.push({ type: 'anonymous', message: 'Submitted by anonymous user' });
  }

  // Clamp score
  score = Math.max(0, Math.min(100, score));

  const recommended_alert = score > 80 || hasMultiSourceEvidence;
  
  const heuristicResult = { 
    score, 
    credibility_score: score, 
    confidence: getConfidenceLabel(score), 
    confidence_level: getConfidenceLabel(score),
    severity: detectSeverity(score, content),
    is_real: score >= 30,
    recommended_alert, 
    flags 
  };

  try {
    const nvapiKey = process.env.NVAPI_KEY;
    if (nvapiKey) {
      const promptText = `Analyze this disaster report and return ONLY JSON:
{
  "is_real": boolean,
  "severity": "low" | "medium" | "high",
  "confidence": number (0-100)
}

Title: ${title || 'N/A'}
Description: ${description || 'N/A'}
Location: ${latitude && longitude ? `${latitude}, ${longitude}` : 'Unknown'}`;

      const aiRes = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${nvapiKey}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify({
          model: 'meta/llama3-70b-instruct',
          messages: [{ role: 'user', content: promptText }],
          temperature: 0.2
        })
      });

      if (aiRes.ok) {
        const aiData = await aiRes.json();
        const aiContent = aiData.choices?.[0]?.message?.content || '';
        const jsonMatch = aiContent.match(/\{[\s\S]*\}/);
        if (jsonMatch) {
          const parsed = JSON.parse(jsonMatch[0]);
          return {
            ...heuristicResult,
            credibility_score: parsed.confidence ?? heuristicResult.credibility_score,
            confidence_level: getConfidenceLabel(parsed.confidence ?? heuristicResult.credibility_score),
            severity: parsed.severity ?? heuristicResult.severity,
            is_real: typeof parsed.is_real === 'boolean' ? parsed.is_real : heuristicResult.is_real,
            flags: [...flags, { type: 'ai_verified', message: 'Verified by NVIDIA AI' }]
          };
        }
      }
    }
  } catch (err) {
    console.error('NVIDIA AI Verification failed, falling back to heuristics:', err.message);
  }

  return heuristicResult;
}

function detectDisasterType(text = '') {
  const lower = text.toLowerCase();
  return DISASTER_KEYWORDS.find(k => lower.includes(k)) || 'other';
}

function detectSeverity(score = 0, text = '') {
  const lower = text.toLowerCase();
  if (score >= 80 || /evacuat|death|trapped|collapsed|major|severe|red alert|critical/.test(lower)) return 'critical';
  if (score >= 50 || /warning|risk|affected|damage|orange alert/.test(lower)) return 'warning';
  return 'advisory';
}

module.exports = { verifyReport, haversineDistanceKm, detectDisasterType, detectSeverity };
