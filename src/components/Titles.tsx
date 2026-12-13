import { useState } from 'react';
import { Pressable, Text, View } from 'react-native';
import { Chips, Flash, H2, P } from '@/components/ui';
import { useLoad } from '@/lib/data';
import { fmtNum } from '@/lib/format';
import { tn, tx } from '@/lib/i18n';
import { errorText } from '@/lib/supabase';
import { myTitles, RARITY, RARITY_MIN_BASE, RARITY_TEXT, rarityOf, setTitle, titleLabel, TITLES, type RarityRow } from '@/lib/titles';
import { colors, fonts } from '@/theme';

/** Titul u jména (malé oranžové verzálky); nic, když titul není */
export function TitleTag({ titleKey, style }: { titleKey?: string | null; style?: object }) {
  const label = titleLabel(titleKey);
  if (!label) return null;
  return (
    <Text style={[{ fontFamily: fonts.bodySemi, fontSize: 11, letterSpacing: 0.9, textTransform: 'uppercase', color: colors.ink,
      backgroundColor: colors.accent, alignSelf: 'flex-start', paddingHorizontal: 5, paddingVertical: 1 }, style]} numberOfLines={1}>{label}</Text>
  );
}

/** Výběr titulu u jména + zamčené tituly s tím, jak je získat (Odznaky) */
export function TitlePicker() {
  const { data, reload } = useLoad(myTitles, []);
  const [err, setErr] = useState<string | null>(null);
  const [saved, setSaved] = useState<string | null>(null);
  const [showLocked, setShowLocked] = useState(false);
  if (!data) return null;
  const available = TITLES.filter(t => data.available.includes(t.key));
  const locked = TITLES.filter(t => !data.available.includes(t.key));
  async function pick(key: string) {
    setErr(null); setSaved(null);
    try { await setTitle(key === 'none' ? null : key); setSaved(key === 'none' ? tx('Titul odebrán.') : tx('Titul nastaven ✓')); reload(); }
    catch (e) { setErr(errorText(e)); }
  }
  return (
    <View>
      <H2>{tx('Titul u jména')}</H2>
      {available.length === 0
        ? <P small muted>{tx('Zatím žádný. První titul dostaneš s úrovní 2 (300 XP).')}</P>
        : <>
          <Chips options={[{ value: 'none', label: tx('Žádný') }, ...available.map(t => ({ value: t.key, label: t.label }))]}
            value={data.current ?? 'none'} onChange={pick} />
          <P small muted style={{ marginTop: -4 }}>{tx('Ukazuje se u tvého jména v komunitě, v příspěvcích a v žebříčku.')}</P>
        </>}
      <Flash text={err} kind="bad" />
      <Flash text={saved} />
      {locked.length > 0 && (
        <Pressable onPress={() => setShowLocked(v => !v)} accessibilityRole="button" style={{ paddingVertical: 6 }}>
          <Text style={{ fontFamily: fonts.bodySemi, fontSize: 14, color: colors.ink, textDecorationLine: 'underline' }}>
            {showLocked ? tx('Skrýt zamčené tituly') : tn(locked.length, 'Další {n} titul k odemčení|Další {n} tituly k odemčení|Dalších {n} titulů k odemčení')}
          </Text>
        </Pressable>
      )}
      {showLocked && locked.map(t => (
        <P key={t.key} small muted>🔒 {t.label} – {t.how}</P>
      ))}
    </View>
  );
}

/** Řádek vzácnosti v detailu odznaku */
export function RarityLine({ rows, tier }: { rows: RarityRow[]; tier: number }) {
  const r = rows.find(x => x.tier === tier) ?? null;
  const base = rows[0]?.base ?? 0;
  if (!r || base === 0) return <P small muted style={{ marginTop: 6 }}>{tx('Tuhle úroveň zatím nikdo nemá.')}</P>;
  if (base < RARITY_MIN_BASE) {
    return <P small muted style={{ marginTop: 6 }}>{tx('Má ho {n} z {base} sportovců v Posilce.', { n: r.holders, base })}</P>;
  }
  const k = rarityOf(r.pct);
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, marginTop: 6 }}>
      <Text style={{ fontFamily: fonts.bodySemi, fontSize: 11, letterSpacing: 0.9, textTransform: 'uppercase', color: RARITY_TEXT, backgroundColor: RARITY[k].color, paddingHorizontal: 6, paddingVertical: 2 }}>
        {RARITY[k].label()}
      </Text>
      <P small>{tx('Má ho {pct} % sportovců', { pct: fmtNum(r.pct) })}</P>
    </View>
  );
}
