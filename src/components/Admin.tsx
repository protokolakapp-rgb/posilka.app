import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Button, Card, ErrorBox, Field, Flash, ListCard, Loading, P, Row, Stats, Toggle } from '@/components/ui';
import {
  adminSeasons, adminSetAdmin, adminSetBan, adminSetModule, adminStats, adminUsers, useAdmin, type AdminUser,
} from '@/lib/admin';
import { useMe } from '@/lib/auth';
import { gcMetric } from '@/lib/competitions';
import { useLoad } from '@/lib/data';
import { fmtNum, fmtShort } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { useModules, type ModuleKey } from '@/lib/modules';
import { errorText } from '@/lib/supabase';
import { colors, fonts } from '@/theme';

/** Přehled: počty uživatelů, aktivita, komunita, nahlášení */
export function AdminOverview({ onReports, onTrainers }: { onReports: () => void; onTrainers?: () => void }) {
  const { data, error, reload } = useLoad(adminStats, []);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  return (
    <View>
      <Stats items={[
        { value: fmtNum(data.users), label: tx('Účtů') },
        { value: fmtNum(data.active_7), label: tx('Aktivních 7 dní') },
        { value: fmtNum(data.active_30), label: tx('Aktivních 30 dní') },
      ]} />
      <View style={{ height: 8 }} />
      <Stats items={[
        { value: fmtNum(data.new_7), label: tx('Nových 7 dní') },
        { value: fmtNum(data.workouts_7), label: tx('Tréninků 7 dní') },
        { value: fmtNum(data.community), label: tx('V komunitě') },
      ]} />
      <View style={{ height: 8 }} />
      <Stats items={[
        { value: fmtNum(data.posts_7), label: tx('Příspěvků 7 dní') },
        { value: fmtNum(data.friendships), label: tx('Přátelství') },
        { value: fmtNum(data.season_members), label: tx('V sezóně') },
      ]} />
      <P small muted style={{ marginTop: 8 }}>
        {tx('Sportovci: {c} · trenéři: {t} · zablokovaní: {b} · admini: {a}', { c: data.users, t: data.trainers, b: data.banned, a: data.admins })}
      </P>
      {data.open_reports > 0 && (
        <Card panel onPress={onReports} style={{ marginTop: 12 }}>
          <Text style={{ fontFamily: fonts.displayBold, fontSize: 20, color: colors.ink }}>
            {tn(data.open_reports, '{n} otevřené nahlášení|{n} otevřená nahlášení|{n} otevřených nahlášení')}
          </Text>
          <P small>{tx('Klepni a vyřiď je.')}</P>
        </Card>
      )}
      {(data.trainer_requests ?? 0) > 0 && onTrainers && (
        <Card panel onPress={onTrainers} style={{ marginTop: 12 }}>
          <Text style={{ fontFamily: fonts.displayBold, fontSize: 20, color: colors.ink }}>
            {tn(data.trainer_requests, '{n} žádost o ověření trenéra|{n} žádosti o ověření trenéra|{n} žádostí o ověření trenéra')}
          </Text>
          <P small>{tx('Klepni a vyřiď je.')}</P>
        </Card>
      )}
    </View>
  );
}

/** Uživatelé: hledání, blokování; vlastník navíc e-maily a jmenování adminů */
export function AdminUsers() {
  const me = useMe();
  const { level } = useAdmin();
  const owner = level === 'owner';
  const [q, setQ] = useState('');
  const [query, setQuery] = useState('');
  const [msg, setMsg] = useState<{ text: string; kind?: 'ok' | 'bad' } | null>(null);
  useEffect(() => { const t = setTimeout(() => setQuery(q.trim()), 350); return () => clearTimeout(t); }, [q]);
  const { data, error, reload } = useLoad(() => adminUsers(query), [query]);

  async function run(fn: () => Promise<void>, ok: string) {
    setMsg(null);
    try { await fn(); setMsg({ text: ok }); reload(); } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); }
  }

  return (
    <View>
      <Field value={q} onChangeText={setQ} placeholder={owner ? tx('Jméno, přezdívka nebo e-mail') : tx('Jméno nebo přezdívka')}
        autoCapitalize="none" autoCorrect={false} accessibilityLabel={tx('Hledat uživatele')} />
      <Flash text={msg?.text ?? null} kind={msg?.kind} />
      {error ? <ErrorBox error={error} onRetry={reload} /> : !data ? <Loading /> : data.length === 0
        ? <P muted small>{tx('Nikoho takového jsme nenašli.')}</P>
        : data.map(u => <UserRow key={u.id} u={u} self={u.id === me.id} owner={owner} run={run} />)}
      <P small muted style={{ marginTop: 10 }}>{tx('Ukazuje se nejvýš 50 účtů (nejnovější první).')}</P>
    </View>
  );
}

