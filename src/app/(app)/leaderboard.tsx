import { useState } from 'react';
import { Text, View } from 'react-native';
import { Empty, ErrorBox, Flash, H1, Kicker, ListEnd, Loading, P, Row, Screen, Toggle } from '@/components/ui';
import { levelFor, thousands } from '@/lib/achievements';
import { useAuth, useMe } from '@/lib/auth';
import { leaderboard } from '@/lib/challenges';
import { updateMyProfile, useLoad } from '@/lib/data';
import { errorText } from '@/lib/supabase';
import { colors, fonts } from '@/theme';
import { tx } from '@/lib/i18n';
import { monthName } from '@/lib/format';


/** Dobrovolný žebříček: klienti stejného trenéra podle XP za tento měsíc. Přepínač je hned nahoře. */
export default function Leaderboard() {
  const me = useMe();
  const { refreshProfile } = useAuth();
  const client = me.role === 'client';
  const [optIn, setOptIn] = useState(!!me.leaderboard_opt_in);
  const [saving, setSaving] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const { data, error, loading, reload } = useLoad(() => leaderboard(me.role), [me.id, optIn, me.role]);

  async function toggle(v: boolean) {
    setSaving(true); setErr(null);
    try {
      await updateMyProfile(me.id, { leaderboard_opt_in: v });
      setOptIn(v);
      await refreshProfile();
    } catch (e) { setErr(errorText(e)); }
    finally { setSaving(false); }
  }

  return (
    <Screen edges={['bottom']} onRefresh={reload} refreshing={loading && !!data}>
      <Kicker>{monthName(new Date().getMonth())} {tx('· XP za tento měsíc')}</Kicker>
      <H1>{tx('Žebříček')}</H1>
      {client && <>
        <Toggle label={tx('Zobrazovat mě v žebříčku')} value={optIn} onChange={v => { if (!saving) toggle(v); }}
          hint={tx('Ostatní klienti tvého trenéra uvidí jen tvé jméno s prvním písmenem příjmení a body. Váhu ani jídlo ne. Vypnout můžeš kdykoli.')} />
        <Flash text={err} kind="bad" />
        {!me.trainer_id && <P small muted style={{ marginTop: 8 }}>{tx('Žebříček je mezi klienty stejného trenéra – nejdřív se připoj k trenérovi.')}</P>}
      </>}
      {client && !optIn ? (
        <P muted style={{ marginTop: 14 }}>{tx('Žebříček uvidíš, až se do něj přidáš. Každý měsíc se začíná znovu od nuly, takže šanci má i nováček.')}</P>
      ) : <>
        {error ? <ErrorBox error={error} onRetry={reload} /> : null}
        {!data ? (loading ? <Loading /> : null) : data.length === 0 ? (
          <Empty>{client ? tx('Zatím tu nikdo není.') : tx('Zatím se do žebříčku nepřidal žádný klient. Přepínač mají v Nastavení → Žebříček.')}</Empty>
        ) : <View style={{ marginTop: 10 }}>
          {data.map(r => (
            <Row key={`${r.rank}-${r.name}`} style={{ borderTopWidth: 1, borderColor: colors.line, paddingVertical: 10, backgroundColor: r.me ? colors.accentSoft : 'transparent', paddingHorizontal: r.me ? 10 : 0, borderRadius: r.me ? 10 : 0 }}>
              <Text style={{ fontFamily: fonts.display, fontSize: 30, width: 44, color: colors.ink }}>{r.rank}</Text>
              <View style={{ flex: 1 }}>
                <P bold>{r.name}{r.me ? tx(' (ty)') : ''}</P>
                <P small muted={!r.me}>{tx('Úroveň {n} · {name}', { n: levelFor(r.xp_total).index, name: levelFor(r.xp_total).name })}</P>
              </View>
              <Text style={{ fontFamily: fonts.display, fontSize: 24, color: colors.ink }}>{thousands(r.xp_month)} XP</Text>
            </Row>
          ))}
          <ListEnd />
        </View>}
        <P small muted style={{ marginTop: 6 }}>{tx('Body: trénink +20, rekord +15, absolvovaný termín +25, den se zapsaným jídlem +5, splněná voda +3, splněné bílkoviny +5, měření váhy +5, odznak +50 (nejvyšší úroveň +100), splněná výzva +100.')}</P>
      </>}
    </Screen>
  );
}
