import { Text, View } from 'react-native';
import { Card, ErrorBox, H2, Loading, P, Row, Stats } from '@/components/ui';
import { adminAnalytics, type AdminAnalytics as Data, type AnalyticsFeature } from '@/lib/admin';
import { useLoad } from '@/lib/data';
import { fmtNum, fmtShort } from '@/lib/format';
import { tx } from '@/lib/i18n';
import { colors, fonts } from '@/theme';

const pct = (n: number, of: number) => (of > 0 ? `${Math.round((100 * n) / of)} %` : '–');

/** Admin → Statistiky: souhrnná čísla z dat, která už v aplikaci jsou. Žádná jména, žádné sledování navíc. */
export function AdminAnalytics() {
  const { data, error, reload } = useLoad(adminAnalytics, []);
  if (error) return <ErrorBox error={error} onRetry={reload} />;
  if (!data) return <Loading />;
  return (
    <View testID="admin-analytics">
      <P small muted style={{ marginBottom: 8 }}>
        {tx('Jen souhrnná čísla z toho, co lidé v aplikaci sami zapisují. Aktivní = ten den něco zapsal (trénink, jídlo, pitný režim, míry, příspěvek, zprávu…).')}
      </P>
      <Activity data={data} />
      <Funnel data={data} />
      <Retention data={data} />
      <Signups data={data} />
      <Features data={data} />
      <Gyms data={data} />
    </View>
  );
}

function Activity({ data }: { data: Data }) {
  const max = Math.max(1, ...data.daily.map(d => d.n));
  return (
    <>
      <H2>{tx('Aktivita')}</H2>
      <Stats items={[
        { value: fmtNum(data.dau), label: tx('Dnes') },
        { value: fmtNum(data.wau), label: tx('7 dní') },
        { value: fmtNum(data.mau), label: tx('30 dní') },
      ]} />
      <Card style={{ marginTop: 8 }}>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 64, gap: 2 }}
          accessibilityLabel={tx('Aktivní lidé po dnech za posledních 30 dní')}>
          {data.daily.map(d => (
            <View key={d.day} style={{
              flex: 1, height: Math.max(2, (d.n / max) * 64), borderTopLeftRadius: 2, borderTopRightRadius: 2,
              backgroundColor: d.n ? colors.accent : colors.surface2,
            }} />
          ))}
        </View>
        {data.daily.length > 0 && (
          <Row style={{ justifyContent: 'space-between', marginTop: 4 }}>
            <P small muted>{fmtShort(data.daily[0].day)}</P>
            <P small muted>{tx('nejvíc {n} za den', { n: max })}</P>
            <P small muted>{fmtShort(data.daily[data.daily.length - 1].day)}</P>
          </Row>
        )}
      </Card>
      <P small muted style={{ marginTop: 6 }}>
        {tx('Denně se vrací {p} lidí z měsíce (DAU/MAU).', { p: pct(data.dau, data.mau) })}
      </P>
    </>
  );
}

export function Bar({ label, n, of, hint }: { label: string; n: number; of: number; hint?: string }) {
  const w = of > 0 ? Math.min(100, (100 * n) / of) : 0;
  return (
    <View style={{ marginBottom: 10 }}>
      <Row style={{ justifyContent: 'space-between' }}>
        <P small>{label}</P>
        <P small bold>{fmtNum(n)} · {pct(n, of)}</P>
      </Row>
      <View style={{ height: 8, borderRadius: 4, backgroundColor: colors.surface2, marginTop: 3, overflow: 'hidden' }}>
        <View style={{ width: `${w}%`, height: 8, borderRadius: 4, backgroundColor: colors.accent }} />
      </View>
      {hint ? <P small muted style={{ marginTop: 2 }}>{hint}</P> : null}
    </View>
  );
}

function Funnel({ data }: { data: Data }) {
  const f = data.funnel;
  return (
    <>
      <H2>{tx('Cesta nováčka')}</H2>
      <View testID="admin-funnel"><Card>
        <P small muted style={{ marginBottom: 8 }}>{tx('Registrace za posledních 30 dní.')}</P>
        <Bar label={tx('Zaregistrovali se')} n={f.registered} of={f.registered} />
        <Bar label={tx('Vyplnili profil')} n={f.profile} of={f.registered} />
        <Bar label={tx('Zapsali první věc')} n={f.first_entry} of={f.registered} />
        <Bar label={tx('Vrátili se ve 2. týdnu')} n={f.week2} of={f.week2_base}
          hint={tx('Z {n} lidí, kteří jsou s námi aspoň 14 dní.', { n: f.week2_base })} />
      </Card></View>
    </>
  );
}

function Cell({ v, n, head }: { v: number | null | string; n?: number; head?: boolean }) {
  const ratio = typeof v === 'number' && n ? v / n : 0;
  return (
    <View style={{
      flex: 1, paddingVertical: 6, alignItems: 'center', borderRadius: 4, margin: 1,
      backgroundColor: head || typeof v !== 'number' ? 'transparent' : ratio >= 0.4 ? colors.accent : ratio >= 0.15 ? colors.accentLine : colors.surface2,
    }}>
      <Text style={{ fontFamily: head ? fonts.bodySemi : fonts.body, fontSize: 12, color: head ? colors.muted : colors.ink }}>
        {typeof v === 'number' && n !== undefined ? pct(v, n) : v ?? '·'}
      </Text>
    </View>
  );
}

