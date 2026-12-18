# Posilka – účty posiloven a trenérů (plán)

Stav: plán z 15. 12. 2026. Hotové funkce: `FEATURES.md` / `claude/posilka-features.md`.

## Rozhodnutí (Nezma, 15. 12. 2026)
- **Jeden účet, víc rolí.** Každý začíná jako sportovec. V Nastavení si může zařídit roli **Trenér** a, když je majitel nebo provozovatel, roli **Posilovna / dojo**. Role se sčítají a mezi nimi se přepíná **Režim** (jako dnes Admin).
- **Posilovna se ověřuje:** IČO se dohledá v ARES (veřejný rejstřík) a žádost schválí admin.
- **Trenér může začít hned bez ověření.** Štítek **Ověřený trenér** dostane až po schválení adminem.
- **V první verzi všechno:** profil, novinky a trenéři; rozvrh lekcí s přihlašováním; členové a permanentky; výzvy a žebříček posilovny.
- **Teď zdarma, placené funkce později** (tarif Pro: rozvrh, permanentky, statistiky). Sloupec `plan` je připravený, platby zatím ne.

## Modul
Nový modul **`clubs`** („Účty posiloven“). Pro celou aplikaci ho zapíná vlastník v Admin → Moduly a na začátku je **vypnutý**. Sportovec si ho nevypíná: rozvrh, novinky a permanentky jsou věc posilovny, ve které cvičí. Když je modul vypnutý, posilovny zůstanou jen jako dnešní seznam z OSM.

## Datový model
- `gym_claims`: žádost o převzetí posilovny.
  - Obsah: kdo, která posilovna, IČO, snímek z ARES (název, sídlo, jestli subjekt existuje), vztah k posilovně (majitel / provozovatel), poznámka, stav (čeká / schváleno / zamítnuto), kdo rozhodl.
  - Jeden člověk smí mít nejvýš 3 čekající žádosti a k jedné posilovně jen jednu.
- `gym_staff`: lidé, kteří posilovnu spravují.
  - Role `owner`, `manager` a `trainer`.
  - Owner vzniká schválením žádosti. Managera a trenéra přidá owner nebo manager, ten člověk to musí potvrdit.
- `gym_profiles`: oficiální údaje posilovny.
  - Údaje: popis, otevírací doba, ceník, telefon, e-mail, web, sociální sítě, fotky, IČO, `verified_at`, `plan`.
  - Leží zvlášť od `gyms`, protože import z OSM by je jinak přepsal. `gym_detail` ukáže nejdřív oficiální údaje, chybějící doplní z OSM.
- **Novinky:** `posts.gym_id` + viditelnost `gym`, stejně jako příspěvky skupin.
  - Vidí je lidé s posilovnou jako „moje“ a její členové.
  - Push „Novinka z {posilovna}“ jde vypnout v Upozornění.
  - Nejvýš 3 novinky za den.
- **Rozvrh:** `gym_classes` (opakovaná lekce: název, trenér, den, čas, délka, kapacita, sál, jen pro členy ano/ne) → `class_sessions` (konkrétní termíny na 4 týdny dopředu, jdou zrušit) → `class_bookings` (přihlášen / náhradník / odhlášen / přišel).
  - Přihlášení se uzavírá podle nastavení lekce, odhlásit se jde do N hodin předem.
  - Náhradník se posune sám, když se někdo odhlásí.
  - Push připomínka 2 h předem.
- **Členové:** `gym_members`.
  - Člověk se přidá kódem nebo QR z posilovny nebo požádá a posilovna potvrdí.
  - Při tom výslovně souhlasí, co posilovna uvidí: jméno, přezdívku, návštěvy, permanentky a přihlášky na lekce. Tréninky, váhu ani jídlo nikdy.
  - Členství jde kdykoli ukončit.
- **Permanentky:** `gym_passes` (vstupová N vstupů / časová do data, zapisuje personál; zaplacení na recepci, v aplikaci se neplatí) a `gym_checkins`.
  - Člen ukáže QR v aplikaci, personál ho naskenuje v režimu Posilovna, zapíše se vstup a ubyde jeden vstup z permanentky.
- **Výzvy a žebříček posilovny:** použije se `_metric_value` a `_rank_value` (jako u skupin), okruh tvoří členové a lidé s posilovnou jako „moje“, kteří se přidají. XP podle stejných pravidel jako týmové výzvy.

## ARES
Edge Function `ares` (jen pro přihlášené) volá `GET https://ares.gov.cz/ekonomicke-subjekty-v-be/rest/ekonomicke-subjekty/{ico}` a vrací název, sídlo a příznak, jestli subjekt zanikl. Aplikace před odesláním žádosti ukáže „Našli jsme: …“. Admin pak vidí snímek z ARES vedle údajů posilovny. Kontrolní číslice IČO se ověří ještě před dotazem.

