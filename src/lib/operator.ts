/**
 * Provozovatel Posilky na jednom místě (zásady ochrany osobních údajů, kontaktní místo podle DSA).
 * Hodnoty v hranatých závorkách doplní Nezma – dokud nejsou, zásady ukazují upozornění.
 */
export const OPERATOR = {
  name: '[JMÉNO PROVOZOVATELE]',
  ico: '[IČO]',
  address: '[MÍSTO PODNIKÁNÍ]',
  email: '[KONTAKTNÍ E-MAIL]',
  /** Od kdy zásady platí (mění se s každou úpravou textu) */
  effective: '2026-12-16',
};

export const operatorFilled = () => !Object.values(OPERATOR).some(v => v.startsWith('['));
