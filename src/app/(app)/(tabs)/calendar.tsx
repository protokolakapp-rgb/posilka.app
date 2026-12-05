import { router } from 'expo-router';
import { SessionCard } from '@/components/Cards';
import { Button, Empty, ErrorBox, Flash, H1, H2, ListEnd, Loading, Row, Screen } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { getPeople, getProfile, getSessions, isPast, useLoad } from '@/lib/data';
import { dayLabel, localDay } from '@/lib/format';
import { useFlash } from '@/lib/flash';
import type { Session } from '@/lib/types';
import { tx } from '@/lib/i18n';

export default function Calendar() {
  const me = useMe();
  const flash = useFlash();
  const { data, error, loading, reload } = useLoad(async () => {
    const [sessions, people, fresh] = await Promise.all([getSessions(me), getPeople(), getProfile(me.id)]);
    return { sessions, people, hasTrainer: !!fresh?.trainer_id };
  }, [me.id]);

  const onChanged = (t: string, k: 'ok' | 'warn' = 'ok') => { flash.show(t, k); reload(); };
  const trainer = me.role === 'trainer';
  const canPropose = trainer || !!data?.hasTrainer;

  return (
    <Screen onRefresh={reload} refreshing={loading && !!data}>
      <Row style={{ marginBottom: 8 }}>
        <H1>{tx('Termíny')}</H1>
        {canPropose && <Button small kind="primary" title={trainer ? tx('+ Navrhnout') : tx('+ Požádat')} onPress={() => router.push('/session-new')} />}
      </Row>
      <Flash text={flash.msg?.text ?? null} kind={flash.msg?.kind} />
      {error ? <ErrorBox error={error} onRetry={reload} /> : null}
      {!data ? (loading ? <Loading /> : null) : (() => {
        const active = (x: Session) => x.status === 'proposed' || x.status === 'confirmed';
        const upcoming = data.sessions.filter(x => !isPast(x) && active(x));
        const history = data.sessions.filter(x => isPast(x) || !active(x)).reverse().slice(0, 15);
        const groups: Record<string, Session[]> = {};
        upcoming.forEach(x => { (groups[localDay(x.start_at)] ||= []).push(x); });
        return <>
          {upcoming.length === 0 && <Empty>{tx('Žádné nadcházející termíny.')}</Empty>}
          {Object.keys(groups).sort().map(day => [
            <H2 key={`h-${day}`}>{dayLabel(day)}</H2>,
            ...groups[day].map(x => <SessionCard key={x.id} session={x} me={me} people={data.people} all={data.sessions} showDay={false} onChanged={onChanged} />),
            <ListEnd key={`e-${day}`} />,
          ])}
          {history.length > 0 && <>
            <H2>{tx('Historie')}</H2>
            {history.map(x => <SessionCard key={x.id} session={x} me={me} people={data.people} all={data.sessions} onChanged={onChanged} />)}
            <ListEnd />
          </>}
        </>;
      })()}
    </Screen>
  );
}
