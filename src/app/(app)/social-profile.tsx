import { router } from 'expo-router';
import { useState } from 'react';
import { View } from 'react-native';
import { PersonAvatar } from '@/components/Media';
import { CommunityRules, IconBtn } from '@/components/Social';
import { Button, Chips, ErrorBox, Field, Flash, H2, Loading, P, Row, Screen, Toggle } from '@/components/ui';
import { useAuth, useMe } from '@/lib/auth';
import { useModules } from '@/lib/modules';
import { getProfile, useLoad } from '@/lib/data';
import { flashNext } from '@/lib/flash';
import { pickPhotos, removeMedia, uploadPhoto } from '@/lib/media';
import { tx } from '@/lib/i18n';
import {
  cleanNick, DEFAULT_PRIVACY, myBlocks, nickValid, PRIVACY_ITEMS, privacyOptions, setAvatar, unblockUser, updateSocialProfile, type Privacy,
} from '@/lib/social';
import { errorText } from '@/lib/supabase';
import type { Profile } from '@/lib/types';

/** Úprava profilu v komunitě: přezdívka, popis, soukromí po položkách, k nalezení, zablokovaní. */
export default function SocialProfile() {
  const me = useMe();
  const { data, error, loading, reload } = useLoad(async () => {
    const [fresh, blocks] = await Promise.all([getProfile(me.id), myBlocks()]);
    return { fresh: fresh ?? me, blocks };
  }, [me.id]);
  if (error) return <Screen edges={['bottom']}><ErrorBox error={error} onRetry={reload} /></Screen>;
  if (!data) return <Screen edges={['bottom']}>{loading ? <Loading /> : null}</Screen>;
  return <Editor p={data.fresh} blocks={data.blocks} onChanged={reload} />;
}

function Editor({ p, blocks, onChanged }: { p: Profile; blocks: { id: string; nick: string; name: string }[]; onChanged: () => void }) {
  const { refreshProfile } = useAuth();
  const { on } = useModules();
  const [nick, setNick] = useState(p.nick ?? '');
  const [about, setAbout] = useState(p.about ?? '');
  const [privacy, setPrivacy] = useState<Privacy>({ ...DEFAULT_PRIVACY, ...(p.privacy ?? {}) });
  const [discoverable, setDiscoverable] = useState(p.discoverable ?? true);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<{ text: string; kind: 'ok' | 'bad' } | null>(null);

  async function save() {
    if (!nickValid(nick)) { setMsg({ text: tx('Přezdívka musí začínat písmenem a mít 3–20 znaků (a–z, 0–9, . _).'), kind: 'bad' }); return; }
    setBusy(true); setMsg(null);
    try {
      await updateSocialProfile({ nick: cleanNick(nick), about, privacy, discoverable });
      await refreshProfile();
      flashNext(tx('Profil uložen ✓'));
      router.back();
    } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); }
    finally { setBusy(false); }
  }

  const [avatar, setAvatarPath] = useState<string | null>(p.avatar_path ?? null);
  const [photoBusy, setPhotoBusy] = useState(false);
  async function changePhoto(camera: boolean | null) {
    setMsg(null);
    try {
      let path: string | null = null;
      if (camera !== null) {
        const got = await pickPhotos({ camera, square: true });
        if (!got) return;
        setPhotoBusy(true);
        path = await uploadPhoto(p.id, 'avatar', got[0]);
      } else setPhotoBusy(true);
      const old = await setAvatar(path);
      if (old && old !== path) await removeMedia([old]).catch(() => {});
      setAvatarPath(path);
      await refreshProfile();
      setMsg({ text: path ? tx('Fotka profilu uložena ✓') : tx('Fotka profilu odebrána.'), kind: 'ok' });
    } catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); }
    finally { setPhotoBusy(false); }
  }

  async function unblock(id: string) {
    try { await unblockUser(id); setMsg({ text: tx('Odblokováno.'), kind: 'ok' }); onChanged(); }
    catch (e) { setMsg({ text: errorText(e), kind: 'bad' }); }
  }

  return (
    <Screen edges={['bottom']} footer={<Button kind="primary" block title={tx('Uložit')} onPress={save} loading={busy} />}>
      <Flash text={msg?.text ?? null} kind={msg?.kind} />
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 12, marginBottom: 16 }}>
        <PersonAvatar name={p.name} path={avatar} size={88} id={p.id} />
        <View style={{ gap: 8 }}>
          <View style={{ flexDirection: 'row', gap: 8 }}>
            <IconBtn icon="camera" label={tx('Vyfotit fotku profilu')} onPress={() => changePhoto(true)} disabled={photoBusy} />
            <IconBtn icon="images" label={tx('Vybrat fotku profilu z galerie')} onPress={() => changePhoto(false)} disabled={photoBusy} />
            {avatar ? <IconBtn icon="trash-outline" label={tx('Odebrat fotku profilu')} onPress={() => changePhoto(null)} disabled={photoBusy} /> : null}
          </View>
          <P small muted>{photoBusy ? tx('Nahrávám…') : tx('Fotku profilu vidí lidé v komunitě.')}</P>
          {on.gamification && !avatar && (
            <Button small title={tx('Moje postava')} onPress={() => router.push('/avatar')} />
          )}
        </View>
      </View>
      <Field label={tx('Přezdívka')} value={nick} onChangeText={setNick} autoCapitalize="none" autoCorrect={false} maxLength={21} />
      <Field label={tx('O mně (nejvýš 160 znaků)')} value={about} onChangeText={setAbout} multiline maxLength={160}
        placeholder={tx('např. Silový trojboj, cvičím 3× týdně')} />

      <H2>{tx('Kdo co uvidí')}</H2>
      <P small muted style={{ marginBottom: 10 }}>{tx('Jméno, přezdívku a popis vidí každý v komunitě. Ostatní si nastav sám/sama.')}</P>
      {PRIVACY_ITEMS.map(i => (
        <Chips key={i.key} label={i.label} options={privacyOptions()} value={privacy[i.key]}
          onChange={v => setPrivacy(old => ({ ...old, [i.key]: v }))} />
      ))}
      <Toggle label={tx('Najdou mě podle přezdívky')} hint={tx('Vypnuto: přidat tě jde jen přes tvůj QR kód nebo kód z pozvánky.')}
        value={discoverable} onChange={setDiscoverable} />

      <H2>{tx('Zablokovaní')}</H2>
      {blocks.length === 0 ? <P small muted>{tx('Nikoho nemáš zablokovaného.')}</P> : blocks.map(b => (
        <Row key={b.id} style={{ paddingVertical: 6 }}>
          <P style={{ flex: 1 }}>{b.name} · @{b.nick}</P>
          <IconBtn icon="lock-open" label={tx('Odblokovat')} onPress={() => unblock(b.id)} />
        </Row>
      ))}

      <H2>{tx('Pravidla komunity')}</H2>
      <CommunityRules />
    </Screen>
  );
}
