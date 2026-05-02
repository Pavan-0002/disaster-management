const Parser = require('rss-parser');
const supabase = require('../lib/supabase');
const { detectDisasterType, detectSeverity } = require('../lib/aiVerification');

const parser = new Parser({
  customFields: {
    item: [
      ['geo:lat', 'geoLat'],
      ['geo:long', 'geoLong'],
      ['gdacs:country', 'gdacsCountry'],
      ['gdacs:iso3', 'gdacsIso3'],
      ['gdacs:alertlevel', 'gdacsAlertLevel'],
      ['gdacs:eventtype', 'gdacsEventType'],
      ['gdacs:severity', 'gdacsSeverity'],
      ['gdacs:population', 'gdacsPopulation'],
    ]
  }
});

const RSS_FEEDS = [
  'https://news.google.com/rss/search?q=Mumbai+(flood+OR+fire+OR+earthquake+OR+cyclone+OR+landslide)&hl=en-IN&gl=IN&ceid=IN:en',
  'https://news.google.com/rss/search?q=Maharashtra+(flood+OR+fire+OR+earthquake+OR+cyclone+OR+landslide)&hl=en-IN&gl=IN&ceid=IN:en',
];

const REDDIT_FEEDS = [
  'https://www.reddit.com/r/india+naturaldisasters+weather/new.json?limit=10',
  'https://www.reddit.com/r/india/search.json?q=Mumbai%20Maharashtra%20flood%20fire%20earthquake%20cyclone%20landslide&sort=new&limit=10',
];

const RELIEFWEB_URL = 'https://api.reliefweb.int/v1/disasters';

// Official Government / International APIs
const GDACS_RSS_URL = 'https://www.gdacs.org/xml/rss.xml';
const USGS_EARTHQUAKE_URL = 'https://earthquake.usgs.gov/earthquakes/feed/v1.0/summary/2.5_day.geojson';

const KEYWORDS = ['flood', 'fire', 'earthquake', 'cyclone', 'landslide', 'tsunami', 'storm', 'wildfire'];

const DEDUPE_WINDOW_MS = 24 * 60 * 60 * 1000;

// India bounding box (approximate)
const INDIA_BOUNDS = { latMin: 6, latMax: 36, lonMin: 68, lonMax: 98 };

function normalizeText(value) {
  return `${value || ''}`
    .toLowerCase()
    .replace(/\s+/g, ' ')
    .replace(/[^a-z0-9\s]/g, '')
    .trim();
}

function isIndiaFocused(item) {
  const text = normalizeText(`${item.title || ''} ${item.summary || ''} ${item.location_name || ''}`);
  return text.includes('india') || text.includes('mumbai') || text.includes('maharashtra')
    || text.includes('delhi') || text.includes('chennai') || text.includes('kolkata')
    || text.includes('bengaluru') || text.includes('hyderabad');
}

function isInIndiaBounds(lat, lon) {
  if (!Number.isFinite(lat) || !Number.isFinite(lon)) return false;
  return lat >= INDIA_BOUNDS.latMin && lat <= INDIA_BOUNDS.latMax
    && lon >= INDIA_BOUNDS.lonMin && lon <= INDIA_BOUNDS.lonMax;
}

function buildDedupeKey(item) {
  const titleKey = normalizeText(item.title).slice(0, 80);
  const locKey = normalizeText(item.location_name || '').slice(0, 40);
  return `${titleKey}|${locKey}|${item.source_type || ''}`;
}

function locationRank(item) {
  const text = `${item.title || ''} ${item.summary || ''}`.toLowerCase();
  if (text.includes('mumbai')) return { rank: 3, location_name: 'Mumbai' };
  if (text.includes('maharashtra')) return { rank: 2, location_name: 'Maharashtra' };
  if (text.includes('india')) return { rank: 1, location_name: 'India' };
  return { rank: 0, location_name: null };
}

