# Posilka

Fitness deník s prvky hry a komunitou: zápis tréninků (posilovna i sporty), jídla a vody, pokrok a míry,
postava, která roste s tréninkem (XP, železo, strom dovedností, odznaky, úkoly), a volitelně přátelé, zprávy,
skupiny, výzvy, posilovny na mapě a jídelníček. Části jsou moduly, které jde vypnout (aplikačně i každému zvlášť).
Trenérská část je zatím vypnutá. Přehled hotového a plánovaného je v [`FEATURES.md`](FEATURES.md),
poznámky pro vývoj v [`AGENTS.md`](AGENTS.md).

- **Expo SDK 58** (React Native 0.88, Expo Router), TypeScript
- **Supabase**: přihlášení e-mailem, databáze Postgres s pravidly přístupu (RLS)
- Běží na iOS, Androidu i na webu
- **APK** přes EAS Build a **aktualizace do telefonu** přes EAS Update, spouštěné z GitHub Actions

Původní webový prototyp (v0.1, bez serveru) je ve složce [`prototype/`](prototype/).

---

## 📱 Jen z telefonu → APK pro Android (stejně jako Protokolák)

Sestavení běží v cloudu Expa (EAS) a spouští se z GitHub Actions. Počítač nepotřebuješ.

**Jednou na začátku** (v prohlížeči v telefonu):

