import express from 'express';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { getFloodStatus, geocodeFloodLocation, FLOOD_PRESETS } from './flood-monitor.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = Number(process.env.PORT) || 3085;
const HOST = process.env.HOST || '0.0.0.0';

app.use(express.json({ limit: '1mb' }));
app.use(express.static(path.join(__dirname, 'public')));

app.get('/health', (_req, res) => {
  res.json({ ok: true, service: 'weather-river-radar', timestamp: new Date().toISOString() });
});

app.get('/api/flood/status', async (req, res) => {
  try {
    const data = await getFloodStatus({
      preset: req.query.preset || 'i-city',
      name: req.query.name || undefined,
      lat: req.query.lat !== undefined ? Number(req.query.lat) : undefined,
      lon: req.query.lon !== undefined ? Number(req.query.lon) : undefined,
      force: req.query.refresh === '1' || req.query.refresh === 'true',
      port: PORT
    });
    res.json({ ...data, presets: Object.values(FLOOD_PRESETS) });
  } catch (err) {
    res.status(500).json({ ok: false, error: err?.message || 'Radar fetch failed' });
  }
});

app.get('/api/flood/geocode', async (req, res) => {
  try {
    const results = await geocodeFloodLocation(req.query.q || '');
    res.json({ ok: true, results });
  } catch (err) {
    res.json({ ok: false, results: [], error: err?.message });
  }
});

app.listen(PORT, HOST, () => {
  console.log(`[Weather & River Radar] Running at http://localhost:${PORT}`);
});
