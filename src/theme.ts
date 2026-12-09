/**
 * Návrh C „Sportovní deník“ – verze Pro.
 * Značka zůstává: černá + signální oranžová, úzké písmo pro nadpisy a čísla.
 * Nově: teplé světlé pozadí, bílé karty se zaoblením a jemnou linkou místo tlustých černých rámů,
 * méně verzálek (jen velké nadpisy a malé popisky), měkké stíny.
 */
export const colors = {
  /** pozadí obrazovek */
  bg: '#F4F4F1',
  /** karty, pole formulářů */
  surface: '#FFFFFF',
  /** tlumená výplň: stopy ukazatelů, stisknutá položka, neaktivní štítky */
  surface2: '#EEEEEA',
  ink: '#15171A',
  /** jemná linka (oddělovače, obrys karet a polí) */
  line: '#E4E4DF',
  /** ještě jemnější linka uvnitř karet */
  lineSoft: '#EEEEEA',
  /** výraznější obrys (pole formuláře, sekundární tlačítko) */
  lineStrong: '#D3D3CD',
  text: '#15171A',
  muted: '#6B7078',
  /** popisky a zástupný text v polích */
  faint: '#9A9EA5',
  inverse: '#FFFFFF',
  accent: '#FF5A1F',
  /** stisknutá oranžová */
  accentPress: '#E84E16',
  /** jemně oranžové pozadí (bloky „čeká na tebe“, zvýraznění) */
  accentSoft: '#FFF0E8',
  /** obrys oranžových bloků */
  accentLine: '#FFD6C2',
  /** oranžová pro text na světlém pozadí (dostatečný kontrast) */
  accentInk: '#C2410C',
  onAccent: '#15171A',
  bad: '#C8102E',
  badSoft: '#FDECEC',
  badLine: '#F4C7CC',
  ok: '#1E8E4E',
};

/** Zaoblení rohů */
export const radius = { xs: 6, sm: 10, md: 14, lg: 18, pill: 999 };

/** Měkké stíny (boxShadow funguje v nové architektuře RN i na webu) */
export const shadow = {
  card: { boxShadow: '0px 1px 2px rgba(21,23,26,0.05), 0px 4px 12px rgba(21,23,26,0.04)' },
  raised: { boxShadow: '0px 2px 6px rgba(21,23,26,0.08), 0px 10px 24px rgba(21,23,26,0.08)' },
  bar: { boxShadow: '0px -1px 0px rgba(21,23,26,0.06), 0px -6px 18px rgba(21,23,26,0.05)' },
} as const;

/** Bílá karta – základ pro rámečky uvnitř obrazovek (náhledy tréninku, receptu, inzeráty…) */
export const box = {
  backgroundColor: colors.surface,
  borderWidth: 1,
  borderColor: colors.line,
  borderRadius: radius.md,
  ...shadow.card,
} as const;

/** Kulatá ikona na tlumeném pozadí (ikony úkolů, časové osy, tlačítka s ikonou) */
export const iconCircle = (size: number) => ({
  width: size, height: size, borderRadius: size / 2, backgroundColor: colors.surface2,
  alignItems: 'center' as const, justifyContent: 'center' as const,
});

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

/** Totéž co `box` – pod jiným jménem pro soubory, které mají vlastní proměnnou `box` */
export const card = box;

/** Zvýrazněný oranžový blok (jako Card panel) pro vlastní kontejnery */
export const panelBox = {
  backgroundColor: colors.accentSoft,
  borderWidth: 1,
  borderColor: colors.accentLine,
  borderRadius: radius.lg,
} as const;
