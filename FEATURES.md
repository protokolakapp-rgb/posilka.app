# Posilka – přehled funkcí

Aplikace pro osobní trenéry a jejich klienty: sledování pokroku v tréninku a domlouvání termínů.

Aktuální verze: **v0.2 – Expo aplikace + Supabase** (skutečné účty, sdílená data)
Předchozí: v0.1 – webový prototyp s daty v prohlížeči (složka `prototype/`)

---

## ✅ Hotovo

### Účty a propojení (v0.2)
- [x] Registrace a přihlášení e-mailem a heslem (Supabase Auth)
- [x] Přihlášení vydrží i po zavření aplikace
- [x] Onboarding: volba role trenér / klient, jméno, kontakt, cíl
- [x] Trenér dostane automaticky **6místný kód** (bez záměnných znaků 0/O, 1/I)
- [x] Klient se připojí k trenérovi kódem při registraci nebo později v Nastavení, může i změnit trenéra
- [x] Úprava vlastního profilu (jméno, kontakt), odhlášení
- [x] Srozumitelné české chybové hlášky (špatné heslo, nepotvrzený e-mail, výpadek sítě…)

### Bezpečnost dat (v0.2)
- [x] Databáze se nasazuje sama: integrace Supabase ↔ GitHub nebo workflow *Databáze – nasadit do Supabase* (`supabase db push`) po každé změně migrací v `main`
- [x] Pravidla přístupu v databázi (RLS): trenér vidí jen své klienty, klient jen sebe a svého trenéra
- [x] Klient nemůže sám změnit trenéra bez kódu ani si přepsat plán
- [x] Změny stavu termínu jen přes kontrolovanou funkci: vlastní návrh nejde potvrdit, potvrzený termín nejde odmítnout
- [x] Schéma otestované automatickými testy pravidel přístupu (cizí trenér, cizí klient, anonym)
- [x] Výslovná oprávnění (GRANT) pro tabulky – nové projekty Supabase je už nedávají automaticky

### Aplikace (Expo, v0.2)
- [x] iOS, Android i web z jednoho kódu (Expo SDK 58, Expo Router)
- [x] Tmavý motiv, spodní záložky podle role, stažením dolů se obsah obnoví
- [x] Data se načtou znovu při každém návratu na obrazovku
- [x] **APK přes EAS Build** spouštěné z GitHub Actions (ručně, jen při změně nativní části) – stejně jako Protokolák
- [x] **EAS Update**: každá změna v `main` dorazí do nainstalované aplikace (kanál preview), stačí ji zavřít a otevřít
- [x] Při spuštění se nová verze stáhne a načte („Stahuji novou verzi…“), verze je vidět v Nastavení
- [x] První sestavení samo založí projekt na expo.dev (tým protokolaks-team)

### Trenér
- [x] Přehled: počet klientů, potvrzené termíny, návrhy čekající na reakci, tréninky klientů za 7 dní
- [x] Seznam klientů (cíl, poslední trénink, další termín) + vlastní kód trenéra
- [x] Detail klienta se záložkami: Přehled / Tréninky / Pokrok / Termíny / Plán
- [x] Psaní tréninkového plánu a cíle klienta (klient ho vidí na svém přehledu)
- [x] Zápis tréninku za klienta

### Klient
- [x] Přehled: cíl, příští trénink, návrhy termínů, plán od trenéra, poslední trénink
- [x] Vlastní zápis tréninků, stránka „Můj pokrok“
- [x] Výzva k připojení k trenérovi, dokud žádného nemá

### Tréninky
- [x] Zápis: datum (rychlá volba Dnes / Včera… nebo vlastní), název, cviky (série × opakování × kg), poznámka
- [x] Rychlé přidání cviků z nabídky (výchozí cviky + všechny dříve použité)
- [x] Přidávání a odebírání řádků cviků, desetinná čárka ve vahách
- [x] Upozornění na **nový osobní rekord** po uložení
- [x] Mazání tréninku (potvrzení druhým klepnutím), u tréninku je vidět, kdo ho zapsal

### Pokrok
- [x] Graf vývoje maximální váhy ve zvoleném cviku (přizpůsobí se šířce displeje)
- [x] Osobní rekordy po cvicích
- [x] Měření tělesné váhy + graf

### Termíny
- [x] Trenér navrhuje termín klientovi, klient žádá o termín trenéra
- [x] Rychlý výběr dne (3 týdny dopředu), času a délky, vlastní čas, místo, zpráva
- [x] Druhá strana termín potvrdí / odmítne; stažení vlastního návrhu; zrušení potvrzeného termínu
- [x] Stavy: čeká na potvrzení / potvrzeno / odmítnuto / zrušeno / proběhlo
- [x] Upozornění trenéra na **kolizi** s jiným potvrzeným tréninkem
- [x] Kalendář po dnech (Dnes, Zítra, …) + historie
- [x] Časy se ukládají s časovou zónou

### Webový prototyp (v0.1, složka `prototype/`)
- [x] Celá původní funkčnost s ukázkovými daty v prohlížeči, export/import zálohy

---

## 🗓 Plánováno

### Další na řadě (v0.3)
- [ ] Odznak s počtem čekajících návrhů na záložce Termíny
- [ ] Úprava existujícího tréninku (zatím jen smazat a zapsat znovu)
- [ ] Nativní výběr data a času (kalendářový picker)
- [ ] Push notifikace: nový návrh termínu, potvrzení, připomínka den předem
- [ ] Obnova zapomenutého hesla
- [ ] Ikona a úvodní obrazovka (splash) Posilky
- [ ] Odebrání klienta trenérem

### Tréninky a plány
- [ ] Šablony tréninků a opakované tréninkové plány (týdenní rozpis)
- [ ] Různé váhy v jednotlivých sériích
- [ ] Knihovna cviků s popisem a videem
- [ ] Odhad 1RM a objem tréninku
- [ ] Komentáře trenéra k tréninku klienta

### Pokrok
- [ ] Další měření: obvody, % tuku, fotky pokroku (Supabase Storage)
- [ ] Porovnání období, cíle s termínem a ukazatel splnění

### Termíny
- [ ] Dostupnost trenéra (volné sloty) a rezervace klientem jedním klepnutím
- [ ] Opakované termíny (každé úterý 17:00)
- [ ] Týdenní kalendářní pohled
- [ ] Export do Google / Apple kalendáře
- [ ] Živé aktualizace přes Supabase Realtime

### Ostatní
- [ ] Přihlášení přes Google / Apple
- [ ] Chat trenér ↔ klient
- [ ] Permanentky a evidence zaplacených tréninků
- [ ] Více trenérů v jednom studiu
- [ ] Vydání do App Store a Google Play přes EAS (vlastní podpisový klíč, AAB)
