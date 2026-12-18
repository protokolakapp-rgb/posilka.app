import Ionicons from '@expo/vector-icons/Ionicons';
import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { HomeRow } from '@/components/HomeRow';
import { Button, Chips, Field, Flash, H2, P, Toggle } from '@/components/ui';
import {
  coachPackageClose, coachPackages, coachPackageSave, coachPackageUse, coachPaymentAdd, coachPaymentDelete, coachTemplateSend, money,
  myCoachTemplates, myCoachUnseen, trainerAttention, workoutCommentAdd, workoutCommentDelete, workoutComments, workoutCommentsSeen,
  type Attention, type AttentionItem, type CoachPackage,
} from '@/lib/coach';
import { useLoad } from '@/lib/data';
import { dayLabel, fmtDateTime, fmtNum } from '@/lib/format';
import { tn, tx, u } from '@/lib/i18n';
import { getLocal, setLocal } from '@/lib/local';
import { useModules } from '@/lib/modules';
import { listTemplates } from '@/lib/workouts';
import { errorText } from '@/lib/supabase';
import { colors, fonts, radius } from '@/theme';

/** jedna věta k důvodu */
export function attentionText(i: AttentionItem) {
  switch (i.kind) {
    case 'reply': return tn(i.n, 'odpověděl/a na komentář|odpověděl/a {n}× na komentář|odpověděl/a {n}× na komentář');
    case 'idle': return i.days == null ? tx('ještě nezapsal/a žádný trénink') : tx('necvičí {n} dní', { n: i.days });
    case 'food': return tx('{n} dny nezapsal/a jídlo', { n: i.days });
    case 'stall': return tx('{ex} {kg} {u} už {w} týdny beze změny', { ex: i.exercise, kg: fmtNum(i.kg), u: u('kg'), w: i.weeks });
    case 'record': return tx('nový rekord: {ex} {kg} {u}', { ex: i.exercise, kg: fmtNum(i.kg), u: u('kg') });
    case 'owes': return tx('dluží {m}', { m: money(i.amount, fmtNum) });
    case 'package': return i.left <= 0 ? tx('balíček je vyčerpaný') : tx('v balíčku zbývá poslední trénink');
  }
}
const ICON: Record<AttentionItem['kind'], 'chatbubble-ellipses' | 'hourglass' | 'restaurant' | 'trending-up' | 'trophy' | 'cash' | 'albums'> = {
  reply: 'chatbubble-ellipses', idle: 'hourglass', food: 'restaurant', stall: 'trending-up', record: 'trophy', owes: 'cash', package: 'albums',
};
/** podpis důvodů – ✕ schová klienta, dokud se důvody nezmění */
const sig = (a: Attention) => a.items.map(i => JSON.stringify(i)).join('|');
const seenKey = (id: string) => `attn:${id}`;

/** Přehled trenéra: „Kdo potřebuje pozornost“ – jeden řádek na klienta, klepnutí = odpověď nebo detail klienta */
export function AttentionSection() {
  const { on } = useModules();
  const { data } = useLoad(async () => {
    if (!on.trainers) return null;
    const list = await trainerAttention().catch((): Attention[] => []);
    const seen: Record<string, string | null> = {};
    for (const a of list) seen[a.client.id] = await getLocal(seenKey(a.client.id));
    return { list, seen };
  }, [on.trainers]);
  const [gone, setGone] = useState<string[]>([]);
  if (!data) return null;
  const list = data.list.filter(a => data.seen[a.client.id] !== sig(a) && !gone.includes(a.client.id));
  if (!list.length) return null;
  return (
    <View testID="attention">
      <H2>{tx('Kdo potřebuje pozornost')}</H2>
      {list.slice(0, 8).map(a => {
        const first = a.items[0];
        return (
          <HomeRow key={a.client.id} icon={ICON[first.kind]} accent={first.kind === 'reply'} testID="attention-row"
            title={a.client.name} sub={a.items.map(attentionText).join(' · ')}
            onPress={() => first.kind === 'reply'
              ? router.push({ pathname: '/workout/[id]', params: { id: first.workout_id } })
              : router.push({ pathname: '/client/[id]', params: { id: a.client.id } })}
            onDismiss={() => { setGone(g => [...g, a.client.id]); setLocal(seenKey(a.client.id), sig(a)); }} />
        );
      })}
      {list.length > 8 && <P small muted>{tx('a další: {n}', { n: list.length - 8 })}</P>}
    </View>
  );
}