function Retention({ data }: { data: Data }) {
  const rows = data.retention.filter(r => r.n > 0);
  return (
    <>
      <H2>{tx('Návratnost')}</H2>
      <View testID="admin-retention"><Card>
        <P small muted style={{ marginBottom: 8 }}>
          {tx('Lidé s profilem podle týdne registrace. Kolik z nich bylo aktivních v 1., 2., 4. a 8. týdnu potom.')}
        </P>
        {rows.length === 0 ? <P small muted>{tx('Zatím málo dat.')}</P> : (
          <>
            <View style={{ flexDirection: 'row' }}>
              <View style={{ flex: 1.6 }}><Cell v={tx('Týden')} head /></View>
              <Cell v={tx('Lidí')} head />
              {(['1', '2', '4', '8'] as const).map(k => <Cell key={k} v={`T${k}`} head />)}
            </View>
            {rows.map(r => (
              <View key={r.week} style={{ flexDirection: 'row' }}>
                <View style={{ flex: 1.6 }}><Cell v={fmtShort(r.week)} head /></View>
                <Cell v={fmtNum(r.n)} head />
                {(['1', '2', '4', '8'] as const).map(k => <Cell key={k} v={r.w[k]} n={r.n} />)}
              </View>
            ))}
            <P small muted style={{ marginTop: 6 }}>{tx('Tečka = ten týden ještě neskončil.')}</P>
          </>
        )}
      </Card></View>
    </>
  );
}

function Signups({ data }: { data: Data }) {
  const max = Math.max(1, ...data.signups.map(w => w.n));
  const total = data.signups.reduce((a, w) => a + w.n, 0);
  return (
    <>
      <H2>{tx('Registrace po týdnech')}</H2>
      <Card>
        <View style={{ flexDirection: 'row', alignItems: 'flex-end', height: 64, gap: 4 }}
          accessibilityLabel={tx('Registrace za posledních 12 týdnů')}>
          {data.signups.map(w => (
            <View key={w.week} style={{ flex: 1, height: Math.max(2, (w.n / max) * 64), justifyContent: 'flex-end',
              backgroundColor: colors.surface2, borderTopLeftRadius: 3, borderTopRightRadius: 3, overflow: 'hidden' }}>
              <View style={{ height: `${w.n ? (100 * w.profile) / w.n : 0}%`, backgroundColor: colors.accent }} />
            </View>
          ))}
        </View>
        <P small muted style={{ marginTop: 6 }}>
          {tx('{n} za 12 týdnů. Oranžově ti, kdo vyplnili profil.', { n: total })}
        </P>
      </Card>
    </>
  );
}

function Features({ data }: { data: Data }) {
  const labels: Record<AnalyticsFeature, string> = {
    strength: tx('Silový trénink'), sport: tx('Sportovní trénink'), food: tx('Jídlo'), water: tx('Pitný režim'),
    body: tx('Váha a míry'), community: tx('Komunita'), messages: tx('Zprávy'), groups: tx('Skupiny'),
    mealplan: tx('Jídelníček'), templates: tx('Šablony tréninků'), classes: tx('Lekce v posilovně'),
  };
  const modules: Record<string, string> = {
    gamification: tx('Gamifikace'), social: tx('Sociální síť'), shop: tx('Obchod'), mealplan: tx('Jídelníček'), sports: tx('Sporty'),
  };
  const items = (Object.keys(labels) as AnalyticsFeature[]).map(k => ({ k, n: data.features[k] ?? 0 })).sort((a, b) => b.n - a.n);
  const off = Object.entries(data.modules_off).filter(([, n]) => n > 0).sort((a, b) => b[1] - a[1]);
  return (
    <>
      <H2>{tx('Části aplikace')}</H2>
      <View testID="admin-features"><Card>
        <P small muted style={{ marginBottom: 8 }}>{tx('Kolik aktivních lidí za 30 dní danou část použilo.')}</P>
        {items.map(i => <Bar key={i.k} label={labels[i.k]} n={i.n} of={data.mau} />)}
      </Card></View>
      <Card style={{ marginTop: 8 }}>
        <P small bold>{tx('Vypnuté moduly')}</P>
        {off.length === 0 ? <P small muted>{tx('Nikdo si nic nevypnul.')}</P> : off.map(([k, n]) => (
          <Bar key={k} label={modules[k] ?? k} n={n} of={data.profiles} />
        ))}
      </Card>
    </>
  );
}

function Gyms({ data }: { data: Data }) {
  const g = data.gyms;
  return (
    <>
      <H2>{tx('Posilovny')}</H2>
      <Stats items={[
        { value: fmtNum(g.verified), label: tx('Ověřených') },
        { value: fmtNum(g.members), label: tx('Členů') },
        { value: fmtNum(g.checkins_30), label: tx('Příchodů 30 dní') },
      ]} />
      <P small muted style={{ marginTop: 6 }}>
        {tx('Rezervací lekcí za 30 dní: {b} · obsazenost: {o} · v testovacím režimu: {t}', {
          b: g.bookings_30, o: g.occupancy_30 == null ? '–' : `${g.occupancy_30} %`, t: g.test,
        })}
      </P>
    </>
  );
}
