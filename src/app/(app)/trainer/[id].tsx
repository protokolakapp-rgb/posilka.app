import { VerifiedTrainerBadge } from '@/components/TrainerRole';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useState } from 'react';
import { Text, View } from 'react-native';
import { trainerMeta } from '@/components/Trainers';
import { Button, Card, Empty, ErrorBox, Field, Flash, H2, Kicker, Loading, P, Screen, Tag } from '@/components/ui';
import { useAuth, useMe } from '@/lib/auth';
import { cancelRequest, fmtDurations, getProfile, getRequests, getTrainer, requestTrainer, useLoad } from '@/lib/data';
import { useFlash } from '@/lib/flash';
import { errorText } from '@/lib/supabase';
import { colors, fonts } from '@/theme';
import { tn, tx } from '@/lib/i18n';

/** Veřejná stránka trenéra; klient odtud žádá o trénink, trenér tu vidí náhled svého profilu. */
export default function TrainerPage() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const me = useMe();
  const { refreshProfile } = useAuth();
  const flash = useFlash();
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  const { data, error, loading, reload } = useLoad(async () => {
    const [t, requests, fresh] = await Promise.all([getTrainer(id), getRequests(), getProfile(me.id)]);
    return { t, requests, fresh };
  }, [id, me.id]);

  if (error) return <Screen edges={[]}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={[]}>{loading ? <Loading /> : null}</Screen>;
  const t = data.t;
  if (!t) return <Screen edges={[]}><Empty>{tx('Trenér nenalezen nebo už není v seznamu.')}</Empty></Screen>;

  const mine = data.fresh?.trainer_id === t.id;
  const pending = data.requests.find(r => r.trainer_id === t.id && r.status === 'pending');
  const own = me.id === t.id;

  async function send() {
    setBusy(true);
    try {
      await requestTrainer(t!.id, message);
      setMessage('');
      flash.show(tx('Žádost odeslána ✓ Trenér ji uvidí na svém přehledu.'));
      reload();
    } catch (e) { flash.show(errorText(e), 'bad'); }
    finally { setBusy(false); }
  }

  async function cancel() {
    if (!pending) return;
    setBusy(true);
    try { await cancelRequest(pending.id); flash.show(tx('Žádost stažena.')); reload(); await refreshProfile(); }
    catch (e) { flash.show(errorText(e), 'bad'); }
    finally { setBusy(false); }
  }

  return (
    <Screen edges={['bottom']} onRefresh={reload} refreshing={loading}>
      <Stack.Screen options={{ title: '' }} />
      <Kicker>{[t.city, t.gym].filter(Boolean).join(' · ') || tx('Trenér')}</Kicker>
      <Text style={{ fontFamily: fonts.display, fontSize: 44, lineHeight: 44, color: colors.ink, textTransform: 'uppercase', marginTop: 4 }}>{t.name}</Text>
      {t.verified && <View style={{ marginTop: 6 }}><VerifiedTrainerBadge /></View>}
      <P bold style={{ marginTop: 6 }}>{trainerMeta(t)}</P>
      {fmtDurations(t.session_durations) && <P small>{tx('Délka tréninku: {d}', { d: fmtDurations(t.session_durations) })}</P>}
      {t.free_spots != null && t.free_spots > 0 && t.accepting_clients && (
        <P small>{tx('Volná místa: {n}', { n: t.free_spots })}</P>
      )}
      {t.experience_years != null && t.experience_years > 0 && (
        <P small muted>{tn(t.experience_years, 'Praxe {n} rok|Praxe {n} roky|Praxe {n} let')}</P>
      )}
      <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 10 }}>
        {t.free_trial && <Tag strong>{tx('Zkušební trénink zdarma')}</Tag>}
        {t.specializations.map(sp => <Tag key={sp}>{tx(sp)}</Tag>)}
      </View>

      {t.bio ? <><H2>{tx('O mně')}</H2><P>{t.bio}</P></> : null}

      <View style={{ height: 22 }} />
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />

      {own ? (
        <Card panel>
          <P bold>{tx('Takhle tvůj profil vidí klienti.')}</P>
          <Button kind="primary" title={tx('Upravit profil')} onPress={() => router.push('/profile-edit')} style={{ marginTop: 10, alignSelf: 'flex-start' }} />
        </Card>
      ) : me.role !== 'client' ? null : mine ? (
        <Card panel><P bold style={{ fontSize: 18 }}>{tx('Tohle je tvůj trenér ✓')}</P></Card>
      ) : pending ? (
        <Card panel>
          <P bold style={{ fontSize: 18 }}>{tx('Žádost odeslána')}</P>
          <P small>{tx('Čeká, až ji trenér schválí. Pak se ti objeví v aplikaci jako tvůj trenér.')}</P>
          <Button title={tx('Stáhnout žádost')} onPress={cancel} loading={busy} style={{ marginTop: 10, alignSelf: 'flex-start' }} />
        </Card>
      ) : !t.accepting_clients ? (
        <Card panel><P bold>{t.free_spots === 0 ? tx('Trenér má teď plnou kapacitu.') : tx('Trenér teď nové klienty nepřijímá.')}</P></Card>
      ) : (
        <View>
          <Field label={tx('Zpráva pro trenéra (nepovinné)')} value={message} onChangeText={setMessage} multiline
            placeholder={tx('např. Chci zhubnout 5 kg, můžu po 17:00')} maxLength={1000} />
          {data.fresh?.trainer_id ? (
            <P small muted style={{ marginBottom: 8 }}>{tx('Až trenér žádost schválí, přejdeš k němu od současného trenéra.')}</P>
          ) : null}
          <Button kind="primary" block title={tx('Zažádat o trénink')} onPress={send} loading={busy} />
        </View>
      )}
    </Screen>
  );
}
