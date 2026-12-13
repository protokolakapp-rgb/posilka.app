import Ionicons from '@expo/vector-icons/Ionicons';
import { requireOptionalNativeModule } from 'expo';
import { router, Stack, useLocalSearchParams } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { Pressable, Text, Vibration, View } from 'react-native';
import { Button, Chips, P, Row, Screen, Toggle } from '@/components/ui';
import { tn, tx } from '@/lib/i18n';
import { getLocal, setLocal } from '@/lib/local';
import { mmss, phases, phaseStart, PRESETS, roundsDone, stateAt, totalSec, trainedMinutes, type TimerCfg } from '@/lib/roundTimer';
import { sportOf } from '@/lib/sports';
import { colors, fonts, radius } from '@/theme';
import { play } from '@/lib/sound';

/** Displej nezhasne, dokud časovač běží (expo-keep-awake je v APK s Expem; když chybí, nic se neděje) */
const keepAwake = requireOptionalNativeModule<{ activate(tag: string): Promise<void>; deactivate(tag: string): Promise<void> }>('ExpoKeepAwake');
const awake = (on: boolean) => { try { void (on ? keepAwake?.activate('roundTimer') : keepAwake?.deactivate('roundTimer'))?.catch(() => {}); } catch { /* web */ } };
/** hodiny (jen v obsluze klepnutí a v intervalu, ne při vykreslení) */
const clock = () => Date.now();
const buzz = (pattern: number | number[]) => { try { Vibration.vibrate(pattern); } catch { /* bez vibrací */ } };

const ROUND = [20, 30, 60, 120, 180, 300, 360];
const REST = [0, 10, 15, 30, 60, 120];

type Run = { startedAt: number | null; offset: number; stopped?: boolean };