async function filterAndScore(item) {
  const text = `${item.title || ''} ${item.summary || ''}`.toLowerCase();
  const keywordMatches = KEYWORDS.filter(k => text.includes(k));
  const location = locationRank(item);

  // For official sources with India geo-coordinates, skip keyword check
  const isOfficial = item.source_type === 'reliefweb';
  const hasIndiaGeo = item.latitude && item.longitude && isInIndiaBounds(Number(item.latitude), Number(item.longitude));

  if (!isOfficial && keywordMatches.length === 0) return null;
  if (!isOfficial && location.rank === 0 && !hasIndiaGeo) return null;
  if (!isIndiaFocused({ ...item, location_name: location.location_name }) && !hasIndiaGeo) return null;

  let score = isOfficial ? 90 : item.source_type === 'news' ? 60 : 30;
  score += keywordMatches.length * 5;
  score += location.rank * 5;
  if (isOfficial) score += 5;
  if (hasIndiaGeo) score += 5;

  return {
    ...item,
    credibility_score: Math.min(score, 100),
    disaster_type: detectDisasterType(text),
    severity_hint: detectSeverity(score, text),
    location_name: location.location_name || item.location_name || null,
  };
}

async function fetchGoogleNews() {
  const items = [];
  for (const url of RSS_FEEDS) {
    try {
      const feed = await parser.parseURL(url);
      feed.items.slice(0, 8).forEach(item => {
        items.push({
          title: item.title,
          summary: item.contentSnippet || item.content || '',
          source_url: item.link,
          source_type: 'news',
          source_name: item.source?.name || item.source || 'Google News',
          published_at: item.isoDate || new Date().toISOString(),
        });
      });
    } catch (err) {
      console.error(`Error fetching RSS ${url}:`, err.message);
    }
  }
  return items;
}

async function fetchReddit() {
  const items = [];
  for (const url of REDDIT_FEEDS) {
    try {
      const res = await fetch(url, { headers: { 'User-Agent': 'crisisnet-local/1.0' } });
      if (!res.ok) {
        console.warn(`Reddit HTTP ${res.status} for ${url}`);
        continue;
      }
      const json = await res.json();
      if (json.data?.children) {
        json.data.children.forEach(child => {
          const post = child.data;
          items.push({
            title: post.title,
            summary: post.selftext ? post.selftext.substring(0, 240) : '',
            source_url: `https://reddit.com${post.permalink}`,
            source_type: 'reddit',
            source_name: `r/${post.subreddit}`,
            published_at: new Date(post.created_utc * 1000).toISOString(),
          });
        });
      }
    } catch (err) {
      console.error(`Error fetching Reddit ${url}:`, err.message);
    }
  }
  return items;
}

async function fetchReliefWeb() {
  const items = [];
  try {
    const res = await fetch(RELIEFWEB_URL, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        appname: 'crisisnet-local',
        limit: 10,
        sort: ['date:desc'],
        query: {
          value: 'India',
          fields: ['name', 'country.name', 'primary_type.name'],
        },
        fields: {
          include: ['name', 'date.created', 'country.name', 'url_alias'],
        },
      }),
    });
    const json = await res.json();
    if (json.data) {
      json.data.forEach(item => {
        const countryNames = (item.fields?.country || []).map(c => c?.name).filter(Boolean);
        const isIndia = countryNames.some(n => `${n}`.toLowerCase().includes('india'));
        if (!isIndia) return;

        items.push({
          title: item.fields.name,
          summary: 'ReliefWeb disaster record for India',
          source_url: item.href,
          source_type: 'reliefweb',
          source_name: 'ReliefWeb',
          published_at: item.fields.date?.created || new Date().toISOString(),
        });
      });
    }
  } catch (err) {
    console.error('Error fetching ReliefWeb:', err.message);
  }
  return items;
}

/**
 * Fetch from GDACS (Global Disaster Alert and Coordination System)
 * Official UN/EU disaster coordination — RSS feed with geo-coordinates.
 * Filters for India (iso3=IND) and nearby South Asian countries.
 */
