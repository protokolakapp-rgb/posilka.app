import * as Linking from 'expo-linking';
import { router } from 'expo-router';
import { useState } from 'react';
import { Platform, Share, View } from 'react-native';
import { HomeRow } from '@/components/HomeRow';
import { Button, Card, Chips, Flash, H2, P, Stats } from '@/components/ui';
import { useAdmin } from '@/lib/admin';
import { gymExportUrl, type ExportKind, type MonthSummary } from '@/lib/clubs';
import { useLoad } from '@/lib/data';
import { dayOffset, fmtNum, fmtShort, isoDate, monthName, parseDate, weekdayShort } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { getLocal, setLocal } from '@/lib/local';
import { useModules } from '@/lib/modules';
import { errorText } from '@/lib/supabase';

/** „Listopad 2026“ */
export function monthTitle(iso: string) {
  const d = parseDate(iso);
  const n = monthName(d.getMonth());
  return `${n.charAt(0).toUpperCase()}${n.slice(1)} ${d.getFullYear()}`;
}
/** první den minulého měsíce (YYYY-MM-01) */
const lastMonth = () => {
  const d = parseDate(dayOffset(0));
  return isoDate(new Date(d.getFullYear(), d.getMonth() - 1, 1));
};
const change = (cur: number, prev: number | undefined) =>
  prev == null || prev === 0 ? null : `${cur >= prev ? '+' : '−'}${Math.abs(Math.round((100 * (cur - prev)) / prev))} %`;

/** Souhrn jednoho měsíce: návštěvnost, členové, permanentky, lekce a ostatní (jen nenulové) */
export function MonthReport({ s }: { s: MonthSummary }) {
  const d = s.data, p = s.prev;
  const vc = change(d.visits.total, p?.visits.total), pc = change(d.visits.people, p?.visits.people);
  const other = [
    d.events.held ? tx('Akce: {n} · přihlášek {b}', { n: d.events.held, b: d.events.booked }) : null,
    d.pt ? tx('Osobní tréninky: {n}', { n: d.pt }) : null,
    d.issues.reported || d.issues.resolved ? tx('Závady: nahlášeno {r} · opraveno {o}', { r: d.issues.reported, o: d.issues.resolved }) : null,
    d.rewards.earned || d.rewards.used ? tx('Odměny za věrnost: získáno {e} · uplatněno {u}', { e: d.rewards.earned, u: d.rewards.used }) : null,
    d.challenges.count ? tx('Výzvy: {n} · splnilo {c} lidí', { n: d.challenges.count, c: d.challenges.completed }) : null,
  ].filter(Boolean) as string[];
  return (
    <View testID="gym-report">
      {d.partial && <P small muted style={{ marginTop: 4 }}>{tx('Měsíc ještě běží, čísla jsou zatím za {n} dní.', { n: d.days })}</P>}
      <H2>{tx('Návštěvnost')}</H2>
      <Stats items={[
        { value: fmtNum(d.visits.total), label: vc ? tx('Vstupů · {c}', { c: vc }) : tx('Vstupů') },
        { value: fmtNum(d.visits.people), label: pc ? tx('Lidí · {c}', { c: pc }) : tx('Různých lidí') },
        { value: fmtNum(d.visits.per_day), label: tx('Za den') },
      ]} />
      {d.visits.total > 0 && (
        <P small muted style={{ marginTop: 6 }}>
          {[
            d.visits.wd != null && d.visits.h != null ? tx('Nejvíc lidí chodí {d} kolem {h}:00', { d: weekdayShort(d.visits.wd), h: d.visits.h }) : null,
            d.visits.best_day ? tx('nejsilnější den {d} ({n})', { d: fmtShort(d.visits.best_day.day), n: d.visits.best_day.n }) : null,
            tx('na permanentku {n}', { n: d.visits.with_pass }),
            d.visits.self ? tx('sami u vstupu {n}', { n: d.visits.self }) : null,
            tn(d.visits.regular, '{n} člověk přišel 8× a víc|{n} lidé přišli 8× a víc|{n} lidí přišlo 8× a víc'),
          ].filter(Boolean).join(' · ')}
        </P>
      )}
      <H2>{tx('Členové')}</H2>
      <Stats items={[
        { value: `+${fmtNum(d.members.joined)}`, label: tx('Nových') },
        { value: `−${fmtNum(d.members.ended)}`, label: tx('Odešlo') },
        { value: fmtNum(d.members.active), label: d.partial ? tx('Aktivních teď') : tx('Aktivních na konci') },
      ]} />
      <P small muted style={{ marginTop: 6 }}>
        {tx('Zapsané permanentky: {n} (časové {t}, vstupové {e})', { n: d.passes.sold, t: d.passes.time, e: d.passes.entries })}
      </P>
      <H2>{tx('Lekce')}</H2>
      {d.classes.held === 0 ? <P small muted>{tx('Tento měsíc žádná lekce neproběhla.')}</P> : <>
        <Stats items={[
          { value: fmtNum(d.classes.held), label: tx('Proběhlo') },
          { value: d.classes.occupancy == null ? '–' : `${d.classes.occupancy} %`, label: tx('Obsazenost') },
          { value: fmtNum(d.classes.noshow), label: tx('Absencí') },
        ]} />
        <P small muted style={{ marginTop: 6 }}>
          {[tx('Přihlášek {b} · přišlo {c} · zrušených termínů {x}', { b: d.classes.booked, c: d.classes.came, x: d.classes.cancelled }),
            d.classes.top ? tx('nejvíc přihlášek: {t}', { t: d.classes.top }) : null].filter(Boolean).join(' · ')}
        </P>
      </>}
      {s.branches && s.branches.length > 0 && <>
        <H2>{tx('Pobočky')}</H2>
        <Card>
          <View testID="report-branches">
            {s.branches.map(b => (
              <View key={b.id} style={{ marginBottom: 6 }}>
                <P small bold>{b.name}</P>
                <P small muted>{[tx('vstupů {n}', { n: fmtNum(b.visits) }), tx('lidí {n}', { n: fmtNum(b.people) }), tx('nových {n}', { n: b.joined }),
                  b.occupancy == null ? null : tx('obsazenost lekcí {o} %', { o: b.occupancy })].filter(Boolean).join(' · ')}</P>
              </View>
            ))}
            <P small muted>{tx('Za celou síť se každý člověk počítá jednou, i když chodí do víc poboček.')}</P>
          </View>
        </Card>
      </>}
      {other.length > 0 && <>
        <H2>{tx('Ostatní')}</H2>
        <Card>{other.map(o => <P key={o} small style={{ marginBottom: 4 }}>{o}</P>)}</Card>
      </>}
    </View>
  );
}

