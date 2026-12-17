// Export posilovny do CSV (20261217170000_gym_monthly_export.sql). Aplikace si přes gym_export_link vezme
// jednorázový odkaz (64 hex, platí 10 minut, nejvýš 5 stažení) a otevře ho v prohlížeči – ten soubor stáhne.
// Bez přihlášení (--no-verify-jwt): prohlížeč token Supabase nemá, oprávnění ověří gym_export_take
// (majitel / správce ověřené posilovny ve chvíli stažení). Funkce nic neukládá a nic nezapisuje do logu.
import { createClient } from 'npm:@supabase/supabase-js@2';

const GONE = [
  'Odkaz na export vypršel. V Posilce vytvoř nový.',
  'This export link has expired. Create a new one in Posilka.',
  'Посилання на експорт застаріло. Створи нове в Posilka.',
  'Ссылка на экспорт устарела. Создай новую в Posilka.',
].join('\n');

const text = (body: string, status: number) =>
  new Response(body, { status, headers: { 'content-type': 'text/plain; charset=utf-8', 'cache-control': 'no-store', 'x-robots-tag': 'noindex' } });

Deno.serve(async (req) => {
  if (req.method !== 'GET') return text('GET only', 405);
  const t = new URL(req.url).searchParams.get('t') ?? '';
  if (!/^[0-9a-f]{64}$/.test(t)) return text(GONE, 404);
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data, error } = await db.rpc('gym_export_take', { p_token: t });
  if (error) return text('Export se nepovedl. / Export failed.', 500);
  if (!data) return text(GONE, 410);
  const { filename, csv } = data as { filename: string; csv: string };
  const safe = filename.replace(/[^a-z0-9._-]/gi, '_');
  // BOM: Excel pak pozná UTF-8 (háčky a čárky); oddělovač je středník jako v českém Excelu
  return new Response('\ufeff' + csv + '\r\n', {
    headers: {
      'content-type': 'text/csv; charset=utf-8',
      'content-disposition': `attachment; filename="${safe}"`,
      'cache-control': 'no-store',
      'x-robots-tag': 'noindex',
      'referrer-policy': 'no-referrer',
    },
  });
});