async function fetchGDACS() {
  const items = [];
  try {
    // Use fetch with proper headers — GDACS returns 406 without Accept header
    const res = await fetch(GDACS_RSS_URL, {
      headers: {
        'Accept': 'application/rss+xml, application/xml, text/xml, */*',
        'User-Agent': 'CrisisNet-DisasterManagement/1.0',
      }
    });
    if (!res.ok) throw new Error(`GDACS HTTP ${res.status}`);
    const xml = await res.text();
    const feed = await parser.parseString(xml);

    const indiaIso3 = ['IND'];
    const nearbyIso3 = ['BGD', 'NPL', 'LKA', 'PAK', 'MMR']; // Nearby countries

    feed.items.forEach(item => {
      const iso3 = (item.gdacsIso3 || '').toUpperCase().trim();
      const country = (item.gdacsCountry || '').toLowerCase();
      const isIndia = indiaIso3.includes(iso3) || country.includes('india');
      const isNearby = nearbyIso3.includes(iso3);

      // Only include India events, or nearby events that could affect India
      if (!isIndia && !isNearby) return;

      const lat = parseFloat(item.geoLat);
      const lon = parseFloat(item.geoLong);
      const alertLevel = (item.gdacsAlertLevel || 'Green').toLowerCase();
      const eventType = (item.gdacsEventType || '').toUpperCase();

      // Map GDACS event types to our disaster types
      const typeMap = { EQ: 'earthquake', FL: 'flood', TC: 'cyclone', WF: 'fire', VO: 'other', DR: 'other', TS: 'other' };
      const disasterType = typeMap[eventType] || 'other';

      // Map alert levels to severity
      const severityMap = { red: 'critical', orange: 'warning', green: 'advisory' };
      const severity = severityMap[alertLevel] || 'advisory';

      const locationName = isIndia ? 'India' : (item.gdacsCountry || 'South Asia');
      const severityText = item.gdacsSeverity || '';
      const populationText = item.gdacsPopulation || '';

      items.push({
        title: item.title || `${disasterType} alert in ${locationName}`,
        summary: `${item.contentSnippet || item.description || ''}. ${severityText} ${populationText}`.trim(),
        source_url: item.link || `https://www.gdacs.org/`,
        source_type: 'reliefweb',
        source_name: 'GDACS',
        published_at: item.isoDate || item.pubDate || new Date().toISOString(),
        location_name: locationName,
        disaster_type: disasterType,
        severity_hint: severity,
      });
    });
  } catch (err) {
    console.error('Error fetching GDACS RSS:', err.message);
  }
  return items;
}

/**
 * Fetch from USGS Earthquake Hazards Program.
 * Free GeoJSON API — no API key needed, updated every minute.
 * Returns M2.5+ earthquakes from the last 24 hours.
 */
async function fetchUSGSEarthquakes() {
  const items = [];
  try {
    const res = await fetch(USGS_EARTHQUAKE_URL, {
      headers: { 'User-Agent': 'CrisisNet-DisasterManagement/1.0' }
    });
    const geojson = await res.json();

    if (geojson.features) {
      geojson.features.forEach(feature => {
        const props = feature.properties;
        const coords = feature.geometry?.coordinates; // [lon, lat, depth]
        if (!coords || coords.length < 2) return;

        const lon = coords[0];
        const lat = coords[1];
        const mag = props.mag;
        const place = props.place || 'Unknown location';

        // Filter for India and surrounding region (wider bounds for significant quakes)
        const inIndia = isInIndiaBounds(lat, lon);
        const inRegion = lat >= 0 && lat <= 45 && lon >= 60 && lon <= 105; // South/Central Asia
        const isSignificant = mag >= 5.0;

        if (!inIndia && !(inRegion && isSignificant)) return;

        // Map magnitude to severity
        let severity = 'advisory';
        if (mag >= 6.0) severity = 'critical';
        else if (mag >= 4.5) severity = 'warning';

        const locationName = inIndia ? 'India' : place;

        items.push({
          title: `M${mag.toFixed(1)} Earthquake — ${place}`,
          summary: `Magnitude ${mag.toFixed(1)} earthquake detected at depth ${(coords[2] || 0).toFixed(1)}km. ${props.tsunami ? '⚠️ Tsunami warning issued.' : ''}`,
          source_url: props.url || `https://earthquake.usgs.gov/earthquakes/eventpage/${props.ids}`,
          source_type: 'reliefweb',
          source_name: 'USGS',
          published_at: new Date(props.time).toISOString(),
          location_name: locationName,
          disaster_type: 'earthquake',
          severity_hint: severity,
        });
      });
    }
  } catch (err) {
    console.error('Error fetching USGS Earthquakes:', err.message);
  }
  return items;
}

