// Rozvrh na webu posilovny (20261218110000_gym_web_schedule.sql). Posilovna si na web vloží
//   <script src="https://<projekt>.supabase.co/functions/v1/gym-widget?k=<klíč>" async></script>
// a skript vykreslí rozvrh na 7 dní (volitelně ?days=14, ?lang=en|uk|ru, ?color=%23FF5A1F). ?format=json vrátí data.
// Bez přihlášení (--no-verify-jwt): veřejné je jen to, co gym_web_schedule pustí (vypnuto / neplatný klíč = null).
// Supabase na svých doménách nepovoluje HTML, proto JavaScript (Shadow DOM, texty přes textContent).
import { createClient } from 'npm:@supabase/supabase-js@2';
import { pickColor, pickLang, widgetJs, type WebSchedule } from './widget.ts';

Deno.serve(async (req) => {
  if (req.method !== 'GET') return new Response('GET only', { status: 405 });
  const q = new URL(req.url).searchParams;
  const key = q.get('k') ?? '';
  const days = Math.min(14, Math.max(1, Number(q.get('days')) || 7));
  let data: WebSchedule | null = null;
  if (/^[0-9a-f]{32}$/.test(key)) {
    const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
    const r = await db.rpc('gym_web_schedule', { p_key: key, p_days: days });
    if (!r.error) data = r.data as WebSchedule | null;
  }
  const common = { 'access-control-allow-origin': '*', 'cache-control': 'public, max-age=300', 'x-robots-tag': 'noindex' };
  if (q.get('format') === 'json') {
    return new Response(JSON.stringify(data), { status: data ? 200 : 404, headers: { ...common, 'content-type': 'application/json; charset=utf-8' } });
  }
  return new Response(widgetJs(data, pickLang(q.get('lang')), pickColor(q.get('color')), days),
    { headers: { ...common, 'content-type': 'application/javascript; charset=utf-8' } });
});