/** Text souhrnu pro sdílení (e-mail společníkovi, účetní…) – jen čísla, bez jmen */
export function shareReport(s: MonthSummary) {
  const d = s.data;
  const lines = [
    `Posilka · ${s.gym} · ${monthTitle(s.month)}${d.partial ? ` (${tx('zatím')})` : ''}`,
    tx('Vstupy: {v} · různých lidí: {p} · za den {d}', { v: d.visits.total, p: d.visits.people, d: fmtNum(d.visits.per_day) }),
    tx('Noví členové: {j} · odešlo: {e} · aktivních: {a}', { j: d.members.joined, e: d.members.ended, a: d.members.active }),
    tx('Zapsané permanentky: {n} (časové {t}, vstupové {e})', { n: d.passes.sold, t: d.passes.time, e: d.passes.entries }),
    d.classes.held ? tx('Lekce: {h} · obsazenost {o} · absencí {n}', { h: d.classes.held, o: d.classes.occupancy == null ? '–' : `${d.classes.occupancy} %`, n: d.classes.noshow }) : null,
  ].filter(Boolean);
  Share.share({ message: lines.join('\n') }).catch(() => {});
}

/** Export do CSV: členové, vstupy (měsíc / 90 dní / rok), permanentky. Soubor stáhne prohlížeč. */
export function ExportCard({ gymId, month, network = false }: { gymId: string; month: string; network?: boolean }) {
  const [kind, setKind] = useState<ExportKind>('checkins');
  const [range, setRange] = useState<'month' | '90' | '365'>('month');
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; bad?: boolean } | null>(null);
  const go = async () => {
    setBusy(true); setMsg(null);
    try {
      let from: string | undefined, to: string | undefined;
      if (kind === 'checkins') {
        if (range === 'month') {
          const m = parseDate(month);
          from = month; to = isoDate(new Date(m.getFullYear(), m.getMonth() + 1, 0));
        } else {
          from = dayOffset(-(Number(range) - 1)); to = dayOffset(0);
        }
      }
      const url = await gymExportUrl(gymId, kind, from, to, network);
      // web: stažení ve stejné kartě (soubor je příloha, stránka zůstane; nové okno po čekání by zablokoval prohlížeč)
      if (Platform.OS === 'web') (globalThis as unknown as { location: { assign(u: string): void } }).location.assign(url);
      else await Linking.openURL(url);
      setMsg({ text: tx('Soubor se stahuje v prohlížeči ✓') });
    } catch (e) {
      setMsg({ text: errorText(e), bad: true });
    } finally { setBusy(false); }
  };
  return (
    <>
      <H2>{network ? tx('Export za celou síť') : tx('Export do CSV')}</H2>
      <Card>
        <View testID="gym-export">
          <Chips options={[{ value: 'checkins', label: tx('Vstupy') }, { value: 'members', label: tx('Členové') }, { value: 'passes', label: tx('Permanentky') }]}
            value={kind} onChange={k => { setKind(k); setMsg(null); }} />
          {kind === 'checkins' && (
            <Chips options={[{ value: 'month', label: monthTitle(month) }, { value: '90', label: tx('90 dní') }, { value: '365', label: tx('Rok') }]}
              value={range} onChange={r => { setRange(r); setMsg(null); }} />
          )}
          <P small muted style={{ marginBottom: 10 }}>
            {kind === 'members' ? tx('Jméno, přezdívka, od kdy je členem, poslední návštěva, počet návštěv a platná permanentka.')
              : kind === 'passes' ? tx('Všechny zapsané permanentky: druh, platnost, vstupy a stav.')
                : tx('Každý vstup: datum, čas, jméno, permanentka a jestli přes recepci, nebo sám u vstupu.')}
          </P>
          <View testID="gym-export-go"><Button kind="primary" title={tx('Stáhnout CSV')} loading={busy} onPress={go} /></View>
          {msg && <View style={{ marginTop: 8 }}><Flash text={msg.text} kind={msg.bad ? 'bad' : 'ok'} /></View>}
          <P small muted style={{ marginTop: 8 }}>
            {tx('Otevře se prohlížeč a stáhne soubor pro Excel nebo Tabulky Google. Odkaz platí 10 minut.')}
          </P>
          <P small muted style={{ marginTop: 4 }}>
            {tx('Soubor obsahuje jména členů, zacházej s ním jako s ostatními údaji o členech. Ukončená členství v něm nejsou.')}
          </P>
        </View>
      </Card>
    </>
  );
}

