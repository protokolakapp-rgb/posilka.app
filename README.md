# Posilka

Mobilní aplikace pro osobní trenéry a jejich klienty: zápis tréninků, sledování pokroku a domlouvání termínů.

- **Expo SDK 58** (React Native 0.88, Expo Router), TypeScript
- **Supabase**: přihlášení e-mailem, databáze Postgres s pravidly přístupu (RLS)
- Běží na iOS, Androidu i na webu
- **APK pro Android** se sestavuje automaticky na GitHubu (Actions → Releases)

Původní webový prototyp (v0.1, bez serveru) je ve složce [`prototype/`](prototype/).

---

## 📱 Jen z telefonu → APK pro Android

Počítač ani účet na Expu nepotřebuješ. APK sestaví GitHub sám a dá ho do **Releases**.

1. **Supabase** (v prohlížeči v telefonu):
   - na [database.new](https://database.new) založ projekt;
   - v repu otevři [`supabase/schema.sql`](supabase/schema.sql), klepni na **Raw**, označ vše a zkopíruj;
   - v Supabase: **SQL Editor → New query**, vlož a dej **Run**;
   - **Authentication → Sign In / Providers → Email**: pro začátek vypni **Confirm email**;
   - **Project Settings → API Keys**: zkopíruj **Project URL** a **Publishable key**.
2. **GitHub** (v prohlížeči, ne v aplikaci GitHub): repo → **Settings → Secrets and variables → Actions → záložka Variables → New repository variable**. Přidej dvě proměnné:
   - `EXPO_PUBLIC_SUPABASE_URL` = Project URL
   - `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = Publishable key
3. **Sestavení:** po každé změně v `main` se APK sestaví samo. Ručně ho spustíš přes **Actions → Android APK → Run workflow**. Trvá to zhruba 15–25 minut.
4. **Instalace:** repo → **Releases** → nejnovější verze → stáhni `posilka-….apk` a otevři ho. Android se zeptá na povolení instalace z neznámých zdrojů (pro prohlížeč). Další verze se nainstalují přes starou a data zůstanou na serveru.

> APK je podepsané vývojovým klíčem, tak se dá nainstalovat přímo, ale do Google Play s ním nepůjde. Pro Play se později přejde na EAS Build.

---

## Rozjetí na počítači (vývoj)

### 1. Supabase projekt

1. Na [database.new](https://database.new) založ nový projekt (stačí free tarif, region např. Frankfurt).
2. V projektu otevři **SQL Editor → New query**, vlož celý obsah [`supabase/schema.sql`](supabase/schema.sql) a dej **Run**.
   Skript založí tabulky, funkce a pravidla přístupu. Můžeš ho spustit znovu, nic se tím nerozbije.
3. **Authentication → Sign In / Providers → Email**:
   - pro testování můžeš vypnout **Confirm email**, pak se dá přihlásit hned po registraci;
   - když potvrzování necháš zapnuté, uživatel klikne na odkaz v e-mailu a pak se přihlásí v aplikaci.

### 2. Klíče

V Supabase otevři **Project Settings → API Keys** (nebo tlačítko **Connect**) a zkopíruj:

- **Project URL**
- **Publishable key** (`sb_publishable_…`)

V kořeni repa zkopíruj `.env.example` jako `.env.local` a hodnoty doplň:

```
EXPO_PUBLIC_SUPABASE_URL=https://xxxx.supabase.co
EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY=sb_publishable_xxxx
```

Publishable klíč smí být v aplikaci. Data chrání pravidla RLS v databázi. Soubor `.env.local` se do gitu neukládá.

### 3. Spuštění

Potřebuješ počítač s [Node.js](https://nodejs.org) (LTS).

```bash
npm install
npx expo start
```

- **Telefon:** nainstaluj **Expo Go** (App Store / Google Play) a naskenuj QR kód z terminálu. Telefon musí být ve stejné Wi-Fi.
- **Web:** v terminálu stiskni `w`, nebo spusť `npx expo start --web`.

### 4. První použití

1. Zaregistruj se jako **trenér**. V Nastavení a v Klientech uvidíš svůj **6místný kód trenéra**.
2. Klient si založí účet, zvolí **klient** a zadá tvůj kód. Kód jde zadat i později v Nastavení.
3. Klient se ti objeví v seznamu klientů a můžete si zapisovat tréninky a domlouvat termíny.

---

## Struktura

```
src/
  app/                    obrazovky (Expo Router – každý soubor = obrazovka)
    _layout.tsx           přihlášení → onboarding → aplikace
    (auth)/index.tsx      přihlášení a registrace
    onboarding.tsx        založení profilu (trenér / klient, kód trenéra)
    (app)/(tabs)/         záložky: Přehled, Klienti, Tréninky, Pokrok, Termíny, Nastavení
    (app)/client/[id].tsx detail klienta (pro trenéra)
    (app)/workout-new.tsx zápis tréninku
    (app)/session-new.tsx návrh termínu
  components/             karty, graf, pokrok, UI prvky
  lib/                    Supabase klient, přihlášení, dotazy, formátování
supabase/schema.sql       databáze + pravidla přístupu
prototype/                webový prototyp v0.1
```

## Kontroly

```bash
npx tsc --noEmit   # typy
npx expo lint      # lint
```

## Sestavení do obchodů (později)

Přes EAS (cloudový build, nepotřebuješ Xcode ani Android Studio):

```bash
npx eas-cli@latest build --platform android   # nebo ios
```

Viz [docs.expo.dev/eas](https://docs.expo.dev/eas/).