/** Přehled klienta: „Trenér okomentoval trénink“ */
export function CoachUnseenRow() {
  const { on } = useModules();
  const { data } = useLoad(() => (on.trainers ? myCoachUnseen().catch(() => []) : Promise.resolve([])), [on.trainers]);
  const w = data?.[0];
  if (!w) return null;
  return (
    <HomeRow icon="chatbubble-ellipses" accent testID="coach-unseen"
      title={data.length > 1 ? tn(data.length, 'Trenér okomentoval {n} trénink|Trenér okomentoval {n} tréninky|Trenér okomentoval {n} tréninků') : tx('Trenér okomentoval trénink')}
      sub={`${w.title} · ${dayLabel(w.date).toLowerCase()}`}
      onPress={() => router.push({ pathname: '/workout/[id]', params: { id: w.workout_id } })} />
  );
}

/** Odkaz z karty tréninku klienta (trenér) do vlákna */
export function CommentLink({ workoutId }: { workoutId: string }) {
  return (
    <Pressable onPress={() => router.push({ pathname: '/workout/[id]', params: { id: workoutId } })} accessibilityRole="link" testID="comment-link"
      style={{ flexDirection: 'row', alignItems: 'center', gap: 6, alignSelf: 'flex-start', marginTop: -6, marginBottom: 14, paddingVertical: 4 }}>
      <Ionicons name="chatbubble-outline" size={16} color={colors.muted} />
      <Text style={{ fontFamily: fonts.bodySemi, color: colors.muted, fontSize: 14 }}>{tx('Komentovat')}</Text>
    </Pressable>
  );
}

/** Detail tréninku: soukromé vlákno trenér ↔ klient (jen když má klient trenéra, nebo už vlákno existuje) */
export function WorkoutComments({ workoutId }: { workoutId: string }) {
  const { on } = useModules();
  const { data, reload } = useLoad(() => (on.trainers ? workoutComments(workoutId).catch(() => null) : Promise.resolve(null)), [workoutId, on.trainers]);
  const [text, setText] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const unseen = !!data?.items.some(c => !c.mine && !c.seen);
  useEffect(() => { if (unseen) workoutCommentsSeen(workoutId).catch(() => {}); }, [unseen, workoutId]);
  if (!data || (!data.can && !data.items.length)) return null;
  const send = async () => {
    setBusy(true); setErr(null);
    try { await workoutCommentAdd(workoutId, text); setText(''); reload(); } catch (e) { setErr(errorText(e)); } finally { setBusy(false); }
  };
  return (
    <View testID="workout-comments">
      <H2>{tx('Komentáře')}</H2>
      {data.items.map(c => (
        <View key={c.id} style={{ alignSelf: c.mine ? 'flex-end' : 'flex-start', maxWidth: '86%', marginBottom: 8 }}>
          <View style={{ backgroundColor: c.mine ? colors.accentSoft : colors.surface2, borderRadius: radius.md, paddingVertical: 8, paddingHorizontal: 12 }}>
            <Text selectable style={{ fontFamily: fonts.body, fontSize: 15, color: colors.ink }}>{c.body}</Text>
          </View>
          <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 2, alignSelf: c.mine ? 'flex-end' : 'flex-start' }}>
            <P small muted>{c.mine ? fmtDateTime(c.created_at) : `${c.author.name} · ${fmtDateTime(c.created_at)}`}</P>
            {c.mine && (
              <Pressable onPress={() => workoutCommentDelete(c.id).then(reload).catch(e => setErr(errorText(e)))} hitSlop={8}
                accessibilityRole="button" accessibilityLabel={tx('Smazat komentář')}>
                <Ionicons name="trash-outline" size={15} color={colors.muted} />
              </Pressable>
            )}
          </View>
        </View>
      ))}
      {!data.items.length && <P small muted>{tx('Soukromé komentáře mezi trenérem a klientem k tomuto tréninku.')}</P>}
      {data.can && (
        <View style={{ marginTop: 6 }}>
          <Field label={data.items.length ? tx('Odpovědět') : tx('Komentář k tréninku')} value={text} onChangeText={setText}
            maxLength={500} multiline placeholder={tx('např. Pěkně! Příště zkus +2,5 kg.')} />
          <View testID="comment-send"><Button kind="primary" small title={tx('Poslat')} loading={busy} disabled={!text.trim()} onPress={send} style={{ alignSelf: 'flex-start' }} /></View>
        </View>
      )}
      {!data.can && <P small muted>{tx('Odpovídat jde jen svému současnému trenérovi.')}</P>}
      {err && <View style={{ marginTop: 8 }}><Flash text={err} kind="bad" /></View>}
    </View>
  );
}