## Fáze (každá samostatný PR)
1. **Převzetí posilovny** ✅ (v0.51): modul `clubs`, `gym_claims` + ARES, Admin → Posilovny → Žádosti o převzetí, oficiální profil (`gym_profiles`), štítek Ověřeno. Na správu je zatím obrazovka „Moje posilovna“ (rozcestník, Nastavení → Profil). Samostatný **Režim Posilovna** se svým Přehledem přijde s rozvrhem a členy, kdy bude co spravovat denně.
2. **Tým a novinky** ✅ (v0.52): správci a trenéři posilovny (pozvánka s přijetím), trenéři v detailu, novinky s pushem lidem z posilovny, nahlášení a skrytí.
3. **Rozvrh lekcí** ✅ (v0.53): týdenní lekce, termíny na 4 týdny, přihlašování s náhradníky, připomínka 2 h předem, zrušení termínu, trenér spravuje své lekce, Moje lekce.
4. **Členové a permanentky** ✅ (v0.54): členství se souhlasem (žádost nebo kód/QR z recepce), členská karta s QR, permanentky vstupové a časové (zapisuje posilovna, bez plateb), vstup přes QR nebo ručně, historie návštěv, úklid po roce od ukončení.
5. **Výzvy a žebříček posilovny** ✅ (v0.55): výzvy „každý sám“ a „společný cíl“ od týmu posilovny, push lidem z posilovny, +50 XP za splnění (≥ 7 dní, ≥ 2 lidé), dobrovolný žebříček posilovny pro členy a lidi s posilovnou jako „moje“.
6. **Trenér jako role** ✅ (v0.56): „Stát se trenérem“ v Nastavení, Režim Sportovec / Trenér místo samostatného trenérského účtu, Admin → Trenéři (štítek Ověřený trenér), přestat být trenérem. Modul Trenéři zapíná vlastník, až bude chtít.
7. **Režim Posilovna** ✅ (v0.57): vlastní lišta (Přehled posilovny, Členové, Rozvrh) a Přehled pro recepci – dnešní vstupy, žádosti o členství, končící permanentky, dnešní lekce, běžící výzvy a rozcestník správy.
8. **Statistiky posilovny** ✅ (v0.60): `gym_stats(gym, days)` – návštěvnost (po dnech, kdy je plno: den × hodina), členové (noví, odešlí, jak často chodí), permanentky (jen majitel a správce), obsazenost lekcí (trenér jen svoje), výzvy. Jen souhrnná čísla, bez jmen. Zatím zdarma; až přijde tarif Pro, rozhodne `gym_profiles.plan`.
9. **Připomínky a cílené novinky** ✅ (v0.61): automatické připomínky členům (konec permanentky 3 dny předem, „chybíš nám“ po 3 týdnech s volnou lekcí; `gym_reminders_run` v 10:00, každá jednou) a novinky jen pro část lidí (členové, bez permanentky, nechodí 30 dní; cílené vidí jen příjemci a tým).
10. **Živá obsazenost** ✅ (v0.62): `gym_live(gym)` – lidé za 90 minut (zaokrouhleně na 5, pod 3 „skoro prázdno“), obvyklý stav po hodinách z 8 stejných dní v týdnu, „klidněji od“; jen při ≥ 20 vstupech za 4 týdny, majitel ji může skrýt (`show_live`).
11. **Docházka a absence** ✅ (v0.63): `class_bookings.attended` (sama ze vstupu v čase lekce, jinak ✓ / ✕ od trenéra, „Ostatní nepřišli“), upozornění členovi u každé absence, pravidlo posilovny (`noshow_limit` za 30 dní → `noshow_days` bez přihlašování, výchozí vypnuto).
12. **Docházka ve statistikách** ✅ (v0.64): `gym_attendance_stats` – přišli / absence / nezapsáno za 7 / 30 / 90 dní, po lekcích, trenér jen svoje; rada zapnout pravidlo.
13. **Osobní tréninky s trenéry** ✅ (v0.65): `gym_pt_offers` (délky, cena, týdenní volná okna, limity žádosti a zrušení) a `gym_pt_bookings` (čeká / potvrzeno / odmítnuto / zrušeno / vypršelo). Volné začátky po 30 min na 14 dní (`_pt_slots`) bez jiných tréninků a lekcí trenéra, žádost drží termín, trenér (nebo majitel/správce) potvrdí, připomínka 2 h předem, docházka. Platí se na místě.
14. **Jednorázové akce** ✅ (v0.66): `gym_classes.once_at` (+ `price`) – akce je lekce s jedním termínem, takže přihlašování, náhradníci, připomínky a docházka zůstávají. `gym_event_save` (do 90 dní, ≤ 10 naplánovaných, ≤ 3 za den, upozornění lidem z posilovny), přesun času přenese přihlášky a upozorní je, `gym_events`, `my_gym_events` (Přehled).
15. **Nahlášení závady** ✅ (v0.67): `gym_issues` + `gym_issue_followers` („taky mi to vadí“); hlásí okruh posilovny a tým, tým vidí jména a mění stav (řešíme / opraveno / zamítnuto) s poznámkou, nahlašovatel a přidaní dostanou upozornění `gym_issues`.
16. **Věrnostní odměny** ✅ (v0.68): `gym_rewards` („každých N návštěv“, ≤ 5, vyhlašuje majitel/správce) a `gym_reward_vouchers` (trigger po vstupu, návštěva = den se vstupem od vyhlášení); poukaz s upozorněním `gym_rewards`, ukáže se na členské kartě a na recepci (Uplatnit).
17. **Tréninkové plány od posilovny** ✅ (v0.69): `gym_plans` (1–7 dnů s cviky, úroveň, kolikrát týdně; tým, trenér svoje), veřejně v detailu posilovny, `gym_plan_copy` uloží dny jako šablony tréninků (kopie).
18. **Samoobslužný vstup** ✅ (v0.70): kiosk (`gym_kiosk_checkin`, zařízení týmu čte karty) a kód u dveří (`gym_door_code` / `gym_self_checkin`, kód z `door_secret` po 30 s); samoobsluha zapíše vstup jen s platnou permanentkou; společné jádro `_checkin_do`.

