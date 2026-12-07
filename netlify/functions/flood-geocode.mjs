import { geocodeFloodLocation } from '../../flood-monitor.js';

export default async (req) => {
  try {
    const url = new URL(req.url);
    const q = url.searchParams.get('q') || '';
    const results = await geocodeFloodLocation(q);
    return Response.json({ ok: true, results });
  } catch (err) {
    return Response.json({ ok: false, results: [], error: err?.message });
  }
};
