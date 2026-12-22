import { getFloodStatus } from '../../flood-monitor.js';

export default async (req) => {
  try {
    const token = (process.env.TELEGRAM_BOT_TOKEN || '').trim();
    const chatId = (process.env.TELEGRAM_CHAT_ID || '').trim();
    if (!token || !chatId) {
      return Response.json({
        ok: false,
        configured: false,
        message: 'Set TELEGRAM_BOT_TOKEN and TELEGRAM_CHAT_ID in Netlify Environment Variables to enable push alerts.'
      });
    }
    const url = new URL(req.url);
    const q = url.searchParams;
    const expectedSecret = (process.env.NOTIFY_SECRET || '').trim();
    const providedSecret = (req.headers.get('x-notify-secret') || q.get('secret') || '').trim();
    if (expectedSecret && providedSecret !== expectedSecret) {
      return Response.json({ ok: false, error: 'Unauthorized: invalid notify secret' }, { status: 401 });
    }
    const preset = q.get('preset') || process.env.ALERT_PRESET || 'i-city';
    const force = q.get('force') === '1';
    const data = await getFloodStatus({ preset, force: true });

    if (!force && data.alertLevel !== 'WARNING' && data.alertLevel !== 'RED_ALERT') {
      return Response.json({ ok: true, sent: false, alertLevel: data.alertLevel, reason: 'Below WARNING threshold' });
    }

    const msg = `${data.headlineZh}\n\n📍 ${data.location?.name || preset}\n🌧️ Rain: ${data.rain?.currentMm ?? 0}mm/h (3h Peak ${data.rain?.next3hPeakMm ?? 0}mm/h)`;
    const tgResp = await fetch(`https://api.telegram.org/bot${encodeURIComponent(token)}/sendMessage`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ chat_id: chatId, text: msg })
    });
    const tgJson = await tgResp.json().catch(() => ({}));
    return Response.json({ ok: tgResp.ok, sent: tgResp.ok, alertLevel: data.alertLevel, telegram: tgJson });
  } catch (err) {
    return Response.json({ ok: false, error: err?.message || 'Notify failed' }, { status: 500 });
  }
};