1. **Supabase:**
   - na [database.new](https://database.new) založ projekt;
   - **Project Settings → Integrations → GitHub Integration → Authorize GitHub**. GitHub se zeptá na instalaci aplikace Supabase, tak jí povol repo `posilka.app`;
   - vyber repo `protokolakapp-rgb/posilka.app`, **Working directory** `.`, produkční větev `main`, zapni **Deploy to production**
     (*Automatic branching* nech vypnuté, to je jen v placeném tarifu) a dej **Enable integration**;
   - od té chvíle Supabase po každé změně v `main` sám spustí nové migrace ze `supabase/migrations/`.
     **Integraci zapni před sloučením PR #1**, aby se databáze založila hned po něm;
   - **když integrace nejde:** databázi nasadí workflow **Actions → Databáze – nasadit do Supabase**.
     Potřebuje v GitHubu Secrets `SUPABASE_ACCESS_TOKEN` (supabase.com → Account → Access Tokens)
     a `SUPABASE_DB_PASSWORD` (heslo databáze zadané při zakládání projektu). ID projektu si vezme z `EXPO_PUBLIC_SUPABASE_URL`;
   - **Authentication → Sign In / Providers → Email**: pro začátek vypni **Confirm email** (nastavení přihlášení se z repa nepřenáší);
   - **Project Settings → API Keys**: zkopíruj **Project URL** a **Publishable key**.
2. **Expo token:** na expo.dev v nastavení účtu (nebo týmu `protokolaks-team`) otevři **Access tokens** a vytvoř nový token.
   Token z Protokoláku na GitHubu znovu přečíst nejde, takže je potřeba nový.
3. **GitHub** (prohlížeč, ne aplikace GitHub): repo → **Settings → Secrets and variables → Actions**
   - záložka **Secrets**: `EXPO_TOKEN` = token z expo.dev
   - záložka **Variables**: `EXPO_PUBLIC_SUPABASE_URL` = Project URL, `EXPO_PUBLIC_SUPABASE_PUBLISHABLE_KEY` = Publishable key
4. **APK:** **Actions → Aplikace – sestavit APK → Run workflow.**
   Při prvním spuštění se na expo.dev sám založí projekt `posilka` (tým `protokolaks-team`) a jeho ID se uloží do `app.json`.
   Sestavení pak běží v EAS (cca 10–20 min). APK stáhneš na **expo.dev → posilka → Builds** a nainstaluješ.

**Nové APK je potřeba po změně nativní části** – naposledy **0.6.1** (zvuky a prohlížeč v aplikaci). Starší APK aktualizace pro novou verzi nedostane.

### 🔔 Upozornění (push) – jednou nastavit Firebase

Upozornění posílá databáze přes Expo Push Service; Android je doručuje přes Firebase (FCM). V prohlížeči v telefonu:

1. [console.firebase.google.com](https://console.firebase.google.com) → **Vytvořit projekt** (např. `posilka`, Google Analytics není potřeba).
2. V projektu **Přidat aplikaci → Android**, název balíčku přesně `cz.posilka.app` → **Zaregistrovat** → stáhni **google-services.json**.
3. Soubor dej do kořene tohoto repozitáře (GitHub v prohlížeči → **Add file → Upload files**, nebo ho pošli Claudovi do chatu).
   `google-services.json` obsahuje jen veřejné identifikátory, do repozitáře smí.
4. Firebase → ⚙ **Nastavení projektu → Účty služeb → Vygenerovat nový soukromý klíč** → stáhne se JSON.
   **Ten do repozitáře nedávej** (je tajný).
5. [expo.dev](https://expo.dev) → projekt **posilka → Credentials → Android → cz.posilka.app → FCM V1 service account key → Add**
   a nahraj JSON z kroku 4.
6. Teprve potom sestav APK (**Actions → Aplikace – sestavit APK**). Bez kroků 1–5 se APK sestaví také, jen push nepřijdou
   (místní připomínka série funguje). Když `google-services.json` přidáš později, je potřeba sestavit APK znovu.

### ⌚ Hodinky (Health Connect)

Nic se nenastavuje. V telefonu: aplikace hodinek (Garmin Connect, Samsung Health, Fitbit, Mi Fitness, Zepp…) → zapnout sdílení do
**Health Connect**; v Posilce Profil → **Hodinky → Propojit hodinky**. Na Androidu 13 a starším je potřeba aplikace Health Connect
z Google Play (Posilka ji nabídne). Pro vydání v Google Play bude potřeba žádost o přístup ke zdravotním datům v Play Console.

**Pak už normálně:** každá změna v `main` se pošle jako **EAS Update** (workflow *Aplikace – nová verze do telefonu*).
V telefonu stačí aplikaci zavřít a znovu otevřít, nová verze se stáhne sama. Nové APK je potřeba jen při změně
nativní části (nová knihovna s nativním kódem, ikona, oprávnění). Běžící verzi ukazuje Nastavení dole.

---

### ✉️ E-maily s kódem (obnova hesla, potvrzení e-mailu) – jednou nastavit v Supabase
Aplikace místo odkazů v e-mailu používá **6místný kód** – e-mail jde otevřít kdekoli a nic se nemusí vracet do aplikace.
Výchozí šablony Supabase ale kód neobsahují, takže je potřeba je jednou upravit:

1. Supabase → **Authentication → Emails → Templates**.
2. **Reset password** – předmět `Kód pro nové heslo do Posilky`, text:
   ```html
   <h2>Nové heslo do Posilky</h2>
   <p>Tvůj kód: <strong style="font-size:24px;letter-spacing:4px">{{ .Token }}</strong></p>
   <p>Opiš ho v aplikaci na obrazovce Nové heslo. Kód platí hodinu. Když jsi o nové heslo nežádal/a, e-mail ignoruj.</p>
   ```
3. **Confirm signup** – předmět `Potvrď e-mail do Posilky`, text:
   ```html
   <h2>Vítej v Posilce</h2>
   <p>Tvůj kód: <strong style="font-size:24px;letter-spacing:4px">{{ .Token }}</strong></p>
   <p>Opiš ho v aplikaci na obrazovce Potvrď e-mail.</p>
   ```
4. **Vlastní odesílání e-mailů (SMTP)** – vestavěný odesílač Supabase pošle jen pár e-mailů za hodinu.
   Před spuštěním: Authentication → Emails → **SMTP Settings** (např. Brevo, Resend nebo Seznam Email Profi) a odesílatel `Posilka <noreply@…>`.
5. Až bude SMTP: Authentication → Sign In / Providers → Email → zapnout **Confirm email**. Aplikace pak po registraci sama ukáže obrazovku s kódem.

### ⚖️ Provozovatel a zásady
Údaje provozovatele (jméno, IČO, místo podnikání, kontaktní e-mail) jsou na jednom místě v `src/lib/operator.ts`.
Dokud jsou v hranatých závorkách, zásady (Nastavení → Účet → Ochrana osobních údajů) ukazují upozornění.

## Rozjetí na počítači (vývoj)

### 1. Supabase projekt

1. Na [database.new](https://database.new) založ nový projekt (stačí free tarif, region např. Frankfurt).
2. Databázi založí **GitHub integrace** (viz postup z telefonu výše): migrace v [`supabase/migrations/`](supabase/migrations/)
   se nasadí po každé změně v `main`. Bez integrace: **SQL Editor → New query**, vlož obsah migrace a dej **Run**
   (jde spustit opakovaně).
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

1. Zaregistruj se e-mailem a projdi krátké založení profilu.
2. Zapiš první trénink nebo jídlo. Postava, odznaky a úkoly naskočí samy.
3. Komunita (přátelé, zprávy, skupiny) se zapne až po založení veřejného profilu s přezdívkou.

---

## Struktura

```
src/
  app/                    obrazovky (Expo Router – každý soubor = obrazovka)
    _layout.tsx           přihlášení → onboarding → aplikace
    (auth)/index.tsx      přihlášení a registrace
    onboarding.tsx        založení profilu
    (app)/(tabs)/         záložky (Přehled, Tréninky, Jídlo, Pokrok, Komunita, Nastavení, Admin; trenérské jsou vypnuté)
    (app)/*.tsx           další obrazovky (zápis tréninku, sport, jídelníček, postava, zprávy…)
  components/             části obrazovek a UI prvky (ui.tsx)
  lib/                    Supabase klient, data, moduly, překlady (i18n), čistá logika s testy
supabase/migrations/      databáze + pravidla přístupu (nasazuje integrace Supabase ↔ GitHub)
supabase/config.jsonc     konfigurace Supabase CLI / integrace
prototype/                webový prototyp v0.1
```

## Kontroly

```bash
npx tsc --noEmit               # typy
npx expo lint                  # lint
npm test                       # testy čisté logiky (jídlo, jídelníček, časovač, opakování požadavků)
node scripts/i18n-check.cjs    # překlady
PGHOST=localhost PGUSER=postgres PGPASSWORD=… bash scripts/sql-tests.sh   # všechny migrace + SQL testy (Postgres 16+)
```

Všechno tohle spouští u každého PR workflow **Kontrola – PR** (`.github/workflows/check.yml`) – výsledek je vidět přímo v PR.
SQL testy jsou v `supabase/tests/` (napodobené auth / storage / pg_net ze Supabase v `setup/`, testy v `sql/`).

## Sestavení do obchodů (později)

Profil `production` v `eas.json` je připravený (`autoIncrement`, kanál `production`). Pro Google Play se přidá
workflow s `eas build --profile production` a `eas submit`. Viz [docs.expo.dev/eas](https://docs.expo.dev/eas/).
