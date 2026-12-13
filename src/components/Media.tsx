import Ionicons from '@expo/vector-icons/Ionicons';
import { useState } from 'react';
import { Image, Modal, Pressable, Text, View, type StyleProp, type ViewStyle } from 'react-native';
import { initials } from '@/lib/format';
import { tx } from '@/lib/i18n';
import { useMediaUrl, type Picked } from '@/lib/media';
import { AvatarSvg } from '@/components/Avatar';
import { useLook } from '@/lib/avatar';
import { colors, fonts, radius } from '@/theme';

/** Fotka z úložiště (podepsaný odkaz); do načtení šedá plocha */
export function MediaImage({ path, style, contain }: { path: string; style?: StyleProp<ViewStyle>; contain?: boolean }) {
  const url = useMediaUrl(path);
  return (
    <View style={[{ backgroundColor: colors.surface2, overflow: 'hidden' }, style]}>
      {url ? <Image source={{ uri: url }} style={{ width: '100%', height: '100%' }} resizeMode={contain ? 'contain' : 'cover'} accessibilityIgnoresInvertColors /> : null}
    </View>
  );
}

/** Fotka profilu, nebo iniciály (oranžové kolečko) */
export function PersonAvatar({ name, path, size = 42, id }: { name: string; path?: string | null; size?: number;
  /** id člověka – bez fotky se ukáže jeho kreslená postava (když si ji vytvořil) */
  id?: string | null }) {
  const look = useLook(path ? null : id);
  const box = { width: size, height: size, borderRadius: size / 2, overflow: 'hidden' as const };
  if (path) return <MediaImage path={path} style={box} />;
  if (look) return <View style={[box, { overflow: 'hidden' }]} accessibilityLabel={name}><AvatarSvg look={look.look} stage={look.stage} form={look.form} crop={size < 80} size={size} /></View>;
  return (
    <View style={[box, { backgroundColor: colors.accentSoft, alignItems: 'center', justifyContent: 'center' }]}>
      <Text style={{ color: colors.accentInk, fontFamily: fonts.displayBold, fontSize: Math.round(size * 0.4) }}>{initials(name)}</Text>
    </View>
  );
}

/** Fotky v příspěvku: 1 velká, víc v mřížce 2 × 2; klepnutí otevře celou fotku */
export function PhotoGrid({ photos }: { photos: string[] }) {
  const [open, setOpen] = useState<string | null>(null);
  if (!photos.length) return null;
  const one = photos.length === 1;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 4, marginTop: 8 }}>
      {photos.map((p, i) => (
        <Pressable key={p} onPress={() => setOpen(p)} accessibilityRole="imagebutton" accessibilityLabel={tx('Fotka {n} z {total}', { n: i + 1, total: photos.length })}
          style={{ width: one ? '100%' : '49.4%', aspectRatio: one ? 4 / 5 : 1 }}>
          <MediaImage path={p} style={{ width: '100%', height: '100%', borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.sm }} />
        </Pressable>
      ))}
      <Modal visible={!!open} transparent animationType="fade" onRequestClose={() => setOpen(null)}>
        <Pressable onPress={() => setOpen(null)} style={{ flex: 1, backgroundColor: 'rgba(0,0,0,0.92)', justifyContent: 'center' }}
          accessibilityRole="button" accessibilityLabel={tx('Zavřít')}>
          {open && <MediaImage path={open} contain style={{ width: '100%', height: '80%', backgroundColor: 'transparent' }} />}
          <View style={{ position: 'absolute', top: 40, right: 20 }}><Ionicons name="close" size={34} color="#fff" /* fotka je vždy na černém pozadí */ /></View>
        </Pressable>
      </Modal>
    </View>
  );
}

/** Náhledy vybraných (ještě nenahraných) fotek s ✕ */
export function PickedThumbs({ items, onRemove }: { items: Picked[]; onRemove: (i: number) => void }) {
  if (!items.length) return null;
  return (
    <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: 8, marginBottom: 12 }}>
      {items.map((p, i) => (
        <View key={p.uri} style={{ width: 84, height: 84, borderWidth: 1, borderColor: colors.lineStrong, borderRadius: radius.sm }}>
          <Image source={{ uri: p.uri }} style={{ width: '100%', height: '100%' }} resizeMode="cover" />
          <Pressable onPress={() => onRemove(i)} accessibilityRole="button" accessibilityLabel={tx('Odebrat fotku')} hitSlop={6}
            style={{ position: 'absolute', top: -2, right: -2, backgroundColor: colors.ink, width: 26, height: 26, alignItems: 'center', justifyContent: 'center' }}>
            <Ionicons name="close" size={18} color={colors.inverse} />
          </Pressable>
        </View>
      ))}
    </View>
  );
}