// ---------- balíčky tréninků (trenér v detailu klienta, klient na Přehledu) ----------
const SESSIONS = [5, 10, 20] as const;

/** Jeden balíček: zbývá / zaplaceno / dluh; trenér odečítá, vrací, zapisuje platby, uzavírá */
function PackageCard({ p, coach, onChanged }: { p: CoachPackage; coach: boolean; onChanged: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [pay, setPay] = useState('');
  const [err, setErr] = useState<string | null>(null);
  const run = async (k: string, fn: () => Promise<unknown>) => {
    setBusy(k); setErr(null);
    try { await fn(); onChanged(); } catch (e) { setErr(errorText(e)); } finally { setBusy(null); }
  };
  const pct = p.sessions_total ? Math.min(1, p.used / p.sessions_total) : 0;
  return (
    <View testID="package" style={{ backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 14, marginBottom: 10, opacity: p.closed ? 0.6 : 1 }}>
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8 }}>
        <Text style={{ flex: 1, fontFamily: fonts.displayBold, fontSize: 19, color: colors.ink }}>{p.title}</Text>
        <Text style={{ fontFamily: fonts.displayBold, fontSize: 22, color: p.left <= 1 && !p.closed ? colors.accentInk : colors.ink }}>
          {tx('{n} / {t}', { n: p.left, t: p.sessions_total })}
        </Text>
      </View>
      <P small muted>{p.closed ? tx('uzavřený') : p.left <= 0 ? tx('vyčerpaný') : tn(p.left, 'zbývá {n} trénink|zbývají {n} tréninky|zbývá {n} tréninků')}
        {p.valid_until ? ` · ${p.expired ? tx('platnost skončila {d}', { d: dayLabel(p.valid_until).toLowerCase() }) : tx('platí do {d}', { d: dayLabel(p.valid_until).toLowerCase() })}` : ''}</P>
      <View style={{ height: 6, borderRadius: 3, backgroundColor: colors.surface2, marginVertical: 8, overflow: 'hidden' }}>
        <View style={{ width: `${pct * 100}%`, height: 6, backgroundColor: colors.accent }} />
      </View>
      {p.price != null && (
        <P small style={{ color: (p.owed ?? 0) > 0 ? colors.bad : colors.ok }}>
          {(p.owed ?? 0) > 0 ? tx('Cena {c} · zaplaceno {z} · zbývá doplatit {d}', { c: money(p.price, fmtNum), z: money(p.paid, fmtNum), d: money(p.owed, fmtNum) })
            : tx('Cena {c} · zaplaceno ✓', { c: money(p.price, fmtNum) })}
        </P>
      )}
      {p.note ? <P small muted>{p.note}</P> : null}
      {coach && !p.closed && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginTop: 10 }}>
          <View testID="package-use"><Button small kind="primary" title={tx('− 1 trénink')} loading={busy === 'use'} disabled={p.left <= 0} onPress={() => run('use', () => coachPackageUse(p.id, 1))} /></View>
          {p.used > 0 && <Button small title={tx('Vrátit')} loading={busy === 'undo'} onPress={() => run('undo', () => coachPackageUse(p.id, -1))} />}
          <Button small title={tx('Uzavřít')} loading={busy === 'close'} onPress={() => run('close', () => coachPackageClose(p.id))} />
        </View>
      )}
      {coach && !p.closed && (
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', gap: 8, marginTop: 10 }}>
          <Field label={tx('Zaplaceno (Kč)')} value={pay} onChangeText={setPay} keyboardType="numeric" style={{ flex: 1, marginBottom: 0 }} />
          <View testID="package-pay"><Button small title={tx('Zapsat platbu')} loading={busy === 'pay'} disabled={!(Number(pay.replace(',', '.')) > 0)}
            onPress={() => run('pay', () => coachPaymentAdd(p.id, Number(pay.replace(',', '.'))).then(() => setPay('')))} /></View>
        </View>
      )}
      {coach && p.closed && <Button small title={tx('Znovu otevřít')} style={{ alignSelf: 'flex-start', marginTop: 8 }} onPress={() => run('open', () => coachPackageClose(p.id, false))} />}
      {coach && p.payments.length > 0 && (
        <View style={{ marginTop: 8 }}>
          {p.payments.map(x => (
            <View key={x.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <P small muted style={{ flex: 1 }}>{`${dayLabel(x.paid_on)} · ${money(x.amount, fmtNum)}${x.note ? ` · ${x.note}` : ''}`}</P>
              <Pressable onPress={() => run('del', () => coachPaymentDelete(x.id))} hitSlop={8} accessibilityRole="button" accessibilityLabel={tx('Smazat platbu')}>
                <Ionicons name="trash-outline" size={15} color={colors.muted} />
              </Pressable>
            </View>
          ))}
        </View>
      )}
      {err && <View style={{ marginTop: 8 }}><Flash text={err} kind="bad" /></View>}
    </View>
  );
}