/** Kolový časovač (modul Sporty): předvolby podle sportu nebo vlastní, příprava 10 s, vibrace při změně fáze a 3 s před koncem. */
export default function RoundTimer() {
  const p = useLocalSearchParams<{ sport?: string }>();
  const [preset, setPreset] = useState<string>(PRESETS.find(x => x.sport === p.sport)?.key ?? 'box');
  const base = PRESETS.find(x => x.key === preset)?.cfg ?? PRESETS[0].cfg;
  const [cfg, setCfg] = useState<TimerCfg>({ ...base, prepSec: 10 });
  const [sport, setSport] = useState(p.sport ?? PRESETS.find(x => x.key === preset)!.sport);
  const [run, setRun] = useState<Run | null>(null);
  const [now, setNow] = useState(0);
  const last = useRef<{ phase: number; beep: number }>({ phase: -1, beep: -1 });

  // poslední vlastní nastavení si telefon pamatuje
  useEffect(() => {
    getLocal('roundTimer').then(v => {
      if (!v || p.sport) return;
      try { const s = JSON.parse(v); setCfg(s.cfg); setPreset(s.preset); setSport(s.sport); } catch { /* nic */ }
    });
  }, [p.sport]);

  const elapsed = run ? run.offset + (run.startedAt ? Math.max(0, now - run.startedAt) / 1000 : 0) : 0;
  const st = stateAt(cfg, elapsed);
  const finished = !!run && (!!run.stopped || st.kind === 'done');
  const running = !!run?.startedAt && !finished;
  useEffect(() => {
    if (!running) return;
    const t = setInterval(() => setNow(clock()), 200);
    return () => clearInterval(t);
  }, [running]);
  useEffect(() => () => awake(false), []);

  // vibrace: nová fáze dlouze, poslední 3 s krátce; na konci pustit displej
  const stopped = !!run?.stopped;
  useEffect(() => {
    if (!running && !(st.kind === 'done' && !stopped)) return;
    if (st.phaseIndex !== last.current.phase) {
      if (last.current.phase >= 0) {
        buzz(st.kind === 'done' ? [0, 600, 200, 600, 200, 600] : st.kind === 'round' ? [0, 500, 150, 500] : 700);
        // kolo začíná gongem, končí zvoncem (i na úplném konci)
        play(st.kind === 'round' ? 'gong' : 'bell');
      } else if (st.kind === 'round') play('gong');
      last.current = { phase: st.phaseIndex, beep: -1 };
      if (st.kind === 'done') awake(false);
    } else if (st.left <= 3 && st.left > 0 && st.left !== last.current.beep) {
      last.current.beep = st.left;
      buzz(120);
      play('beep');
    }
  }, [running, stopped, st.phaseIndex, st.left, st.kind]);

  function start() {
    setLocal('roundTimer', JSON.stringify({ cfg, preset, sport }));
    last.current = { phase: -1, beep: -1 };
    const t = clock();
    setNow(t);
    setRun({ startedAt: t, offset: 0, stopped: false });
    awake(true);
  }
  const pause = () => { setRun(r => (r && r.startedAt ? { startedAt: null, offset: r.offset + (clock() - r.startedAt) / 1000 } : r)); awake(false); };
  function resume() { const t = clock(); setNow(t); setRun(r => (r ? { startedAt: t, offset: r.offset } : r)); awake(true); }
  function skip() { const t = clock(); setNow(t); setRun(r => (r ? { startedAt: r.startedAt ? t : null, offset: phaseStart(cfg, st.phaseIndex + 1) } : r)); }
  const stop = () => { awake(false); setRun(r => (r ? { startedAt: null, offset: r.offset + (r.startedAt ? (clock() - r.startedAt) / 1000 : 0), stopped: true } : r)); };

  function choosePreset(key: string) {
    const x = PRESETS.find(y => y.key === key)!;
    setPreset(key); setSport(x.sport); setCfg(c => ({ ...x.cfg, prepSec: c.prepSec }));
  }

  // ---------- konec ----------
  if (run && finished) {
    const done = roundsDone(cfg, elapsed);
    const minutes = trainedMinutes(cfg, elapsed);
    return (
      <Screen edges={['bottom']}>
        <Stack.Screen options={{ title: tx('KOLOVÝ ČASOVAČ') }} />
        <Text style={{ fontFamily: fonts.display, fontSize: 64, color: colors.ink, marginTop: 20 }}>{tx('Hotovo')}</Text>
        <P style={{ marginBottom: 20 }}>{`${tn(done, '{n} kolo|{n} kola|{n} kol')} × ${mmss(cfg.roundSec)} · ${tx('{m} min', { m: minutes })}`}</P>
        {done > 0 && (
          <Button kind="primary" block title={tx('Uložit jako trénink')} style={{ marginBottom: 10 }}
            onPress={() => router.replace({ pathname: '/sport-new', params: { sport, minutes: String(minutes), rounds: String(done), round_min: String(Math.round((cfg.roundSec / 60) * 100) / 100) } })} />
        )}
        <Button block title={tx('Znovu')} onPress={start} style={{ marginBottom: 10 }} />
        <Button block title={tx('Nastavení časovače')} onPress={() => setRun(null)} />
      </Screen>
    );
  }

  // ---------- běží / pauza ----------
  if (run) {
    const bg = st.kind === 'round' ? colors.accent : st.kind === 'rest' ? colors.bar : colors.surface2;
    const fg = st.kind === 'round' ? colors.onAccent : st.kind === 'rest' ? colors.onBar : colors.ink;
    const ps = phases(cfg);
    const next = ps[st.phaseIndex + 1];
    const label = st.kind === 'prep' ? tx('PŘIPRAV SE') : st.kind === 'rest' ? tx('PAUZA') : tx('KOLO {n} / {m}', { n: st.round, m: cfg.rounds });
    const nextText = !next ? tx('Poslední kolo') : next.kind === 'rest' ? tx('Pak pauza {t}', { t: mmss(next.sec) }) : tx('Pak kolo {n}', { n: next.round });
    const btn = (icon: 'pause' | 'play' | 'play-skip-forward' | 'stop', label2: string, onPress: () => void, big?: boolean) => (
      <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label2}
        style={({ pressed }) => [{ width: big ? 88 : 64, height: big ? 88 : 64, borderRadius: 44, alignItems: 'center', justifyContent: 'center',
          borderWidth: 2, borderColor: fg }, pressed && { opacity: 0.6 }]}>
        <Ionicons name={icon} size={big ? 40 : 28} color={fg} />
      </Pressable>
    );
    return (
      <View style={{ flex: 1, backgroundColor: bg, alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <Stack.Screen options={{ title: tx('KOLOVÝ ČASOVAČ') }} />
        <Text style={{ fontFamily: fonts.displayBold, fontSize: 30, letterSpacing: 2, color: fg }} accessibilityLiveRegion="polite">{label}</Text>
        <Text style={{ fontFamily: fonts.display, fontSize: 132, lineHeight: 140, color: fg }} accessibilityLabel={tx('Zbývá {t}', { t: mmss(st.left) })}>{mmss(st.left)}</Text>
        <Text style={{ fontFamily: fonts.bodySemi, fontSize: 16, color: fg, opacity: 0.85 }}>{running ? nextText : tx('Pozastaveno')}</Text>
        <View style={{ width: '100%', height: 6, borderRadius: 3, backgroundColor: fg, opacity: 0.25, marginTop: 24 }} />
        <View style={{ width: `${Math.min(100, (elapsed / totalSec(cfg)) * 100)}%`, alignSelf: 'flex-start', height: 6, borderRadius: 3, backgroundColor: fg, marginTop: -6 }} />
        <Row style={{ gap: 24, marginTop: 40, justifyContent: 'center' }}>
          {btn('stop', tx('Ukončit'), stop)}
          {running ? btn('pause', tx('Pozastavit'), pause, true) : btn('play', tx('Pokračovat'), resume, true)}
          {btn('play-skip-forward', tx('Přeskočit'), skip)}
        </Row>
      </View>
    );
  }

  // ---------- nastavení ----------
  const stepBtn = (ic: 'remove' | 'add', label: string, onPress: () => void) => (
    <Pressable onPress={onPress} accessibilityRole="button" accessibilityLabel={label}
      style={{ width: 48, height: 48, borderRadius: radius.md, borderWidth: 1, borderColor: colors.lineStrong, alignItems: 'center', justifyContent: 'center', backgroundColor: colors.surface }}>
      <Ionicons name={ic} size={24} color={colors.ink} />
    </Pressable>
  );
  const stepper = (v: number, set: (n: number) => void) => (
    <Row style={{ justifyContent: 'flex-start', gap: 16, marginBottom: 14 }}>
      {stepBtn('remove', tx('Ubrat kolo'), () => set(Math.max(1, v - 1)))}
      <Text style={{ fontFamily: fonts.display, fontSize: 40, color: colors.ink, minWidth: 60, textAlign: 'center' }} accessibilityLabel={tn(v, '{n} kolo|{n} kola|{n} kol')}>{v}</Text>
      {stepBtn('add', tx('Přidat kolo'), () => set(Math.min(50, v + 1)))}
    </Row>
  );
  return (
    <Screen edges={['bottom']} footer={<Button kind="primary" block title={tx('Start')} onPress={start} />}>
      <Stack.Screen options={{ title: tx('KOLOVÝ ČASOVAČ') }} />
      <Chips label={tx('Předvolba')} value={preset} onChange={choosePreset}
        options={PRESETS.map(x => ({ value: x.key, label: `${x.key === 'tabata' ? tx('Tabata') : sportOf(x.sport)!.label} ${x.cfg.rounds}×${mmss(x.cfg.roundSec)}` }))} />
      <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, color: colors.muted, marginBottom: 6 }}>{tx('Kola')}</Text>
      {stepper(cfg.rounds, n => setCfg(c => ({ ...c, rounds: n })))}
      <Chips label={tx('Délka kola')} value={String(cfg.roundSec)} onChange={v => setCfg(c => ({ ...c, roundSec: Number(v) }))}
        options={[...new Set([...ROUND, cfg.roundSec])].sort((a, b) => a - b).map(s => ({ value: String(s), label: mmss(s) }))} />
      <Chips label={tx('Pauza mezi koly')} value={String(cfg.restSec)} onChange={v => setCfg(c => ({ ...c, restSec: Number(v) }))}
        options={[...new Set([...REST, cfg.restSec])].sort((a, b) => a - b).map(s => ({ value: String(s), label: s ? mmss(s) : tx('bez pauzy') }))} />
      <Toggle label={tx('Příprava 10 s')} hint={tx('Odpočet před prvním kolem, ať se stihneš postavit.')} value={cfg.prepSec > 0}
        onChange={v => setCfg(c => ({ ...c, prepSec: v ? 10 : 0 }))} />
      <View style={{ flexDirection: 'row', alignItems: 'baseline', gap: 8, marginTop: 16 }}>
        <Text style={{ fontFamily: fonts.display, fontSize: 34, color: colors.ink }}>{mmss(totalSec(cfg))}</Text>
        <Text style={{ fontFamily: fonts.bodySemi, fontSize: 13, color: colors.muted }}>{tx('celkem · {n} × {r}, pauza {p}', { n: cfg.rounds, r: mmss(cfg.roundSec), p: mmss(cfg.restSec) })}</Text>
      </View>
      <P small muted style={{ marginTop: 10 }}>{tx('Gong na začátku kola, zvonec na konci a pípání 3 s předem (zvuk jde vypnout v Nastavení). Displej během kola nezhasne.')}</P>
      <P small muted>{tx('Po skončení můžeš kola rovnou uložit jako trénink ({s}).', { s: sportOf(sport)?.label ?? '' })}</P>
    </Screen>
  );
}
