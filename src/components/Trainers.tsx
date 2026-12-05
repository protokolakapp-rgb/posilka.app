import { useState } from 'react';
import { Text, View } from 'react-native';
import QRCode from 'react-native-qrcode-svg';
import { respondRequest, trainerQrValue } from '@/lib/data';
import { errorText } from '@/lib/supabase';
import type { TrainerPublic, TrainerRequest } from '@/lib/types';
import { colors, fonts } from '@/theme';
import { Button, Buttons, Card, P, Row, Tag } from './ui';
import { tx } from '@/lib/i18n';

/** Cena a forma tréninku jedním řádkem: „600 Kč / trénink · online i osobně“ */
export function trainerMeta(t: TrainerPublic) {
  const how = t.offers_online && t.offers_in_person ? tx('osobně i online') : t.offers_online ? 'online' : tx('osobně');
  return [t.price_per_session != null ? tx('{price_per_session} Kč / trénink', { price_per_session: t.price_per_session }) : null, how].filter(Boolean).join(' · ');
}

/** Trenér v seznamu: jméno verzálkami, kde, cena, zaměření */
export function TrainerRow({ t, onPress }: { t: TrainerPublic; onPress: () => void }) {
  return (
    <Card onPress={onPress}>
      <Row style={{ alignItems: 'flex-start' }}>
        <Text style={{ flex: 1, fontFamily: fonts.display, fontSize: 24, lineHeight: 26, color: colors.ink, textTransform: 'uppercase' }}>{t.name}</Text>
        {!t.accepting_clients && <Tag>{tx('Plno')}</Tag>}
      </Row>
      <P small muted style={{ marginTop: 2 }}>{[t.city, t.gym].filter(Boolean).join(' · ') || tx('Místo neuvedeno')}</P>
      <P small bold>{trainerMeta(t)}</P>
      {(t.specializations.length > 0 || t.free_trial) && (
        <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 6 }}>
          {t.free_trial && <Tag strong>{tx('Zkušební zdarma')}</Tag>}
          {t.specializations.slice(0, 4).map(sp => <Tag key={sp}>{tx(sp)}</Tag>)}
        </View>
      )}
    </Card>
  );
}

/** QR kód trenéra – klient ho naskenuje čtečkou v Posilce a hned se připojí */
export function TrainerQr({ code }: { code: string }) {
  return (
    <View style={{ alignItems: 'center', gap: 8 }}>
      <View style={{ backgroundColor: colors.inverse, padding: 12, borderWidth: 3, borderColor: colors.ink }}>
        <QRCode value={trainerQrValue(code)} size={190} color={colors.ink} backgroundColor={colors.inverse} />
      </View>
      <Text style={{ fontFamily: fonts.display, fontSize: 34, letterSpacing: 6, color: colors.ink }}>{code}</Text>
    </View>
  );
}

/** Oranžový blok žádostí o trénink pro trenéra: Přijmout / Odmítnout */
export function RequestsPanel({ requests, onChanged }: {
  requests: TrainerRequest[];
  onChanged: (msg: string, kind?: 'ok' | 'warn') => void;
}) {
  const pending = requests.filter(r => r.status === 'pending');
  if (!pending.length) return null;
  return (
    <Card panel>
      <Text style={{ fontFamily: fonts.display, fontSize: 20, color: colors.ink, textTransform: 'uppercase' }}>{tx('Žádosti o trénink · {n}', { n: pending.length })}
      </Text>
      {pending.map((r, i) => <RequestItem key={r.id} r={r} first={i === 0} onChanged={onChanged} />)}
    </Card>
  );
}

function RequestItem({ r, first, onChanged }: { r: TrainerRequest; first: boolean; onChanged: (msg: string) => void }) {
  const [busy, setBusy] = useState<'yes' | 'no' | null>(null);
  const [error, setError] = useState<string | null>(null);
  async function answer(accept: boolean) {
    setBusy(accept ? 'yes' : 'no'); setError(null);
    try {
      await respondRequest(r.id, accept);
      onChanged(accept ? tx('{client_name} je teď tvůj klient ✓', { client_name: r.client_name }) : tx('Žádost odmítnuta.'));
    } catch (e) { setError(errorText(e)); setBusy(null); }
  }
  return (
    <View style={[{ paddingTop: 10 }, !first && { borderTopWidth: 1, borderColor: colors.ink, marginTop: 12 }]}>
      <P bold style={{ fontSize: 18 }}>{r.client_name}</P>
      {r.client_goal ? <P small>{tx('Cíl: {v}', { v: r.client_goal })}</P> : null}
      {r.message ? <P small style={{ marginTop: 2 }}>„{r.message}“</P> : null}
      {error ? <P small bold style={{ color: colors.bad }}>{error}</P> : null}
      <Buttons>
        <Button kind="primary" title={tx('Přijmout')} loading={busy === 'yes'} onPress={() => answer(true)} style={{ flex: 1 }} />
        <Button title={tx('Odmítnout')} loading={busy === 'no'} onPress={() => answer(false)} style={{ flex: 1 }} />
      </Buttons>
    </View>
  );
}
