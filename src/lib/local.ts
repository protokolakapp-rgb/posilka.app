import AsyncStorage from '@react-native-async-storage/async-storage';

/** Drobná nastavení jen v tomto telefonu (skrytá nabídka, poslední synchronizace…). Chyba úložiště = výchozí hodnota. */
export async function getLocal(key: string): Promise<string | null> {
  try { return await AsyncStorage.getItem(`posilka:${key}`); } catch { return null; }
}

export async function setLocal(key: string, value: string | null) {
  try {
    if (value === null) await AsyncStorage.removeItem(`posilka:${key}`);
    else await AsyncStorage.setItem(`posilka:${key}`, value);
  } catch { /* nevadí */ }
}