function UserRow({ u, self, owner, run }: { u: AdminUser; self: boolean; owner: boolean; run: (fn: () => Promise<void>, ok: string) => void }) {
  const [open, setOpen] = useState(false);
  const canBan = !self && u.admin !== 'owner' && (owner || !u.admin);
  return (
    <View style={{ borderTopWidth: 1, borderColor: colors.lineSoft, paddingVertical: 8 }}>
      <Pressable onPress={() => setOpen(o => !o)} accessibilityRole="button">
        <Row>
          <View style={{ flex: 1 }}>
            <P bold numberOfLines={1}>{u.name}{u.nick ? ` · @${u.nick}` : ''}{self ? tx(' (ty)') : ''}</P>
            <P small muted numberOfLines={1}>
              {[u.admin === 'owner' ? tx('hlavní admin') : u.admin === 'admin' ? tx('admin') : u.role === 'verified_trainer' ? tx('ověřený trenér') : u.role === 'trainer' ? tx('trenér') : tx('sportovec'),
                tn(u.workouts, '{n} trénink|{n} tréninky|{n} tréninků'),
                u.last_workout ? tx('naposledy {d}', { d: fmtShort(u.last_workout) }) : null,
                u.banned ? tx('ZABLOKOVANÝ') : null].filter(Boolean).join(' · ')}
            </P>
            {u.email ? <P small muted numberOfLines={1}>{u.email}</P> : null}
          </View>
        </Row>
      </Pressable>
      {open && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 6 }}>
          <P small muted style={{ width: '100%' }}>{tx('Účet od {d}', { d: fmtShort(u.created_at.slice(0, 10)) })}{u.community ? ` · ${tx('v komunitě')}` : ''}</P>
          {u.nick && u.community && !u.banned
            ? <Button small title={tx('Profil')} onPress={() => router.push({ pathname: '/person/[id]', params: { id: u.id } })} /> : null}
          {canBan && (u.banned
            ? <Button small title={tx('Odblokovat')} onPress={() => run(() => adminSetBan(u.id, false), tx('Odblokováno.'))} />
            : <Button small kind="bad" title={tx('Zablokovat v komunitě')} onPress={() => run(() => adminSetBan(u.id, true), tx('Účet zablokovaný.'))} />)}
          {owner && !self && u.admin !== 'owner' && (u.admin
            ? <Button small kind="bad" title={tx('Odebrat admina')} onPress={() => run(() => adminSetAdmin(u.id, false), tx('Už není admin.'))} />
            : <Button small title={tx('Jmenovat adminem')} onPress={() => run(() => adminSetAdmin(u.id, true), tx('{name} je teď admin.', { name: u.name }))} />)}
        </View>
      )}
    </View>
  );
}

/** Sezóny: seznam (i minulé), úprava a nová */
export function AdminSeasonsList() {
  const { data, error, reload } = useLoad(adminSeasons, []);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  return (
    <View>
      <Button kind="primary" title={tx('+ Nová sezóna')} onPress={() => router.push('/admin-season')} style={{ alignSelf: 'flex-start', marginBottom: 12 }} />
      {data.length === 0 && <P muted small>{tx('Zatím žádná sezóna.')}</P>}
      {data.map(s => (
        <Card key={s.id} onPress={() => router.push({ pathname: '/admin-season', params: { id: s.id } })} style={{ marginBottom: 10 }}>
          <Text style={{ fontFamily: fonts.bodySemi, fontSize: 11, letterSpacing: 0.9, textTransform: 'uppercase', color: colors.muted }}>
            {fmtShort(s.starts_on)} – {fmtShort(s.ends_on)} · {tn(s.members, '{n} účastník|{n} účastníci|{n} účastníků')}
          </Text>
          <Text style={{ fontFamily: fonts.displayBold, fontSize: 22, color: colors.ink }}>{s.title.cs}</Text>
          <P small>{s.goals.map(g => gcMetric(g.metric).amount(g.target)).join(' · ')}</P>
        </Card>
      ))}
    </View>
  );
}

/** Moduly aplikace pro všechny (jen vlastník) */
export function AdminModules() {
  const { app, reload } = useModules();
  const [err, setErr] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const items: { key: ModuleKey; label: string; hint: string }[] = [
    { key: 'trainers', label: tx('Trenéři'), hint: tx('trenérské účty, klienti, termíny, seznam trenérů') },
    { key: 'gamification', label: tx('Gamifikace'), hint: tx('odznaky, XP, úkoly, výzvy, sezóny, žebříček') },
    { key: 'social', label: tx('Sociální síť'), hint: tx('profily, přátelé, příspěvky, výzvy s přáteli') },
    { key: 'shop', label: tx('Obchod'), hint: tx('katalog z e-shopu (produkty v Supabase → shop_products)') },
    { key: 'mealplan', label: tx('Jídelníček'), hint: tx('plán jídel na týden, Doplň mi den, nákupní seznam') },
    { key: 'sports', label: tx('Sporty'), hint: tx('kolový časovač, kola a sparing, techniky, pásky, sparing parťák') },
    { key: 'clubs', label: tx('Účty posiloven'), hint: tx('převzetí posilovny s IČO, oficiální profil, štítek Ověřeno (potřebuje Sociální síť)') },
  ];
  async function set(key: ModuleKey, v: boolean) {
    setBusy(true); setErr(null);
    try { await adminSetModule(key, v); await reload(); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  }
  return (
    <View>
      <P small muted style={{ marginBottom: 8 }}>{tx('Platí pro celou aplikaci. Lidé změnu uvidí po návratu do aplikace.')}</P>
      <ListCard>{items.map(i => <Toggle key={i.key} label={i.label} hint={i.hint} value={app[i.key]} onChange={v => { if (!busy) set(i.key, v); }} />)}</ListCard>
      <Flash text={err} kind="bad" />
    </View>
  );
}

