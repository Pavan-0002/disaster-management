const fs = require('fs');
const path = require('path');
const supabase = require('./supabase');

const TWILIO_SID = process.env.TWILIO_SID;
const TWILIO_AUTH_TOKEN = process.env.TWILIO_AUTH_TOKEN;
const TWILIO_PHONE = process.env.TWILIO_PHONE;

const dbPath = path.join(__dirname, '..', 'sms_subscribers.json');
const sentLogsPath = path.join(__dirname, '..', 'sms_logs.json');

// Auto-create tables if they don't exist (best effort)
async function initTables() {
  try {
    await supabase.rpc('exec_sql', {
      sql: `
        CREATE TABLE IF NOT EXISTS sms_subscribers (
          phone TEXT PRIMARY KEY,
          status TEXT CHECK (status IN ('opt-in', 'opt-out')) DEFAULT 'opt-in',
          created_at TIMESTAMPTZ DEFAULT now()
        );
        CREATE TABLE IF NOT EXISTS sms_logs (
          id SERIAL PRIMARY KEY,
          alert_id TEXT,
          phone TEXT,
          status TEXT,
          timestamp TIMESTAMPTZ DEFAULT now()
        );
      `
    });
    console.log('✅ SMS tables initialized');
  } catch (err) {
    console.warn('⚠️ SMS table init failed (may already exist or need manual setup):', err.message);
  }
}
initTables();

function readJSON(filePath) {
  if (!fs.existsSync(filePath)) return {};
  try { return JSON.parse(fs.readFileSync(filePath, 'utf8')); }
  catch (e) { return {}; }
}

function writeJSON(filePath, data) {
  fs.writeFileSync(filePath, JSON.stringify(data, null, 2), 'utf8');
}

// 3. PHONE VALIDATION
function isValidPhone(phone) {
  return /^\+[1-9]\d{1,14}$/.test(phone);
}

// 1. STORAGE IMPROVEMENT - Fetch subscribers
async function getSubscribers() {
  try {
    const { data, error } = await supabase.from('sms_subscribers').select('phone').eq('status', 'opt-in');
    if (!error && data) return data.map(d => d.phone);
  } catch (err) {}
  
  return readJSON(dbPath).subscribers || [];
}

// 1. STORAGE IMPROVEMENT - Toggle
async function toggleSubscription(phone, action) {
  if (!isValidPhone(phone)) throw new Error('Invalid phone number format (E.164 required)');

  let usedFallback = false;
  try {
    const { error } = await supabase.from('sms_subscribers').upsert({ 
      phone, 
      status: action,
      created_at: new Date().toISOString()
    }, { onConflict: 'phone' });
    if (error) throw error;
  } catch (err) {
    usedFallback = true;
    console.warn('DB sms_subscribers failed, using JSON fallback:', err.message);
  }

  const data = readJSON(dbPath);
  if (!data.subscribers) data.subscribers = [];
  
  if (action === 'opt-in') {
    if (!data.subscribers.includes(phone)) data.subscribers.push(phone);
  } else if (action === 'opt-out') {
    data.subscribers = data.subscribers.filter(p => p !== phone);
  }
  
  writeJSON(dbPath, data);
  return usedFallback ? data.subscribers : await getSubscribers();
}

// LOGGING
async function logSms(alert_id, phone, status) {
  const timestamp = new Date().toISOString();
  try {
    const { error } = await supabase.from('sms_logs').insert([{ alert_id, phone, status, timestamp }]);
    if (error) throw error;
  } catch (err) {
    const logs = readJSON(sentLogsPath);
    if (!logs.logs) logs.logs = [];
    logs.logs.push({ alert_id, phone, status, timestamp });
    writeJSON(sentLogsPath, logs);
  }
}

// FETCH ALL LOGS (For Admin UI)
async function getSmsLogs() {
  try {
    const { data, error } = await supabase.from('sms_logs').select('*').order('timestamp', { ascending: false }).limit(100);
    if (!error && data) return data;
  } catch (err) {}
  
  const logs = readJSON(sentLogsPath);
  return (logs.logs || []).sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp)).slice(0, 100);
}

// RATE LIMITING - User 5 min limit
async function checkRateLimit(phone) {
  const fiveMinsAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString();
  try {
    const { data, error } = await supabase.from('sms_logs').select('id').eq('phone', phone).eq('status', 'sent').gte('timestamp', fiveMinsAgo).limit(1);
    if (!error && data && data.length > 0) return true;
  } catch (err) {
    const logs = readJSON(sentLogsPath);
    if (logs.logs) {
      const recent = logs.logs.find(l => l.phone === phone && l.status === 'sent' && new Date(l.timestamp) > new Date(fiveMinsAgo));
      if (recent) return true;
    }
  }
  return false;
}

// NEW: IDEMPOTENCY - No duplicate SMS per alert+phone
async function checkIdempotency(alert_id, phone) {
  try {
    const { data, error } = await supabase.from('sms_logs').select('id').eq('alert_id', alert_id).eq('phone', phone).eq('status', 'sent').limit(1);
    if (!error && data && data.length > 0) return true;
  } catch (err) {
    const logs = readJSON(sentLogsPath);
    if (logs.logs) {
      const existing = logs.logs.find(l => l.alert_id === alert_id && l.phone === phone && l.status === 'sent');
      if (existing) return true;
    }
  }
  return false;
}