/** Detail klienta → Balíčky (trenér) */
export function PackagesTab({ clientId }: { clientId: string }) {
  const { data, error, reload } = useLoad(() => coachPackages(clientId), [clientId]);
  const [open, setOpen] = useState(false);
  const [sessions, setSessions] = useState<number>(10);
  const [custom, setCustom] = useState('');
  const [price, setPrice] = useState('');
  const [paid, setPaid] = useState(false);
  const [months, setMonths] = useState<0 | 3 | 6>(0);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const n = sessions || Number(custom);
  const save = async () => {
    setBusy(true); setMsg(null);
    try {
      const pr = price.trim() ? Number(price.replace(',', '.')) : null;
      const until = months ? (() => { const d = new Date(); d.setMonth(d.getMonth() + months); return d.toISOString().slice(0, 10); })() : null;
      await coachPackageSave(clientId, { title: tn(n, '{n} trénink|{n} tréninky|{n} tréninků'), sessions: n, price: pr, paid: paid && pr ? pr : null, valid_until: until, note });
      setOpen(false); setPrice(''); setPaid(false); setNote(''); setMsg({ text: tx('Balíček je založený. Klient dostal upozornění.') }); reload();
    } catch (e) { setMsg({ text: errorText(e), bad: true }); } finally { setBusy(false); }
  };
  return (
    <View testID="packages">
      <P small muted style={{ marginBottom: 10 }}>{tx('Evidence předplacených tréninků a plateb – platí se mimo aplikaci. Po proběhlém potvrzeném termínu se trénink odečte sám.')}</P>
      {error ? <Flash text={errorText(error)} kind="bad" /> : null}
      {(data ?? []).map(p => <PackageCard key={p.id} p={p} coach onChanged={reload} />)}
      {data && !data.length && !open && <P small muted>{tx('Klient zatím nemá žádný balíček.')}</P>}
      {!open ? (
        <View testID="package-new"><Button kind="primary" title={tx('+ Nový balíček')} style={{ alignSelf: 'flex-start', marginTop: 8 }} onPress={() => setOpen(true)} /></View>
      ) : (
        <View style={{ backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.line, padding: 14, marginTop: 8 }}>
          <P bold style={{ marginBottom: 8 }}>{tx('Nový balíček')}</P>
          <Chips options={[...SESSIONS.map(v => ({ value: v, label: tn(v, '{n} trénink|{n} tréninky|{n} tréninků') })), { value: 0, label: tx('Jiný počet') }]}
            value={sessions} onChange={setSessions} />
          {sessions === 0 && <Field label={tx('Počet tréninků')} value={custom} onChangeText={setCustom} keyboardType="number-pad" />}
          <Field label={tx('Cena celkem (Kč, nepovinné)')} value={price} onChangeText={setPrice} keyboardType="numeric" />
          {price.trim() ? <Toggle label={tx('Už zaplaceno celé')} value={paid} onChange={setPaid} /> : null}
          <P small bold style={{ marginTop: 6 }}>{tx('Platnost')}</P>
          <Chips options={[{ value: 0, label: tx('Bez omezení') }, { value: 3, label: tx('3 měsíce') }, { value: 6, label: tx('6 měsíců') }]} value={months} onChange={setMonths} />
          <Field label={tx('Poznámka (nepovinné)')} value={note} onChangeText={setNote} maxLength={200} />
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <View testID="package-save"><Button kind="primary" title={tx('Založit balíček')} loading={busy} disabled={!(n >= 1 && n <= 200)} onPress={save} /></View>
            <Button title={tx('Zrušit')} onPress={() => setOpen(false)} />
          </View>
        </View>
      )}
      {msg && <View style={{ marginTop: 8 }}><Flash text={msg.text} kind={msg.bad ? 'bad' : 'ok'} /></View>}
    </View>
  );
}