async function runAggregator() {
  try {
    console.log('🔄 Aggregator running...');

    const cutoffIso = new Date(Date.now() - DEDUPE_WINDOW_MS).toISOString();
    const { data: recentExisting, error: recentErr } = await supabase
      .from('aggregated_feeds')
      .select('id, source_url, title, location_name, source_type, created_at, published_at')
      .gte('created_at', cutoffIso);
    if (recentErr) {
      console.error('Aggregator dedupe prefetch error:', recentErr.message);
    }

    const existingUrlSet = new Set((recentExisting || []).map((r) => r.source_url).filter(Boolean));
    const existingKeySet = new Set((recentExisting || []).map((r) => buildDedupeKey(r)));

    // Fetch from all sources in parallel
    const [news, reddit, reliefweb, gdacs, usgs] = await Promise.all([
      fetchGoogleNews(),
      fetchReddit(),
      fetchReliefWeb(),
      fetchGDACS(),
      fetchUSGSEarthquakes(),
    ]);

    console.log(`📊 Fetched: ${news.length} news, ${reddit.length} Reddit, ${reliefweb.length} ReliefWeb, ${gdacs.length} GDACS, ${usgs.length} USGS`);

    const allItems = [...gdacs, ...usgs, ...news, ...reliefweb, ...reddit]
      .sort((a, b) => locationRank(b).rank - locationRank(a).rank);

    let insertCount = 0;
    // Columns that exist in the aggregated_feeds table
    const ALLOWED_COLUMNS = [
      'title', 'summary', 'source_url', 'source_type', 'source_name',
      'published_at', 'location_name', 'disaster_type', 'severity_hint',
      'credibility_score', 'promoted_to_alert'
    ];

    for (const item of allItems) {
      if (item?.source_url && existingUrlSet.has(item.source_url)) continue;

      const scoredItem = await filterAndScore(item);
      if (scoredItem) {
        const key = buildDedupeKey(scoredItem);
        if (existingKeySet.has(key)) continue;

        // Strip fields that don't exist in the DB table (e.g., latitude, longitude)
        const dbRow = {};
        for (const col of ALLOWED_COLUMNS) {
          if (scoredItem[col] !== undefined) dbRow[col] = scoredItem[col];
        }

        const { error } = await supabase.from('aggregated_feeds').insert([dbRow]);
        if (error) {
          console.error('Error inserting into aggregated_feeds:', error.message);
        } else {
          insertCount++;
        }

        existingUrlSet.add(scoredItem.source_url);
        existingKeySet.add(key);
      }
    }
    console.log(`✅ Aggregator finished — inserted ${insertCount} new items.`);
  } catch (err) {
    console.error('Aggregator global error:', err.message);
  }
}

function startAggregator() {
  runAggregator();
  const intervalMs = Number(process.env.AGGREGATOR_INTERVAL_MS || 90000);
  setInterval(runAggregator, Math.max(60000, Math.min(120000, intervalMs)));
}

module.exports = { startAggregator, runAggregator };