19. **Měsíční souhrn a export** ✅ (v0.71): `_gym_month_data` (kalendářní měsíc, bez jmen), snímek `gym_monthly_reports` 1. den v 9:00 s upozorněním majiteli a správci, `gym_month_summary` (měsíc + předchozí). Export členů, vstupů a permanentek do CSV přes jednorázový odkaz (`gym_export_link` → Edge Function `gym-export` → `gym_export_take`, 10 minut, jen majitel a správce, bez ukončených členství).
20. **Víc poboček** ✅ (v0.72): `gym_networks` + `gym_profiles.network_id` – propojí majitel obou ověřených posiloven (`gym_network_link`, ≤ 20, testovací zvlášť). `gym_passes.network` = permanentka do všech poboček: `_checkin_do` ji vezme v kterékoli pobočce, první vstup jinde udělá člověka členem té pobočky (`_network_member`, upozornění). Statistiky, docházka, měsíční souhrn a export s `p_network` jen pro toho, kdo spravuje všechny pobočky (`_stats_gyms`); lidé se v síti počítají jednou. Tým, rozvrh a novinky zůstávají po pobočkách.
21. **Rozvrh na webu** ✅ (v0.73): `gym_profiles.web_schedule` + `web_key`, `gym_web_set` (majitel/správce, nový klíč zneplatní starý kód). Web vloží `<script src=…/functions/v1/gym-widget?k=…>`; Edge Function přes `gym_web_schedule` (service_role) vrátí JavaScript, který rozvrh vykreslí v Shadow DOM (Supabase na svých doménách HTML nepovoluje). Veřejně jen lekce a akce s volnými místy, nikdy jména přihlášených.
22. **Zkušební vstup a členové, kteří přestávají chodit** ✅ (v0.77): `gym_profiles.trial` {entries 1–3, days 7/14/30, note} (`gym_trial_set`, majitel/správce); nováček v detailu posilovny `gym_trial_claim` = souhlas jako u členství → aktivní člen + permanentka „Zkušební vstup“, záznam `gym_trials` (jednou za rok, jen kdo tu neměl permanentku, ≤ 30 za den na posilovnu, upozornění vedení). `gym_trials_list` pro tým: čeká / přišel / koupil / vypršelo. `gym_members_at_risk` = pravidelní (≥ 4 dny za 8 týdnů před poslední návštěvou), kteří nepřišli 3× déle než obvykle (14–120 dní); `gym_member_nudge` pošle „Chybíš nám“ (majitel/správce, jednou za 14 dní na člena, `gym_reminder_log` druh `nudge`).

## Další nápady pro posilovny (16. 12. 2026)
- Velké (tarif Pro): online platby (Comgate / GoPay / Stripe, až budou podmínky a DPA).
- K rozvrhu na webu později: přihlášení z webu, rozvrh všech poboček v jednom.
- K pobočkám později: společný tým sítě, novinka a výzva do všech poboček.

## Než se modul zapne pro všechny
- **Obchodní podmínky pro posilovny** a **zpracovatelská smlouva (DPA)**: u členů a permanentek je posilovna správce a Posilka zpracovatel.
- Doplnit zásady ochrany údajů: IČO a ARES, údaje o členství, návštěvy, komu co posilovna vidí.
- Údaje provozovatele (`src/lib/operator.ts`) – pořád chybí.
- DSA: posilovna je obchodník. Když bude v aplikaci něco prodávat, je potřeba sledovatelnost obchodníka (ověřený název a IČO).

## Testovací režim (v0.58)
Hlavní admin si může vzít libovolnou neověřenou posilovnu do správy bez IČO a bez schvalování (`admin_gym_test`). Posilovna má štítek **TEST** místo Ověřeno. Ukončení testu (`admin_gym_test_end`, Moje posilovna → Profil) smaže všechna data účtu posilovny. Posilovnu ověřeného provozovatele do testu vzít nejde.