/** Přehled klienta: balíček u trenéra (rozbalením detail) */
export function MyPackageRow() {
  const { on } = useModules();
  const { data, reload } = useLoad(() => (on.trainers ? coachPackages().catch(() => []) : Promise.resolve([])), [on.trainers]);
  const [open, setOpen] = useState(false);
  const p = (data ?? []).find(x => !x.closed);
  if (!p) return null;
  const owed = (p.owed ?? 0) > 0;
  return (
    <HomeRow icon="albums" accent={p.left <= 1 || owed} testID="my-package" expanded={open} onPress={() => setOpen(o => !o)}
      title={tx('Balíček u trenéra: zbývá {n} z {t}', { n: p.left, t: p.sessions_total })}
      sub={owed ? tx('zbývá doplatit {d}', { d: money(p.owed, fmtNum) }) : p.title}>
      <PackageCard p={p} coach={false} onChanged={reload} />
    </HomeRow>
  );
}

// ---------- šablona od trenéra ----------
/** Detail klienta → Tréninky: poslat klientovi jednu z mých šablon (kopie do jeho Šablon) */
export function SendTemplateRow({ clientId }: { clientId: string }) {
  const [open, setOpen] = useState(false);
  const { data } = useLoad(() => (open ? listTemplates() : Promise.resolve(null)), [open]);
  const [note, setNote] = useState('');
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const send = async (id: string) => {
    setBusy(id); setMsg(null);
    try { await coachTemplateSend(clientId, id, note); setNote(''); setMsg({ text: tx('Šablona je u klienta v Tréninky → Šablony.') }); }
    catch (e) { setMsg({ text: errorText(e), bad: true }); } finally { setBusy(null); }
  };
  const mine = (data ?? []).filter(t => !t.from_trainer);
  return (
    <HomeRow icon="paper-plane" testID="send-template" title={tx('Poslat šablonu tréninku')} sub={tx('Klient ji uvidí na Přehledu a spustí jedním klepnutím.')}
      expanded={open} onPress={() => setOpen(o => !o)}>
      {data && !mine.length && (
        <P small muted>{tx('Zatím nemáš žádnou šablonu. Vytvoř ji v Režimu Sportovec → Tréninky → Šablony.')}</P>
      )}
      {mine.length > 0 && <Field label={tx('Vzkaz ke šabloně (nepovinné)')} value={note} onChangeText={setNote} maxLength={300} placeholder={tx('např. Začni lehčí váhou.')} />}
      {mine.map(t => (
        <View key={t.id} style={{ flexDirection: 'row', alignItems: 'center', gap: 8, paddingVertical: 4 }} testID="send-template-item">
          <P style={{ flex: 1 }} numberOfLines={1}>{t.name}</P>
          <Button small title={tx('Poslat')} loading={busy === t.id} onPress={() => send(t.id)} />
        </View>
      ))}
      {msg && <View style={{ marginTop: 8 }}><Flash text={msg.text} kind={msg.bad ? 'bad' : 'ok'} /></View>}
    </HomeRow>
  );
}

/** Přehled klienta: „Trenér ti poslal trénink“ → spustit podle šablony */
export function CoachTemplateRow() {
  const { on } = useModules();
  const { data } = useLoad(() => (on.trainers ? myCoachTemplates().catch(() => []) : Promise.resolve([])), [on.trainers]);
  const t = data?.[0];
  if (!t) return null;
  return (
    <HomeRow icon="barbell" accent testID="coach-template" title={tx('Trenér ti poslal trénink: {name}', { name: t.name })}
      sub={t.note ?? tx('Klepni a začni podle šablony.')}
      onPress={() => router.push({ pathname: '/workout-new', params: { template: t.id } })} />
  );
}
