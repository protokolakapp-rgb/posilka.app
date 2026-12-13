import { router } from 'expo-router';
import { useEffect, useState } from 'react';
import { Animated, Modal, Text, View } from 'react-native';
import { AvatarSvg } from '@/components/Avatar';
import { Button, P } from '@/components/ui';
import { useMe } from '@/lib/auth';
import { myWallet, stageName, type Look } from '@/lib/avatar';
import { useLoad } from '@/lib/data';
import { tx } from '@/lib/i18n';
import { getLocal, setLocal } from '@/lib/local';
import { useModules } from '@/lib/modules';
import { colors, fonts, radius } from '@/theme';
import { play } from '@/lib/sound';

/**
 * Oslava, když postava postoupí na vyšší stupeň (tělo podle skutečného tréninku).
 * Poslední viděný stupeň je v telefonu; poprvé se jen uloží (žádná oslava za staré tréninky).
 */
export function StageUp() {
  const me = useMe();
  const { on } = useModules();
  const { data } = useLoad(myWallet, []);
  const [shown, setShown] = useState<{ from: number; to: number; look: Look } | null>(null);
  const key = `avatarStage:${me.id}`;

  useEffect(() => {
    const st = data?.body?.stage; const look = data?.look;
    if (!st || !look) return;
    let off = false;
    getLocal(key).then(v => {
      if (off) return;
      const prev = v ? Number(v) : 0;
      if (!prev) { setLocal(key, String(st)); return; }
      if (st > prev) setShown({ from: prev, to: st, look });
      else if (st < prev) setLocal(key, String(st));
    });
    return () => { off = true; };
  }, [data, key]);

  if (!shown) return null;
  const close = () => { setLocal(key, String(shown.to)); setShown(null); };
  return <Celebrate from={shown.from} to={shown.to} look={shown.look} form={data?.body?.form ?? 'normal'} social={on.social}
    onClose={close} onShare={() => { close(); router.push({ pathname: '/post-new', params: { avatar: '1' } }); }} />;
}

function Celebrate({ from, to, look, form, social, onClose, onShare }: {
  from: number; to: number; look: Look; form: 'fire' | 'normal' | 'rest'; social: boolean; onClose: () => void; onShare: () => void;
}) {
  const [grow] = useState(() => new Animated.Value(0));
  useEffect(() => { play('fanfare'); }, []);
  useEffect(() => {
    Animated.sequence([
      Animated.delay(500),
      Animated.spring(grow, { toValue: 1, friction: 5, tension: 60, useNativeDriver: true }),
    ]).start();
  }, [grow]);
  const oldOpacity = grow.interpolate({ inputRange: [0, 0.5, 1], outputRange: [1, 0, 0] });
  const newOpacity = grow.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0, 1, 1] });
  const scale = grow.interpolate({ inputRange: [0, 1], outputRange: [0.85, 1] });
  return (
    <Modal transparent animationType="fade" onRequestClose={onClose}>
      <View style={{ flex: 1, backgroundColor: 'rgba(21,23,26,0.72)', alignItems: 'center', justifyContent: 'center', padding: 24 }}>
        <View style={{ width: '100%', maxWidth: 380, backgroundColor: colors.surface, borderRadius: radius.lg, padding: 20, alignItems: 'center', gap: 10 }}>
          <Text style={{ fontFamily: fonts.bodySemi, fontSize: 12, letterSpacing: 1.2, color: colors.accentInk, textTransform: 'uppercase' }}>{tx('Postava vyrostla')}</Text>
          <View style={{ width: 220, height: 220 }} accessibilityLabel={tx('Stupeň {n} · {name}', { n: to, name: stageName(to) })}>
            <Animated.View style={{ position: 'absolute', opacity: oldOpacity, borderRadius: radius.md, overflow: 'hidden' }}>
              <AvatarSvg look={look} stage={from} form={form} size={220} />
            </Animated.View>
            <Animated.View style={{ position: 'absolute', opacity: newOpacity, transform: [{ scale }], borderRadius: radius.md, overflow: 'hidden' }}>
              <AvatarSvg look={look} stage={to} form="fire" size={220} />
            </Animated.View>
          </View>
          <Text style={{ fontFamily: fonts.display, fontSize: 34, lineHeight: 36, color: colors.ink, textTransform: 'uppercase', textAlign: 'center' }}>
            {tx('Stupeň {n} · {name}', { n: to, name: stageName(to) })}
          </Text>
          <P style={{ textAlign: 'center' }}>{tx('Tréninky se ti propisují do postavy – ramena, paže i hrudník. A tělo už nikdy neubude.')}</P>
          <View style={{ alignSelf: 'stretch', gap: 8, marginTop: 4 }}>
            {social && <Button kind="primary" block title={tx('Pochlubit se přátelům')} onPress={onShare} />}
            <Button block title={tx('Pokračovat')} onPress={onClose} />
          </View>
        </View>
      </View>
    </Modal>
  );
}
