export default async () => {
  return Response.json({
    ok: true,
    service: 'weather-river-radar',
    platform: 'netlify',
    timestamp: new Date().toISOString()
  });
};
