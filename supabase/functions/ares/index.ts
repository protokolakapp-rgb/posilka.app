// Dohledání firmy podle IČO v ARES (veřejný rejstřík ekonomických subjektů MF ČR) – účty posiloven (20261215100000_clubs.sql).
// Aplikace ukáže „Našli jsme: …“ před odesláním žádosti o posilovnu a admin si tím ověří žádost.
// Jen pro přihlášené: token se ověří přes Supabase Auth (nasazeno s --no-verify-jwt kvůli novým podpisovým klíčům).
// Nic neukládá, vrací jen veřejné údaje z ARES.
import { createClient } from 'npm:@supabase/supabase-js@2';

const ARES = 'https://ares.gov.cz/ekonomicke-subjekty-v-be/rest/ekonomicke-subjekty/';
const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'POST, OPTIONS',
};
const json = (body: unknown, status = 200) => Response.json(body, { status, headers: CORS });

/** stejná kontrola jako `_ico_ok` v SQL a `icoValid` v aplikaci */
function icoValid(ico: string) {
  if (!/^[0-9]{8}$/.test(ico)) return false;
  let s = 0;
  for (let i = 0; i < 7; i++) s += Number(ico[i]) * (8 - i);
  const r = s % 11;
  const c = r === 0 ? 1 : r === 1 ? 0 : 11 - r;
  return c === Number(ico[7]);
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response('ok', { headers: CORS });
  const token = (req.headers.get('Authorization') ?? '').replace(/^Bearer\s+/i, '');
  const auth = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!, { auth: { persistSession: false } });
  const { data: user } = token ? await auth.auth.getUser(token) : { data: { user: null } };
  if (!user?.user) return json({ error: 'Nejsi přihlášený/á.' }, 401);

  let ico = '';
  try { ico = String((await req.json())?.ico ?? '').replace(/\s/g, ''); } catch { /* prázdné tělo */ }
  if (!icoValid(ico)) return json({ error: 'IČO nesedí – má 8 číslic a poslední je kontrolní.' }, 400);

  let res: Response;
  try {
    res = await fetch(ARES + ico, { headers: { Accept: 'application/json' }, signal: AbortSignal.timeout(8000) });
  } catch {
    return json({ error: 'ARES teď neodpovídá, zkus to za chvíli.' }, 502);
  }
  if (res.status === 404) return json({ found: false, ico });
  if (!res.ok) return json({ error: 'ARES teď neodpovídá, zkus to za chvíli.' }, 502);
  const a = await res.json();
  return json({
    found: true,
    ico,
    name: typeof a.obchodniJmeno === 'string' ? a.obchodniJmeno : null,
    address: typeof a.sidlo?.textovaAdresa === 'string' ? a.sidlo.textovaAdresa : null,
    active: !a.datumZaniku,
    since: typeof a.datumVzniku === 'string' ? a.datumVzniku : null,
  });
});
