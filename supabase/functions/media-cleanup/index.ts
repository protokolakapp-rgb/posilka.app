// Úklid fotek, které už nikam nepatří (audit P2-6): fotky smazaných účtů, smazaných příspěvků
// a vyměněných profilových fotek. Které to jsou, ví databáze (media_orphans – jen soubory starší než den);
// mazat soubory umí jen Storage API, proto funkce. Spouští ji každou noc pg_cron (20261214070000_media_cleanup.sql).
// Je bez přihlášení (--no-verify-jwt): smaže jen to, co už nikdo nepoužívá, a nic nevrací kromě počtu.
import { createClient } from 'npm:@supabase/supabase-js@2';

Deno.serve(async () => {
  const db = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data, error } = await db.rpc('media_orphans', { p_limit: 500 });
  if (error) return Response.json({ ok: false, error: error.message }, { status: 500 });
  const paths = (data ?? []) as string[];
  let removed = 0;
  for (let i = 0; i < paths.length; i += 100) {
    const { data: gone, error: e } = await db.storage.from('media').remove(paths.slice(i, i + 100));
    if (e) return Response.json({ ok: false, removed, error: e.message }, { status: 500 });
    removed += gone?.length ?? 0;
  }
  return Response.json({ ok: true, removed });
});
