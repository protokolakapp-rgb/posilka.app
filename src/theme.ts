/** Návrh C „Sportovní deník“: světle šedá, černá a signální oranžová, ostré hrany, úzké písmo. */
export const colors = {
  bg: '#EDEEEF',
  surface: '#FFFFFF',
  surface2: '#E1E3E5',
  ink: '#111111',
  line: '#111111',
  lineSoft: 'rgba(17,17,17,0.15)',
  text: '#111111',
  muted: '#555555',
  inverse: '#FFFFFF',
  accent: '#FF5A1F',
  onAccent: '#111111',
  bad: '#C8102E',
  badSoft: '#FFE1DC',
};

/** Ostré hrany – v návrhu C nic nezaobluje */
export const radius = 0;

/** Rodiny písem (načítají se v src/app/_layout.tsx). Barlow nemá azbuku → pro ukrajinštinu a ruštinu Roboto (Condensed). */
const LATIN = {
  /** úzké nadpisové písmo, verzálky */
  display: 'BarlowCondensed_800ExtraBold',
  displayBold: 'BarlowCondensed_700Bold',
  displaySemi: 'BarlowCondensed_600SemiBold',
  /** text */
  body: 'Barlow_400Regular',
  bodyMedium: 'Barlow_500Medium',
  bodySemi: 'Barlow_600SemiBold',
};
const CYRILLIC: typeof LATIN = {
  display: 'RobotoCondensed_800ExtraBold',
  displayBold: 'RobotoCondensed_700Bold',
  displaySemi: 'RobotoCondensed_600SemiBold',
  body: 'Roboto_400Regular',
  bodyMedium: 'Roboto_500Medium',
  bodySemi: 'Roboto_600SemiBold',
};

export const fonts = { ...LATIN };

/** Přepne písma podle jazyka (volá se před překreslením aplikace) */
export function setCyrillicFonts(on: boolean) {
  Object.assign(fonts, on ? CYRILLIC : LATIN);
}