const seenKey = (gymId: string) => `gymReportSeen:${gymId}`;

/**
 * „Souhrn za listopad“ na Přehledu (1.–7. den v měsíci) pro majitele a správce ověřené posilovny.
 * Bez `gymId` všechny moje posilovny (Režim Sportovec), s `gymId` jen ta (Režim Posilovna). ✕ = tenhle měsíc už ne.
 */
export function ReportHomeRow({ gymId }: { gymId?: string }) {
  const { on } = useModules();
  const { gyms } = useAdmin();
  const today = dayOffset(0);
  const month = lastMonth();
  const mine = on.clubs && on.social && Number(today.slice(8, 10)) <= 7
    ? gyms.filter(g => g.role !== 'trainer' && (!gymId || g.id === gymId)) : [];
  const ids = mine.map(g => g.id).join(',');
  const { data: seen } = useLoad(async () => {
    const out: Record<string, string | null> = {};
    for (const id of ids ? ids.split(',') : []) out[id] = await getLocal(seenKey(id));
    return out;
  }, [ids]);
  const [gone, setGone] = useState<string[]>([]);
  if (!seen) return null;
  const g = mine.find(x => seen[x.id] !== month && !gone.includes(x.id));
  if (!g) return null;
  const done = () => { setGone(x => [...x, g.id]); setLocal(seenKey(g.id), month); };
  return (
    <HomeRow icon="document-text" accent testID="home-gym-report"
      title={gymId ? tx('Souhrn za {m} je hotový', { m: monthName(parseDate(month).getMonth()) })
        : tx('{gym}: souhrn za {m}', { gym: g.name, m: monthName(parseDate(month).getMonth()) })}
      sub={tx('Návštěvnost, členové, permanentky a lekce za celý měsíc.')}
      onPress={() => { done(); router.push({ pathname: '/gym-report/[id]', params: { id: g.id, month: month.slice(0, 7) } }); }}
      onDismiss={done} />
  );
}

/** měsíc z parametru odkazu („2026-11“ nebo „2026-11-01“) → „2026-11-01“ */
export const monthParam = (m?: string | null) => (m && /^\d{4}-\d{2}/.test(m) ? `${m.slice(0, 7)}-01` : null);
