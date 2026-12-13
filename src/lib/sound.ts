/**
 * Zvuky (APK ≥ 0.6.1, expo-audio). Soubory vyrábí scripts/gen-sounds.py (vlastní syntéza, žádné licence).
 * Dvě skupiny, každá jde vypnout v Nastavení → Zvuky (uloženo v telefonu):
 *  - timer: kolový časovač a konec pauzy v živém tréninku
 *  - fx: oslavy (odznak, úroveň, postava, úkol) a drobné zvuky rozhraní (odškrtnutá série, uloženo)
 * V tichém režimu iPhonu nehraje (playsInSilentMode: false), hudbu v telefonu nepřeruší (mixWithOthers).
 * Starší APK bez modulu ExpoAudio: zvuky se tiše vynechají.
 */
import { requireOptionalNativeModule } from 'expo';
import { Platform } from 'react-native';
import { getLocal, setLocal } from './local';

export type SoundName = 'gong' | 'bell' | 'beep' | 'go' | 'rest' | 'fanfare' | 'tick' | 'pop';
export type SoundGroup = 'timer' | 'fx';

const FILES: Record<SoundName, number> = {
  gong: require('../../assets/sounds/gong.wav'),
  bell: require('../../assets/sounds/bell.wav'),
  beep: require('../../assets/sounds/beep.wav'),
  go: require('../../assets/sounds/go.wav'),
  rest: require('../../assets/sounds/rest.wav'),
  fanfare: require('../../assets/sounds/fanfare.wav'),
  tick: require('../../assets/sounds/tick.wav'),
  pop: require('../../assets/sounds/pop.wav'),
};
const GROUP: Record<SoundName, SoundGroup> = { gong: 'timer', bell: 'timer', beep: 'timer', go: 'timer', rest: 'timer', fanfare: 'fx', tick: 'fx', pop: 'fx' };

type Player = { seekTo(s: number): Promise<void>; play(): void; volume: number };
type AudioLib = {
  createAudioPlayer(src: number): Player;
  setAudioModeAsync(m: { playsInSilentMode?: boolean; interruptionMode?: string }): Promise<void>;
};

let lib: AudioLib | null | undefined;
function audio(): AudioLib | null {
  if (lib !== undefined) return lib;
  lib = null;
  try {
    // nativní modul je až v APK 0.6.1 – bez něj se expo-audio vůbec nenačítá
    if (Platform.OS === 'web' || requireOptionalNativeModule('ExpoAudio')) {
      // eslint-disable-next-line @typescript-eslint/no-require-imports -- načíst až když je nativní modul
      lib = require('expo-audio') as AudioLib;
      lib.setAudioModeAsync({ playsInSilentMode: false, interruptionMode: 'mixWithOthers' }).catch(() => {});
    }
  } catch { lib = null; }
  return lib;
}

const players = new Map<SoundName, Player>();
const enabled: Record<SoundGroup, boolean> = { timer: true, fx: true };
let loaded = false;

/** Načte volby z telefonu (volá se při startu aplikace) */
export async function loadSoundPrefs() {
  const [t, f] = await Promise.all([getLocal('sound:timer'), getLocal('sound:fx')]);
  enabled.timer = t !== 'off';
  enabled.fx = f !== 'off';
  loaded = true;
}

export const soundOn = (g: SoundGroup) => enabled[g];

export async function setSoundOn(g: SoundGroup, on: boolean) {
  enabled[g] = on;
  await setLocal(`sound:${g}`, on ? null : 'off');
}

/** Přehraje zvuk (když je jeho skupina zapnutá); chyby se tiše ignorují */
export function play(name: SoundName) {
  if (!loaded) void loadSoundPrefs();
  if (!enabled[GROUP[name]]) return;
  const a = audio();
  if (!a) return;
  try {
    let p = players.get(name);
    if (!p) { p = a.createAudioPlayer(FILES[name]); players.set(name, p); p.play(); return; }
    p.seekTo(0).then(() => p!.play()).catch(() => {});
  } catch { /* bez zvuku */ }
}
