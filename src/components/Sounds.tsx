import { useState } from 'react';
import { Toggle } from '@/components/ui';
import { tx } from '@/lib/i18n';
import { play, setSoundOn, soundOn, type SoundGroup } from '@/lib/sound';

/** Nastavení → Zvuky: časovače (kolový, konec pauzy) a oslavy + rozhraní; uloženo v telefonu. Při zapnutí hned zahraje ukázku. */
export function SoundToggles() {
  const [on, setOn] = useState({ timer: soundOn('timer'), fx: soundOn('fx') });
  const change = (g: SoundGroup, v: boolean) => {
    setOn(o => ({ ...o, [g]: v }));
    setSoundOn(g, v).then(() => { if (v) play(g === 'timer' ? 'gong' : 'fanfare'); });
  };
  return (
    <>
      <Toggle label={tx('Zvuky časovačů')} hint={tx('Gong a zvonec u kolového časovače, pípnutí na konci pauzy mezi sériemi.')} value={on.timer} onChange={v => change('timer', v)} />
      <Toggle label={tx('Zvuky oslav a rozhraní')} hint={tx('Fanfára u odznaku, rekordu a splněného úkolu, jemné cvaknutí při odškrtnutí série a uložení.')} value={on.fx} onChange={v => change('fx', v)} />
    </>
  );
}
