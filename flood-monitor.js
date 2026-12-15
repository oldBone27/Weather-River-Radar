import os from 'node:os';

export const FLOOD_PRESETS = {
  'i-city': {
    id: 'i-city',
    name: 'i-City · Seksyen 7 (Shah Alam)',
    lat: 3.065,
    lon: 101.484,
    highways: ['Federal Highway', 'NKVE'],
    waters: ['Klang River (Sg. Klang)', 'Seksyen 7 Lake Garden', 'Shah Alam Lake Garden (West)'],
    areaTokens: ['selangor', 'klang', 'petaling', 'shah alam'],
    stationKeywords: ['bandar klang', 'sri muda', 'rasau', 'renggam', 'ttdi jaya', 'puchong drop', 'usj 1', 'kg. lombong', 'damansara', 'tugu keris']
  },
  'subang-fed': {
    id: 'subang-fed',
    name: 'Subang Jaya · Federal Highway',
    lat: 3.073,
    lon: 101.588,
    highways: ['Federal Highway', 'LDP', 'KESAS'],
    waters: ['Sg. Damansara', 'Sg. Klang (USJ 1)', 'Subang Ria'],
    areaTokens: ['selangor', 'petaling', 'subang'],
    stationKeywords: ['usj 1', 'ttdi jaya', 'taman mayang', 'kg. melayu subang', 'damansara', 'puchong drop']
  },
  'klang-town': {
    id: 'klang-town',
    name: 'Bandar Klang · Sg. Klang',
    lat: 3.043,
    lon: 101.445,
    highways: ['Federal Highway', 'Shapadu', 'KESAS'],
    waters: ['Sg. Klang (Bandar Klang)', 'Sg. Rasau', 'Muara Klang'],
    areaTokens: ['selangor', 'klang'],
    stationKeywords: ['bandar klang', 'muara klang', 'rasau', 'tugu keris', 'pekan meru', 'sri muda']
  },
  'kl-sentral': {
    id: 'kl-sentral',
    name: 'KL Sentral · Klang Valley',
    lat: 3.134,
    lon: 101.686,
    highways: ['Federal Highway', 'NPE', 'AKLEH'],
    waters: ['Sg. Klang', 'Sg. Gombak', 'Sg. Batu'],
    areaTokens: ['kuala lumpur', 'wp kuala lumpur', 'petaling'],
    stationKeywords: ['jalan 222', 'batu caves', 'gombak', 'ampang', 'seri kembangan', 'kg. gandhi']
  }
};

const CACHE_TTL_MS = 15 * 60 * 1000; // 15 minutes
const RAIN_LIST_TTL_MS = 6 * 60 * 60 * 1000; // 6 hours
const statusCache = new Map();
const levelHistory = new Map(); // stationKey -> [{ ts, level }]
let rainStationCatalog = { fetchedAt: 0, list: [] };

function haversineKm(lat1, lon1, lat2, lon2) {
  const toRad = (deg) => (deg * Math.PI) / 180;
  const R = 6371;
  const dLat = toRad(lat2 - lat1);
  const dLon = toRad(lon2 - lon1);
  const a =
    Math.sin(dLat / 2) * Math.sin(dLat / 2) +
    Math.cos(toRad(lat1)) * Math.cos(toRad(lat2)) * Math.sin(dLon / 2) * Math.sin(dLon / 2);
  return R * 2 * Math.atan2(Math.sqrt(a), Math.sqrt(1 - a));
}

function mapWeatherCode(code, currentMm = 0) {
  const c = Number(code || 0);
  if (c >= 95 && currentMm >= 0.5) return { condition: 'storm', descZh: '雷雨', descEn: 'Storm' };
  if (currentMm >= 0.5 || c >= 61 || (c >= 80 && c <= 82)) return { condition: 'rain', descZh: '阵雨', descEn: 'Rain' };
  if (c <= 1) return { condition: 'clear', descZh: '晴朗', descEn: 'Clear' };
  return { condition: 'cloudy', descZh: '多云', descEn: 'Cloudy' };
}

function parseFloatSafe(val) {
  const n = Number.parseFloat(String(val ?? '').replace(/,/g, '').trim());
  return Number.isFinite(n) ? n : null;
}

function decodeHtml(str = '') {
  return String(str)
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#039;/g, "'")
    .trim();
}

