import { Text, View } from 'react-native';
import { fmtNum } from '@/lib/format';
import type { Needs } from '@/lib/needs';
import { colors, fonts } from '@/theme';
import { Kicker, P, Row } from './ui';
import { thousandsL, tn, tx } from '@/lib/i18n';

const thousands = (n: number) => thousandsL(n);

/** Doporučená denní potřeba: velké kcal, makra, voda a krátké vysvětlení výpočtu */
export function NeedsCard({ n, title = tx('Doporučená denní potřeba') }: { n: Needs; title?: string }) {
  const diff = n.kcal - n.tdee;
  const rows: [string, string][] = [
    [tx('Bílkoviny'), `${n.protein} g`],
    [tx('Sacharidy'), `${n.carbs} g`],
    [tx('Tuky'), `${n.fat} g`],
    [tx('Vláknina'), `${n.fiber} g`],
    [tx('Cukry max'), `${n.sugars_max} g`],
    [tx('Voda'), `${fmtNum(n.water_ml / 1000)} l`],
  ];
  return (
    <View style={{ borderWidth: 2, borderColor: colors.ink, padding: 14, marginVertical: 12 }}>
      <Kicker>{title}</Kicker>
      <Text style={{ fontFamily: fonts.display, fontSize: 56, lineHeight: 58, color: colors.ink }}>
        {thousands(n.kcal)}<Text style={{ fontSize: 22, color: colors.muted }}>{' '}{tx('KCAL')}</Text>
      </Text>
      <View style={{ marginTop: 6 }}>
        {rows.map(([label, value]) => (
          <Row key={label} style={{ paddingVertical: 5, borderTopWidth: 1, borderColor: colors.lineSoft }}>
            <P style={{ fontSize: 15 }}>{label}</P>
            <Text style={{ fontFamily: fonts.display, fontSize: 20, color: colors.ink }}>{value}</Text>
          </Row>
        ))}
      </View>
      <P small style={{ marginTop: 8 }}>{tx('Bazální metabolismus {bmr} kcal, s aktivitou vydáš asi {tdee} kcal denně.', { bmr: thousands(n.bmr), tdee: thousands(n.tdee) })}{diff < 0 ? tx(' Na hubnutí ubíráme {p0} kcal – to je zhruba {p1} kg týdně.', { p0: thousands(-diff), p1: fmtNum(-n.weekly) })
          : diff > 0 ? tx(' Na nabírání přidáváme {p0} kcal – zhruba {p1} kg týdně.', { p0: thousands(diff), p1: fmtNum(n.weekly) })
          : tx(' Na udržení váhy jíš tolik, kolik vydáš.')}
        {n.weeks ? ` ${tn(n.weeks, 'K cílové váze zhruba za {n} týden.|K cílové váze zhruba za {n} týdny.|K cílové váze zhruba za {n} týdnů.')}` : ''}
      </P>
      {n.notes.map(t => <P key={t} small bold style={{ marginTop: 6, color: colors.bad }}>{t}</P>)}
      <P small muted style={{ marginTop: 6 }}>{tx('Odhad podle vzorce Mifflin–St Jeor, ne lékařská rada. Po 2–3 týdnech se podívej, jak se hýbe váha, a případně uprav.')}</P>
    </View>
  );
}

/** Jednořádkové shrnutí pro trenéra / formulář cílů */
export const needsLine = (n: Needs) => tx('{p0} kcal · B {protein} · S {carbs} · T {fat} g · voda {p4} l', { p0: thousands(n.kcal), protein: n.protein, carbs: n.carbs, fat: n.fat, p4: fmtNum(n.water_ml / 1000) });
