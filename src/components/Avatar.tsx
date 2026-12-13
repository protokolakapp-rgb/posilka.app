import { useMemo } from 'react';
import { SvgXml } from 'react-native-svg';
import { avatarXml, HAIR, SKIN, type ArtLook, type Form } from '@/components/avatarArt';
import { fullLook, type Look } from '@/lib/avatar';

export const skinColor = (k: string) => SKIN[k] ?? SKIN.skin_2;
export const hairColor = (k: string) => HAIR[k] ?? HAIR.hc_brown;

/**
 * Postava (styl „sportovní plakát“, kresba v avatarArt.ts).
 * stage 1–5 = tělo podle skutečného tréninku, form = forma za posledních 14 dní,
 * crop = výřez hlavy a ramen pro malé velikosti (feed, komentáře, zprávy).
 */
export function AvatarSvg({ look, size, stage, form, crop }: { look: Look; size: number; stage?: number | null; form?: Form | null; crop?: boolean }) {
  const l = fullLook(look) as ArtLook;
  const key = `${l.skin}|${l.build}|${l.face}|${l.hair}|${l.hair_color}|${l.beard}|${l.top}|${l.bg}|${l.acc}|${stage ?? 2}|${form ?? 'normal'}|${crop ? 1 : 0}`;
  // eslint-disable-next-line react-hooks/exhaustive-deps -- klíč obsahuje všechny vstupy
  const xml = useMemo(() => avatarXml(l, stage ?? 2, form ?? 'normal', !!crop), [key]);
  return <SvgXml xml={xml} width={size} height={size} />;
}