function resolveJpsStateCode(locName = '', lat = null, lon = null) {
  const s = String(locName || '').toLowerCase();
  if (/johor|pontian|kulai|jb|johor bahru|batu pahat|muar|kluang|segamat|kota tinggi|mersing/.test(s)) return 'JHR';
  if (/kuala lumpur|bangsar|cheras|kepong|setapak|bukit jalil|mont kiara/.test(s)) return 'WPKL';
  if (/putrajaya/.test(s)) return 'WLH';
  if (/penang|pulau pinang|butterworth|georgetown|bayan lepas/.test(s)) return 'PNG';
  if (/perak|ipoh|taiping|teluk intan/.test(s)) return 'PRK';
  if (/melaka|malacca/.test(s)) return 'MLK';
  if (/negeri sembilan|seremban|nilai|port dickson/.test(s)) return 'NSN';
  if (/pahang|kuantan|temerloh|bentong|cameron/.test(s)) return 'PHG';
  if (/terengganu|kuala terengganu|kemaman|dungun/.test(s)) return 'TRG';
  if (/kelantan|kota bharu|pasir mas/.test(s)) return 'KTN';
  if (/kedah|alor setar|sungai petani|langkawi|kulim/.test(s)) return 'KDH';
  if (/perlis|kangar/.test(s)) return 'PLS';
  if (/sabah|kota kinabalu|sandakan|tawau/.test(s)) return 'SBH';
  if (/sarawak|kuching|miri|sibu|bintulu/.test(s)) return 'SRW';
  if (/selangor|shah alam|klang|petaling|subang|puchong|kajang|setia alam|i-city|rawang|sepang/.test(s)) return 'SEL';
  if (Number.isFinite(Number(lat)) && Number(lat) < 2.4 && Number(lon) > 102.4 && Number(lon) < 104.5) return 'JHR';
  return 'SEL';
}

