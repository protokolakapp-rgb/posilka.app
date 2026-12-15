/** IČO: 8 číslic, poslední je kontrolní (váhy 8..2, mod 11) – stejně jako `_ico_ok` v SQL a funkce `ares` */
export function icoValid(raw: string) {
  const ico = raw.replace(/\s/g, '');
  if (!/^[0-9]{8}$/.test(ico)) return false;
  let s = 0;
  for (let i = 0; i < 7; i++) s += Number(ico[i]) * (8 - i);
  const r = s % 11;
  const c = r === 0 ? 1 : r === 1 ? 0 : 11 - r;
  return c === Number(ico[7]);
}
