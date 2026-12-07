import { getFloodStatus, FLOOD_PRESETS } from '../../flood-monitor.js';

export default async (req) => {
  try {
    const url = new URL(req.url);
    const q = url.searchParams;
    const data = await getFloodStatus({
      preset: q.get('preset') || 'i-city',
      name: q.get('name') || undefined,
      lat: q.get('lat') !== null ? Number(q.get('lat')) : undefined,
      lon: q.get('lon') !== null ? Number(q.get('lon')) : undefined,
      force: q.get('refresh') === '1' || q.get('refresh') === 'true'
    });
    return Response.json(
      { ...data, presets: Object.values(FLOOD_PRESETS) },
      { headers: { 'Cache-Control': 'no-store' } }
    );
  } catch (err) {
    return Response.json(
      { ok: false, error: err?.message || 'Radar fetch failed' },
      { status: 500 }
    );
  }
};