async function fetchJpsStationsByState(stateCode = 'SEL') {
  const safeState = encodeURIComponent(stateCode || 'SEL');
  const url = `https://publicinfobanjir.water.gov.my/index.php/aras-air/data-paras-air/aras-air-data/?state=${safeState}&district=ALL&station=ALL`;
  const resp = await fetch(url, {
    headers: { 'User-Agent': 'CY-Wong-HQ-FloodRadar/1.0' },
    signal: AbortSignal.timeout(7500)
  });
  if (!resp.ok) throw new Error(`JPS HTTP ${resp.status}`);
  const html = await resp.text();
  const trs = [...html.matchAll(/<tr[^>]*>([\s\S]*?)<\/tr>/gi)];
  const stations = [];
  const now = Date.now();

  for (const tr of trs) {
    const cells = [...tr[1].matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((m) =>
      decodeHtml(m[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '))
    );
    if (cells.length < 12) continue;
    const stationId = cells[1] || '';
    const name = cells[2] || '';
    const district = cells[3] || '';
    const mainBasin = cells[4] || '';
    const subBasin = cells[5] || '';
    const updatedAt = cells[6] || '';
    const level = parseFloatSafe(cells[7]);
    const normal = parseFloatSafe(cells[8]);
    const alert = parseFloatSafe(cells[9]);
    const warning = parseFloatSafe(cells[10]);
    const danger = parseFloatSafe(cells[11]);
    if (!name || level === null) continue;

    // Detect offline sensor readings (e.g. 0.00 when normal >= 1.0)
    const isOffline = level === 0 && normal !== null && normal >= 1.0;

    let severity = 'NORMAL';
    if (!isOffline) {
      if (danger !== null && level >= danger) severity = 'DANGER';
      else if (warning !== null && level >= warning) severity = 'WARNING';
      else if (alert !== null && level >= alert) severity = 'ALERT';
    }

    const validId = stationId && !/^(no\s*data|-+|0+)$/i.test(stationId.trim()) ? stationId.trim() : '';
    const histKey = `${stateCode}:${validId}:${name}:${district}`.toLowerCase();
    const hist = levelHistory.get(histKey) || [];
    if (!isOffline) {
      const last = hist[hist.length - 1];
      if (!last || now - last.ts >= 60000 || Math.abs(last.level - level) >= 0.01) {
        hist.push({ ts: now, level });
      }
      const cutoff = now - 45 * 60 * 1000;
      while (hist.length > 1 && hist[0].ts < cutoff) hist.shift();
      levelHistory.set(histKey, hist);
    }

    const baseline = hist[0];
    const riseM = !isOffline && baseline ? Number((level - baseline.level).toFixed(2)) : 0;

    stations.push({
      stationId,
      name,
      district,
      mainBasin,
      subBasin,
      updatedAt,
      level,
      normal,
      alert,
      warning,
      danger,
      isOffline,
      severity,
      riseM
    });
  }
  return stations;
}

const MET_STATE_TOKENS = new Set([
  'selangor', 'johor', 'perak', 'pahang', 'kedah', 'penang', 'pulau pinang',
  'terengganu', 'kelantan', 'melaka', 'negeri sembilan', 'perlis', 'sabah', 'sarawak', 'malaysia'
]);

function matchesMetWarningArea(w, areaTokens = []) {
  const text = `${w.warning_issue?.title_en || ''} ${w.text_en || ''} ${w.text_bm || ''}`.toLowerCase();
  const normalized = areaTokens.map((t) => String(t || '').trim().toLowerCase()).filter(Boolean);
  const districtTokens = normalized.filter((t) => !MET_STATE_TOKENS.has(t));
  const stateTokens = normalized.filter((t) => MET_STATE_TOKENS.has(t));

  if (districtTokens.some((tk) => text.includes(tk))) return true;

  for (const st of stateTokens) {
    if (!text.includes(st)) continue;
    const escaped = st.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
    const m = text.match(new RegExp(`\\b${escaped}\\s*\\(([^)]+)\\)`, 'i'));
    if (m) {
      if (districtTokens.length === 0) return true;
      const inner = m[1].toLowerCase();
      if (districtTokens.some((tk) => inner.includes(tk))) return true;
      continue;
    }
    return true;
  }
  return false;
}

async function fetchMetWarnings(areaTokens = ['selangor', 'petaling', 'klang', 'shah alam']) {
  try {
    const resp = await fetch('https://api.data.gov.my/weather/warning/', {
      signal: AbortSignal.timeout(6500)
    });
    if (!resp.ok) return [];
    const data = await resp.json();
    if (!Array.isArray(data)) return [];
    const now = Date.now();
    return data
      .filter((w) => {
        const validTo = w.valid_to ? new Date(w.valid_to).getTime() : now + 3600000;
        if (Number.isFinite(validTo) && validTo < now - 1800000) return false;
        const title = `${w.warning_issue?.title_en || ''} ${w.warning_issue?.title_bm || ''}`.toLowerCase();
        // Exclude maritime/sea wind warnings that aren't inland flood/rain threats
        if (/rough seas|laut bergelora|shipping|perkapalan/i.test(title)) return false;
        return matchesMetWarningArea(w, areaTokens);
      })
      .map((w) => ({
        titleEn: w.warning_issue?.title_en || 'Weather Warning',
        titleBm: w.warning_issue?.title_bm || '',
        issued: w.warning_issue?.issued || '',
        validFrom: w.valid_from || '',
        validTo: w.valid_to || '',
        textEn: w.text_en || '',
        textBm: w.text_bm || ''
      }));
  } catch {
    return [];
  }
}

async function fetchLocalRain(lat, lon) {
  try {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${encodeURIComponent(lat)}&longitude=${encodeURIComponent(lon)}&current=precipitation,rain,weather_code,temperature_2m&hourly=precipitation&forecast_days=1&timezone=Asia%2FKuala_Lumpur`;
    const resp = await fetch(url, { signal: AbortSignal.timeout(6500) });
    if (!resp.ok) return null;
    const data = await resp.json();
    const currentPrecip = Number(data?.current?.precipitation ?? 0);
    const currentRain = Number(data?.current?.rain ?? currentPrecip);
    const tempC = data?.current?.temperature_2m ?? null;
    const weatherCode = Number(data?.current?.weather_code ?? 0);
    const times = Array.isArray(data?.hourly?.time) ? data.hourly.time : [];
    const hourlyPrecip = Array.isArray(data?.hourly?.precipitation) ? data.hourly.precipitation : [];

    const nowHourIdx = Math.max(0, Math.min(23, new Date().getHours()));
    const futureSlice = hourlyPrecip.slice(nowHourIdx + 1, nowHourIdx + 4).map((v) => Number(v || 0));
    const next3hMax = futureSlice.length > 0 ? Math.max(...futureSlice) : 0;

    const wMeta = mapWeatherCode(weatherCode, currentRain);
    return {
      currentMm: Number(currentRain.toFixed(1)),
      next3hPeakMm: Number(next3hMax.toFixed(1)),
      tempC: tempC !== null ? Math.round(tempC) : null,
      weatherCode,
      condition: wMeta.condition,
      descZh: wMeta.descZh,
      descEn: wMeta.descEn,
      updatedAt: data?.current?.time || new Date().toISOString()
    };
  } catch {
    return null;
  }
}

async function fetchPublicInfoBanjirRainGauges(stateCode = 'SEL', keywords = []) {
  const RF_STATE_MAP = { WPKL: 'WLH', KTN: 'KEL', SBH: 'SAB', SRW: 'SRK', WLH: 'PTJ' };
  const rfState = encodeURIComponent(RF_STATE_MAP[stateCode] || stateCode || 'SEL');
  const url = `https://publicinfobanjir.water.gov.my/wp-content/themes/shapely/agency/searchresultrainfall.php?state=${rfState}&district=ALL&station=ALL&loginStatus=0&language=en`;
  try {
    const resp = await fetch(url, {
      headers: { 'User-Agent': 'Mozilla/5.0', 'Referer': 'https://publicinfobanjir.water.gov.my/' },
      signal: AbortSignal.timeout(7000)
    });
    if (!resp.ok) return [];
    const html = await resp.text();
    const rows = html
      .split(/<\/tr>/i)
      .map((r) => [...r.matchAll(/<td[^>]*>([\s\S]*?)<\/td>/gi)].map((x) => decodeHtml(x[1].replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' '))))
      .filter((c) => c.length >= 13 && /^\d+$/.test(c[0]));

    const kwList = keywords.map((k) => String(k || '').toLowerCase()).filter(Boolean);
    const parsed = rows.map((c) => {
      const todayRaw = parseFloatSafe(c[11]);
      const oneHrRaw = parseFloatSafe(c[12]);
      const hourlyMm = oneHrRaw !== null && oneHrRaw >= 0 ? oneHrRaw : 0;
      const dailyMm = todayRaw !== null && todayRaw >= 0 ? todayRaw : 0;
      const hay = `${c[2]} ${c[3]}`.toLowerCase();
      let score = hourlyMm * 2 + (dailyMm > 0 ? 1 : 0);
      kwList.forEach((kw, idx) => {
        if (hay.includes(kw)) score += 40 - Math.min(25, idx * 2);
      });
      return {
        stationId: c[1],
        name: c[2],
        district: c[3],
        basin: '',
        distanceKm: null,
        hourlyMm,
        threeHourMm: 0,
        dailyMm,
        updatedAt: c[4],
        _score: score
      };
    });

    parsed.sort((a, b) => b._score - a._score);
    const seen = new Set();
    const picked = [];
    for (const g of parsed) {
      const base = g.name.replace(/\s*\(f2\)\s*$/i, '').trim().toLowerCase();
      if (seen.has(base)) continue;
      seen.add(base);
      const { _score, ...clean } = g;
      picked.push(clean);
      if (picked.length >= 6) break;
    }
    return picked;
  } catch {
    return [];
  }
}

async function fetchNearbyPhysicalRainGauges(lat, lon) {
  const hardDeadline = new Promise((resolve) => setTimeout(() => resolve([]), 8500));
  const work = (async () => {
    try {
      if (!rainStationCatalog.list.length || Date.now() - rainStationCatalog.fetchedAt > RAIN_LIST_TTL_MS) {
        const resp = await fetch('https://infobanjirjps.selangor.gov.my/JPSAPI/api/StationRainfalls', {
          signal: AbortSignal.timeout(6000)
        });
        if (resp.ok) {
          const list = await resp.json();
          if (Array.isArray(list)) {
            rainStationCatalog = { fetchedAt: Date.now(), list };
          }
        }
      }
      const rawCandidates = rainStationCatalog.list
        .filter((s) => s && s.stationStatus === 1 && Number.isFinite(Number(s.latitude)) && Number.isFinite(Number(s.longitude)))
        .map((s) => ({
          ...s,
          distanceKm: Number(haversineKm(lat, lon, Number(s.latitude), Number(s.longitude)).toFixed(1))
        }))
        .filter((s) => s.distanceKm <= 35)
        .sort((a, b) => a.distanceKm - b.distanceKm);

      // Deduplicate co-located (F2) / same-coordinate gauges so outer-ring stations are covered
      const seenSpots = new Set();
      const candidates = [];
      for (const c of rawCandidates) {
        const baseName = String(c.stationName || '').replace(/\s*\(f2\)\s*$/i, '').trim().toLowerCase();
        const coordKey = `${Number(c.latitude).toFixed(3)},${Number(c.longitude).toFixed(3)}`;
        if (seenSpots.has(baseName) || seenSpots.has(coordKey)) continue;
        seenSpots.add(baseName);
        seenSpots.add(coordKey);
        candidates.push(c);
        if (candidates.length >= 6) break;
      }

      if (candidates.length === 0) return [];

      const fetchOneGauge = async (c, timeoutMs) => {
        const dResp = await fetch(`https://infobanjirjps.selangor.gov.my/JPSAPI/api/StationRainfalls/${c.stationId}`, {
          signal: AbortSignal.timeout(timeoutMs)
        });
        if (!dResp.ok) return null;
        const d = await dResp.json();
        return {
          stationId: c.stationId,
          name: d.stationName || c.stationName,
          district: c.districtName || '',
          basin: c.mainRiverBasin || '',
          distanceKm: c.distanceKm,
          hourlyMm: Number(d.hourlyRainfall ?? 0),
          threeHourMm: Number(d.threeHoursRainfall ?? 0),
          dailyMm: Number(d.dailyRainfall ?? 0),
          updatedAt: d.statusLastUpdate || ''
        };
      };

      const firstPass = await Promise.allSettled(candidates.map((c) => fetchOneGauge(c, 3500)));
      const gauges = [];
      const retryList = [];
      firstPass.forEach((res, idx) => {
        if (res.status === 'fulfilled' && res.value) gauges.push(res.value);
        else retryList.push(candidates[idx]);
      });
      if (retryList.length > 0) {
        const secondPass = await Promise.allSettled(retryList.map((c) => fetchOneGauge(c, 2500)));
        secondPass.forEach((res) => {
          if (res.status === 'fulfilled' && res.value) gauges.push(res.value);
        });
      }
      return gauges.sort((a, b) => a.distanceKm - b.distanceKm);
    } catch {
      return [];
    }
  })();
  return Promise.race([work, hardDeadline]);
}

function rankStationsForLocation(stations, keywords = [], allowFallbackToState = false) {
  const kwList = keywords.map((k) => String(k || '').toLowerCase()).filter(Boolean);
  const allowCoastal = kwList.some((k) => /muara|pelabuhan|port\s*klang/.test(k));
  const matchedScored = [];
  const allScored = [];
  for (const st of stations) {
    const hay = `${st.name} ${st.district} ${st.mainBasin} ${st.subBasin}`.toLowerCase();
    if (!allowCoastal && /selat muara klang/i.test(st.name || '')) continue;
    let kwScore = 0;
    kwList.forEach((kw, idx) => {
      if (hay.includes(kw)) kwScore += 30 - Math.min(20, idx * 2);
    });
    let score = kwScore;
    if (st.mainBasin.toLowerCase().includes('sungai klang')) score += 12;
    if (!st.isOffline) score += 8;
    if (st.severity === 'DANGER') score += 500;
    else if (st.severity === 'WARNING') score += 300;
    else if (st.severity === 'ALERT') score += 150;
    else if (st.riseM >= 0.15) score += 80;

    if (kwScore > 0) matchedScored.push({ st, score });
    else allScored.push({ st, score });
  }

  if (matchedScored.length > 0) {
    matchedScored.sort((a, b) => b.score - a.score);
    return matchedScored.slice(0, 8).map((x) => x.st);
  }
  if (allowFallbackToState) {
    allScored.sort((a, b) => b.score - a.score);
    return allScored.slice(0, 8).map((x) => x.st);
  }
  return [];
}

export function getLocalLanUrls(port = 3080) {
  const urls = [];
  try {
    const nets = os.networkInterfaces();
    for (const ifaces of Object.values(nets)) {
      for (const info of ifaces || []) {
        if (info.family === 'IPv4' && !info.internal) {
          urls.push(`http://${info.address}:${port}/flood.html`);
        }
      }
    }
  } catch {}
  return urls.length > 0 ? urls : [`http://localhost:${port}/flood.html`];
}

export async function geocodeFloodLocation(query) {
  const q = String(query || '').trim();
  if (!q) return [];
  // 1. Try OpenStreetMap Nominatim scoped to Malaysia first (knows Bangsar South, i-City, Setia Alam, etc.)
  try {
    const nomUrl = `https://nominatim.openstreetmap.org/search?format=json&q=${encodeURIComponent(q)}&countrycodes=my&limit=5`;
    const nomResp = await fetch(nomUrl, {
      headers: { 'User-Agent': 'CY-Wong-HQ-FloodRadar/1.0' },
      signal: AbortSignal.timeout(5500)
    });
    if (nomResp.ok) {
      const nomData = await nomResp.json();
      if (Array.isArray(nomData) && nomData.length > 0) {
        return nomData.map((r) => ({
          name: String(r.display_name || q).split(',').slice(0, 3).join(',').trim(),
          lat: Number(r.lat),
          lon: Number(r.lon)
        }));
      }
    }
  } catch {}

  // 2. Fallback to Open-Meteo global geocoding
  const url = `https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(q)}&count=5&language=en&format=json`;
  const resp = await fetch(url, { signal: AbortSignal.timeout(6500) });
  if (!resp.ok) return [];
  const data = await resp.json();
  return (data?.results || []).map((r) => ({
    name: [r.name, r.admin1, r.country_code].filter(Boolean).join(', '),
    lat: Number(r.latitude),
    lon: Number(r.longitude)
  }));
}

export async function getFloodStatus(options = {}) {
  const { preset = 'i-city', name, lat, lon, force = false, port = 3080 } = options;
  const presetObj = FLOOD_PRESETS[preset] || FLOOD_PRESETS['i-city'];
  const STATE_NAMES = new Set(['johor', 'selangor', 'kuala lumpur', 'penang', 'pulau pinang', 'perak', 'melaka', 'negeri sembilan', 'pahang', 'terengganu', 'kelantan', 'kedah', 'perlis', 'sabah', 'sarawak', 'putrajaya', 'malaysia']);
  const customTokens = String(name || '')
    .split(/[·,]+/)
    .map((x) => x.trim().toLowerCase())
    .filter((x) => x.length >= 2);
  const specificTokens = customTokens.filter((t) => !STATE_NAMES.has(t));
  const GENERIC_PLACE_WORDS = new Set(['jalan', 'taman', 'kampung', 'kg', 'bandar', 'seksyen', 'section', 'persiaran', 'lorong', 'majlis', 'perbandaran', 'daerah', 'malaysia', 'hulu', 'kuala', 'batu', 'sungai', 'pulau', 'bukit', 'kota', 'padang', 'teluk', 'seri', 'sri', 'jaya', 'utama', 'baru', 'lama']);
  const customWords = String(name || '')
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((w) => w.length >= 3 && !GENERIC_PLACE_WORDS.has(w) && !STATE_NAMES.has(w));
  const customStationKws = [...new Set([...specificTokens, ...customWords])];
  const resolvedLat = Number.isFinite(Number(lat)) ? Number(lat) : presetObj.lat;
  const resolvedLon = Number.isFinite(Number(lon)) ? Number(lon) : presetObj.lon;
  const stateCode = name ? resolveJpsStateCode(name, resolvedLat, resolvedLon) : 'SEL';
  const isKlZone = stateCode === 'WPKL' || (Number.isFinite(Number(lon)) && Number(lon) >= 101.62 && stateCode === 'SEL');

  const loc = {
    id: name ? 'custom' : presetObj.id,
    name: name ? String(name).trim() : presetObj.name,
    stateCode,
    lat: resolvedLat,
    lon: resolvedLon,
    highways: name ? [] : presetObj.highways,
    waters: name ? [String(name).trim()] : presetObj.waters,
    stationKeywords: name
      ? (stateCode !== 'SEL' && stateCode !== 'WPKL'
        ? (customStationKws.length > 0 ? customStationKws : customTokens)
        : (isKlZone
          ? [...customStationKws, 'jalan 222', 'kg. gandhi', 'penchala', 'seri kembangan', 'batu caves', 'gombak']
          : [...customStationKws, 'shah alam', 'petaling', 'damansara', 'ttdi jaya', 'usj 1', 'puchong drop', 'bandar klang', 'sri muda']))
      : presetObj.stationKeywords
  };

  const cacheKey = `${loc.id}:${loc.stateCode}:${loc.lat.toFixed(3)},${loc.lon.toFixed(3)}`;
  const cached = statusCache.get(cacheKey);
  if (!force && cached && Date.now() - cached.fetchedAt < CACHE_TTL_MS) {
    return { ...cached.payload, fromCache: true };
  }

  const areaTokens = name
    ? (customTokens.length > 0 ? customTokens : [loc.name.toLowerCase()])
    : (presetObj.areaTokens || ['selangor', 'petaling', 'klang', 'shah alam']);
  const [jpsRes, metRes, rainRes, gaugeRes, pubGaugeRes] = await Promise.allSettled([
    fetchJpsStationsByState(stateCode === 'WPKL' ? 'SEL' : stateCode),
    fetchMetWarnings(areaTokens),
    fetchLocalRain(loc.lat, loc.lon),
    stateCode === 'SEL' || stateCode === 'WPKL' ? fetchNearbyPhysicalRainGauges(loc.lat, loc.lon) : Promise.resolve([]),
    fetchPublicInfoBanjirRainGauges(stateCode === 'WPKL' ? 'SEL' : stateCode, [...loc.stationKeywords, ...areaTokens])
  ]);

  const allStations = jpsRes.status === 'fulfilled' ? jpsRes.value : [];
  const jpsError = jpsRes.status === 'rejected' ? jpsRes.reason?.message : null;
  const stations = rankStationsForLocation(allStations, loc.stationKeywords, Boolean(name));
  const warnings = metRes.status === 'fulfilled' ? metRes.value : [];
  const rain = rainRes.status === 'fulfilled' ? rainRes.value : null;
  const selGauges = gaugeRes.status === 'fulfilled' ? gaugeRes.value : [];
  const pubGauges = pubGaugeRes.status === 'fulfilled' ? pubGaugeRes.value : [];
  let rainGauges = selGauges.length > 0 ? selGauges : pubGauges;
  if (selGauges.length > 0 && pubGauges.length > 0 && name) {
    const seen = new Set(selGauges.map((g) => g.name.replace(/\s*\(f2\)\s*$/i, '').trim().toLowerCase()));
    const exactPub = pubGauges.filter((pg) => {
      const base = pg.name.replace(/\s*\(f2\)\s*$/i, '').trim().toLowerCase();
      return !seen.has(base) && customStationKws.some((kw) => base.includes(kw));
    });
    if (exactPub.length > 0) {
      rainGauges = [...exactPub, ...selGauges].slice(0, 6);
    }
  }

  const dangerStations = stations.filter((s) => !s.isOffline && s.severity === 'DANGER');
  const warningStations = stations.filter((s) => !s.isOffline && s.severity === 'WARNING');
  const alertStations = stations.filter((s) => !s.isOffline && s.severity === 'ALERT');

  const curRain = rain?.currentMm ?? 0;
  const peakRain = rain?.next3hPeakMm ?? 0;
  const maxGauge1h = rainGauges.reduce((mx, g) => Math.max(mx, Number(g.hourlyMm || 0)), 0);
  const maxGauge3h = rainGauges.reduce((mx, g) => Math.max(mx, Number(g.threeHourMm || 0)), 0);
  const topGauge = rainGauges.find((g) => g.hourlyMm === maxGauge1h) || rainGauges[0] || null;
  const hasStormWarning = warnings.some((w) => /thunderstorm|heavy rain|hujan lebat|ribut petir/i.test(`${w.titleEn} ${w.titleBm} ${w.textEn}`));

  const hasDanger = dangerStations.length > 0;
  const hasWarning = warningStations.length > 0;
  const hasAlert = alertStations.length > 0;
  const riverElevated = hasWarning || hasAlert;
  const isExtremeRain = maxGauge1h >= 45 || curRain >= 45;
  const isStrongRain = maxGauge1h >= 25 || curRain >= 25;
  const isHeavyRain = maxGauge1h >= 20 || curRain >= 20;
  const isModRain = maxGauge1h >= 10 || curRain >= 10;
  const hasPeakRain = peakRain >= 15 || maxGauge3h >= 30;
  const hasAnyRealRain = maxGauge1h >= 2 || curRain >= 2 || peakRain >= 5 || maxGauge3h >= 5;

  let alertLevel = 'NORMAL';
  const triggers = [];
  const triggersEn = [];
  const addTrigger = (zh, en) => { triggers.push(zh); triggersEn.push(en); };

  const redRule1 = hasDanger;
  const redRule2 = hasWarning && isHeavyRain;
  const redRule3 = isExtremeRain && riverElevated;

  const orangeRule1 = hasAlert && isHeavyRain;
  const orangeRule2 = hasWarning && (hasStormWarning || hasPeakRain || isModRain);
  const orangeRule3 = false;

  if (redRule1) {
    alertLevel = 'RED_ALERT';
    addTrigger(
      `${dangerStations[0].name} 达 DANGER (${dangerStations[0].level}m)`,
      `${dangerStations[0].name} at DANGER (${dangerStations[0].level}m)`
    );
  } else if (redRule2) {
    alertLevel = 'RED_ALERT';
    addTrigger(
      `${warningStations[0].name} 达 WARNING (${warningStations[0].level}m) + 周边暴雨`,
      `${warningStations[0].name} at WARNING (${warningStations[0].level}m) + Heavy Rain`
    );
  } else if (redRule3) {
    alertLevel = 'RED_ALERT';
    addTrigger(
      maxGauge1h >= 45
        ? `极端暴雨 (${topGauge?.name || ''} 1h ${maxGauge1h}mm) + ${riverElevated ? '河道警戒' : 'MET 雷暴'}`
        : `极端暴雨 (${curRain}mm/h) + ${riverElevated ? '河道警戒' : 'MET 雷暴'}`,
      maxGauge1h >= 45
        ? `Extreme Rain (${topGauge?.name || ''} 1h ${maxGauge1h}mm) + ${riverElevated ? 'River Alert' : 'MET Storm'}`
        : `Extreme Rain (${curRain}mm/h) + ${riverElevated ? 'River Alert' : 'MET Storm'}`
    );
  } else if (orangeRule1 || orangeRule2 || orangeRule3) {
    alertLevel = 'WARNING';
    if (hasWarning) addTrigger(`${warningStations[0].name} 达 WARNING (${warningStations[0].level}m)`, `${warningStations[0].name} at WARNING (${warningStations[0].level}m)`);
    else if (hasAlert) addTrigger(`${alertStations[0].name} 达 ALERT (${alertStations[0].level}m)`, `${alertStations[0].name} at ALERT (${alertStations[0].level}m)`);
    if (isHeavyRain) {
      addTrigger(
        maxGauge1h >= 20 ? `物理雨量筒 ${topGauge?.name || ''} 1h ${maxGauge1h}mm` : `当前暴雨 ${curRain}mm/h`,
        maxGauge1h >= 20 ? `Rain Gauge ${topGauge?.name || ''} 1h ${maxGauge1h}mm` : `Heavy Rain ${curRain}mm/h`
      );
    }
    if (hasPeakRain) addTrigger(`未来/3h 强降雨峰值 ${Math.max(peakRain, maxGauge3h)}mm`, `3h Peak Rain ${Math.max(peakRain, maxGauge3h)}mm`);
    if (hasStormWarning) addTrigger(`MET 官方雷暴警报`, `MET Thunderstorm Warning`);
  } else if (riverElevated || isModRain || hasPeakRain || (hasStormWarning && hasAnyRealRain)) {
    alertLevel = 'ALERT';
    if (hasWarning) addTrigger(`${warningStations[0].name} 达 WARNING (${warningStations[0].level}m，暂无伴随暴雨)`, `${warningStations[0].name} at WARNING (${warningStations[0].level}m, no heavy rain)`);
    else if (hasAlert) addTrigger(`${alertStations[0].name} 达 ALERT (${alertStations[0].level}m)`, `${alertStations[0].name} at ALERT (${alertStations[0].level}m)`);
    if (isModRain) {
      addTrigger(
        maxGauge1h >= 10 ? `物理雨量筒 ${topGauge?.name || ''} 1h ${maxGauge1h}mm` : `当前降雨 ${curRain}mm/h`,
        maxGauge1h >= 10 ? `Rain Gauge ${topGauge?.name || ''} 1h ${maxGauge1h}mm` : `Rain ${curRain}mm/h`
      );
    } else if (hasPeakRain) {
      addTrigger(`未来 3h 降雨峰值 ${peakRain}mm/h`, `Next 3h Peak Rain ${peakRain}mm/h`);
    }
    if (hasStormWarning) addTrigger(`MET 官方雷暴警报生效中`, `MET Thunderstorm Warning active`);
  }

  const topStation = stations.find((s) => !s.isOffline) || stations[0] || null;
  const areaLabel = loc.name.split('·')[0].trim();
  const metNoteZh = hasStormWarning && alertLevel === 'NORMAL' ? ' · MET 周边雷暴留意(本地无雨)' : '';
  const metNoteEn = hasStormWarning && alertLevel === 'NORMAL' ? ' · MET Advisory (local dry)' : '';
  const headlineZh = alertLevel === 'RED_ALERT'
    ? `🚨 红警 DANGER [${areaLabel}]：${triggers[0] || '河道达危险水位'}，请立即移车或避开低洼路段`
    : alertLevel === 'WARNING'
      ? `🟠 橘色预警 WARN [${areaLabel}]：${triggers.join(' · ')}，请准备移车与关注积水`
      : alertLevel === 'ALERT'
        ? `🟡 黄色警戒 ALERT [${areaLabel}]：${triggers.join(' · ')}，留意河水与排水变化`
        : `🟢 一切正常 [${areaLabel}]：${topStation ? `${topStation.name} ${topStation.level}m` : '周边河道平稳'}${curRain > 0 ? ` · 当前微雨 ${curRain}mm/h` : ' · 无降雨'}${metNoteZh}`;

  const headlineEn = alertLevel === 'RED_ALERT'
    ? `🚨 RED ALERT / DANGER [${areaLabel}]: ${triggersEn[0] || 'Danger water level'} — move vehicles & avoid low lanes`
    : alertLevel === 'WARNING'
      ? `🟠 ORANGE WARN [${areaLabel}]: ${triggersEn.join(' · ')} — prepare to move vehicles`
      : alertLevel === 'ALERT'
        ? `🟡 YELLOW ALERT [${areaLabel}]: ${triggersEn.join(' · ')} — monitor river & drainage`
        : `🟢 NORMAL [${areaLabel}]: ${topStation ? `${topStation.name} ${topStation.level}m` : 'Nearby rivers normal'}${curRain > 0 ? ` · Rain ${curRain}mm/h` : ' · Dry'}${metNoteEn}`;

  const payload = {
    ok: true,
    checkedAt: new Date().toISOString(),
    location: loc,
    alertLevel,
    triggers,
    headlineZh,
    headlineEn,
    rain,
    rainGauges,
    warnings,
    stations,
    jpsError,
    lanUrls: getLocalLanUrls(port)
  };

  statusCache.set(cacheKey, { fetchedAt: Date.now(), payload });
  return payload;
}