// NEW: GLOBAL LIMIT - Max 50 SMS per hour
async function isGlobalLimitReached() {
  const oneHourAgo = new Date(Date.now() - 60 * 60 * 1000).toISOString();
  try {
    const { count, error } = await supabase.from('sms_logs').select('id', { count: 'exact', head: true }).eq('status', 'sent').gte('timestamp', oneHourAgo);
    if (!error && count !== null) return count >= 50;
  } catch (err) {
    const logs = readJSON(sentLogsPath);
    if (logs.logs) {
      const recent = logs.logs.filter(l => l.status === 'sent' && new Date(l.timestamp) > new Date(oneHourAgo));
      return recent.length >= 50;
    }
  }
  return false;
}

// RETRY MECHANISM
async function fetchWithRetry(url, options, maxRetries = 2) {
  let attempt = 0;
  while (attempt <= maxRetries) {
    try {
      const res = await fetch(url, options);
      if (res.ok) return res;
      throw new Error(`Status ${res.status}`);
    } catch (err) {
      attempt++;
      if (attempt > maxRetries) throw err;
      await new Promise(r => setTimeout(r, 1000 * attempt)); 
    }
  }
}

// NEW: PERFORMANCE - Async Queue Wrapper
function sendSmsToAll(alertData) {
  // Fire and forget, don't block the main thread/request
  processSmsQueue(alertData).catch(err => console.error('Background SMS Queue Error:', err));
  return 0; // Return immediately so main process continues
}

// Actual heavy processing in background
async function processSmsQueue(alertData) {
  console.log('📱 SMS Queue: Starting process for alert:', alertData.id);

  if (!TWILIO_SID || !TWILIO_AUTH_TOKEN) {
    console.warn('❌ SMS Queue: Twilio not configured (missing SID or AUTH_TOKEN)');
    return;
  }
  if (!TWILIO_PHONE) {
    console.warn('❌ SMS Queue: Twilio phone number not configured');
    return;
  }
  console.log('✅ SMS Queue: Twilio credentials configured');

  const isCritical = alertData.severity === 'high' || alertData.severity === 'critical' || alertData.confidence > 80 || alertData.ai_score > 80;
  console.log(`📊 SMS Queue: Alert severity=${alertData.severity}, confidence=${alertData.confidence}, ai_score=${alertData.ai_score}, isCritical=${isCritical}`);
  if (!isCritical) {
    console.log('⏭️ SMS Queue: Skipping non-critical alert');
    return;
  }

  const type = (alertData.type || 'Disaster').toUpperCase();
  const location = alertData.location_name || 'your area';
  const message = `⚠️ Disaster Alert: ${type} reported in ${location}. Check CrisisNet.`;
  console.log(`📝 SMS Queue: Message prepared: "${message}"`);

  const subscribers = await getSubscribers();
  console.log(`👥 SMS Queue: Found ${subscribers.length} subscribers`);
  if (subscribers.length === 0) {
    console.log('⏭️ SMS Queue: No subscribers found');
    return;
  }

  // GLOBAL LIMIT CHECK
  const limitReached = await isGlobalLimitReached();
  if (limitReached) {
    console.warn('❌ SMS Queue: GLOBAL LIMIT REACHED: 50 SMS per hour. Rejecting further sends.');
    return;
  }

  let sent = 0;
  let failed = 0;
  const auth = Buffer.from(`${TWILIO_SID}:${TWILIO_AUTH_TOKEN}`).toString('base64');
  console.log(`🔐 SMS Queue: Auth token generated (SID: ${TWILIO_SID.substring(0, 8)}...)`);

  for (const phone of subscribers) {
    console.log(`📲 SMS Queue: Processing phone: ${phone}`);

    // IDEMPOTENCY CHECK
    const alreadySent = await checkIdempotency(alertData.id, phone);
    if (alreadySent) {
      console.log(`⏭️ SMS Queue: Already sent to ${phone} for alert ${alertData.id} (idempotency)`);
      continue;
    }

    // RATE LIMIT CHECK
    const isLimited = await checkRateLimit(phone);
    if (isLimited) {
      console.log(`⏭️ SMS Queue: Skipping ${phone} (rate limited)`);
      continue;
    }

    try {
      console.log(`📤 SMS Queue: Sending to ${phone} from ${TWILIO_PHONE}`);
      const response = await fetchWithRetry(`https://api.twilio.com/2010-04-01/Accounts/${TWILIO_SID}/Messages.json`, {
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

      // Twilio returns 201 Created on success
      const result = await response.json().catch(() => ({}));
      if (result.error_code || result.status === 'failed') {
        console.error(`❌ SMS Queue: Twilio error for ${phone}:`, result.error_message || result.status);
        failed++;
        await logSms(alertData.id, phone, 'failed');
      } else {
        console.log(`✅ SMS Queue: Successfully sent to ${phone} (SID: ${result.sid})`);
        sent++;
        await logSms(alertData.id, phone, 'sent');
      }
    } catch (err) {
      console.error(`❌ SMS Queue: Twilio fetch error for ${phone}:`, err.message);
      failed++;
      await logSms(alertData.id, phone, 'failed');
    }
  }

  console.log(`📊 SMS Queue: Completed - Sent: ${sent}, Failed: ${failed}, Total: ${subscribers.length}`);
}

module.exports = { toggleSubscription, sendSmsToAll, isValidPhone, getSmsLogs };
