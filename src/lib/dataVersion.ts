/**
 * Počítadlo změn dat. Zvedne se po každém uložení do Supabase (supabase.ts) a po změně místních dat,
 * která obrazovky ukazují (rozdělaný trénink). `useLoad` podle něj pozná, že data obrazovky můžou být stará, i když od
 * posledního načtení neuběhla minuta.
 */
let version = 0;
export const dataVersion = () => version;
export const touchData = () => { version += 1; };
