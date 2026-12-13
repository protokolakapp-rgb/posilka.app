import { useState } from 'react';
import { dayName, dayOffset, fmtShort, isValidDate } from '@/lib/format';
import { tx } from '@/lib/i18n';
import { Chips, Field } from './ui';

/** Popisek dne: Dnes, Včera, jinak „pá 11. 12.“ */
export const dayLabel = (iso: string) =>
  iso === dayOffset(0) ? tx('Dnes') : iso === dayOffset(-1) ? tx('Včera') : `${dayName(iso)} ${fmtShort(iso)}`;

/**
 * Výběr dne čipy: dnes a 6 dní zpět (+ vybraný den, když je starší).
 * S `other` přibude „Jiné datum“ – pole pro starší den ve tvaru RRRR-MM-DD.
 */
export function DayChips({ value, onChange, label, other }: {
  value: string; onChange: (iso: string) => void; label?: string; other?: boolean;
}) {
  const days = [0, -1, -2, -3, -4, -5, -6].map(n => dayOffset(n));
  const [typing, setTyping] = useState(false);
  const [text, setText] = useState('');
  const known = new Set([...days, ...(isValidDate(value) ? [value] : [])]);
  const opts = [...known].map(iso => ({ value: iso, label: dayLabel(iso) }));
  if (other) opts.push({ value: '__other', label: tx('Jiné datum') });
  return <>
    <Chips label={label ?? tx('Kdy')} options={opts} value={typing ? '__other' : value}
      onChange={v => {
        if (v === '__other') { setTyping(true); setText(value); return; }
        setTyping(false); onChange(v);
      }} />
    {typing && (
      <Field label={tx('Datum')} value={text} placeholder="RRRR-MM-DD"
        onChangeText={t => { setText(t); if (isValidDate(t)) onChange(t); }} />
    )}
  </>;
}
