import { Text, View } from 'react-native';
import { fmtNum } from '@/lib/format';
import type { Needs } from '@/lib/needs';
import { colors, fonts } from '@/theme';
import { Kicker, P, Row } from './ui';

const thousands = (n: number) => Math.round(n).toString().replace(/\B(?=(\d{3})+(?!\d))/g, '\u00a0');

/** Doporučená denní potřeba: velké kcal, makra, voda a krátké vysvětlení výpočtu */
export function NeedsCard({ n, title = 'Doporučená denní potřeba' }: { n: Needs; title?: string }) {
  const diff = n.kcal - n.tdee;
  const rows: [string, string][] = [
    ['Bílkoviny', `${n.protein} g`],
    ['Sacharidy', `${n.carbs} g`],
    ['Tuky', `${n.fat} g`],
    ['Vláknina', `${n.fiber} g`],
    ['Cukry max', `${n.sugars_max} g`],
    ['Voda', `${fmtNum(n.water_ml / 1000)} l`],
  ];
  return (
    <View style={{ borderWidth: 2, borderColor: colors.ink, padding: 14, marginVertical: 12 }}>
      <Kicker>{title}</Kicker>
      <Text style={{ fontFamily: fonts.display, fontSize: 56, lineHeight: 58, color: colors.ink }}>
        {thousands(n.kcal)}<Text style={{ fontSize: 22, color: colors.muted }}> KCAL</Text>
      </Text>
      <View style={{ marginTop: 6 }}>
        {rows.map(([label, value]) => (
          <Row key={label} style={{ paddingVertical: 5, borderTopWidth: 1, borderColor: colors.lineSoft }}>
            <P style={{ fontSize: 15 }}>{label}</P>
            <Text style={{ fontFamily: fonts.display, fontSize: 20, color: colors.ink }}>{value}</Text>
          </Row>
        ))}
      </View>
      <P small style={{ marginTop: 8 }}>
        Bazální metabolismus {thousands(n.bmr)} kcal, s aktivitou vydáš asi {thousands(n.tdee)} kcal denně.
        {diff < 0 ? ` Na hubnutí ubíráme ${thousands(-diff)} kcal – to je zhruba ${fmtNum(-n.weekly)} kg týdně.`
          : diff > 0 ? ` Na nabírání přidáváme ${thousands(diff)} kcal – zhruba ${fmtNum(n.weekly)} kg týdně.`
          : ' Na udržení váhy jíš tolik, kolik vydáš.'}
        {n.weeks ? ` K cílové váze zhruba za ${n.weeks} ${n.weeks === 1 ? 'týden' : n.weeks <= 4 ? 'týdny' : 'týdnů'}.` : ''}
      </P>
      {n.notes.map(t => <P key={t} small bold style={{ marginTop: 6, color: colors.bad }}>{t}</P>)}
      <P small muted style={{ marginTop: 6 }}>
        Odhad podle vzorce Mifflin–St Jeor, ne lékařská rada. Po 2–3 týdnech se podívej, jak se hýbe váha, a případně uprav.
      </P>
    </View>
  );
}

/** Jednořádkové shrnutí pro trenéra / formulář cílů */
export const needsLine = (n: Needs) => `${thousands(n.kcal)} kcal · B ${n.protein} · S ${n.carbs} · T ${n.fat} g · voda ${fmtNum(n.water_ml / 1000)} l`;
