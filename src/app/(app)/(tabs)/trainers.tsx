import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { TrainerRow } from '@/components/Trainers';
import { Button, Chips, Empty, ErrorBox, Field, H1, Kicker, ListEnd, Loading, Row, Screen, Toggle } from '@/components/ui';
import { SPECIALIZATIONS, searchTrainers, trainerCities, useLoad } from '@/lib/data';
import type { TrainerFilters } from '@/lib/types';
import { tx, tnWord } from '@/lib/i18n';

const PRICES: { value: number; label: string }[] = [
  { value: 0, get label() { return tx('Jakákoli'); } }, { value: 400, get label() { return tx('do 400 Kč'); } }, { value: 600, get label() { return tx('do 600 Kč'); } },
  { value: 800, get label() { return tx('do 800 Kč'); } }, { value: 1000, get label() { return tx('do 1 000 Kč'); } },
];

const LENGTHS: { value: number; label: string }[] = [
  { value: 0, get label() { return tx('Jakákoli'); } }, { value: 30, get label() { return tx('30 min'); } }, { value: 45, get label() { return tx('45 min'); } },
  { value: 60, get label() { return tx('60 min'); } }, { value: 90, get label() { return tx('90 min'); } },
];

/** Seznam trenérů s filtry – klient si tu najde trenéra a otevře jeho stránku. */
export default function Trainers() {
  const [text, setText] = useState('');
  const [query, setQuery] = useState('');
  const [showFilters, setShowFilters] = useState(false);
  const [city, setCity] = useState('');
  const [spec, setSpec] = useState('');
  const [maxPrice, setMaxPrice] = useState(0);
  const [length, setLength] = useState(0);
  const [online, setOnline] = useState(false);
  const [inPerson, setInPerson] = useState(false);
  const [accepting, setAccepting] = useState(true);
  const [freeTrial, setFreeTrial] = useState(false);

  // hledání textem se spustí až chvíli po dopsání
  useEffect(() => {
    const t = setTimeout(() => setQuery(text), 400);
    return () => clearTimeout(t);
  }, [text]);

  const filters: TrainerFilters = {
    query, city: city || null, specialization: spec || null, maxPrice: maxPrice || null,
    online, inPerson, accepting, freeTrial, duration: length || null,
  };
  const { data, error, loading, reload } = useLoad(async () => {
    const [trainers, cities] = await Promise.all([searchTrainers(filters), trainerCities()]);
    return { trainers, cities };
  }, [JSON.stringify(filters)]);

  const active = [city, spec, maxPrice, length, online, inPerson, freeTrial, !accepting].filter(Boolean).length;

  function reset() {
    setCity(''); setSpec(''); setMaxPrice(0); setLength(0); setOnline(false); setInPerson(false); setAccepting(true); setFreeTrial(false);
  }

  return (
    <Screen onRefresh={reload} refreshing={loading && !!data}>
      <H1>{tx('Trenéři')}</H1>
      <Field value={text} onChangeText={setText} placeholder={tx('Hledat jméno, posilovnu…')} returnKeyType="search" autoCorrect={false} />
      <Row style={{ marginBottom: 12 }}>
        <Button small kind={showFilters ? 'primary' : 'default'} title={`${tx('Filtry')}${active ? ` · ${active}` : ''}`} onPress={() => setShowFilters(v => !v)} />
        {active > 0 && <Button small title={tx('Zrušit filtry')} onPress={reset} />}
      </Row>

      {showFilters && <>
        <Chips label={tx('Město')} value={city}
          options={[{ value: '', label: tx('Všude') }, ...(data?.cities ?? []).map(c => ({ value: c, label: c }))]}
          onChange={setCity} />
        <Chips label={tx('Zaměření')} value={spec}
          options={[{ value: '', label: tx('Vše') }, ...SPECIALIZATIONS.map(s => ({ value: s, label: tx(s) }))]}
          onChange={setSpec} />
        <Chips label={tx('Cena za trénink')} value={maxPrice} options={PRICES} onChange={setMaxPrice} />
        <Chips label={tx('Délka tréninku')} value={length} options={LENGTHS} onChange={setLength} />
        <Toggle label={tx('Osobně')} hint={tx('trénink naživo v posilovně nebo venku')} value={inPerson} onChange={setInPerson} />
        <Toggle label={tx('Online')} hint={tx('trénink na dálku přes video')} value={online} onChange={setOnline} />
        <Toggle label={tx('Přijímá nové klienty')} value={accepting} onChange={setAccepting} />
        <Toggle label={tx('Zkušební trénink zdarma')} value={freeTrial} onChange={setFreeTrial} />
        <ListEnd />
      </>}

      {error ? <ErrorBox error={error} onRetry={reload} /> : null}
      {!data ? (loading ? <Loading /> : null) : <>
        <Kicker style={{ marginTop: 6, marginBottom: 4 }}>
          {data.trainers.length} {tnWord(data.trainers.length, 'trenér|trenéři|trenérů')}
        </Kicker>
        {data.trainers.map(t => (
          <TrainerRow key={t.id} t={t} onPress={() => router.push({ pathname: '/trainer/[id]', params: { id: t.id } })} />
        ))}
        {data.trainers.length > 0
          ? <ListEnd />
          : <Empty>{active || query ? tx('Nikdo neodpovídá filtrům. Zkus je povolit.') : tx('Zatím tu žádný trenér není.')}</Empty>}
      </>}
    </Screen>
  );
}
