import { ImageManipulator, SaveFormat } from 'expo-image-manipulator';
import * as ImagePicker from 'expo-image-picker';
import { useEffect, useState } from 'react';
import { tx } from '@/lib/i18n';
import { supabase } from '@/lib/supabase';

/**
 * Fotky (modul Sociální síť): výběr z galerie / fotoaparátu, zmenšení a nové uložení jako JPEG
 * (tím zmizí EXIF i poloha), nahrání do soukromého bucketu „media“ a čtení přes podepsané odkazy.
 * Kdo co smí číst, hlídá databáze (policy media_select).
 */
const BUCKET = 'media';
const MAX_SIDE = 1600;

export type Picked = { uri: string; width: number; height: number };

/** Galerie nebo fotoaparát; null = zrušeno. Chybějící oprávnění → chyba se srozumitelnou hláškou. */
export async function pickPhotos(opts: { camera?: boolean; limit?: number; square?: boolean }): Promise<Picked[] | null> {
  if (opts.camera) {
    const perm = await ImagePicker.requestCameraPermissionsAsync();
    if (!perm.granted) throw new Error(tx('Posilka nemá přístup k fotoaparátu. Povol ho v nastavení telefonu.'));
  }
  const options: ImagePicker.ImagePickerOptions = {
    mediaTypes: ['images'],
    quality: 1,
    exif: false,
    ...(opts.square ? { allowsEditing: true, aspect: [1, 1] as [number, number] } : {}),
    ...(!opts.camera && (opts.limit ?? 1) > 1 ? { allowsMultipleSelection: true, selectionLimit: opts.limit } : {}),
  };
  const r = opts.camera ? await ImagePicker.launchCameraAsync(options) : await ImagePicker.launchImageLibraryAsync(options);
  if (r.canceled || !r.assets?.length) return null;
  return r.assets.slice(0, opts.limit ?? 1).map(a => ({ uri: a.uri, width: a.width, height: a.height }));
}

/** Zmenší delší stranu na 1600 px a uloží jako JPEG 80 % (nový soubor bez metadat) */
async function prepare(p: Picked, maxSide = MAX_SIDE): Promise<string> {
  const ctx = ImageManipulator.manipulate(p.uri);
  if (p.width > 0 && p.height > 0 && Math.max(p.width, p.height) > maxSide) {
    // obě strany výslovně (webová verze dopočítání druhé strany neumí)
    const k = maxSide / Math.max(p.width, p.height);
    ctx.resize({ width: Math.round(p.width * k), height: Math.round(p.height * k) });
  }
  const img = await ctx.renderAsync();
  const out = await img.saveAsync({ format: SaveFormat.JPEG, compress: 0.8 });
  return out.uri;
}

const uuid = () =>
  'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, c => {
    const r = (Math.random() * 16) | 0;
    return (c === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });

/** Nahraje fotku do <uid>/<folder>/<uuid>.jpg a vrátí cestu */
export async function uploadPhoto(userId: string, folder: 'posts' | 'avatar', p: Picked): Promise<string> {
  const uri = await prepare(p, folder === 'avatar' ? 600 : MAX_SIDE);
  const body = await (await fetch(uri)).arrayBuffer();
  const path = `${userId}/${folder}/${uuid()}.jpg`;
  const { error } = await supabase.storage.from(BUCKET).upload(path, body, { contentType: 'image/jpeg', upsert: false });
  if (error) throw error;
  return path;
}

export async function removeMedia(paths: (string | null | undefined)[]) {
  const list = paths.filter((x): x is string => !!x);
  if (list.length) await supabase.storage.from(BUCKET).remove(list);
}

/** Smaže všechny moje soubory (před smazáním účtu) */
export async function removeAllMyMedia(userId: string) {
  for (const folder of ['posts', 'avatar']) {
    const { data } = await supabase.storage.from(BUCKET).list(`${userId}/${folder}`, { limit: 1000 });
    await removeMedia((data ?? []).map(f => `${userId}/${folder}/${f.name}`));
  }
}

// ---------- podepsané odkazy (platí 1 h; v paměti 50 min, žádosti se slučují) ----------
const cache = new Map<string, { url: string; until: number }>();
let queue: { path: string; done: (url: string | null) => void }[] = [];
let timer: ReturnType<typeof setTimeout> | null = null;

async function flush() {
  const batch = queue; queue = []; timer = null;
  const paths = [...new Set(batch.map(b => b.path))];
  const { data } = await supabase.storage.from(BUCKET).createSignedUrls(paths, 3600);
  const map = new Map<string, string>();
  for (const d of data ?? []) {
    if (d.path && d.signedUrl) { map.set(d.path, d.signedUrl); cache.set(d.path, { url: d.signedUrl, until: Date.now() + 50 * 60_000 }); }
  }
  batch.forEach(b => b.done(map.get(b.path) ?? null));
}

export function signedUrl(path: string): Promise<string | null> {
  const c = cache.get(path);
  if (c && c.until > Date.now()) return Promise.resolve(c.url);
  return new Promise(done => {
    queue.push({ path, done });
    if (!timer) timer = setTimeout(() => { flush().catch(() => { const b = queue; queue = []; b.forEach(x => x.done(null)); }); }, 30);
  });
}

/** Podepsaný odkaz na fotku (null, dokud se nenačte nebo když není dostupná) */
export function useMediaUrl(path: string | null | undefined): string | null {
  const [state, setState] = useState<{ path: string; url: string | null } | null>(null);
  useEffect(() => {
    if (!path) return;
    let alive = true;
    signedUrl(path).then(u => { if (alive) setState({ path, url: u }); });   // platnost hlídá signedUrl
    return () => { alive = false; };
  }, [path]);
  if (!path) return null;
  return state?.path === path ? state.url : cache.get(path)?.url ?? null;
}
