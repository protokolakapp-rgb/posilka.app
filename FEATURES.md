# Posilka – přehled funkcí

Fitness deník s prvky hry a komunitou (trénink, sporty, jídlo, pokrok, postava, přátelé). Trenérská část je zatím vypnutá.

Aktuální verze: **v0.79 – graf pokroku programu a objem po týdnech** (**APK 0.6.1**) (APK 0.4.2; hodinky dočasně vypnuté) (Expo + Supabase, skutečné účty, sdílená data)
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

### Vzhled – Sportovní deník Pro (v0.34, bez nového APK)
Jádro návrhu C zůstává (černá + signální oranžová `#FF5A1F`, Barlow Condensed na velké nadpisy a čísla, černá spodní lišta s ikonami), celé UI je ale klidnější a profesionálnější. Všechno je v `src/theme.ts` (barvy, `radius`, `shadow`, `box`/`card`, `panelBox`, `iconCircle`) a `src/components/ui.tsx`.
- [x] Teplé světlé pozadí `#F4F4F1`, bílé **karty se zaoblením** (14–18 px), jemná linka `#E4E4DF` a měkký stín místo tlustých černých rámů a ostrých hran
- [x] Položky seznamů jako samostatné karty; souvislé seznamy (rekordy, makra, přepínače upozornění, přátelé) v jedné kartě `ListCard`
- [x] Typografie: verzálky jen u velkých nadpisů obrazovek a malých popisků; nadpisy sekcí a karet v normálním písmu (Barlow Condensed Bold), tlačítka, čipy a záložky v Barlow SemiBold
- [x] Tlačítka 48 px se zaoblením: hlavní černé, vedlejší bílé s jemným obrysem, mazání s červeným textem; čipy jako „pilulky“ (vybraný černý)
- [x] Pole formuláře se zaoblením a zvýrazněním při psaní (černý obrys + oranžová záře)
- [x] **Skutečné vypínače** (oranžová dráha s kolečkem) místo čtverečků se ✓
- [x] Oranžové bloky („Čeká na tebe“, denní potřeba, sezóna, strom s volnými body) jako jemně oranžové karty; plná oranžová zůstává pro aktivní záložku, pruhy postupu a štítky NOVÝ
- [x] Spodní lišta: neaktivní ikony jako bílý obrys, aktivní plná ikona v oranžové pilulce; výška podle bezpečné zóny telefonu
- [x] Kulaté ikony úkolů, aktivity přátel a avatary s iniciálami; zaoblené pruhy postupu a dílky ukazatele kalorií; bubliny zpráv se zaoblením
- [x] Přihlášení: znak aplikace nad logem, nové čipy a pole
- [x] Tmavý režim (v0.38)
- [ ] Ikona aplikace a splash ve stejném stylu

### Vzhled – návrh C „Sportovní deník“ (v0.3)
- [x] Světle šedé pozadí, černá + signální oranžová `#FF5A1F`, ostré hrany
- [x] Písma Barlow Condensed (nadpisy, čísla, verzálky) a Barlow (text), načítaná přes EAS Update bez nového APK
- [x] Černá spodní lišta jen s bílými ikonami (název čte čtečka obrazovky), aktivní záložka oranžová; seznamy oddělené linkami místo karet
- [x] Přehled: datum + pozdrav, řada velkých čísel, oranžový blok „Čeká na tebe“, program po dnech, aktivita klientů s novými rekordy
- [x] Pokrok: záložky cviků + Váha, obří číslo maxima s oranžovým rozdílem, graf s oranžovým posledním bodem, rekordy se štítkem NOVÝ

### Hledání trenéra a připojení (v0.3)
- [x] **Seznam trenérů** (záložka Trenéři u klienta) s hledáním jména / posilovny
- [x] Filtry: město, zaměření, cena za trénink, osobně / online, přijímá nové klienty, zkušební trénink zdarma
- [x] **Stránka trenéra**: město, posilovna, cena, forma, praxe, zaměření, „O mně“
- [x] **Zažádat o trénink** se zprávou → trenér žádost **přijme / odmítne**; po přijetí se klient připojí
- [x] Po přijetí se ostatní čekající žádosti klienta zruší; klient může žádost stáhnout; stav žádosti vidí na přehledu
- [x] **Veřejný profil trenéra**: zobrazit v seznamu, přijímám klienty, město, posilovna, osobně/online, cena, praxe, zkušební zdarma, zaměření, o mně; náhled
- [x] Výzva „Ať tě klienti najdou“ na přehledu trenéra, dokud není v seznamu
- [x] **QR kód trenéra** (Profil a Klienti) + **čtečka QR v aplikaci** (fotoaparát) → klient se připojí hned
- [x] Ruční zadání kódu na obrazovce čtečky jako záloha
- [x] Kontakt a kód trenéra se v seznamu nikomu cizímu neukazují (jen přes bezpečné funkce v databázi)

### Jídlo – kalorické tabulky (v0.4)
- [x] Záložka **Jídlo** u klienta: den s přepínáním ‹ Dnes ›, do budoucnosti nejde
- [x] Velké číslo kalorií „1 450 / 2 200 KCAL“, „Zbývá …“ / „Přes cíl o …“ a dílkový ukazatel (návrh C)
- [x] **Makra**: bílkoviny, sacharidy, z toho cukry (jako maximum), tuky, vláknina – hodnota / cíl + lišta
- [x] **Voda**: + 250 ml, + 500 ml, Zpět; litry / cíl a dílkový ukazatel
- [x] Jídla po chodech: snídaně, oběd, večeře, svačiny; součet kcal u každého; mazání dvěma klepnutími
- [x] **Přidání jídla**: hledání v **Open Food Facts** (české názvy, od 3 znaků, s prodlevou kvůli limitům) + vlastní potraviny + naposledy snězené
- [x] **Skenování čárového kódu** na obalu (fotoaparát z APK v0.3) → výrobek z Open Food Facts nebo vlastní potravina se stejným kódem
- [x] Výrobek, který v databázi není → opsat hodnoty z obalu, uloží se jako **vlastní potravina** i s kódem na příště
- [x] Ve výsledcích hledání jsou u každé potraviny makra na 100 g (B / S / T) vedle kalorií
- [x] Formulář vlastní potraviny má nahoře tlačítko **Hledat v databázi** (zpět na hledání)
- [x] **Porce**: gramy, rychlá volba (obvyklá porce, 50–250 g), živý přepočet kcal a maker
- [x] Kalorie dopočítané z kJ, když v databázi chybí; opravené názvy značek
- [x] **Denní cíle** (kcal, B/S/T, vláknina, cukry max, voda): nastavuje **trenér** v detailu klienta; klient bez trenéra sám
- [x] Kontrola „Z maker vychází X kcal“ při zadávání cílů
- [x] Trenér vidí jídelníček klienta v detailu klienta → záložka Jídlo (jen čtení)
- [x] Pravidla v databázi: jídelníček vidí jen klient a jeho trenér, vlastní potraviny jen autor, cíle mění jen trenér (nebo klient bez trenéra)

### Odznaky – gamifikace, fáze 1 (v0.5)
Návrh celého systému je v `claude/posilka-achievementy.md` (projekt Posilka).
- [x] **14 odznaků** s úrovněmi bronz (obrys) / stříbro (černá) / zlato (oranžová):
  - Trénink: První krok, Série (týdny po sobě s ≥ 2 tréninky), Tunový klub, Rekordman, Všestranný, Vlastní váha
  - Termíny: Spolehlivý (absolvované termíny), Bez výmluv (v řadě bez zrušení klientem)
  - Jídlo a voda: Zapisovatel, Proteinová mašina, Pitný režim, V cíli (kalorie ±10 % cíle), Skener
  - Tělo: Měřím se (týdny po sobě s měřením váhy)
- [x] Odměňuje se pravidelnost, ne extrémy: série po týdnech, u jídla a vody 1 odpuštěný den za týden, kalorie jen v pásmu cíle
- [x] **Počítá databáze**, ne aplikace: po uložení tréninku, jídla, vody, měření a po změně termínu (trigger) a při otevření přehledu; klient si odznak zapsat nemůže
- [x] **Oslava** přes celou obrazovku hned po získání (oranžové pozadí, velký odznak, Další / Zobrazit všechny); ukáže se jen jednou
- [x] Karta **Další odznak** na přehledu klienta s postupem („9,3 / 10 t · zbývá 700 kg“)
- [x] Obrazovka **Odznaky** (z přehledu a Nastavení): mřížka po oblastech, postup „7 / 10“, klepnutím pravidlo a všechny úrovně; když chybí cíl od trenéra, řekne to
- [x] Trenér vidí odznaky klienta v detailu klienta (Přehled) a celou mřížku přes „Všechny odznaky“
- [x] U termínu se ukládá, kdo ho zrušil; u jídla, jestli bylo naskenované
- [x] SQL testy: série na hraně týdnů, žolíky, rekordy, vlastní váha, zrušení klientem vs. trenérem, klient nemůže zapsat odznak ani volat výpočet, cizí trenér a anonym nic nevidí
- [x] Bez nového APK (jen EAS Update)

### Gamifikace, fáze 2 – výzvy, XP, žebříček (v0.6)
- [x] **XP a úrovně** Nováček → Pravidelný → Bojovník → Železo → Ocel → Titan → Legenda; trénink +20, rekord +15, absolvovaný termín +25, den s jídlem +5, splněná voda +3, splněné bílkoviny +5, měření +5, odznak +50 (nejvyšší úroveň +100), výzva a cíl splněn +100
- [x] Úroveň s pruhem k další úrovni a XP za měsíc na přehledu klienta, na obrazovce Odznaky a u trenéra v detailu klienta; „+50 XP“ v oslavě
- [x] **Výzvy od trenéra** (nová záložka Výzvy u trenéra): šablony (12 tréninků, jídlo 14 dní, voda týden, 10 tun), co se počítá (tréninky, termíny, dny s jídlem, dny se splněnou vodou / bílkovinami, tuny), cíl, začátek a délka, pro všechny nebo vybrané klienty
- [x] Klient vidí výzvu sám na přehledu, přijme ji jedním klepnutím, postup „7 / 12 · zbývá 9 dní“, může odstoupit; po splnění odznak **Výzva splněna** s názvem výzvy
- [x] Trenér vidí, kdo výzvu přijal a kolik má, a kdo ji splnil; výzvu může smazat (druhým klepnutím)
- [x] **Dobrovolný žebříček** (ve výchozím stavu vypnutý): přepínač přímo na obrazovce Žebříček, jen klienti stejného trenéra, pořadí podle XP za aktuální měsíc, jen jméno s prvním písmenem příjmení; klient ho uvidí, až se sám přidá; trenér vidí celé pořadí přihlášených
- [x] Pořadí ve výzvě jen mezi účastníky se zapnutým žebříčkem
- [x] **Pochvala od trenéra** (Pochválit v detailu klienta): předvolby nebo vlastní název + zpráva; klient ji dostane jako odznak s oslavou; pochvala nedává XP (férový žebříček)
- [x] **Cíl splněn**: trenér potvrdí (dvěma klepnutími) splnění klientova cíle → velký odznak; stejný cíl nejde splnit dvakrát
- [x] Odznaky klientů v **aktivitě na přehledu trenéra** (bez pochval, které posílá sám)
- [x] Obrazovka Odznaky: sekce „Od trenéra a výzvy“ (pochvaly se zprávou, splněné cíle a výzvy)
- [x] Pravidla v databázi: XP, výzvy, účast i odznaky zapisuje jen databáze; cizí trenér nevidí výzvy ani žebříček; klient nevidí výzvy jiných trenérů ani výzvy určené jiným klientům; SQL testy
- [x] Bez nového APK (jen EAS Update)

### Strom dovedností (v0.32, bez nového APK) – fáze 8 plánu
Modul Gamifikace. Rozhodnutí Nezmy (9. 12. 2026): volné body, přerozdělení jednou za 30 dní zdarma; AI trenér nebude.
- [x] **Body**: 1 za každých 200 XP (všechno, co dává XP); rozděluješ je sám do 5 větví: **Síla, Vytrvalost, Disciplína, Výživa, Konzistence**
- [x] Každá větev má 5 políček za 1–5 bodů, odemykají se po řadě; odměny: **pozadí** postavy → **titul** → **doplněk** → **oblečení** → mistrovský titul („Mistr síly“ …)
- [x] **Mistrovské políčko** chce i skutečný výkon: Síla 100 t celkem, Vytrvalost 50 tréninků, Disciplína 30 splněných úkolů, Výživa 30 dní jídla v řadě, Konzistence série 8 týdnů
- [x] Přehled a Odznaky: řádek **Strom dovedností** s volnými body (oranžově, když jde něco odemknout) → obrazovka Strom; klepnutím na políčko náhled odměny na tvé postavě a „Odemknout za N bodů“, nebo co chybí
- [x] 15 nových předmětů pro postavu (Kotouče, Atletická dráha, Kalendář, Jablíčka, Plamen série; Řetízek s činkou, Startovní číslo, Píšťalka, Kuchařská čepice, Odznak série; Silový dres, Běžecké triko, Uniforma, Zástěra, Mikina série) – v Moje postava se štítkem STROM, koupit nejdou
- [x] 10 nových titulů (Zvedač, Vytrvalec, Disciplinovaný, Kuchtík, Stálice + pět „Mistr …“)
- [x] **Přerozdělit body** jednou za 30 dní: body zpět, předměty a titul ze stromu se sundají
- [x] Na profilu člověka znaky větví „3/5“ (stejné soukromí jako úroveň)
- [x] Žádné XP ani výhoda v žebříčku; všechno hlídá databáze (pořadí, body, výkon, přerozdělení)
- [ ] Animace při odemčení, sdílení stromu do feedu

### Hledám parťáka (v0.31, bez nového APK) – fáze 7b plánu (2. část)
Modul Sociální síť. Výchozí situace: jsi ve skupině a chceš s někým trénovat.
- [x] Skupina → **Parťák**: inzeráty „Hledám parťáka“ (vidí je každý, kdo vidí skupinu); člen dá **+ Hledám parťáka**
- [x] Inzerát: co (posilovna, běh, kolo, plavání, kalistenika, doma / venku, jiné), které dny, ráno / odpoledne / večer, kde (jen město nebo čtvrť, nikdy adresa), úroveň parťáka, poznámka; platí 30 dní, nejvýš 3 otevřené
- [x] **Mám zájem** (s pár slovy o sobě): autor dostane upozornění „Někdo chce trénovat s tebou“; znovu klepnout = zrušit zájem
- [x] Autor vidí **zájemce** (jméno, poznámka) → otevře profil a pošle žádost o přátelství → pak si můžou psát (zprávy jsou jen mezi přáteli)
- [x] Uzavřít může autor nebo správce skupiny; zablokovaní lidé se navzájem nevidí
- [x] Ochrana: jen členové dávají inzeráty, nejvýš 20 reakcí za den, odkazy v textu nejdou, rada „na první trénink choďte na veřejné místo“; vše přes funkce v databázi, SQL testy

### Týmové výzvy skupin (v0.30, bez nového APK) – fáze 7b plánu (1. část)
- [x] Skupina → **Výzvy**: týmové výzvy skupiny (běžící, čekající, skončené za 60 dní); zakládá správce (**+ Týmová výzva**)
- [x] **Společný cíl**: všichni členové sbírají dohromady (např. 100 tréninků za měsíc, 50 tun); ukazatel postupu, po splnění „cíl splněn 🎉“
- [x] **Skupina proti skupině**: správce vyzve jinou skupinu (hledání), správci vyzvané skupiny dostanou upozornění a výzvu přijmou / odmítnou; rozhoduje **průměr na člena** (i menší skupina může vyhrát), po konci vítěz nebo remíza
- [x] Co se počítá: tréninky, aktivní dny, jídlo, voda, bílkoviny, tuny (stejně jako výzvy mezi přáteli); délka 7 / 14 / 30 / 60 dní, začátek dnes nebo od pondělí
- [x] Detail: skóre, počty členů, nejlepší přispěvatelé každé strany (kdo vypnul žebříček skupiny, počítá se, ale jménem tam není); správce může výzvu zrušit
- [x] Ochrana: nejvýš 3 běžící týmové výzvy na skupinu, délka 3–60 dní, start do 14 dní; všechno počítá databáze
- [x] **Odměna (v0.33)**: splněný společný cíl nebo vyhraná bitva = **+50 XP** každému, kdo přispěl, a push „Týmová výzva splněna 🎉“ / „Vaše skupina vyhrála 🏆“; jen výzvy aspoň na 7 dní, kde přispěli aspoň 2 lidé (proti nahánění XP); remíza bez odměny
- [x] Nový odznak **Týmový hráč** (1 / 5 / 10 týmových výzev) v Odznaky → Komunita
- [x] Vyhodnocuje databáze: cíl hned po splnění, bitvy a neotevřené výzvy každou noc (pg_cron); každá výzva jen jednou
- [x] „Hledám parťáka“ (v0.31)

### Skupiny (v0.29, bez nového APK) – fáze 7a plánu
Modul Sociální síť. Rozhodnutí Nezmy: zakládat může kdokoli v komunitě, veřejné i soukromé skupiny, oficiální skupiny Posilky možná později.
- [x] **Komunita → Skupiny**: moje skupiny, veřejné skupiny (podle počtu členů), hledání podle názvu a popisu, **+ Založit skupinu**, **Mám kód**
- [x] Založení a úprava: název, popis, ikona, **Kdokoli** (veřejná) / **Se schválením** (soukromá); nejvýš 3 vlastní skupiny, člen nejvýš ve 30
- [x] **Veřejná** skupina: najde ji každý v komunitě, vidí příspěvky a přidá se jedním klepnutím
- [x] **Soukromá** skupina: v hledání není; kdo dostane kód pozvánky, pošle žádost (správci dostanou upozornění), správce ji přijme ✓ / odmítne ✕; do té doby žadatel vidí jen název a může žádost zrušit; po přijetí upozornění „Jsi ve skupině“
- [x] Skupina: **Příspěvky** (+ Příspěvek do skupiny – vidí jen ti, kdo vidí skupinu; v hlavním feedu nejsou), **Žebříček** (týden / měsíc, stejné kategorie jako Komunita, dá se z něj vystoupit), **Členové**
- [x] Pozvat (sdílení kódu), Opustit, Nahlásit skupinu (moderátor ji může skrýt)
- [x] Role: zakladatel jmenuje a odebírá správce, správce vyřizuje žádosti a odebírá členy; když zakladatel odejde, správu převezme nejdéle sloužící správce nebo člen, prázdná skupina zanikne
- [x] Týmové výzvy (v0.30), „Hledám parťáka“ (v0.31)
- [ ] Oficiální skupiny Posilky

### Audit kódu – dávka 1: ochrana dat (v0.47.1, jen databáze)
Podle `claude/posilka-audit-2026-12-13.md` (P1-1, P3-2, P3-3, P2-7).
- [x] **Trénink se kontroluje při každém zápisu**, nejen při úpravě: datum 2000 … zítra, u posilování 1–120 cviků, série 1–50, opakování 0–1000, váha 0–1000 kg; autor = přihlášený; nejvýš 10 tréninků na den; klient a autor se úpravou nezmění
- [x] **XP za trénink jen za první 2 tréninky dne**, za vážení jednou za den (proti nafukování XP, železa, postavy a žebříčků)
- [x] Jídlo, voda, vážení a míry: datum 2000 … zítra
- [x] `module_on` a `_has_top` nesmí volat nepřihlášený
- [x] Hlášení chyb z aplikace: strop 30 za hodinu na uživatele, nepřihlášení dohromady 60, celkem 600

### Graf pokroku programu a objem po týdnech (v0.79, jen aktualizace do telefonu)
Druhé ze čtyř vylepšení (18. 12. 2026).
- [x] **Detail programu → Pokrok v programu** (od prvního tréninku, vidí i trenér u klienta): čipy cviků s váhou, „Dřep: 100 → 112,5 kg (+12,5)“ a graf, jak váha rostla po trénincích (i pokles po dvou nezvládnutých a lehký týden).
- [x] **Objem po týdnech programu** (T1, T2…): kg × opakování odcvičených sérií, poslední týden oranžově – ukáže se od druhého týdne. Počítá se u tréninků uložených od této verze.
- [x] **Pokrok → Objem** (nová záložka hned za cviky): objem tento týden velkým číslem, průměr týdne s tréninkem za předchozích 11 týdnů a sloupce za 12 týdnů (tento týden oranžově). Počítá se ze všech posilovacích tréninků, i bez programu.
- [x] Historie programu si pamatuje posledních 60 tréninků (dřív 20).
- [ ] Objem po svalových partiích, porovnání dvou programů.
- Jak vyzkoušet: Tréninky → Programy → program, podle kterého jsi aspoň jednou cvičil/a → Pokrok v programu. Pokrok → záložka Objem.

### Trenéři: program na víc týdnů pro klienta (v0.78, databáze + aktualizace do telefonu, modul Trenéři)
Rozhodnutí Nezmy (18. 12. 2026): další vylepšení – program od trenéra, graf pokroku programu, volné termíny trenéra, zkoušky a odchody v souhrnu posilovny. Tohle je první.
- [x] **Klient → Tréninky → Programy → + Program** (trenér): stejný editor jako u sportovce – název, dny ze **svých šablon**, přírůstek, lehký týden – a **vzkaz pro klienta**. **Poslat program klientovi** → klient dostane upozornění „Trenér ti poslal program“.
- [x] Trenér vidí **všechny programy klienta** (i ty, které si klient sestavil sám): týden, další den, poslední posun vah („Dřep 80 → 82,5 kg“). V detailu jen čtení; program, který poslal, **upraví** (klient dostane upozornění, dosažené váhy zůstanou) a dokud podle něj klient necvičil, může ho **smazat**.
- [x] **Klient**: program je jeho – v Tréninky → Programy se štítkem „od trenéra“, v detailu karta **Program od trenéra** se vzkazem, na Přehledu oranžový řádek „nový od trenéra“, dokud podle něj necvičí. Cvičí, upraví i smaže ho jako vlastní.
- [x] Zásady ochrany údajů: odstavec o programech.
- [x] Databáze: `training_programs.from_trainer` + `trainer_note`, `coach_client_programs`, `coach_program_save`, `coach_program_delete`; trigger pouští trenéra jen přes `posilka.prog_for`. SQL test 75.
- [ ] Upozornění trenérovi, když klient v programu dvakrát nezvládne váhu (důvod v Kdo potřebuje pozornost).
- Jak vyzkoušet (Režim Trenér, klient připojený): Klienti → klient → Tréninky → + Program → Nohy A → Poslat. Klientem: Přehled → řádek programu → Začít trénink.

### Účty posiloven: zkušební vstup a členové, kteří přestávají chodit (v0.77, databáze + aktualizace do telefonu, modul `clubs`)
Rozhodnutí Nezmy (18. 12. 2026): přidat hodnotu jednotlivým režimům – pro posilovny zkušební vstup pro nováčky a seznam členů, kteří přestávají chodit.
- [x] **Moje posilovna → Členové → Zkušební vstup** (majitel a správce): přepínač **Nabízet zkušební vstup zdarma**, počet vstupů 1 / 2 / 3, platnost 7 / 14 / 30 dní, „Co vzít s sebou“ (nepovinné). Čísla za 90 dní: kolik lidí si zkoušku vzalo, kolik přišlo a kolik si pak koupilo permanentku.
- [x] **Nováček v detailu posilovny** vidí oranžový řádek **Vyzkoušej zdarma** („2 vstupy zdarma · platí 14 dní“) → co posilovna uvidí → **Chci zkušební vstup** → je hned členem s kartou v telefonu a permanentkou **Zkušební vstup**. Řádek je i na obrazovce Členství. Vedení dostane upozornění „Nový zájemce: zkušební vstup“.
  - Jen pro nováčky: kdo tu už měl permanentku nebo zkoušku (za poslední rok), řádek nevidí. Tým posilovny taky ne. Nejvýš 30 zkoušek za den na posilovnu.
- [x] **Seznam zkoušek** (celý tým): ještě nepřišel/a · byl/a tu, permanentku zatím nemá · koupil/a permanentku ✓ · nepřišel/a, vypršelo. Klepnutím na člena.
- [x] **Přestávají chodit** (Moje posilovna → Členové, celý tým): členové, kteří chodili pravidelně (aspoň 4 dny za 8 týdnů) a teď nepřišli 3× déle než obvykle (nejméně 14 dní): „chodil/a 2,3× týdně · naposledy před 20 dny · má platnou permanentku“. Majitel a správce pošle jedním klepnutím **Chybíš nám** (push s nejbližší lekcí, kde je volno; nejvýš jednou za 14 dní na člena; člen ho vypne v Upozornění → Připomínky z posilovny).
- [x] **Režim Posilovna → co čeká**: „2 lidé byli na zkoušku – Nabídni permanentku: …“ a „3 členové přestávají chodit“.
- [x] Zásady ochrany údajů: odstavec o zkušebním vstupu a „Přestávají chodit“.
- [x] Databáze: `gym_profiles.trial`, `gym_trials`; `gym_trial`, `gym_trial_set`, `gym_trial_claim`, `gym_trials_list`, `gym_members_at_risk`, `gym_member_nudge`, pg_cron `posilka-gym-trials-purge` (zkoušky starší než rok). SQL test 74.
- [ ] Zkouška i do celé sítě poboček, zkouška na lekci, zkoušky a odchody v měsíčním souhrnu.
- Jak vyzkoušet: Moje posilovna → Členové → Zkušební vstup → zapnout. Druhým účtem (kdo tu ještě neměl permanentku): detail posilovny → Vyzkoušej zdarma → Chci zkušební vstup. Prvním účtem: Členové → seznam zkoušek; „Přestávají chodit“ se ukáže u člena, který chodil pravidelně a pak přestal.

### Program na víc týdnů s přidáváním váhy (v0.76, databáze + aktualizace do telefonu)
Rozhodnutí Nezmy (18. 12. 2026): přidat hodnotu jednotlivým režimům – pro sportovce program na víc týdnů.
- [x] **Tréninky → Programy → + Nový**: název, **dny v pořadí** skládané z vlastních šablon (Den A, Den B…, 1–7 dní, posun výš, koš), **přidávání váhy** +1 / +1,25 / +2,5 / +5 kg, **lehčí týden** nikdy / každý 4. / 5. / 6. týden (90 % váhy). Po posledním dni se jede znovu od prvního = jeden týden.
- [x] **Spuštění jedním klepnutím** (▶ u programu, tlačítko v detailu nebo řádek na Přehledu **Síla: Den B** s týdnem a vahou prvního cviku): trénink se předvyplní cviky, sériemi, opakováními a **dnešními vahami**.
- [x] **Po uložení se program posune sám**: všechny plánované série splněné → příště **+přírůstek**; dvakrát po sobě nesplněno → váha **−10 %** a znovu nahoru; v lehkém týdnu váhy × 90 % a nic se nemění. Hláška „Trénink uložen ✓ Příště: Dřep 117,5 kg“.
- [x] **Detail programu**: týden, počet odcvičených tréninků, další trénink s vahami, všechny dny s aktuálními vahami, historie posunů („Dřep 115 → 117,5 kg“), Přeskočit na další den, Upravit (nové cviky dostanou váhu ze šablony, u známých zůstane dosažená), Pozastavit / Znovu spustit, Smazat (odcvičené tréninky zůstanou).
- [x] Rozdělaný trénink má přednost (nic se nepřepíše); i rozdělaný trénink podle programu si pamatuje, ke kterému programu patří.
- [x] Nejvýš 10 programů, z toho 3 běžící. Jen vlastník (jako šablony). Logika postupu je v aplikaci s testy (`npm test`).
- [x] Databáze: `training_programs` (RLS jen vlastník, vlastník a kontrola dnů v triggeru), v `_activity_days`. SQL test 73.
- [ ] Program od trenéra pro klienta, program z plánu posilovny, graf vah programu.
- Jak vyzkoušet: Tréninky → Programy → + Nový → název → klepni na šablony → Vytvořit program → Začít trénink → odškrtej všechny série → Dokončit. V detailu uvidíš Týden 2 (u jednodenního programu) a novou váhu; na Přehledu řádek programu.

### Trenéři: balíčky tréninků a šablona od trenéra (v0.75, databáze + aktualizace do telefonu, modul Trenéři)
Druhá část menšího upgradu trenérů (18. 12. 2026).
- [x] **Klient → Balíčky** (trenér): **+ Nový balíček** – 5 / 10 / 20 tréninků nebo jiný počet, cena celkem (nepovinné), „Už zaplaceno celé“, platnost bez omezení / 3 / 6 měsíců, poznámka. Klient dostane upozornění.
  - Karta balíčku: „9 / 10“ s pruhem, cena, zaplaceno a **zbývá doplatit** (červeně), **− 1 trénink**, **Vrátit**, **Zapsat platbu** (částka), seznam plateb (smazat košem), **Uzavřít** / Znovu otevřít. Nejvýš 5 otevřených balíčků na klienta.
  - **Po proběhlém potvrzeném termínu se trénink odečte sám** (z nejstaršího otevřeného balíčku, jednou za termín, pg_cron `posilka-coach-packages`). U posledního tréninku klient dostane upozornění.
  - Jen evidence – platí se mimo aplikaci.
- [x] **Kdo potřebuje pozornost** má nové důvody **dluží 4000 Kč** a **v balíčku zbývá poslední trénink / balíček je vyčerpaný**.
- [x] **Klient**: na Přehledu řádek **Balíček u trenéra: zbývá 3 z 10** (oranžově, když zbývá málo nebo je co doplatit; rozbalením detail s platbami).
- [x] **Šablona od trenéra**: Klient → Tréninky → **Poslat šablonu tréninku** (výběr z trenérových šablon + vzkaz). Klientovi přijde kopie do Tréninky → Šablony (štítek „Od trenéra: …“), upozornění a na Přehledu řádek **Trenér ti poslal trénink: Nohy A** → klepnutím začne trénink. Kopie je klientova, trenérovy pozdější úpravy ji nemění.
- [x] Zásady ochrany údajů: odstavec o balíčcích a platbách.
- [x] Databáze: `coach_packages`, `coach_package_uses`, `coach_payments`; `coach_packages`, `coach_package_save`, `coach_package_use`, `coach_payment_add|delete`, `coach_package_close`, `coach_packages_tick`; `workout_templates.from_trainer` + `trainer_note`, `coach_template_send`, `my_coach_templates`; `trainer_attention` s důvody `owes` a `package`. SQL test 72.
- [x] Program na víc týdnů od trenéra (v0.78)
- [ ] Platba balíčku v aplikaci.
- Jak vyzkoušet: trenér → Klienti → klient → Balíčky → + Nový balíček → − 1 trénink → Zapsat platbu. Tréninky → Poslat šablonu tréninku. Klient: Přehled → Balíček u trenéra / Trenér ti poslal trénink.

### Trenéři: kdo potřebuje pozornost a komentáře k tréninkům (v0.74, databáze + aktualizace do telefonu, modul Trenéři)
Rozhodnutí Nezmy (18. 12. 2026): trenéři dostanou menší upgrade – pozornost, komentáře, balíčky tréninků, šablona od trenéra. Tohle je první část.
- [x] **Přehled trenéra → Kdo potřebuje pozornost**: jeden řádek na klienta s důvody, proč se mu ozvat:
  - **odpověděl/a na komentář** (nahoře, klepnutím rovnou do vlákna),
  - **necvičí N dní** (7 a víc) / ještě nezapsal/a žádný trénink,
  - **3 dny nezapsal/a jídlo** (když předtím zapisoval/a),
  - **stagnace**: nejčastější cvik posledních 4 týdnů bez zlepšení („Dřep 100 kg už 4 týdny beze změny“),
  - **nový rekord** za posledních 7 dní (důvod pochválit).
  - Klepnutí otevře klienta, ✕ řádek schová, dokud se důvody nezmění. Počítá se z tréninků a jídla, které trenér už vidí.
- [x] **Komentáře k tréninkům**: v detailu tréninku soukromé vlákno klient ↔ jeho trenér (trenér má u tréninků klienta odkaz **Komentovat**). Druhá strana dostane upozornění „Trenér okomentoval trénink“ / „…: odpověď ke komentáři“ (text komentáře se do upozornění ani logu nedává). Vlastní komentář jde smazat. Klient má na Přehledu řádek **Trenér okomentoval trénink**, dokud vlákno neotevře.
- [x] Upozornění → nový přepínač **Komentáře k tréninkům**. Zásady ochrany údajů: odstavec o komentářích.
- [x] Databáze: `workout_comments`; `trainer_attention`, `workout_comments`, `workout_comment_add|delete`, `workout_comments_seen`, `my_coach_unseen`; komentáře v `_activity_days`. SQL test 71.
- [x] Část 2: balíčky tréninků a evidence plateb, šablona tréninku od trenéra (v0.75)
- Jak vyzkoušet (modul Trenéři zapnutý, druhý účet jako klient): trenér → Klienti → klient → Tréninky → Komentovat → Poslat. Klient: Přehled → Trenér okomentoval trénink → Odpovědět. Trenér: Přehled → Kdo potřebuje pozornost.

### Účty posiloven: rozvrh na webu posilovny (v0.73, databáze + funkce + aktualizace do telefonu, modul `clubs`)
- [x] **Moje posilovna → Rozvrh → Rozvrh na webu** (majitel a správce ověřené posilovny): přepínač **Rozvrh na webu posilovny** → kód `<script …>` k vložení na web (HTML stránky nebo blok „vlastní kód“ ve WordPressu, Wixu apod.). Čipy **7 / 14 dní**, **Poslat kód** (např. správci webu), **Nový kód** (dvě klepnutí; starý kód na webu přestane fungovat), kód jde podržet a zkopírovat.
- [x] Na webu se rozvrh vykreslí přímo do stránky ve vlastním rámečku (styly webu ho nerozbijí): po dnech (Dnes, Zítra, Sobota 19. 12.), čas, název, štítek AKCE s cenou, trenér, sál, délka a vpravo **volno N / plno / zrušeno**; dole „Přihlásit se můžeš v aplikaci Posilka“. Aktualizuje se sám (mezipaměť 5 minut).
  - Volitelně `&lang=en|uk|ru` (texty rozvrhu), `&color=%2300AA00` (barva zvýraznění), `&format=json` (data pro vlastní web).
- [x] Veřejně jen lekce a akce (čas, název, trenér, sál, cena akce, volná místa), **nikdy jména přihlášených**. Vypnutí nebo nový kód ho hned vypne. Zásady ochrany údajů: odstavec o rozvrhu na webu.
- [x] Databáze: `gym_profiles.web_schedule` + `web_key`; `gym_web_settings`, `gym_web_set`, `gym_web_schedule` (jen service_role). Edge Function `gym-widget` (vykreslení v `widget.ts`, testy `npm test`). SQL test 70.
- [ ] Přihlášení na lekci přímo z webu (odkaz do aplikace / na web s přihlášením), rozvrh všech poboček sítě v jednom, vlastní doména.
- Jak vyzkoušet: Moje posilovna → Rozvrh → Rozvrh na webu → zapnout → Poslat kód. Kód vlož do libovolné HTML stránky (nebo do jsfiddle.net / codepen.io) a otevři ji v prohlížeči.

### Účty posiloven: víc poboček (v0.72, databáze + aktualizace do telefonu, modul `clubs`)
Rozhodnutí Nezmy (17. 12. 2026): pobočky propojí majitel sám; společná je permanentka do všech poboček a čísla za celou síť. Tým, rozvrh, novinky, výzvy a odměny zůstávají u každé pobočky zvlášť.
- [x] **Moje posilovna → Profil → Pobočky**: majitel, který vlastní víc ověřených posiloven, je jedním klepnutím **propojí do sítě** (testovací jen s testovacími, nejvýš 20 poboček). Síť jde přejmenovat (tužka), pobočku **odpojit** (dvě klepnutí; síť s jednou pobočkou zanikne). Bez druhé posilovny řádek **Převzít další posilovnu**. Správce síť jen vidí.
- [x] **Permanentka do všech poboček**: při zápisu permanentky přepínač **Platí ve všech pobočkách**. S ní projde člověk recepcí, kioskem i kódem u dveří v kterékoli pobočce; vstup se odečte z té jedné permanentky. Při prvním vstupu v jiné pobočce se stane i jejím členem a dostane upozornění „jsi členem i této pobočky“. Bez ní recepce jiné pobočky hlásí „Člen jiné pobočky nemá permanentku do všech poboček“.
  - Na členské kartě i u člena na recepci je u permanentky „ve všech pobočkách“ / „z pobočky …“; permanentku jiné pobočky zruší jen ta pobočka. Na kartě s takovou permanentkou je řádek s dalšími pobočkami.
- [x] **Čísla za celou síť** (jen kdo spravuje všechny pobočky): ve **Statistikách** a **Měsíčním souhrnu** čipy **Tato pobočka · Celá síť (N)**. Každý člověk se počítá jednou (nový = první členství v síti, odešlý = už v žádné pobočce). Souhrn ukáže i **rozpad po pobočkách** (vstupy, lidé, noví, obsazenost lekcí). **Export za celou síť** má navíc sloupec Pobočka.
- [x] **Detail posilovny**: řádek **Další pobočky** (rozbalí se odkazy).
- [x] Oprava: v profilu posilovny už není věta „Rozvrh lekcí, členové a permanentky přibudou v dalších verzích“.
- [x] Databáze: `gym_networks`, `gym_profiles.network_id`, `gym_passes.network`, `gym_export_links.network`; `gym_network`, `gym_network_link`, `gym_network_leave`, `gym_network_rename`, `gym_branches`; `_checkin_do` s permanentkou z jiné pobočky, `_network_member`, `_member_for_token`; `gym_stats`, `gym_attendance_stats`, `gym_month_summary` a `gym_export_link` s `p_network`, `_gyms_month_data`. SQL test 69. Zásady ochrany údajů: odstavec o pobočkách.
- [ ] Společný tým a rozvrh sítě, novinka do všech poboček najednou, výzva za celou síť, převod člena mezi pobočkami.
- Jak vyzkoušet: v Admin → Posilovny vezmi do testovacího režimu dvě posilovny → Moje posilovna → Profil → Pobočky → Propojit. Členovi jedné pobočky zapiš permanentku s „Platí ve všech pobočkách“ a v druhé pobočce mu načti kartu u vstupu.

### Účty posiloven: měsíční souhrn a export do CSV (v0.71, databáze + funkce + aktualizace do telefonu, modul `clubs`)
- [x] **Měsíční souhrn** (majitel a správce): Moje posilovna → **Měsíční souhrn a export**, dlaždice **Souhrn** v Režimu Posilovna nebo řádek dole ve Statistikách. Čipy měsíců (od ověření, nejvýš 12).
  - **Návštěvnost**: vstupy a různí lidé se změnou proti minulému měsíci, průměr za den, kdy chodí nejvíc lidí, nejsilnější den, kolik vstupů šlo na permanentku a samoobsluhu, kolik lidí přišlo 8× a víc.
  - **Členové**: noví, odešlí, aktivní na konci měsíce; zapsané permanentky (časové / vstupové).
  - **Lekce**: proběhlé, obsazenost, absence, přihlášky, kdo přišel, zrušené termíny, lekce s nejvíc přihláškami.
  - **Ostatní** (jen co se dělo): akce, osobní tréninky, závady, odměny za věrnost, výzvy.
  - Běžící měsíc se ukazuje „zatím“. **Sdílet souhrn** pošle čísla textem (bez jmen), třeba společníkovi.
- [x] **1. den v měsíci v 9:00** se souhrn za minulý měsíc uloží a majitel se správcem dostanou upozornění „{posilovna}: souhrn za listopad – Vstupy: 320 (+12 %) · noví členové: 4“ (přepínač Správa posilovny). Uložený souhrn drží čísla, i když se staré termíny lekcí po 90 dnech smažou. Na Přehledu je 1.–7. den řádek „Souhrn za listopad“ (✕ = tenhle měsíc už ne).
- [x] **Export do CSV** (majitel a správce): **Vstupy** (vybraný měsíc, 90 dní nebo rok: datum, čas, jméno, permanentka, recepce / sám u vstupu), **Členové** (od kdy, poslední návštěva, návštěvy za 30 dní a celkem, platná permanentka, zbývá vstupů, platí do), **Permanentky** (druh, platnost, vstupy, stav, poznámka). Středník jako oddělovač a UTF-8 pro Excel, hodnoty začínající „=“ dostanou apostrof (ochrana proti vzorcům).
  - Tlačítko **Stáhnout CSV** vytvoří odkaz platný 10 minut (nejvýš 5 stažení) a soubor stáhne prohlížeč. Ukončená členství v exportu nejsou. Nejvýš 30 exportů za den.
- [x] Databáze: `gym_monthly_reports`, `gym_export_links`; `_gym_month_data`, `gym_month_summary`, `gym_monthly_run` (pg_cron `posilka-gym-monthly` každou hodinu, posílá jen 1. den v 9:00 a uklízí odkazy), `gym_export_link`, `gym_export_take` (jen service_role). Edge Function `gym-export`. SQL test 68. Zásady ochrany údajů: odstavec o exportu.
- [ ] E-mail se souhrnem (až bude vlastní SMTP), porovnání víc měsíců v grafu, tržby (až budou platby), export lekcí a docházky.
- Jak vyzkoušet: Moje posilovna → Měsíční souhrn a export → čipy měsíců → Stáhnout CSV (Členové) → soubor otevřít v Excelu nebo Tabulkách Google.

### Účty posiloven: samoobslužný vstup (v0.70, databáze + aktualizace do telefonu, modul `clubs`)
Rozhodnutí Nezmy (17. 12. 2026): obojí – kiosk s čtečkou karet i kód u dveří.
- [x] **Kiosk** (Moje posilovna → Členové → Samoobslužný vstup → Kiosk, nebo z Načíst kartu u vstupu): tablet nebo starý telefon u vstupu přihlášený někým z týmu trvale čte QR z členských karet (přední kamera, ruční kód jako záloha). Velký výsledek „Vítej, Cyrile!“ / „Už jsi zapsaný/á ✓“ / „Zastav se na recepci“ na 4 s, pak zase čeká. Displej nezhasne, ukončení dvojím klepnutím na ✕.
- [x] **Kód u dveří** (zapíná majitel nebo správce): tablet ukazuje QR `posilka://vstup/…`, který se každých 30 s mění (platí aktuální a předchozí, vyfocený kód odjinud nepomůže). Člen ho naskenuje v Posilce (Karta → **Naskenovat kód u vstupu**, nebo Skenovat) a vidí výsledek i postup k odměnám.
- [x] Samoobsluha zapíše vstup **jen s platnou permanentkou** (časová, jinak se odečte vstup); bez ní nic nezapíše a ukáže „Zastav se na recepci“. Recepce funguje jako dřív. Dvakrát do 10 minut se nepočítá.
- [x] Vypnutí kódu vymění tajemství, staré kódy přestanou platit. V kartě je vidět, kolik lidí se dnes odbavilo samo.
- [x] Databáze: `gym_profiles.self_checkin` + `door_secret`, společné jádro vstupu `_checkin_do` (recepce, kiosk, samoobsluha), `gym_kiosk_checkin`, `gym_door_code`, `gym_self_checkin`, `gym_door_settings`, `gym_door_set`, `gym_self_checkin_on`. SQL test 67. Zásady ochrany údajů: odstavec o samoobsluze.
- [ ] Turniket / elektrický zámek (otevření dveří po úspěšném vstupu), NFC karty.
- Jak vyzkoušet: Moje posilovna → Členové → Samoobslužný vstup → zapni Vstup kódem u dveří → Ukázat kód na tabletu (na jednom telefonu) → druhým účtem s permanentkou: Karta → Naskenovat kód u vstupu.

### Účty posiloven: tréninkové plány od posilovny (v0.69, databáze + aktualizace do telefonu, modul `clubs`)
- [x] **Detail posilovny → Tréninkové plány** (počet a úrovně) → seznam plánů: název, úroveň (Začátečník / Pokročilý / Zkušený), kolikrát týdně, počet tréninků, autor; rozbalením dny s cviky („3 × 10 · 40 kg“) a kolik lidí si ho uložilo.
- [x] **Uložit do mých šablon**: každý den plánu = jedna šablona „Plán – Den A“ v Tréninky → Šablony (spustí se jako každá šablona, váhy z minula). Kopie je tvoje, pozdější úpravy plánu ji nemění. Hlídá se limit 50 šablon.
- [x] **Tým posilovny (i trenér)**: + Nový plán – název, popis, úroveň, kolikrát týdně, 1–7 tréninků po 1–20 cvicích (série, opakování, kg nepovinně); úprava tužkou, smazání (uložené kopie lidem zůstanou). Trenér upravuje svoje plány, majitel a správce všechny. Nejvýš 20 plánů.
- [x] Tým bez plánů vidí v detailu posilovny „Zveřejni tréninkový plán“, v Moje posilovna → Tréninky řádek s plány.
- [x] Databáze: `gym_plans` (dny jako jsonb, kontrola `_valid_plan_days`); `gym_plans_list`, `gym_plan_save`, `gym_plan_delete`, `gym_plan_copy`. SQL test 66.
- [ ] Přiřadit plán konkrétnímu členovi, plán na více týdnů s progresí, video cviků.
- Jak vyzkoušet: detail své posilovny → Zveřejni tréninkový plán → + Nový plán → Zveřejnit → Uložit do mých šablon → Tréninky → Šablony.

### Účty posiloven: věrnostní odměny (v0.68, databáze + aktualizace do telefonu, modul `clubs`)
- [x] **Moje posilovna → Členové → Věrnostní odměny** (vyhlašuje majitel a správce, nejvýš 5 najednou): název odměny (např. vstup zdarma, protein shake) a po kolika návštěvách (5 / 10 / 15 / 20 / 30); u odměny kolik poukazů vzniklo a kolik se uplatnilo; **Ukončit** (koš → Ukončit) – získané poukazy platí dál.
- [x] **Návštěva = den se zapsaným vstupem** (dva vstupy za den se počítají jednou), počítá se od vyhlášení odměny. Po N návštěvách vznikne poukaz a člen dostane upozornění „Odměna za věrnost 🎁“ (přepínač **Odměny z posilovny**).
- [x] **Členská karta → Odměny za věrnost**: poukazy („Ukaž na recepci“) a postup s dílky („3 / 5 · Ještě 2 návštěvy“). Na **Přehledu** řádek „Máš odměnu: …“ → členská karta.
- [x] **Recepce**: po načtení karty i v detailu člena jsou vidět jeho poukazy s tlačítkem **Uplatnit** (celý tým, i trenér) a postup k odměnám.
- [x] Databáze: `gym_rewards`, `gym_reward_vouchers`, trigger `gym_checkins_rewards`; `my_gym_rewards`, `my_vouchers`, `gym_member_rewards`, `gym_voucher_use`, `gym_rewards_list`, `gym_reward_save`, `gym_reward_end`. SQL test 65. Zásady ochrany údajů: odstavec o odměnách.
- [ ] Odměny za lekce (docházka) a za výzvy, platnost poukazu, odměna k narozeninám.
- Jak vyzkoušet: Moje posilovna → Členové → Věrnostní odměny → Vyhlásit (5 návštěv). Pak 5 dní po sobě zapsat vstup sobě nebo druhému účtu (Členové → člen → Zapsat vstup) → poukaz → Uplatnit.

### Účty posiloven: nahlášení závady (v0.67, databáze + aktualizace do telefonu, modul `clubs`)
- [x] **Detail posilovny → Nahlásit závadu** (členové, lidé s posilovnou jako svou a tým; řádek ukazuje počet otevřených hlášení): nahoře **Už nahlášené** (bez jmen) s tlačítkem **Taky mi to vadí**, pod tím formulář – druh (Stroj a vybavení, Šatna a sprchy, Úklid, Teplota a vzduch, Jiné), co nefunguje, podrobnosti. Nejvýš 5 hlášení za den, bez odkazů.
- [x] Majitel a správce dostanou upozornění „Nahlášená závada“.
- [x] **Moje posilovna → Závady** (celý tým, i trenér): otevřená hlášení se jménem nahlašovatele a počtem „+N lidí“, poznámka pro nahlašovatele, **Řešíme / Opraveno ✓ / Zamítnout**; vyřízená za 30 dní. V Režimu Posilovna řádek „N nahlášených závad“.
- [x] Nahlašovatel i ti, kdo klepli „Taky mi to vadí“, dostanou upozornění „Posilovna závadu řeší“ / „Opraveno ✓“ / „Hlášení uzavřené“ s poznámkou; nový přepínač v Upozornění **Nahlášené závady**. Svoje vyřízená hlášení člověk vidí 60 dní.
- [x] Vyřízená hlášení se po 180 dnech mažou (pg_cron `posilka-gym-issues-purge`). Zásady ochrany údajů: odstavec o hlášeních.
- [x] Databáze: `gym_issues`, `gym_issue_followers`; `gym_issues_public`, `gym_issue_create`, `gym_issue_follow`, `gym_issues_staff`, `gym_issue_update`. SQL test 64.
- [ ] Fotka k hlášení, závada u konkrétního stroje (QR na stroji).
- Jak vyzkoušet: detail své posilovny → Nahlásit závadu → Nahlásit. Moje posilovna → Závady → Opraveno ✓.

### Účty posiloven: jednorázové akce (v0.66, databáze + aktualizace do telefonu, modul `clubs`)
- [x] **Moje posilovna → Rozvrh → Jednorázové akce → + Nová akce** (majitel, správce, trenér jen svoje): název, popis, den (14 dní čipy nebo jiné datum do 90 dní), začátek, délka (1–4 h), kapacita (až 500), místo, **cena** (text), kdo vede, do kdy se jde odhlásit.
- [x] Po zveřejnění dostanou lidé z posilovny (členové a ti, kdo ji mají jako svou) upozornění „{posilovna}: nová akce“. Přihlásit se jde hned.
- [x] **Detail posilovny → Akce**: karta s datem jako kalendářní lístek, cena, volná místa, Přihlásit se / Odhlásit se; náhradníci, připomínka 2 h předem, docházka a Moje lekce fungují jako u lekcí. Akce je i v rozvrhu dne (s poznámkou „akce“).
- [x] **Přehled**: řádek „Akce: …“ pro akci z mé posilovny v příštích 14 dnech, kam ještě nejdu (✕ = tuhle už neukazovat).
- [x] Úprava akce: změna času přesune termín i s přihláškami a přihlášení dostanou upozornění „Akce se přesunula“; zvýšená kapacita posune náhradníky. **Zrušit akci** pošle upozornění přihlášeným.
- [x] Detail akce: štítek Akce, cena, nadpis AKCE.
- [x] Oprava: trenér posilovny už nemůže upravit ani odebrat lekci bez trenéra (dřív kontrola s prázdným trenérem prošla).
- [x] Databáze: `gym_classes.once_at` + `price` (akce = lekce s jedním termínem), `gym_events`, `my_gym_events`, `gym_event_save`, `_class_generate` a `_session_row` (+ `event`, `price`), `gym_classes_list` bez akcí. SQL test 63.
- Jak vyzkoušet: Moje posilovna → Rozvrh → + Nová akce → Zveřejnit. Detail posilovny → Akce → Přihlásit se.

### Účty posiloven: osobní tréninky s trenéry posilovny (v0.65, databáze + aktualizace do telefonu, modul `clubs`)
- [x] **Moje posilovna → Tréninky** (každý z týmu ověřené posilovny, i trenér): **Moje nabídka** – přepínač Nabízím osobní tréninky, délky (30–120 min, víc najednou), cena (text), pár slov o sobě, **volné časy po dnech v týdnu** (např. po 16:00–20:00, po čtvrthodinách, bez překryvu), žádost nejpozději 2 / 12 / 24 / 48 h předem, zrušení potvrzeného tréninku nejpozději 0 / 6 / 12 / 24 h předem.
- [x] **Detail posilovny → Osobní trénink** (řádek s trenéry a dny) → vyber trenéra, délku, den a volný začátek (po 30 min na 14 dní dopředu), poznámka „Co chceš trénovat?“ → **Požádat o trénink**. Před odesláním je vidět, co trenér a posilovna uvidí, a že se platí na místě.
- [x] Volné časy odečítají jiné tréninky trenéra (i čekající žádosti) a lekce, které vede. Zabraný čas zmizí hned; dva lidé stejný čas nedostanou.
- [x] Trenér dostane upozornění, na **Přehledu** řádek „N žádostí o osobní trénink“ (i v Režimu Posilovna) → **✓ Potvrdit / ✕ Odmítnout** (s nepovinným důvodem). Majitel a správce vidí a vyřizují tréninky všech trenérů, svoje vlastní žádosti potvrdit nemůžou.
- [x] Člověk dostane upozornění o potvrzení nebo odmítnutí; tréninky vidí v **Lekce a tréninky** (dlaždice Lekce) a v detailu posilovny, potvrzený trénink v příštích 24 h na Přehledu. Žádost může stáhnout kdykoli, potvrzený trénink zrušit do limitu trenéra; trenér ruší kdykoli před začátkem. Druhá strana dostane upozornění.
- [x] Připomínka oběma 2 h předem, nevyřízená žádost po začátku termínu vyprší („Bez odpovědi“). Po tréninku trenér zapíše docházku ✓ / ✕ (do 14 dní).
- [x] Kdo odejde z týmu, jeho nabídka zmizí a budoucí tréninky se zruší s upozorněním. Ukončení testovacího režimu smaže i tréninky. Tréninky starší 180 dní se mažou.
- [x] Upozornění → nový přepínač **Osobní tréninky**. Zásady ochrany údajů: odstavec o osobních trénincích.
- [x] Databáze: `gym_pt_offers`, `gym_pt_bookings`; `gym_pt_trainers`, `gym_pt_free`, `gym_pt_book`, `my_pt`, `gym_pt_staff`, `gym_pt_offer_save`, `gym_pt_answer`, `gym_pt_cancel`, `gym_pt_attend`, pg_cron `posilka-gym-pt` (`gym_pt_tick` každých 10 min). SQL test 62.
- [ ] Jednorázové volno a dovolená trenéra, opakovaný trénink (každý týden), permanentka na osobní tréninky, platba v aplikaci.
- Jak vyzkoušet: Moje posilovna → Tréninky → nastav délku a volný čas → Uložit nabídku. Druhým účtem: detail posilovny → Osobní trénink → čas → Požádat. Prvním účtem: Přehled → žádost → ✓.

### Účty posiloven: docházka ve statistikách (v0.64, databáze + aktualizace do telefonu, modul `clubs`)
- [x] **Statistiky posilovny → Lekce → Docházka** (za 7 / 30 / 90 dní, proběhlé lekce): kolik procent přihlášených přišlo, počet absencí a přihlášek bez zapsané docházky.
- [x] Po lekcích pruh s podílem absencí („3 · 38 %“), u lekce s nezapsanou docházkou „2 přihlášky bez docházky“ a rada, kde ji doplnit.
- [x] Majitel nebo správce bez zapnutého pravidla a se 3+ absencemi vidí řádek **Zapni pravidlo proti absencím**, který vede do Rozvrhu.
- [x] Trenér vidí docházku jen ze svých lekcí; karta se ukáže, až je nějaká proběhlá lekce s přihlášenými.
- [x] Databáze: `gym_attendance_stats(p_gym, p_days)`. SQL test 61.
- Jak vyzkoušet: Moje posilovna → Statistiky → sjeď k Lekcím (potřebuješ proběhlou lekci s přihlášenými, ideálně se zapsaným ✓ / ✕).

### Účty posiloven: docházka na lekcích a pravidlo proti absencím (v0.63, databáze + aktualizace do telefonu, modul `clubs`)
- [x] **Docházka sama ze vstupu**: kdo načte kartu u vstupu od hodiny před začátkem do konce lekce, na kterou je přihlášený, má zapsáno „přišel“.
- [x] **Detail lekce → Přihlášení a docházka** (trenér lekce, majitel, správce; od začátku lekce do 14 dní zpět): u každého ✓ přišel / ✕ nepřišel (klepnutím znovu se zruší), u člověka počet absencí za 30 dní; po konci lekce tlačítko **Ostatní nepřišli (N)**.
- [x] Člen dostane upozornění u každé zapsané absence („1 z 3 absencí za 30 dní…“ nebo „Na lekce se můžeš znovu přihlásit od …“), v detailu lekce vidí „Zapsaná neomluvená absence“ nebo „byl/a jsi tu ✓“.
- [x] **Pravidlo proti absencím** (Moje posilovna → Rozvrh → Docházka a absence; majitel a správce, výchozí vypnuto): po 2 / 3 / 5 neomluvených absencích za 30 dní se 3 / 7 / 14 dní od poslední absence nejde přihlašovat na lekce té posilovny. Trenér pravidlo vidí, počet zablokovaných lidí taky.
- [x] Člen s absencemi vidí nad rozvrhem posilovny „Neomluvené absence: 1 z 3“ s vysvětlením, nebo „Přihlašovat se můžeš od …“.
- [x] Databáze: `class_bookings.attended|attended_at|marked_by`, `gym_profiles.noshow_limit|noshow_days`, trigger `gym_checkins_attend`, `class_attendance_set`, `class_attendance_rest_absent`, `my_class_standing`, `gym_class_rules(_save)`, `class_book` s kontrolou blokace, `class_session_get` s docházkou. SQL test 60.
- [x] Zásady ochrany údajů: odstavec o docházce.
- Jak vyzkoušet: vytvoř lekci, která právě začala (nebo počkej na začátek), přihlas se, otevři ji → ✓ / ✕; Moje posilovna → Rozvrh → Docházka a absence → 3.

### Účty posiloven: živá obsazenost (v0.62, databáze + aktualizace do telefonu, modul `clubs`)
- [x] Detail ověřené posilovny → karta **Teď v posilovně**: „Asi 15 lidí“ (lidé, kteří přišli za 90 minut), štítek **Klid / Běžně / Plno** proti obvyklému stavu, „obvykle v tuhle dobu asi 10 · klidněji od 20:00“ a sloupce obvyklé obsazenosti po hodinách pro dnešní den v týdnu (průměr 8 týdnů).
- [x] Soukromí: čísla zaokrouhlená na 5, pod 3 lidi jen **Skoro prázdno**, nikdo není vidět jménem.
- [x] Ukazuje se jen posilovně, která zapisuje vstupy (aspoň 20 za 4 týdny). Tým do té doby vidí řádek, proč karta chybí, a vede ke čtení karet u vstupu.
- [x] Majitel nebo správce může kartu skrýt přepínačem **Ukazovat ostatním** (tým ji pak vidí dál).
- [x] Databáze: `gym_live(gym)`, `gym_live_set(gym, on)`, `gym_profiles.show_live`. SQL test 59.
- [x] Zásady ochrany údajů: odstavec o obsazenosti.
- Jak vyzkoušet: detail své posilovny → Teď v posilovně (s testovací posilovnou se karta ukáže až po 20 vstupech za 4 týdny).

### Účty posiloven: připomínky členům a cílené novinky (v0.61, databáze + aktualizace do telefonu, modul `clubs`)
Nápad Nezmy (16. 12. 2026): víc funkcí pro majitele posiloven, které udrží členy.
- [x] **Automatické připomínky** (Moje posilovna → Členové, nebo Režim Posilovna → Členové; jen majitel a správce):
  - **Permanentka končí**: 3 dny před koncem permanentky (časové i vstupové s datem), jen když člen nemá další, která platí déle. Výchozí zapnuto.
  - **Chybíš nám**: po 3 týdnech bez návštěvy, s nejbližší lekcí v příštích 4 dnech, kde je volné místo. Výchozí vypnuto.
  - Posílá databáze jednou denně v 10:00, každou připomínku jen jednou; v kartě je vidět, kolik jich za 30 dní odešlo.
  - Člen je vypne v Upozornění → **Připomínky z posilovny**.
- [x] **Novinka jen pro část lidí** (Moje posilovna → Novinky → **Komu**): Všichni · Jen členové · Bez permanentky · Nechodí 30 dní, u každé volby počet příjemců.
  - „Všichni“ teď dostanou i aktivní členové (dřív jen lidé s posilovnou jako svou).
  - Cílenou novinku vidí jen příjemci (v detailu posilovny a na Přehledu) a tým; ostatní ji v detailu nevidí.
  - U zveřejněných novinek tým vidí, komu šly a kolik lidí dostalo upozornění; posilovna nevidí, kdo konkrétně.
  - Ze Statistik vede řádek „N členů 30 dní nepřišlo → Napiš novinku“ rovnou na novinku pro nechodící.
- [x] Databáze: `gym_profiles.reminders`, `gym_reminder_log`, `gym_news.audience` + `recipients`, `gym_news_to`; `gym_reminders`, `gym_reminders_save`, `gym_reminders_run` (pg_cron `posilka-gym-reminders`), `gym_news_audience`, `gym_news_create(…, p_audience)`. SQL test 58.
- [x] Zásady ochrany údajů: odstavec o připomínkách a novinkách z posilovny.
- Jak vyzkoušet: Moje posilovna → Členové → Automatické připomínky; Novinky → Komu → Bez permanentky → Poslat.

### Účty posiloven: statistiky posilovny (v0.60, databáze + aktualizace do telefonu, modul `clubs`)
Nápad Nezmy (16. 12. 2026): statistiky pro majitele posiloven. Zatím zdarma pro všechny ověřené posilovny, později součást tarifu Pro.
- [x] Kde: Režim Posilovna → rozcestník **Statistiky**, nebo Moje posilovna → řádek **Statistiky** (jen ověřená posilovna). Období **7 / 30 / 90 dní**.
- [x] **Návštěvnost**: vstupy, různí lidé, změna proti předchozímu období, sloupce po dnech a tabulka **Kdy je plno** (den v týdnu × hodina; „Nejvíc plno: po kolem 18:00 · nejklidnější den: ne“).
- [x] **Členové**: aktivní, noví, odešlí, žádosti čekající na schválení; **jak často chodí** (vstupy za 30 dní: 8+, 4–7, 1–3, nepřišli) a příchody a odchody po týdnech (12 týdnů).
  - Když někdo 30 dní nepřišel, řádek **Napiš novinku** (novinka pošle upozornění lidem z posilovny).
- [x] **Permanentky** (jen majitel a správce): platné časové a vstupové, končí do 14 dní, zapsané za období, kolik vstupů šlo na permanentku; řádek „N členů bez permanentky“ vede do Členové.
- [x] **Lekce**: proběhlé termíny, obsazenost, plné termíny, náhradníci, zrušené; po lekcích obsazenost s trenérem a rada, že lekce s náhradníky by unesly víc míst. Trenér posilovny vidí **jen svoje lekce**.
- [x] **Výzvy**: kolik jich bylo, kolik lidí se zapojilo a splnilo.
- [x] Jen souhrnná čísla ze vstupů, členství, permanentek a rezervací, **žádná jména členů**, nic nového se neukládá.
- [x] Databáze: `gym_stats(gym, days)` (jedno čtení, tým posilovny). SQL test 57.
- Jak vyzkoušet: Režim Posilovna → Přehled posilovny → dole Statistiky (s testovací posilovnou jsou čísla z tvých vlastních vstupů a lekcí).

### Statistiky pro adminy (v0.59, databáze + aktualizace do telefonu)
- [x] Admin → **Statistiky**: jen souhrnná čísla z dat, která už v aplikaci jsou – žádné sledování navíc, žádné analytické služby třetích stran, žádná jména
- [x] **Aktivita**: aktivní dnes / 7 / 30 dní (aktivní = ten den něco zapsal: trénink, jídlo, voda, váha a míry, příspěvek, komentář, reakce, zpráva, jídelníček, lekce), sloupce po dnech za 30 dní, poměr DAU/MAU
- [x] **Cesta nováčka** (registrace za 30 dní): zaregistrovali se → vyplnili profil → zapsali první věc → vrátili se ve 2. týdnu
- [x] **Návratnost**: kohorty podle týdne registrace (lidé s profilem), kolik z nich bylo aktivních v 1., 2., 4. a 8. týdnu; neskončený týden = tečka
- [x] **Registrace po týdnech** (12 týdnů, kolik z nich vyplnilo profil), **části aplikace** (kolik aktivních lidí za 30 dní použilo silový / sportovní trénink, jídlo, vodu, míry, komunitu, zprávy, skupiny, jídelníček, šablony, lekce), **vypnuté moduly** a **posilovny** (ověřené, členové, příchody, rezervace a obsazenost lekcí; testovací se nepočítají)
- [x] Databáze: `admin_analytics()` (jen moderátoři, jedno čtení) a `_activity_days(od)` (nedostupné z aplikace); test `test56`
- [x] Zásady ochrany údajů: odstavec o souhrnných statistikách (oprávněný zájem), platné od 16. 12. 2026

### Účty posiloven: testovací režim (v0.58, databáze + aktualizace do telefonu, modul `clubs`)
Nápad Nezmy (16. 12. 2026): vyzkoušet správu posilovny bez IČO.
- [x] **Hlavní admin** (jen `app_admins.level = owner`, nastavuje se ručně v Supabase) vidí u neověřené posilovny řádek **Testovací režim (bez IČO)**. Je v detailu posilovny i ve formuláři převzetí.
- [x] Klepnutím je správa hned jeho, bez IČO a bez schvalování. Otevře se Moje posilovna a funguje všechno: profil, členové, permanentky, vstupy, rozvrh, výzvy, novinky, tým, Režim Posilovna.
- [x] Posilovna má místo „Ověřeno“ štítek **TEST** (v seznamech, v detailu, v Moje posilovna i v Režimu Posilovna). V oficiálním profilu je místo IČO věta o testovacím režimu.
- [x] **Ukončit testovací režim** (Moje posilovna → Profil, dole, dvě klepnutí) smaže všechna data účtu posilovny: tým, členy, permanentky, vstupy, lekce, výzvy i novinky. Posilovna se vrátí do seznamu jako dřív.
- [x] Posilovnu, kterou spravuje ověřený provozovatel, do testu vzít nejde. Běžný admin testovací režim nemá.
- [x] Databáze: `gym_profiles.test`, `admin_gym_test`, `admin_gym_test_end`; `test` v `_gym_row`, `gym_official` (+ `can_test`) a `my_gyms`. SQL test 55.
- Jak vyzkoušet: vyber libovolnou posilovnu (třeba tu, kam chodíš) → detail → Testovací režim (bez IČO).

### Účty posiloven: Režim Posilovna (v0.57, databáze + aktualizace do telefonu, modul `clubs`)
- [x] **Režim Posilovna** pro tým ověřené posilovny (majitel, správce, trenér):
  - zapíná se v Nastavení → Aplikace → Režim, řádkem **Přepnout na Režim Posilovna** v Nastavení → Profil, nebo nahoře v Moje posilovna;
  - kdo spravuje víc posiloven, přepíná je čipy nahoře;
  - volba zůstává v telefonu a posilovny si aplikace pamatuje i bez signálu.
- [x] Vlastní spodní lišta: **Přehled posilovny · Členové · Rozvrh · Nastavení**. Sportovní záložky jsou v Režimu Sportovec.
- [x] **Přehled posilovny**:
  - čísla: dnes přišlo, za 7 dní, členů;
  - velké tlačítko **Načíst kartu u vstupu**;
  - co čeká, jeden řádek na věc: žádosti o členství, **končící permanentky** (časová do 7 dní, vstupová s posledním vstupem; klepnutím na člena), pozvánky do týmu, chybějící QR posilovny, „Napiš novinku“ (když 14 dní žádná nebyla);
  - **dnešní lekce** s obsazeností, náhradníky a trenérem, **běžící výzvy** s počtem účastníků, kdo dnes přišel;
  - rozcestník správy: Profil, Členové, Rozvrh, Výzvy, Novinky, Tým, Jak nás vidí.
- [x] Trenér posilovny vidí vstupy, lekce a výzvy; žádosti, permanentky a tým jen majitel a správce.
- [x] Databáze: `gym_dashboard(gym)` – všechno jedním dotazem, nic nového se neukládá. SQL test 54.
- Jak vyzkoušet: Nastavení → Profil → Přepnout na Režim Posilovna → Přehled posilovny. Zpět na sportovce v Nastavení → Aplikace → Režim.

### Účty posiloven, fáze 6: trenér jako role (v0.56, databáze + aktualizace do telefonu, modul Trenéři)
Rozhodnutí Nezmy (15. 12. 2026): jeden účet, víc rolí. Trenér může začít hned, štítek Ověřený dostane po schválení adminem.
- [x] **Každý je sportovec**, trenérem se stává navíc: Nastavení → Profil → **Role trenéra → Stát se trenérem** (jen se zapnutým modulem Trenéři). Dostane kód pro klienty a veřejný profil.
- [x] **Režim Sportovec / Trenér** (Nastavení → Aplikace → Režim, nebo řádek v Roli trenéra):
  - Sportovec: vlastní tréninky, jídlo, odznaky, komunita;
  - Trenér: klienti, termíny, plány, výzvy pro klienty a trenérské odznaky;
  - admin má navíc Režim Admin. Volba zůstává v telefonu; trenér bez uložené volby začíná v Režimu Trenér.
- [x] Trenér může mít **vlastního trenéra** a sám být klientem; sám sobě trenérem být nemůže.
- [x] Trenérovi se počítají sportovní odznaky, úkoly a XP jako všem. Trenérské odznaky (Mentor, Plný kalendář, Vizitka, Hybatel) XP nedávají, aby byly žebříčky jen za vlastní trénink.
- [x] **Štítek Ověřený trenér**: v Roli trenéra žádost s popisem kvalifikace (licence, kurzy, praxe) → **Admin → Trenéři** → Schválit / Zamítnout s důvodem → push. Štítek je v seznamu trenérů (ověření jsou výš) a na stránce trenéra.
- [x] **Přestat být trenérem** (dvě klepnutí): klienti zůstanou bez trenéra (data se nemažou), zmizí kód, štítek i veřejný profil.
- [x] Dosavadní trenérské účty se samy převedly na sportovce s rolí trenéra (klienti, kód i profil zůstávají). Starší aplikace, která při registraci založí trenéra, dostane totéž.
- [x] Obrazovka „Účty trenérů jsou dočasně vypnuté“ zmizela: s vypnutým modulem je trenér prostě v Režimu Sportovec.
- [x] Databáze: `profiles.trainer_at`, `profiles.trainer_verified_at`, `trainer_verifications`; `trainer_become`, `my_trainer_state`, `trainer_verify_request|cancel`, `admin_trainer_requests|decide|unverify`, `switch_to_athlete` = přestat být trenérem; `leaderboard(p_as)`, `achievement_progress(p_client, p_trainer)`. SQL test 53.
- Jak vyzkoušet (modul Trenéři zapnout v Admin → Moduly): Nastavení → Profil → Stát se trenérem → aplikace přepne na Režim Trenér. Požádat o ověření → v Režimu Admin → Trenéři → Schválit. Režim přepneš v Nastavení → Aplikace.

### Účty posiloven, fáze 5: výzvy a žebříček (v0.55, databáze + aktualizace do telefonu, modul `clubs`)
- [x] **Lidé z posilovny** = její členové a ti, kdo ji mají jako svou. Jen oni se přidávají k výzvám a do žebříčku, obojí dobrovolně.
- [x] **Výzvy posilovny** vyhlašuje tým (majitel, správce i trenér) v Moje posilovna → **Výzvy**:
  - **Každý sám**: stejný cíl pro každého (např. 12 tréninků za měsíc), pořadí účastníků;
  - **Společný cíl**: všichni, kdo se přidají, sbírají dohromady (např. 500 tréninků);
  - co se počítá: tréninky, aktivní dny, jídlo, voda, bílkoviny, tuny, zátěž, minuty; délka 7 / 14 / 30 / 60 dní, začátek dnes nebo od pondělí, popis (např. odměna na baru);
  - lidé z posilovny dostanou push „Nová výzva: …“ (přepínač Novinky z mé posilovny);
  - najednou nejvýš 3 výzvy, za den nejvýš 3 nové; zrušit může ten, kdo výzvu vyhlásil, nebo majitel či správce.
- [x] **Detail výzvy**: postup (můj nebo dohromady), **Přidat se** (s upozorněním, že ostatní uvidí jméno a výsledek), pořadí účastníků, Odejít z výzvy.
  - Kdo do posilovny nepatří, uvidí, co chybí: **Tohle je moje posilovna** nebo **Stát se členem** jedním klepnutím.
- [x] **Odměna** jako u týmových výzev: splněná výzva dá **+50 XP** (výzva aspoň na 7 dní, aspoň 2 lidé). Vyhodnocuje se každou hodinu, push „Výzva posilovny splněna 🎉“.
- [x] **Žebříček posilovny** (s gamifikací): přepínač „Ukázat mě v žebříčku posilovny“, týden / měsíc, XP, tréninky, pravidelnost, zátěž, zlepšení. Vidí ho jen lidé z posilovny a tým. Kdo přestane být členem nebo si posilovnu změní, ze žebříčku zmizí.
- [x] Kde to najdeš:
  - detail posilovny → řádek **Výzvy a žebříček** (oranžový, když je nová výzva);
  - na **Přehledu** řádek „Nová výzva: …“, dokud se nepřidáš (✕ = teď ne);
  - dlaždice **Výzvy** v rozcestníku pro členy a tým.
- [x] Databáze: `gym_challenges`, `gym_challenge_members`, `gym_challenge_rewards` (XP), `gym_rankers`; čte se jen přes funkce. SQL test 52.
- Jak vyzkoušet: Moje posilovna → Výzvy → + Nová výzva → Vyhlásit. Druhým účtem (člen nebo „moje posilovna“): Přehled → Nová výzva → Přidat se. Detail posilovny → Výzvy a žebříček → Žebříček → Ano.

### Účty posiloven, fáze 4: členové a permanentky (v0.54, databáze + aktualizace do telefonu, modul `clubs`)
- [x] **Stát se členem** (detail ověřené posilovny → „Jsi tu členem?“):
  - nejdřív je vidět, **co posilovna uvidí** (jméno, přezdívka, fotka, permanentky, návštěvy, přihlášky na lekce) a co nikdy (tréninky, váha, míry, jídlo);
  - **Požádat o členství** → posilovna žádost schválí (push majiteli a správcům, členovi „Jsi členem ✓“);
  - **kód nebo QR z recepce** (Naskenovat QR nebo opsat kód) → člen hned, bez čekání.
- [x] **Členská karta** v telefonu: QR pro vstup, platné permanentky („zbývá 7 z 10“, „platí do …“) a historie návštěv. Dlaždice **Karta** v Rychlých akcích na Přehledu. Členství jde kdykoli ukončit.
- [x] **Moje posilovna → Členové** (majitel, správce; trenér jen prohlíží a zapisuje vstupy):
  - počet členů a kolik jich dnes přišlo, žádosti o členství (Přijmout / Odmítnout), hledání;
  - **QR posilovny pro nové členy**: vytvořit, sdílet, vytisknout na recepci, vyměnit za nový;
  - **detail člena**: permanentky, návštěvy, **Zapsat vstup** ručně, ukončit členství.
- [x] **Permanentky** zapisuje majitel nebo správce (posilovna je prodává po svém, platby v aplikaci nejsou):
  - **vstupová** (počet vstupů 1–500) nebo **časová** (30 / 90 / 180 / 365 dní nebo vlastní datum), název a poznámka;
  - člen dostane push „Nová permanentka“; zapsanou jde zrušit.
- [x] **Vstup u recepce** (Členové → Načíst kartu u vstupu): fotoaparát načte QR z karty člena (nebo opsaný kód):
  - zelená „Vstup OK ✓“ se zbývajícími vstupy nebo datem konce, oranžová „Už je dnes zapsaný“ (stejný člen do 10 minut), červená „Bez platné permanentky“;
  - nejdřív se použije časová permanentka, jinak se odečte jeden vstup; u posledního vstupu dostane člen push „Zbývá poslední vstup“;
  - seznam „Dnes přišli“.
- [x] Po ukončení členství posilovna údaje nevidí; po roce je smaže noční úklid (`posilka-members-purge`). Zásady ochrany soukromí doplněné.
- Jak vyzkoušet (modul `clubs` zapnutý jen pro tebe, posilovna ověřená): Moje posilovna → Členové → QR posilovny → Vytvořit kód. Druhým účtem: detail posilovny → Jsi tu členem? → kód → Souhlasím → karta. Prvním účtem: člen → Zapsat permanentku → Načíst kartu u vstupu a namířit na kartu ve druhém telefonu.

### Účty posiloven, fáze 3: rozvrh lekcí (v0.53, databáze + aktualizace do telefonu, modul `clubs`)
- [x] **Moje posilovna → Rozvrh**:
  - lekce opakované každý týden: název, popis, den, začátek, délka, kapacita, sál a kdo vede;
  - přihlašování se otevírá 1 / 2 / 7 / 14 dní předem, odhlásit se jde do začátku nebo 2 / 6 / 12 / 24 h předem;
  - termíny na 4 týdny dopředu vzniknou samy (při uložení a každou noc);
  - úprava lekce mění budoucí termíny bez přihlášek, termíny s přihláškami zůstanou;
  - lekce jde odebrat z rozvrhu a přihlášení dostanou upozornění.
- [x] Kdo lekce spravuje: majitel a správce všechny, **trenér posilovny jen svoje**. Trenér má v „Moje posilovna“ jen Rozvrh a vede své lekce.
- [x] **Detail posilovny → Rozvrh**: čipy dnů na týden (s počtem lekcí) a lekce vybraného dne:
  - čas, délka, název, trenér, sál a obsazenost „5/12“;
  - podle stavu **Přihlásit se**, **Náhradník**, **Odhlásit se** nebo „Přihlašování od …“.
- [x] **Náhradníci**: když je plno, člověk se přihlásí jako náhradník („2. v pořadí“). Jakmile se někdo odhlásí, první náhradník se posune sám a dostane push „Uvolnilo se místo ✓“.
- [x] **Detail lekce**: kdy, kdo vede, sál, obsazenost a do kdy se jde odhlásit.
  - Při přihlášení aplikace upozorní, že posilovna uvidí tvoje jméno.
  - Kdo lekci spravuje, vidí seznam přihlášených a může **zrušit termín** s důvodem; přihlášení dostanou push.
- [x] **Moje lekce** (dlaždice Lekce v rozcestníku): nadcházející přihlášky ze všech posiloven a rozvrh mé posilovny.
- [x] Na **Přehledu** je oranžový řádek s lekcí, na kterou jsem přihlášený/á v příštích 24 h.
- [x] **Připomínka 2 h před lekcí** (pg_cron každých 10 minut, každá jen jednou). Přepínač Upozornění → Lekce.
- [x] Ochrana: nejvýš 100 lekcí v rozvrhu posilovny, nejvýš 20 přihlášek dopředu na člověka. Rozvrh má jen ověřená posilovna. Termíny a přihlášky starší 90 dní se mažou.
- [x] Databáze: `gym_classes`, `class_sessions`, `class_bookings` (čtou se jen přes funkce). SQL test 50.
- [x] Docházka (přišel/nepřišel) a vstup přes QR (v0.54, v0.63)
- [x] Jednorázové akce mimo týdenní rozvrh (v0.66)

### Účty posiloven, fáze 2: tým a novinky (v0.52, databáze + aktualizace do telefonu, modul `clubs`)
- [x] **Moje posilovna** má tři části: **Profil · Novinky · Tým**. Odkazem `?tab=novinky|tym` se otevře rovnou daná část.
- [x] **Tým**: majitel zve **správce** i **trenéry**, správce zve jen trenéry.
  - Pozvaný se hledá podle přezdívky v komunitě; musí v ní být a nesmí tě mít zablokovaného.
  - Pozvaný dostane push a pozvánku přijme nebo odmítne v Nastavení → Profil. Na Přehledu se mu ukáže oranžový řádek „Pozvánka do týmu“.
  - Majitel odebírá kohokoli, správce jen trenéry a každý může tým sám opustit (dvě klepnutí).
  - Jediný majitel odejít nemůže, když se mění, zařídí to admin.
- [x] **Trenéři posilovny** jsou vidět v jejím detailu (jméno, přezdívka, odkaz na profil). Správce a celý tým vidí jen vedení posilovny.
- [x] **Novinky**: píše je majitel nebo správce **ověřené** posilovny (nadpis a text, nejvýš 3 za den).
  - Vidí je každý v detailu posilovny.
  - Lidé, kteří ji mají jako svou, dostanou push „{posilovna}: {nadpis}“ a na Přehledu řádek s novinkou (✕ = přečteno).
- [x] Novinky jde **nahlásit** a moderátor je v Admin → Nahlášení může skrýt. Smazat novinku může autor i správce (dvě klepnutí).
- [x] **Upozornění** mají dva nové přepínače: „Novinky z mé posilovny“ a „Správa posilovny“ (ověření, pozvánky).
- [x] Databáze: `gym_staff_invites`, `gym_news`. Tabulky jdou číst jen přes funkce (`gym_team`, `gym_staff_invite`, `gym_invite_answer|cancel`, `gym_staff_remove`, `gym_news_list|create|delete`, `my_gym_news`). `report_content`, `mod_queue` a `mod_resolve` znají druh `gym_news`. SQL test 49.

### Účty posiloven, fáze 1: převzetí a oficiální profil (v0.51, databáze + funkce + aktualizace do telefonu, modul **vypnutý**)
Rozhodnutí Nezmy (15. 12. 2026): jeden účet a víc rolí (sportovec + trenér + posilovna). Posilovna se ověřuje přes IČO v ARES a schvaluje ji admin. Trenér může začít bez ověření, štítek dostane po schválení. Zatím zdarma. Plán všech fází: `docs/ucty-posiloven.md` / `claude/posilka-ucty-posiloven.md`.
- [x] Nový modul **Účty posiloven** (`clubs`) pro celou aplikaci, zapíná ho vlastník v Admin → Moduly; teď je vypnutý. Potřebuje Komunitu, protože posilovny jsou v ní.
- [x] **Převzetí posilovny** třemi cestami:
  - v detailu posilovny řádek „Vlastníš nebo provozuješ ji?“,
  - v Nastavení → Profil → **Spravuji posilovnu nebo dojo** (hledání posilovny; chybějící se dá přidat),
  - formulář: vztah (majitel/ka, provozovatel/ka), **IČO** (hned se zkontroluje kontrolní číslice), kontakt pro ověření a poznámka.
- [x] **ARES**: platné IČO se samo dohledá ve veřejném rejstříku a ukáže se „Našli jsme v ARES: název, sídlo“ (u zaniklého subjektu varování). Dohledává Edge Function `ares` pro přihlášené a nic neukládá.
- [x] Žádost čeká na schválení: v detailu posilovny „Tvoje žádost čeká na schválení“ a ✕ ji zruší. Nejvýš 3 čekající žádosti.
- [x] **Admin → Posilovny → Žádosti o převzetí**:
  - zobrazí se posilovna, kdo žádá (vlastník vidí i e-mail), IČO, kontakt a poznámka, kdo ji už spravuje a jestli o ni žádá i někdo další;
  - **Ověřit v ARES** jedním klepnutím, pak **Schválit** nebo **Zamítnout** s důvodem.
  - Žadatel dostane push v jeho jazyce („Posilovna ověřena ✓“ / „Žádost zamítnuta“ s důvodem).
- [x] Po schválení má posilovna štítek **Ověřeno** (v detailu i v seznamech) a správce může upravit **oficiální profil**:
  - popis, otevírací doba, ceník, telefon, e-mail, web, Instagram, Facebook;
  - kdo jinak vidí posilovny, uvidí v jejím detailu kartu s těmito údaji, klikací kontakty a „Provozuje firma · IČO“;
  - prázdná otevírací doba a web se berou z OpenStreetMap;
  - import z OSM oficiální údaje nepřepíše, jsou uložené zvlášť.
- [x] **Moje posilovna** v rozcestníku na Přehledu a v Nastavení → Profil (správa, stav žádostí).
- [x] Databáze: `gym_claims`, `gym_staff` (owner / manager / trainer), `gym_profiles` (sloupec `plan` pro budoucí placený tarif). Tabulky z aplikace číst nejdou, všechno jde přes funkce. Kontrolu IČO (`_ico_ok`) pokrývá SQL test 48 i `npm test`.
- [x] Fáze 2: tým a novinky (v0.52)
- [x] Fáze 3: rozvrh lekcí (v0.53)
- [x] Fáze 4: členové se souhlasem, permanentky, vstup přes QR (v0.54)
- [x] Fáze 5: výzvy a žebříček posilovny (v0.55)
- [x] Fáze 6: trenér jako role (Stát se trenérem, štítek Ověřený trenér, Režim Trenér) (v0.56)
- [x] Režim Posilovna (vlastní Přehled pro recepci a správu) (v0.57)
- [ ] Před zapnutím pro všechny: obchodní podmínky pro posilovny, zpracovatelská smlouva (kvůli členům), doplněné zásady ochrany údajů, údaje provozovatele

### Přehlednější Přehled (v0.50, databáze + aktualizace do telefonu)
- [x] **Karta Dnes** nahoře: tréninky tento týden (a celkem), dnešní kalorie s pruhem k cíli a „zbývá N“, voda s pruhem, poslední váha – klepnutím na Tréninky / Jídlo
- [x] **Voda jedním klepnutím**: „+“ u vody zapíše 250 ml rovnou z Přehledu
- [x] **Vážení z Přehledu**: „+“ u váhy otevře pole s poslední váhou, „Uložit“ zapíše dnešní váhu (a přepočítá odznaky a úkoly)
- [x] Cíl ze začátku („Cíl: Dřep 120 kg“) je pod pozdravem, už ne dole na stránce
- [x] **Všechno, co čeká, má stejný krátký řádek** (ikona, nadpis, jeden řádek textu, ✕ = teď ne): žádosti o přátelství, Pochlub se přátelům, shrnutí týdne (klepnutím se rozbalí čísla), sezóna (klepnutím cíle a Přidat se), Cvič s přáteli, Zapni upozornění, Máš chytré hodinky?
- [x] **Rozcestník „Všechno v Posilce“**: dlaždice na všechno, co není ve spodní liště – Postava, Strom, Odznaky, Zprávy (s počtem nepřečtených), Přátelé, Posilovny, Plán jídel, Nákup, Cíle jídla, Tělo a cíl, Časová osa, Časovač, Pásky, Obchod; vypnutý modul svoje dlaždice nemá
- [x] Poslední trénink je jeden řádek (detail a akce po klepnutí), z aktivity přátel jen 3 nejnovější; samostatné pruhy posilovny a obchodu a tlačítko Všechny odznaky nahradil rozcestník
- [x] Přehled je o víc než třetinu kratší a pořád jen jedním dotazem: `home_summary` vrací i dnešní jídlo, vodu, cíle a poslední váhu (celá historie měření se už nestahuje); starší verze aplikace fungují dál
- [x] Oprava: nasazení funkce úklidu fotek (`supabase functions deploy … --yes`)

### Provoz (v0.49.1, databáze + GitHub) – audit kódu, dávka 4
Podle `claude/posilka-audit-2026-12-13.md` (P2-4, P2-5, P2-6, P3-8).
- [x] **Kontrola každého PR** (workflow *Kontrola – PR*): typy, lint, testy logiky, překlady, sestavení pro Android a **SQL testy** – všech 53 migrací na čistém Postgresu 17 a 41 testových souborů pravidel přístupu a funkcí (dřív jen na počítači Claude, teď v repu `supabase/tests/` + `scripts/sql-tests.sh`)
- [x] **XP po dnech v mezipaměti** (`xp_daily`): žebříčky, profily, postava, strom a peněženka už nepočítají XP z celé historie; přepočítá se jen tomu, komu se změnila data (spouštěče na tréninkách, jídle, vodě, vážení, odznacích, úkolech, výzvách, sezónách, týmových odměnách a cílech). Při 577 trénincích: zjištění XP 279 ms → 2 ms; uložení záznamu u takového člověka asi o 0,1 s delší. Pojistky: každou hodinu dopočet po proběhlých termínech, každou noc přepočet všech; testy ověřují, že mezipaměť sedí s plným výpočtem
- [x] **Úklid fotek na serveru**: každou noc se smažou fotky smazaných účtů, smazaných příspěvků a vyměněné profilové fotky (starší než den) – funkce `media-cleanup` (nasazuje ji workflow *Funkce – nasadit do Supabase*)
- [x] Závislosti: 8 „moderate“ hlášení npm audit je jen v nástrojích Expo (minimatch ve fingerprintu) a v react-native-svg (css-what pro SvgCss, který aplikace nepoužívá – postava se kreslí přes SvgXml z vlastního SVG); oprava by znamenala starší Expo, takže počkat na další SDK
- [ ] e2e testy (prohlížeč s napodobeným Supabase) také do repa a do kontroly PR

### Účty a ochrana údajů (v0.49, databáze + aktualizace do telefonu) – audit kódu, dávka 3
Podle `claude/posilka-audit-2026-12-13.md` (P1-3, P2-1, P2-2, P2-3). Rozhodnutí Nezmy (13. 12. 2026): název zůstává **Posilka**.
- [x] **Zapomenuté heslo**: na přihlášení „Zapomenuté heslo?“ → e-mail → **kód z e-mailu** + nové heslo dvakrát → rovnou přihlášený/á s „Heslo je změněné ✓“
- [x] **Změna hesla** v Nastavení → Účet
- [x] **Potvrzení e-mailu kódem**: když je v Supabase zapnuté Confirm email, po registraci přijde obrazovka **Potvrď e-mail** (kód, Poslat kód znovu); přihlášení s nepotvrzeným e-mailem pošle nový kód a ukáže stejnou obrazovku
- [x] Srozumitelné chyby: „Kód nesedí nebo už vypršel“, „Moc pokusů za sebou“, „Hesla se neshodují“
- [x] **Komunita od 15 let i v databázi**: když rok narození (Tělo a cíl) říká méně než 15, vstup do komunity se odmítne
- [x] **Ochrana osobních údajů** (i bez přihlášení: odkaz při registraci, ve vstupu do komunity a v Nastavení → Účet): správce, jaké údaje a proč, kdo je vidí, zpracovatelé (Supabase EU, Expo + Firebase, Open Food Facts, OpenFreeMap/OSM, Shoptet), jak dlouho, práva a ÚOOÚ, věk, **kontaktní místo podle DSA** a nahlašování obsahu
- [x] Přihlašovací obrazovka: „Sportovní deník“ místo „deník trenéra a klienta“
- [ ] **Doplnit údaje provozovatele** (`src/lib/operator.ts`) – do té doby zásady ukazují upozornění
- [ ] **Nastavit v Supabase**: šablony e-mailů s kódem, vlastní SMTP, pak zapnout Confirm email (návod v README)
- [ ] Zásady na veřejné adrese (Google Play ji chce), stažení vlastních dat jedním tlačítkem, právní kontrola textu (hlavně váha a míry jako údaje o zdraví)

### Postava: víc obsahu a neutrálnější vzhled (v0.48, databáze + aktualizace do telefonu)
Proč postava vypadala mužsky: tělo rostlo do „V“ (ramena až 27 proti pasu 15,5), silný krk a trapézy, hranatá čelist, rovné tmavé obočí stažené ke kořeni nosu a na hrudi kreslené prsní svaly; výchozí byla krátké vlasy a hranatý obličej.
- [x] **Postava (stavba těla)**: Vyrovnaná (výchozí – ramena jen o kousek širší než pas, slabší krk a trapézy), Útlá ramena, Široká ramena (původní „V“). Svaly rostou se stupněm u všech, jen jinými proporcemi; prsní svaly jsou u vyrovnané a útlé stavby jen naznačené
- [x] **Obličej**: Oválný (výchozí), Kulatý, Hranatý (původní); oválný a kulatý mají jemné, mírně klenuté obočí
- [x] Obojí zdarma; **dřív uložené postavy se nezmění** (kreslí se dál se širokými rameny a hranatým obličejem, dokud si je člověk nepřepne)
- [x] **Nové účesy**: S pěšinkou, Mikádo (zdarma), Kudrny (30), Copánky (50); mikádo zůstane vidět i pod kšiltovkou a kulichem
- [x] **Barvy vlasů**: Fialová (50), Platinová (60, úroveň 2)
- [x] **Oblečení**: Pruhované triko (60), Polokošile (70), Tepláková bunda (110, úr. 2), Rashguard (140, úr. 2)
- [x] **Doplňky**: Náušnice (40), Ručník přes rameno (50), Kulich s bambulí (60), Boxerské rukavice na krku (150, úr. 2)
- [x] **Pozadí**: Pláž, Hory (100, úr. 2), Ring (150, úr. 3)
- [ ] Další: pásek na kimono podle páskového stupně, rukavice MMA, víc účesů (afro puff, dredy), sezónní předměty

### Audit UI – dávka 4: doladění (v0.47.6, databáze + aktualizace do telefonu)
Podle `claude/posilka-audit-ui-2026-12-13.md` (U6, U8, U9, U11–U14).
- [x] **Pokrok**: graf má u čárkovaných linek hodnoty („90 kg“, „100 kg“), rozdíl je s jednotkou a odkdy („+30 kg · od 1. 10.“); štítek NOVÝ jen u rekordů z posledních 7 dní (beze změny)
- [x] **Malé telefony (320 px)**: v Komunitě se „+ Příspěvek“ zúží na „+“, Jídelníček / Nákupní seznam se nezalomí přes okraj
- [x] **Nastavení po částech**: Profil · Upozornění · Aplikace · Účet; odkaz `/settings?part=aplikace` otevře rovnou danou část. Obrazovky vypnutých modulů (Posilovny, Postava, Strom, Přátelé) mají tlačítko **Otevřít Části aplikace**
- [x] **Sezóna s průběhem i před přidáním**: u cílů pruh a „12 / 30“ (počítá se od začátku sezóny) a věta, že se započítá, co už máš
- [x] **Ikona stromu dovedností**: malý strom s pěti větvemi v jejich barvách (plný lístek = odemčená, sytější s úrovní) místo pruhů, které vypadaly jako načítání
- [x] **Jídlo**: „Uložit jako jídlo“ je ikona záložky v hlavičce chodu (vedle kalorií), pod chodem zůstalo jen „Přidat“
- [x] **Tah mezi záložkami** už nepřepne záložku, když posouváš řadu čipů, záložek cviků nebo barev jídla (ověřit v APK na telefonu)

### Audit UI – dávka 3: Tréninky a Přehled (v0.47.5, aktualizace do telefonu)
Podle `claude/posilka-audit-ui-2026-12-13.md` (V1, U3, U2, U4).
- [x] **Tréninky → Historie jako rychlý seznam**: jeden řádek na trénink (datum, název, cviky nebo sport; vpravo tuny nebo minuty), načítá se po 30 a další při posunu dolů (nebo „Načíst starší“); seznam vykresluje jen to, co je vidět, takže i stovky tréninků jsou plynulé
- [x] **Detail tréninku** po klepnutí: všechny cviky a série, náročnost a zátěž, technika, Opakovat, Upravit, Smazat; po úpravě zpět v detailu s „Trénink upraven ✓“
- [x] „Zapsal/a“ jen u tréninku, který zapsal někdo jiný (v seznamu „zapsal trenér“)
- [x] **Přehled: tři akce hned pod čísly** – Trénink, Sport, Jídlo (chod podle denní doby); spodní „Začít trénink“ odpadlo
- [x] **Úroveň, postava a strom v jedné kartě** (postava a strom vedle sebe)
- [x] **Splněné úkoly sbalené** do řádku „3 splněné úkoly“ (klepnutím rozbalit); čerstvě splněné zůstávají vidět
- [x] **Víc než 3 nové odznaky naráz = jeden souhrn** („Získal/a jsi 26 odznaků“, mřížka, XP celkem, Pokračovat / Zobrazit všechny) místo 26 oslav za sebou

### Audit UI – dávka 2: rychlejší načítání (v0.47.4, databáze + aktualizace do telefonu)
Podle `claude/posilka-audit-ui-2026-12-13.md` (V2, V3, V5).
- [x] **Návrat na záložku bez čekání**: obrazovka si data pamatuje minutu; znovu je načte, až když minuta uběhne, když se mezitím něco uložilo (trénink, jídlo, měření, zpráva…) nebo rozdělaný trénink změnil, nebo potažením dolů
- [x] Přepočet odznaků při návratu na Přehled jen po změně dat nebo po minutě (po uložení se přepočítá hned jako dřív)
- [x] **Přehled nestahuje celou historii tréninků**: počet tréninků, cviky s rekordem, tréninky tento týden a poslední trénink přijdou jedním malým dotazem `home_summary` (při 577 trénincích asi 0,7 kB místo 330 kB)
- [x] **Časová osa asi 10× rychlejší**: shrnutí tréninku (tuny, nové rekordy) se počítá jen pro tréninky na zobrazené stránce (při 577 trénincích 110 ms → 9–15 ms na testovací databázi, výstup stejný do řádku)

### Audit UI – dávka 1: rychlé opravy (v0.47.3, aktualizace do telefonu)
Podle `claude/posilka-audit-ui-2026-12-13.md` (U1, V4, U5, U7, U10, U15).
- [x] **Zprávy → Napsat příteli** ukazuje jen přátele, ne lidi s čekající žádostí (psát jim stejně nešlo)
- [x] **Méně dotazů při startu**: s vypnutými trenéry Přehled, Tréninky a Nastavení nenačítají termíny, žádosti trenérům ani cizí profily; Přehled bere profil z přihlášení; peněženku si postava a oslava růstu načtou jedním dotazem
- [x] Přehled: **Cviků s rekordem** (kolik cviků má rekord) a ve shrnutí týdne **Nových rekordů** (kolikrát jsi rekord překonal) – dřív se obojí jmenovalo „Rekordů“
- [x] **Datum měření čipy** (Dnes, Včera, pá 11. 12. …) jako u tréninku; starší den přes **Jiné datum**; stejné čipy sdílí trénink, sport i měření
- [x] Nastavení s vypnutými trenéry: bez pole Kontakt a bez „· klient“ u e-mailu
- [x] Tréninky → **Zátěž ⓘ**: klepnutím vysvětlení (minuty × náročnost, odhad 60 × 6, porovnání s minulým týdnem)

### Audit kódu – dávka 2: spolehlivé ukládání (v0.47.2, aktualizace do telefonu)
Podle `claude/posilka-audit-2026-12-13.md` (P1-2, P3-1, P3-4, P3-5, P3-6, P3-7).
- [x] **Po výpadku signálu se samo opakuje jen čtení** (seznam `REPEATABLE` v `src/lib/supabase.ts`) a zápisy, které napodruhé nic nezmění (nastavení, přečteno). Zpráva, skupina, výzva, inzerát, návrh posilovny ani přepínače (vybavení, zájem o parťáka) se znovu neposílají; `npm test` hlídá, že v seznamu jsou jen čtecí funkce
- [x] **Zpráva odejde jen jednou**: každá zpráva má svůj klíč; když se odeslání ztratí a pošleš ji znovu (stejný text), uloží se jen jednou a druhý nedostane dvě upozornění
- [x] Železo se nikdy neukáže v mínusu
- [x] Obrazovka při přepnutí (jiný den, jiný člověk) neukáže na chvíli stará data
- [x] Bílé barvy natvrdo nahrazené barvami motivu (odškrtnutá série, pauza, šablona); na barvách větví a vzácnosti pojmenovaná pevná barva
- [x] Lint zná Node u konfigurace a skriptů; README odpovídá dnešní aplikaci
- [ ] Zápis tréninku přes RPC `create_workout`: zatím ne – zápis do tabulky se po výpadku neopakuje a kontrolu dělá trigger z dávky 1
- [ ] Dávka 3: obnova a změna hesla, potvrzení e-mailu, kontrola věku, zásady ochrany údajů

### Zvuky (v0.47, **nové APK 0.6.1**)
Rozhodnutí Nezmy (13. 12. 2026): zvuky u časovače, pauzy, oslav i drobné zvuky rozhraní; APK hned spolu s prohlížečem. Zvuky jsou vlastní syntéza (`scripts/gen-sounds.py`), žádné cizí nahrávky.
- [x] **Kolový časovač**: gong na začátku kola, boxerský zvonec na konci kola i celého tréninku, pípnutí 3-2-1 (i v přípravě) – k vibracím
- [x] **Živý trénink**: dvě stoupající pípnutí + vibrace, když skončí pauza mezi sériemi; jemné cvaknutí při odškrtnutí série
- [x] **Oslavy**: fanfára u nového odznaku, nového rekordu, růstu postavy a čerstvě splněného úkolu
- [x] **Rozhraní**: tiché „pop“ po uložení tréninku, sportu a přidání jídla
- [x] **Nastavení → Zvuky**: zvlášť Zvuky časovačů a Zvuky oslav a rozhraní (zapnutím se přehraje ukázka); volba zůstává v telefonu
- [x] Hudbu v telefonu nepřeruší (hraje přes ni); na iPhonu respektuje tichý režim; žádné oprávnění k mikrofonu ani přehrávání na pozadí
- [ ] Hlasové odpočítávání, vlastní zvuky časovače

### Prohlížeč v aplikaci (v0.47, **nové APK 0.6.1**)
Rozhodnutí Nezmy (10. 12. 2026): e-shop zůstává na Shoptetu, ale otevírá se uvnitř aplikace.
- [x] **Koupit v e-shopu** a **web posilovny** se otevřou v prohlížeči uvnitř aplikace (Chrome Custom Tab): panel přes aplikaci s ✕, tmavá lišta s oranžovými ovládacími prvky, po zavření zpět na stejném místě
- [x] Funguje uložené přihlášení, vyplnění karty i ověření platby v bankovní aplikaci (prohlížeč přežije přepnutí do banky)
- [x] Na webu nová karta; když by modul v APK chyběl, otevře se prohlížeč telefonu jako dřív

### Modul Sporty – bojové sporty (v0.46, bez nového APK)
Nový modul `sports` (zapnutý; vypnout v Admin → Moduly nebo Nastavení → Části aplikace). Zápis sportu zůstává v základu (v0.45).
- [x] **Kolový časovač** (Tréninky → Kolový časovač, Nastavení → Bojové sporty, ze zápisu boje): předvolby Box 5×3:00/1:00, Thajský box 5×3:00/2:00, MMA 3×5:00/1:00, BJJ 6×6:00/1:00, Zápas 3×2:00/0:30, Tabata 8×0:20/0:10 nebo vlastní (kola, délka kola, pauza, příprava 10 s; poslední nastavení si pamatuje)
  - celá obrazovka v barvě fáze (kolo oranžově, pauza tmavě), velký odpočet, „Pak pauza 1:00“, ukazatel celku; pozastavit / přeskočit / ukončit
  - vibrace na začátku a konci kola a 3 s před koncem; displej během kola nezhasne; čas se počítá z hodin (neujede)
  - po skončení **Uložit jako trénink** → zápis sportu s předvyplněnými minutami a koly
- [x] **Kola a sparing** u bojových sportů: kola, minut na kolo, z toho sparing; **deník techniky** (štítky, nejčastější z minula jako rychlá volba); v historii „5 kol × 3:00 · sparing 2“ a „Technika: …“
- [x] **Pásky** (Nastavení → Bojové sporty → Pásky): BJJ (bílý – černý + proužky 0–4), judo, karate, taekwondo (pásky + dan u černého); na profilu v komunitě podle soukromí „Tréninky a rekordy“
- [x] Po tréninku BJJ / juda / karate / taekwonda bez vyplněného pásku karta „…: jaký máš pásek?“ (✕ = už nenabízet)
- [x] Hledám parťáka: nová aktivita **Sparing**
- [x] Databáze: `workouts.combat` (kontrola tvaru), `martial_belts` (jen vlastní, jen se zapnutým modulem), `person_belts` (soukromí tréninků, komunita, ne zablokovaní), `update_sport_workout(…, p_combat)`; logika časovače v `src/lib/roundTimer.ts` s testy
- [x] Zvuky gongu a zvonce (v0.47, APK 0.6.1)
- [ ] Rukavice a pásky pro postavu, větev „Bojovník“ ve stromu dovedností, boxerské kluby a dojo na mapě, pásky i pro další umění

### Sport a tréninková zátěž (v0.45, bez nového APK)
Rozhodnutí Nezmy (13. 12. 2026): Posilka i pro bojové a ostatní sporty. Krok 1 = sport v základu aplikace; bojové speciality (kola, sparing, pásky) přijdou jako modul **Sporty**.
- [x] **Tréninky → Sport** (vedle Začít trénink): 29 sportů ve skupinách **Bojové sporty** (box, kickbox, thajský box, MMA, BJJ, judo, zápas, karate, taekwondo), **Vytrvalost** (běh, kolo, plavání, chůze, turistika, veslování, lyže), **Týmové** (fotbal, hokej, basketbal, volejbal, florbal), **Ostatní** (tenis, squash/badminton, lezení, kalistenika, kruhový trénink, jóga, tanec, jiný); po výběru zůstane jen zvolený a naposledy použité + „Všechny sporty“
- [x] Kdy, **jak dlouho** (30 min – 2 h nebo vlastní minuty), **jak náročné to bylo** 1–10 (slovně: lehké … na maximum), u vytrvalosti vzdálenost, název, poznámka
- [x] **Tréninková zátěž** = minuty × náročnost (session-RPE) – ukazuje se hned při zápisu; kde údaje chybí, odhad 60 min × 6
- [x] U posilování nepovinná náročnost 1–10 (živý trénink si délku měří sám)
- [x] Tréninky → **Tento týden**: počet tréninků a zátěž proti minulému týdnu
- [x] Sportovní trénink se počítá všude jako trénink (XP, série týdnů, úkoly, postava, výzvy „tréninky“); tuny a rekordy dál jen z posilování
- [x] V historii, časové ose, feedu a na profilu: ikona sportu, „Box · 90 min · těžké (8) · zátěž 720“; **Opakovat** a **Upravit** i u sportu
- [x] Nové metriky výzev mezi přáteli a týmových výzev **Zátěž** a **Minuty**, žebříček **Zátěž** (férové pro posilování i sport); sezóny zatím jen původní metriky
- [x] Databáze: `workouts.kind / sport / rpe / distance_km`, `_workout_load`, `update_sport_workout`, `update_workout(…, p_rpe)` (stará verze aplikace funguje dál)
- [x] **Modul Sporty**: kolový časovač, kola a sparing, deník techniky, pásky, sparing parťák (v0.46)
- [ ] Zátěž a minuty v sezónách, graf zátěže po týdnech, import běhů z hodinek

### Jídelníček – nový modul (v0.44, bez nového APK)
Rozhodnutí Nezmy (12. 12. 2026): chytřejší jídelníček jako **samostatný modul** `mealplan` – **Doplň mi den**, **plán na týden**, **nákupní seznam**. Zapisování jídla zůstává vždycky; modul jde vypnout pro všechny (Admin → Moduly) i sám sobě (Nastavení → Části aplikace).
- [x] **Jídlo → Jídelníček / Nákupní seznam** (dvě tlačítka nahoře, jen se zapnutým modulem)
- [x] **Doplň mi den** (černá karta pod makry, ukáže se sama, když dnes zbývá aspoň 120 kcal nebo 12 g bílkovin): 1–3 návrhy složené z toho, co jíš (naposledy), vlastních potravin a uložených jídel v rozumných porcích (½ / 1 / 1½ obvyklé porce, nejvýš 400 g), které nejlíp dorovnají kalorie a makra a nepřešvihnou limity; když zbývá víc než na jedno jídlo (40 % kalorií), návrh je na jeden chod. Vybereš chod → **Přidat do deníku**
- [x] **Plán na týden**: týden po dnech (‹ › mezi týdny, u dne naplánované kcal), den po chodech, souhrn kcal a B / S / T proti cílům; **+ Naplánovat** = stejné hledání jako Přidat jídlo (barvy, karty, Podle mých maker – „Zbývá v plánu“), uložená jídla po porcích; **Doplň den** i pro plán; smazat 🗑; plán 60 dní dopředu a 14 dní zpět
- [x] **Snědeno ✓**: u položky plánu (dnes a dřív) nebo v Jídle u chodu karta **Podle plánu** → zapíše do deníku stejný den a chod; smazání záznamu v deníku vrátí položku do plánu
- [x] **Nákupní seznam**: **Sestavit z plánu** sečte suroviny všeho nesnědeného na příštích 7 dní (u receptů suroviny podle porcí, stejné názvy dohromady, „2× v plánu“); vlastní položky; odškrtnutí → V košíku; **Aktualizovat z plánu** nechá odškrtnuté odškrtnuté a vlastní položky beze změny; Smazat odškrtnuté; **Sdílet seznam**
- [x] Databáze: `meal_plan_items`, `shopping_items` (vidí jen autor a jen se zapnutým modulem; nejvýš 400 položek plánu, 300 na seznamu; staré plány nad 90 dní se uklidí); logika návrhů a seznamu v `src/lib/planLogic.ts` s testy
- [ ] Opakovat týden (zkopírovat plán), upozornění „máš naplánovaný oběd“, množství v kusech a balení v nákupním seznamu

### Barvy potravin a karty (v0.43, bez nového APK)
Nápad Nezmy (12. 12. 2026): potraviny rozdělené podle převažujícího makra, „jako hledat karty v MTG“. Vyhledávání zůstává (databáze má miliony výrobků), barvy ho doplňují.
- [x] **5 barev** podle podílu kalorií z maker (B a S 4 kcal/g, T 9 kcal/g – sýr s 25 g B a 30 g T je tukový): 🔴 **Bílkoviny**, 🟢 **Sacharidy**, 🔵 **Tuky** (makro dává přes polovinu kalorií), 🟡 **Vyvážené** (žádné nepřevažuje), ⚪ **Lehké** (do 50 kcal na 100 g)
- [x] **Řada barev** pod hledáním (Vše + 5 barev): klepnutím se zúží Doporučeno / Naposledy, Moje potraviny, výsledky z databáze i Uložená jídla; barva, které dnes nejvíc chybí (aspoň 20 % cíle), je obtažená s „chybí 127 g“
- [x] **Potraviny jako karty** ve dvou sloupcích: hlavička v barvě skupiny s názvem, kalorie na 100 g v kolečku („mana“), skupina, značka / porce, dole velká čísla B / S / T a odznaky z Podle mých maker
- [x] Ikonou vpravo od barev **karty ↔ seznam** (telefon si pamatuje); uložená jídla mají ikonu v barvě skupiny
- [x] Platí i v editoru receptu (bez hodnocení maker)
- [ ] Barva i u položek v jídelníčku, „sbírka“ snědených potravin

### Hledání jídla podle maker (v0.42, bez nového APK)
- [x] **Přidat jídlo → Zbývá dnes**: kolik kalorií a B / S / T zbývá do denních cílů ve vybraném dni (přes limit červeně)
- [x] Přepínač **Podle mých maker** (výchozí zapnuto, telefon si ho pamatuje): výsledky hledání, Moje potraviny i Uložená jídla se seřadí podle toho, jak sedí do dneška
  - nahoře je, co **doplní chybějící** bílkoviny a vlákninu (a sacharidy / tuky, dokud do cíle chybí): odznak „+45 g bílkovin“
  - co by **přešvihlo limit** (kalorie, sacharidy, tuky = cíl + 10 % jako u odznaku V cíli; cukry = maximum), jde níž s odznakem „přes tuky · vejde se 20 g“
  - co se nevejde ani v malé porci (30 g, u uloženého jídla ½ porce), je **schované** pod „Skryto N položek – přešvihly by limit“ (klepnutím ukázat)
  - hodnotí se obvyklá porce potraviny, jinak 100 g; chybějící údaj (–) se nepočítá ani jako doplnění, ani jako překročení
- [x] Bez hledaného textu místo Naposledy / Moje potraviny jeden seznam **Doporučeno pro dnešek**
- [x] **Porce → Po přidání zbude**: kalorie a makra, které po přidání zůstanou; rychlá volba „vejde se X g“, když se celá porce do limitu nevejde
- [x] Bez nastavených cílů jen odkaz „Nastav si denní cíle…“ (vede rovnou do Denních cílů); v editoru receptu se nehodnotí
- [x] Logika v `src/lib/foodFit.ts` s testy (`npm test`)

### Mapa posiloven a vzhled podle telefonu (v0.41, **nové APK 0.6.0**)
Rozhodnutí Nezmy (10. 12. 2026): mapa stylizovaná do vzhledu aplikace. MapLibre (open source) + podklady OpenFreeMap (zdarma, bez klíče a limitů), data © OpenStreetMap.
- [x] **Komunita → Posilovny → Mapa posiloven**: celá ČR, posilovny se při oddálení slučují do černých kroužků s počtem (klepnutím přiblíží), oranžové body, **moje posilovna** černá s oranžovým okrajem, **posilovny přátel** s černým okrajem, od přiblížení 13 i názvy
- [x] Styl mapy v barvách aplikace (teplé šedé pozadí, bílé silnice, dálnice jemně oranžové, tlumená zeleň a voda, názvy měst verzálkami), ve **tmavém režimu tmavá mapa**; úpravy stylu půjdou aktualizací bez nového APK
- [x] Klepnutí na posilovnu → karta: název, obec, moje / cvičí tu přítel, **Detail**, **Navigovat** (Mapy.cz / Google Maps)
- [x] **Kde jsem** (poloha jen na klepnutí, stačí i přibližná, nikam se neukládá): mapa přeletí k tobě a ukáže **3 nejbližší posilovny se vzdáleností**; **Celá republika** vrátí pohled
- [x] Na webu místo mapy vysvětlení (mapa je v aplikaci v telefonu)
- [x] **Vzhled → Podle telefonu**: světlý / tmavý režim se přepíná se systémem (APK od 0.6.0)
- [x] Databáze: `gyms_map()` – všechny aktivní posilovny s polohou najednou (asi 50 kB pro celou ČR), příznak moje / přítel podle soukromí
- [ ] Vlastní písmo Barlow i v popiscích mapy (podklady nabízejí Noto Sans), filtr na mapě (jen s hodnocením / vybavením), stažení mapy offline

### Posilovny (v0.40, bez nového APK) – modul Komunita
Rozhodnutí Nezmy (10. 12. 2026): seznam z **OpenStreetMap + doplnění od lidí** (schvaluje admin), moje posilovna na profilu, kdo z přátel tam cvičí, propojení s Hledám parťáka, hodnocení a vybavení. **Stylovaná mapa** (MapLibre + OpenFreeMap, barvy aplikace, tmavý režim) přijde s příštím APK.
- [x] **Komunita → Posilovny** a **Přehled** (řádek „Najdi svou posilovnu“ / „Fitness Žižkov · 2 přátelé tu cvičí“): hledání podle názvu, města i ulice bez diakritiky; bez hledání moje posilovna a posilovny, kde cvičí přátelé
- [x] **Detail posilovny**: adresa, otevírací doba a web z OSM, **Otevřít v mapách** (Mapy.cz / Google Maps v telefonu), **Tohle je moje posilovna**
- [x] **Kdo tu cvičí**: přátelé, kteří ji mají jako svou (jen podle jejich soukromí); počet lidí z Posilky až od 3
- [x] **Hodnocení** 1–5 hvězdiček (průměr a počet) a **vybavení** (rack, platforma, jednoručky nad 40 kg, stroje, kladky, kardio, funkční zóna, sprchy, sauna, parkování, nonstop, dámská zóna) – kdo má profil v komunitě, potvrdí, co tam opravdu je; číslo = kolik lidí
- [x] **Hledám parťáka tady**: výběr skupiny → inzerát s posilovnou; v detailu posilovny inzeráty ze skupin, které vidíš; u inzerátu odkaz na posilovnu; ve formuláři volba „Moje: …“
- [x] **Moje posilovna na profilu** („Cvičí v …“), v soukromí nová položka Moje posilovna (výchozí přátelé)
- [x] **Přidat chybějící posilovnu** (název, město, ulice) → čeká na schválení, do té doby ji vidí jen autor; **Admin → Posilovny**: Schválit / Zamítnout; nejvýš 3 návrhy čekají, duplicity a odkazy neprojdou
- [x] **Import z OpenStreetMap**: databáze sama stáhne posilovny v ČR (Overpass API přes pg_net), zpracuje do 10 minut, obnova 1. den v měsíci; co z OSM zmizí, schová se (hodnocení zůstávají); uvedení „© přispěvatelé OpenStreetMap“
- [x] **Obec u každé posilovny (v0.40.1)**: OpenStreetMap má město v adrese jen u třetiny posiloven; import stahuje i města a obce ČR a chybějící obec dopočítá podle polohy a velikosti obce (okraj Prahy = Praha, ne sousední vesnice). Hledání „Praha“ / „Brno“ najde všechny
- [x] **Spolehlivý import (v0.40.1)**: veřejný Overpass bývá přetížený – každých 10 minut kontrola, při chybě nový pokus za hodinu (střídá dva servery, nejvýš 12 pokusů za 2 dny); chybová stránka ani useknutá odpověď se nepoužijí; obnova, když je poslední úplný import starší než 30 dní
- [x] **Mapa** ve stylu aplikace a **posilovny v okolí** (v0.41, APK 0.6.0)
- [ ] Fotky posiloven, upozornění, když se do mé posilovny přidá přítel

### Výkon databáze (v0.39.1, jen databáze)
Podle Supabase Performance Advisor, chování aplikace se nemění (výstupy všech SQL testů stejné do řádku).
- [x] Pravidla přístupu (22) zjišťují přihlášeného uživatele jednou na dotaz místo u každého řádku (`(select auth.uid())`); u obchodu i zapnutí modulu
- [x] Indexy na 29 cizích klíčů bez indexu (rychlejší mazání účtu, dotazy podle autora / uživatele)
- [ ] Před spuštěním: Supabase Pro (zálohy, bez uspání, 250 GB přenosu, 500 živých spojení); Expo Starter, až aktualizace bude stahovat víc než 1 000 telefonů měsíčně

### Obchod Posilky – příprava (v0.39, bez nového APK, modul **vypnutý**)
Rozhodnutí Nezmy (10. 12. 2026): dropshipping e-shop na **Shoptetu**, v aplikaci jen katalog; sortiment **vybavení a doplňky stravy**. Plán, legislativa a kroky před spuštěním: `claude/posilka-eshop.md`.
- [x] Nový modul **Obchod** (`shop`): pro celou aplikaci zapíná vlastník v Admin → Moduly (teď vypnuto); každý si ho může skrýt v Nastavení → Části aplikace
- [x] Katalog v databázi `shop_products` (vybavení / doplněk stravy, kategorie, cena, sleva, fotka, odkaz do e-shopu, skladem); vidí jen přihlášení se zapnutým modulem, z aplikace se nedá měnit; teď se plní v Supabase → Table editor
- [x] **Obchod** (z Přehledu řádek „Obchod Posilky · n produktů · m ve slevě“): filtr Vše / Vybavení / Doplňky stravy, karta produktu se slevou v %, přeškrtnutou cenou a „Teď není skladem“, **Koupit v e-shopu** (odkaz s utm, žádné osobní údaje)
- [x] Doplňky stravy: štítek „Doplněk stravy“ a povinné upozornění (nenahrazuje stravu, dávkování, mimo dosah dětí); patička: nákup a reklamace podle podmínek e-shopu, železo se v obchodě nepoužívá
- [ ] Synchronizace katalogu z XML exportu Shoptetu (noční), zapnutí modulu po spuštění e-shopu
- [ ] Doporučení vybavení podle tréninku, slevový kód za splněnou sezónu

### Tmavý režim (v0.38, bez nového APK)
- [x] **Nastavení → Vzhled a jazyk → Světlý / Tmavý**: přepne celou aplikaci hned (jako jazyk), volba zůstává v telefonu i po zavření
- [x] Stejná značka: tmavé pozadí a karty, oranžová zůstává; plná tlačítka a vybrané čipy jsou v tmavém režimu světlé s tmavým textem, oranžové bloky tmavě hnědé; spodní lišta a pruh pauzy v tréninku tmavé v obou režimech; QR kódy vždy černé na bílém (kvůli čtení)
- [x] Barvy obou režimů na jednom místě (`src/theme.ts`, `setDarkColors`)
- [x] „Podle telefonu“ (v0.41, APK 0.6.0)

### Drobnosti: týden v Jídle, oslava růstu postavy (v0.37, bez nového APK)
- [x] **Jídlo → Týden** (pod jídelníčkem): kalorie za posledních 7 dní do vybraného dne, sloupec = den s počtem kcal, čárkovaná čára = cíl; oranžově den v cíli (±10 %), černě nad, světle pod; průměr za zapsané dny, kolik dní v cíli, průměr bílkovin. Klepnutím na sloupec otevřeš ten den
- [x] **Oslava růstu postavy**: když postava postoupí na vyšší stupeň, na Přehledu se jednou ukáže okno – stará postava se přelije do nové, „Stupeň 4 · Atlet“, **Pochlubit se přátelům** / Pokračovat (poprvé po aktualizaci se jen zapamatuje současný stupeň, žádná oslava za staré tréninky)
- [x] **Sdílení postavy do feedu** (modul Komunita): z oslavy nebo Moje postava → „Sdílet postavu s přáteli“; příspěvek nese snímek vzhledu, stupně a formy v okamžiku sdílení (pozdější změny ho nepřepíšou); databáze: druh příspěvku `avatar`
- [x] Tmavý režim (v0.38)

### Trénink 2.0: šablony, živý trénink, úprava (v0.36, bez nového APK)
Rozhodnutí Nezmy (10. 12. 2026): celý blok „trénink“ – šablony, živý trénink, úprava tréninku, různé váhy v sériích, odhad maxima.
- [x] **Tréninky → Začít trénink**: cviky po sériích (kg × opakování); přidaný cvik se sám předvyplní sériemi z minula („Minule: 5×5 · 110 kg · max ≈ 128,5 kg“), nabídka cviků podle toho, co cvičíš nejčastěji
- [x] **Živý trénink**: sérii odškrtneš ✓ → spustí se **pauza** (60 s / 90 s / 2 min / 3 min, +15 s, přeskočit), počítá se délka tréninku; uloží se jen odškrtnuté série. Bez odškrtnutí = zpětný zápis (uloží se všechny vyplněné)
- [x] **Různá váha v každé sérii** (60 × 10 · 70 × 8 · 80 × 5), série přidat / odebrat
- [x] **Rozdělaný trénink přežije zavření aplikace** (uložený v telefonu): v Tréninky karta „Pokračovat / Zahodit“
- [x] **Šablony** (Tréninky → Šablony): ▶ spustit jedním klepnutím (váhy z minula), upravit, smazat, + Nová, nebo „Uložit jako šablonu“ přímo z tréninku; vlastní pauza pro šablonu; nejvýš 50
- [x] **Opakovat** a **Upravit** u tréninku v historii (upravit jen co jsi sám zapsal; přepočítají se odznaky)
- [x] Historie a Přehled: série seskupené po cvicích, délka tréninku; Pokrok → Rekordy: **odhad maxima (1RM)** podle Epleyho
- [x] Databáze: `workout_templates` (vidí jen autor), `update_workout`, `workouts.duration_min`; různé váhy = víc řádků stejného cviku, takže tuny, rekordy, odznaky, XP i postava počítají správně beze změny
- [ ] Upozornění na konec pauzy, když je aplikace na pozadí; sdílení šablony ve feedu; týdenní plán (který den která šablona)

### Rostoucí postava (v0.35, bez nového APK)
Modul Gamifikace. Rozhodnutí Nezmy (9.–10. 12. 2026): postava roste se **skutečným tréninkem**, **forma** při neaktivitě opadá, nikdy podle váhy; nový styl „sportovní plakát“ (ostré tvary, tvrdé stíny, bez obrysů).
- [x] **Nová kresba** všech 70 předmětů (6 pletí, 8 účesů, 10 barev vlasů, 4 vousy, 14 oblečení, 13 doplňků, 14 pozadí) – koupené a odemčené předměty zůstávají
- [x] Postava od pasu nahoru s pažemi; **5 stupňů těla**: Začátek → Rozjezd (15 tréninků nebo 15 t) → Sportovec (50 / 75 t) → Atlet (120 / 250 t) → Legenda (250 / 600 t); rozhoduje vyšší z obou, tělo nikdy neubude
- [x] Oblečení se tělu přizpůsobí samo (ořez podle trupu a paží); od stupně 3 se rýsuje hrudník, od 4 břicho
- [x] **Forma** podle tréninků za posledních 14 dní: V plné formě (5+ – záblesky, úsměv), Normál (1–4), Po pauze (0 – zašedlé pozadí, přivřené oči, „z z“); první trénink ji vrátí
- [x] Moje postava: karta **Tělo** se stupněm, kolik chybí do dalšího (tréninky i tuny) a stav formy s radou
- [x] Ve feedu, komentářích a zprávách výřez hlavy a ramen, velká postava na profilu a v Moje postava
- [x] Ostatní vidí tvůj stupeň a formu jen se stejným soukromím jako úroveň (jinak neutrální postava); počítá databáze
- [x] Oslava při postupu na vyšší stupeň a sdílení postavy do feedu (v0.37)
- [ ] Další účesy a oblečení

### Postava a železo (v0.28, bez nového APK) – fáze 6 plánu
Modul Gamifikace. Rozhodnutí Nezmy: plochý kreslený styl, měna **železo** za XP, postava místo iniciál, když není fotka.
- [x] **Železo**: 1 za každých 10 XP (všechno, co dává XP – tréninky, úkoly, odznaky, výzvy, sezóny); utrácí se jen za vzhled, **nikdy za peníze**
- [x] **Moje postava** (Přehled pod úrovní, Odznaky, Profil a soukromí): velký náhled, části **Pleť, Účes, Barva vlasů, Vousy, Oblečení, Pozadí, Doplněk**, u každého předmětu náhled na tvé postavě
- [x] 55 předmětů: zdarma (pleť, základní účesy, barvy, trika), za železo (30–600), některé až od úrovně (číro, dres, kimono, triko Posilka, pozadí oheň/zlaté, medaile, řetěz, koruna a zlatý dres na úrovni Legenda)
- [x] U předmětu, který nemáš: „Koupit za …“, nebo kolik železa (≈ XP) chybí, nebo od které úrovně se odemkne; uložit jde jen odemčené
- [x] **Postava místo iniciál** všude v komunitě (feed, komentáře, přátelé, zprávy, profil, výzvy, žebříček), když člověk nemá fotku profilu; fotka má přednost
- [x] Databáze hlídá cenu, úroveň a zůstatek (dva nákupy naráz neprojdou); vzhled ostatních vidíš jen u lidí v komunitě, zablokovaní ne
- [ ] Sezónní a výzvové předměty (nejdou koupit), další účesy a oblečení, animace při koupi

### Sdílení receptů (v0.27, bez nového APK) – fáze 5d plánu (2. část)
- [x] **Uložené jídlo → Sdílet s přáteli** (nebo + Příspěvek → příloha **Recept**): text, fotky, komu (přátelé / všichni) jako u ostatních příspěvků
- [x] Ve feedu karta receptu: název, počet porcí, kcal a makra na porci, suroviny (prvních 5, v detailu všechny) a postup v detailu
- [x] **Uložit k sobě**: recept od přítele se jedním klepnutím přidá do tvých Uložených jídel (pak ho přidáš do jídelníčku jako svůj)
- [x] Příspěvek nese kopii receptu – pozdější úprava receptu ho nezmění; odkazy v postupu nejdou (spam); nahlášení a moderování jako u jiných příspěvků
- [ ] Hledání receptů v komunitě, oblíbené recepty

### Uložená jídla a recepty (v0.26, bez nového APK) – fáze 5d plánu (1. část)
- [x] **Stejně jako den předtím**: u prázdného chodu (třeba snídaně) oranžové tlačítko se seznamem a kaloriemi z předchozího dne – jedním klepnutím se zkopíruje
- [x] **Uložit jako jídlo**: pod každým chodem, který něco obsahuje – otevře editor s těmi potravinami, stačí pojmenovat
- [x] **Uložené jídlo / recept**: název, počet porcí (recept na celý hrnec → do jídelníčku jen tvoje porce), suroviny z hledání, skeneru, vlastních i naposledy snězených potravin, postup; kalorie a makra na porci i celý recept
- [x] **Přidat jídlo → Uložená jídla** (nahoře, naposledy použité první, hledá se i podle názvu): klepnutí → kolik porcí (½ – 3) → přidá se jako **jedna položka** s kaloriemi a makry
- [x] Upravit a smazat uložené jídlo; nejvýš 200 na člověka; vidí je jen autor
- [x] Sdílet recept ve feedu a uložit si recept od přítele (v0.27)
- [x] Týdenní přehled a graf kalorií (v0.37)

### Míry těla a časová osa (v0.25, bez nového APK) – fáze 5c plánu
- [x] **Pokrok → Míry**: pas, hrudník, boky, paže, stehno, krk a % tuku; obří číslo poslední hodnoty, rozdíl od prvního měření, graf, volba míry nahoře, tabulka „poslední · rozdíl“ všech měřených
- [x] **Přidat měření**: volba **Váha / Míry (obvody, tuk)**; vyplní se jen to, co člověk měří, stejný den se přepíše; rada, jak měřit; kontrola nesmyslných čísel (obvody v cm, tuk 2–70 %)
- [x] Míry jsou soukromé (jako váha): vidí je jen člověk sám (a jeho trenér, až se trenéři vrátí), nikde se nesdílí
- [x] **Časová osa** (Pokrok → Časová osa): tréninky (cviky, tuny, 🏆 nové rekordy), vážení s rozdílem proti minulému, míry, odznaky a nové úrovně; po měsících, od nejnovějšího, „Načíst starší“
- [x] U tréninku na časové ose ikona **sdílet** → připravený příspěvek pro přátele (jen s komunitou); odznaky a úrovně jen se zapnutou gamifikací
- [x] Všechno počítá databáze (`my_timeline`), cizí časovou osu ani míry nejde načíst
- [ ] Fotky pokroku (soukromé), připomínka měření jednou za měsíc, míry v Tělo a cíl (odhad % tuku z obvodů)

### Zprávy mezi přáteli (v0.24, bez nového APK) – fáze 5b plánu
Modul Sociální síť. Psát si můžou **jen přátelé** (rozhodnutí Nezmy), zatím jen text a emoji, jen ve dvou.
- [x] **Komunita → ikona bubliny** (vpravo nahoře) s počtem nepřečtených; číslo i na záložce Komunita dole
- [x] **Zprávy**: konverzace od nejnovější (poslední zpráva, čas, počet nepřečtených), pod tím „Napsat příteli“ pro přátele bez konverzace
- [x] **Napsat zprávu** i z profilu přítele
- [x] Konverzace: bubliny (moje oranžově vpravo), oddělení dnů, „Přečteno“ pod mou poslední zprávou, starší zprávy se načtou posunem nahoru
- [x] **Živě**: nová zpráva se objeví hned (Supabase Realtime); bez spojení se načítá každých 20 s a po návratu do aplikace
- [x] Push „jméno: text“ – jen když druhý nemá ode mě nepřečtenou zprávu z posledních 3 minut; když mám konverzaci otevřenou, upozornění se neukáže; vypnout v Upozornění → Zprávy
- [x] Podržením vlastní zprávy **Smazat zprávu** (u obou „Zpráva smazána“), podržením cizí **Nahlásit zprávu** (důvod + poznámka)
- [x] **Smazat konverzaci** u sebe (koš nahoře); druhému zůstane, s novou zprávou se zase ukáže
- [x] Po odebrání z přátel historie zůstane, ale psát nejde („Psát si můžete, jen když jste přátelé.“); zablokovaný člověk konverzaci vůbec nevidí
- [x] Moderování: nahlášená zpráva v Admin → Nahlášení i s nejvýš 10 předchozími zprávami (víc z konverzace moderátor nevidí); Skrýt = u obou „Skryto moderátorem“
- [x] Ochrana: nejvýš 30 zpráv za minutu a 1000 za den, zpráva do 2000 znaků; text zpráv se neukládá do logu upozornění; obsah zpráv jde číst jen přes funkce v databázi (Realtime posílá jen id konverzace)
- [ ] Fotky ve zprávách, sdílení tréninku nebo odznaku, skupinové konverzace

### Admin režim (v0.23, bez nového APK)
- [x] Přepínač **Režim: Sportovec ↔ Admin** v Nastavení (ukáže se jen adminům), volba se pamatuje v telefonu
- [x] V režimu Admin přibude záložka **Admin** (štít) s částmi Přehled, Nahlášení, Uživatelé, Sezóny, Moduly
- [x] Přehled: počet účtů, aktivních za 7 a 30 dní, nových, tréninků, lidí v komunitě, příspěvků, přátelství, v sezóně; otevřená nahlášení jedním klepnutím
- [x] Nahlášení: moderování se přesunulo z Nastavení sem
- [x] Uživatelé: hledání podle jména a přezdívky, profil, zablokování v komunitě a odblokování
- [x] Sezóny: založení, úprava a smazání sezóny (název a popis ve 4 jazycích, ikona, termín, 1–5 cílů) – smazat jde jen sezóna bez účastníků
- [x] **Hlavní admin** (jen jeden, nastavený přímo v databázi) navíc: vidí e-maily a hledá podle nich, jmenuje a odebírá adminy, blokuje adminy, zapíná moduly (trenéři, gamifikace, komunita) pro všechny
- [x] Hlavního admina nejde zablokovat ani mu vzít práva; admin nemůže zablokovat sám sebe
- [x] Všechno přes kontrolované funkce v databázi (`20261209110000_admin.sql`), aplikace tabulky přímo nečte

### Sezóny (v0.22, bez nového APK) – fáze 5a plánu
Modul Gamifikace. Sezóna = časově omezená výzva od Posilky se 2–3 cíli, vlastním odznakem, XP a žebříčkem.
- [x] **Zimní výzva** (8. 12. 2026 – 28. 2. 2027): 30 tréninků, 60 aktivních dní, 50 tun
- [x] **Novoroční proměna** (leden 2027): 12 tréninků, 25 aktivních dní, 20 dní se zapsaným jídlem (ukáže se 14 dní předem)
- [x] Na **Přehledu** karta běžící sezóny: dokud se nepřidáš „Přidat se k sezóně“ (✕ = tuhle už nenabízet), pak postup u každého cíle
- [x] V **Komunitě → Výzvy** nahoře sezóny (i nadcházející a nedávno skončené), počet účastníků a kolik jich splnilo
- [x] Splnění všech cílů → zvláštní odznak **Sezóna splněna** s názvem sezóny (oslava) a **+150 XP** (odznak 50 + sezóna 100)
- [x] **Sezónní žebříček**: Komunita → Žebříček → Sezóna (jen účastníci běžící sezóny)
- [x] Názvy a popisy sezón ve 4 jazycích; s vypnutou gamifikací se sezóny neukazují
- [x] Nová sezóna = řádek v `seasons` + cíle v `season_goals` (migrace nebo Supabase → Table editor), žádné nové APK
- [ ] Push při startu sezóny, sezónní tituly, rámeček sezónních odznaků (Epický)

### Vzácnost odznaků a tituly (v0.21, bez nového APK) – fáze 4b plánu
- [x] **Vzácnost**: v detailu odznaku „Má ho 12 % sportovců“ a štítek **Běžný / Vzácný / Epický / Legendární / Mýtický** (≥ 40 % / 15–40 / 5–15 / 1–5 / pod 1 %); počítá se z aktivních sportovců (aspoň 1 trénink, gamifikace zapnutá) pro každou úroveň zvlášť
- [x] Dokud je v Posilce méně než 20 aktivních sportovců, místo procent „Má ho 3 z 8 sportovců“ (procenta by klamala)
- [x] **Tituly u jména**: Odznaky → Titul u jména – vybrat jeden odemčený, nebo Žádný; zamčené se rozbalí s tím, jak je získat
- [x] 18 titulů: úrovně (Pravidelný … Legenda), nejvyšší úroveň odznaků (Neúnavný, Tunař, Lamač rekordů, Silák, Dříč, Všestranný, Mistr zápisu, Víkendový válečník), Navrátilec, Novoroční, Lovec výzev (5 splněných výzev s přáteli), Parťák (10 přátel)
- [x] Titul se ukazuje u jména v příspěvcích, na profilu a v žebříčku; odemčení i nastavení hlídá databáze; s vypnutou gamifikací se neukazuje
- [ ] Rámeček odznaku podle vzácnosti v mřížce, sezónní odznaky vždy aspoň Epické (fáze 5)

### Výzvy mezi přáteli a žebříčky (v0.20, bez nového APK) – fáze 4a plánu
Komunita má teď tři části: **Příspěvky · Výzvy · Žebříček** (Žebříček jen se zapnutou gamifikací).
- [x] **Nová výzva**: šablony (3 tréninky týdně, 20 tréninků, 30 aktivních dní, jídlo 14 dní, 10 tun) nebo vlastní; co se počítá: tréninky, aktivní dny, dny s jídlem, voda, bílkoviny, tuny; délka týden / 2 týdny / 30 dní / 6 týdnů; začátek dnes nebo od pondělí; pro přátele nebo pro všechny
- [x] **Pozvání přátel** při založení i později (push „Výzva od …“, klepnutí otevře výzvu); pozvánka nahoře oranžově, Přijmout / Odmítnout
- [x] Výzvy přátel a veřejné výzvy – přidat se jedním klepnutím
- [x] **Detail výzvy**: pořadí účastníků s fotkou, můj postup, kdo je pozvaný, odejít; autor výzvu smaže všem
- [x] Postup a splnění počítá databáze (jen v termínu výzvy); **+50 XP** za splněnou výzvu, jen když trvala aspoň 7 dní a byli v ní aspoň 2 lidé (ať nejde nahánět XP)
- [x] Ochrana: start dnes až za 30 dní, délka 3–90 dní, rozumný cíl, nejvýš 5 vlastních běžících výzev, pozvat jde jen přátele (max 30)
- [x] **Žebříček** – dobrovolný: Nikde (výchozí) / Přátelé / Celá Posilka; ostatní vidí jen jméno, přezdívku a číslo
- [x] Období tento týden / tento měsíc; kategorie **XP**, **Tréninky**, **Pravidelnost** (aktivní dny), **Zlepšení** (o kolik % víc tun za den než v minulém období – šanci má i začátečník)
- [x] Top 50 + můj řádek zvýrazněný; klepnutí otevře profil
- [x] Vzácnost odznaků a tituly (v0.21)
- [x] Sezónní výzvy od Posilky (v0.22)
- [x] Admin režim pro správu komunity a sezón (v0.23)
- [x] Zprávy mezi přáteli (v0.24)

### Fotky v příspěvcích a fotka profilu (v0.19, **nové APK 0.5.0**) – fáze 3b plánu
- [x] **Nový příspěvek**: až 4 fotky – vyfotit 📷 nebo vybrat z galerie (víc najednou), náhledy s ✕; příspěvek může být i jen fotka
- [x] Ve feedu 1 fotka velká, víc v mřížce 2 × 2; klepnutí otevře celou fotku
- [x] **Fotka profilu** (Profil a soukromí): vyfotit / z galerie (čtvercový ořez) / odebrat; ukazuje se u jména ve feedu, komentářích, hledání, přátelích a na profilu
- [x] Fotky se na telefonu zmenší (delší strana 1600 px, profil 600 px) a uloží znovu jako JPEG – **bez EXIF a polohy**
- [x] Úložiště: soukromý bucket `media` v Supabase (nejvýš 5 MB, jen JPEG/WebP); každý nahrává jen do své složky; fotku příspěvku vidí jen ten, kdo vidí příspěvek, fotku profilu lidé v komunitě; čte se přes odkazy platné 1 hodinu
- [x] Smazání příspěvku smaže i jeho fotky; smazání účtu smaže všechny tvoje fotky; moderátor vidí fotky nahlášeného příspěvku
- [x] Oprávnění: fotoaparát (už bylo kvůli QR) a fotky; mikrofon ne
- [ ] Ořez a otočení fotky v příspěvku, popisky fotek

### Komunita: příspěvky, reakce, komentáře, moderování (v0.18, bez nového APK) – fáze 3a plánu
Modul Sociální síť. **Nic se nezveřejní samo** (rozhodnutí Nezmy) – aplikace jen nabídne návrh.
- [x] Nová záložka **Komunita** (ikona lidí, za Tréninky): Přátelé / Všichni, + Příspěvek, řádek Přátelé, načítání starších
- [x] **Nový příspěvek**: text (do 1000 znaků), příloha trénink (výběr z posledních) nebo odznak, komu: **Přátelé** (výchozí) / **Všichni**
- [x] **Po tréninku** nabídka „Pochlub se přátelům“ (Přehled i Komunita): připraví návrh textu „Nohy hotovo 💪 Nový rekord: Dřep 110 kg!“, zveřejní se až tlačítkem; ✕ = tenhle trénink už nenabízet
- [x] Shrnutí tréninku (cviky, série, tuny, **nové rekordy**) počítá databáze – nejde podvádět; jeden trénink jde sdílet jednou
- [x] **Reakce** 💪 🔥 👏 🏆 🦵 (jedna na člověka, klepnutím zrušit), **komentáře** (do 500 znaků) v detailu příspěvku
- [x] Smazat vlastní příspěvek (i s reakcemi a komentáři), smazat komentář (autor komentáře i autor příspěvku)
- [x] Příspěvky člověka na jeho profilu (podle viditelnosti)
- [x] Push: reakce (jen první od člověka) a komentáře na tvoje příspěvky – vypnout v Upozornění → Reakce a komentáře
- [x] Ochrana: odkazy v příspěvcích a komentářích nejdou (spam), nejvýš 20 příspěvků a 100 komentářů za den; blokovaný člověk tvoje příspěvky ani komentáře nevidí a ty jeho
- [x] **Nahlásit** příspěvek a komentář (důvod + poznámka)
- [x] **Moderování v aplikaci**: Nastavení → Přátelé → **Nahlášení (moderátor)** – fronta seskupená podle obsahu; V pořádku / Skrýt (autor dostane upozornění s důvodem – DSA) / Zablokovat účet (zmizí z komunity, nic nesdílí)
- [x] Moderátor = řádek v Supabase → Table editor → `app_admins` (user_id = id účtu z Authentication → Users)
- [x] Fotky v příspěvcích a fotka profilu (v0.19, APK 0.5.0)
- [ ] Šablony tréninků a sdílení šablon

### Aktivita přátel a smazání účtu (v0.17, bez nového APK) – fáze 2b plánu
- [x] **Aktivita přátel na Přehledu** (pod řádkem Přátelé): posledních 5 událostí za 14 dní – trénink (název, tuny, **nový osobní rekord** 🏆) a získaný odznak; klepnutí otevře profil přítele
- [x] Jen co dovolí soukromí přítele (tréninky / odznaky), u odznaků jen když má zapnutou gamifikaci; pochvaly od trenéra a výzvy se neukazují
- [x] **Smazání účtu** (Nastavení, úplně dole): potvrzení opsáním slova SMAZAT; smaže profil a všechno navázané (tréninky, jídlo, váha, odznaky, úkoly, přátelé, nahlášení zůstanou bez jména), záznamy upozornění a chyb; tréninky zapsané někomu jinému mu zůstanou; pak odhlásí
- [x] Reakce a komentáře – u příspěvků v Komunitě (v0.18)

### Přátelé, profil v komunitě, soukromí (v0.16, bez nového APK) – fáze 2 plánu
Patří do modulu Sociální síť (od teď zapnutý pro všechny; kdo si ho vypne, zmizí z hledání a přátelé ho nevidí).
- [x] **Vstup do komunity** (Přehled → karta „Cvič s přáteli“, nebo Nastavení → Přátelé): přezdívka @jmeno (3–20 znaků, hned ukáže, jestli je volná), potvrzení **15+ a pravidel komunity** (pravidla jdou rozbalit)
- [x] **Hledání** podle přezdívky nebo jména; kdo nechce, vypne „Najdou mě podle přezdívky“ a přidat ho jde jen QR kódem / kódem z pozvánky
- [x] **Žádost o přátelství**: odeslat, zrušit, přijmout ✓ / odmítnout ✕; vzájemná žádost = rovnou přátelé; odmítnutí se odesílateli neprozradí a nejde to posílat pořád znovu; nejvýš 30 žádostí za den
- [x] **QR kód a pozvánka**: Můj profil → QR kód + 8místný kód, tlačítko Pozvat přítele (sdílení zprávy s přezdívkou a kódem); Naskenovat QR otevře profil kamaráda
- [x] **Profil člověka**: jméno, @přezdívka, popis, počet přátel, úroveň a XP, odznaky, tréninky (celkem, za 30 dní, posledních 5 s tunami), rekordy, váha (od začátku, cíl) – jen to, co dovolí soukromí; „Nesdílí s tebou: …“
- [x] **Soukromí po položkách** (Profil a soukromí): úroveň a XP, odznaky, tréninky a rekordy, váha – Všichni / Přátelé / Jen já. Výchozí: úroveň všichni, odznaky a tréninky přátelé, **váha jen já**; jídlo se nesdílí vůbec
- [x] **Blokování**: zmizí z přátel, nenajde tě, neuvidí profil, nepošle žádost; nic se mu neoznámí; seznam zablokovaných s odblokováním
- [x] **Nahlášení** s důvodem (obtěžování, nevhodný obsah, spam, falešný účet, jiné) a poznámkou; řeší se v Supabase → Table editor → `reports` (status resolved / dismissed); nejvýš 20 za den
- [x] Přehled: dokud nejsi v komunitě, karta „Cvič s přáteli“ (jde zavřít ✕); pak oranžově čekající žádosti, jinak řádek „Přátelé · n“
- [x] Push „Nová žádost o přátelství“ a „Žádost přijata“ (v jazyce příjemce, klepnutí otevře profil); vypnout v Nastavení → Upozornění → Přátelé
- [x] Databáze: všechno jen přes funkce, tabulky přátel, blokování a nahlášení nejdou z aplikace číst; SQL testy (soukromí, blokování, odmítnutí, vypnutý modul, anonym)
- [x] Aktivita přátel na Přehledu a smazání účtu (v0.17)
- [x] Fotka profilu (v0.19)

### Denní a týdenní úkoly + shrnutí týdne (v0.15, bez nového APK) – fáze 1 plánu
Patří do modulu Gamifikace (kdo ho má vypnutý, úkoly ani shrnutí nevidí).
- [x] Na Přehledu sekce **Úkoly**: každý den 3 úkoly, každý týden (od pondělí) 3 úkoly
- [x] Denní: odcvič trénink, zapiš aspoň 3 jídla, zapiš snídani, splň cíl vody, splň bílkoviny, zapiš váhu
- [x] Týdenní: tréninky tento týden (počet podle posledních 4 týdnů, 2–4), jídlo 5 dní, osobní rekord, bílkoviny 3 dny, pitný režim 4 dny, zvaž se
- [x] Úkoly se vybírají podle toho, co člověk používá: jídlo jen když zapisuje jídlo, voda a bílkoviny jen s nastaveným cílem, trénink ne den po tréninku (den volna)
- [x] Postup se počítá sám z toho, co je zapsané (žádné odškrtávání); klepnutí na úkol otevře místo, kde se splní
- [x] XP: denní úkol +15, týdenní +40; všechny 3 denní +15 navíc, všechny 3 týdenní +50 navíc (počítá se do úrovně)
- [x] Úkol splněný v posledních 15 minutách svítí oranžově „Splněno! 🎉“
- [x] **Shrnutí týdne**: v neděli od 19:00 push (tréninky, rekordy, XP), na Přehledu karta „Tvůj týden“ (neděle) / „Minulý týden“ (pondělí, úterý): tréninky, zvednuto, rekordy, dny s jídlem, XP, splněné úkoly + porovnání s týdnem předtím
- [x] Upozornění „Shrnutí týdne“ jde vypnout v Nastavení → Upozornění
- [x] Databáze: úkoly vznikají a počítají se jen přes funkci `my_quests` (přímý zápis nejde), shrnutí cizího člověka nejde načíst

### Moduly, které jdou zapnout a vypnout (v0.14, bez nového APK)
Směr: fitness tracker + gamifikace + sociální síť (plán v `claude/posilka-navrh-rozsireni.md`). Části aplikace jsou moduly:
- **Trenéři** (trenéři, klienti, termíny, žádosti, seznam trenérů, QR) – **teď vypnuto**
- **Gamifikace** (odznaky, XP a úrovně, výzvy, žebříček, připomínka série) – zapnuto
- **Sociální síť** (profily, přátelé, feed) – zapnuto (v0.16)
- [x] Vypínač pro celou aplikaci v databázi: Supabase → Table editor → `app_modules` (bez nové verze; aplikace si stav načte při otevření)
- [x] Gamifikaci a sociální síť si každý může vypnout sám: Nastavení → Části aplikace (data zůstávají, upozornění z vypnuté části nechodí)
- [x] Vypnutí trenéři: nový účet je rovnou sportovec (bez volby role a kódu trenéra); skryté Termíny, Trenéři, plán a žádosti; odznaky vázané na trenéra jen když už jsou získané; denní cíle si každý nastavuje sám
- [x] Dosavadní trenérský účet uvidí „Účty trenérů jsou dočasně vypnuté“ a může se přepnout na sportovce (jeho klienti zůstanou bez trenéra, data se nesmažou)
- [x] Databáze hlídá: při vypnutých trenérech nevznikne nový trenér, termín, žádost ani připojení k trenérovi; push upozornění jen z modulů, které má příjemce zapnuté (`module_on`)
- [x] Výzvy a žebříček bez trenéra (přátelé, celá Posilka) – v0.20

### Jazyky: čeština, angličtina, ukrajinština, ruština (v0.13, bez nového APK)
- [x] Jazyk se poprvé vezme z telefonu (jiný než cs / en / uk / ru → angličtina), přepínač **Jazyk** je v Profilu, na přihlášení a v onboardingu; změna se projeví hned
- [x] Celá aplikace přeložená (texty, odznaky, výzvy, Tělo a cíl, jídlo, hodinky, upozornění v telefonu), tvary podle počtu pro každý jazyk (1 / 2–4 / 5+, anglicky 1 / víc)
- [x] Datum, dny a měsíce, desetinná čárka / tečka, tisíce a jednotky (kg / кг, min / хв / мин…) podle jazyka
- [x] Pro ukrajinštinu a ruštinu písma Roboto a Roboto Condensed (Barlow nemá azbuku)
- [x] **Push upozornění v jazyce příjemce** (termíny, žádosti, odznaky, výzvy, připomínky) – jazyk se ukládá do profilu
- [x] Chybové hlášky z databáze se překládají v aplikaci
- [x] Výchozí cviky v jazyce aplikace; odznaky Vlastní váha a Silák poznají dřep / bench / mrtvý tah i anglicky, ukrajinsky a rusky
- [x] Hledání v Open Food Facts s názvy výrobků v jazyce aplikace
- [x] Kontrola překladů: `node scripts/i18n-check.cjs`
- [ ] Překlady by měl projít rodilý mluvčí (hlavně ukrajinština a ruština)
- [ ] E-maily ze Supabase (potvrzení registrace) jsou zatím česky – šablony se nastavují v Supabase

### Odznaky – další řada (v0.12, bez nového APK)
- [x] **11 nových odznaků klienta** (celkem 25 + 4 trenérské):
  - Trénink: **Dříč** (10 / 50 / 100 tréninků), **Návrat** (trénink po 3+ týdnech pauzy), **Silák** (nejtěžší dřep, bench nebo mrtvý tah 1× / 1,5× / 2× vlastní váhy)
  - Termíny: **Věrný** (1 / 6 / 12 měsíců u stejného trenéra; počítá se od připojení)
  - Jídlo: **Vláknina** (dny se splněnou vlákninou), **Cukr pod kontrolou** (dny pod limitem cukrů, jen dny se zapsanou aspoň polovinou kalorií), **Snídaně** (dny se zapsanou snídaní) – 7 / 30 / 100 dní
  - Tělo: **Na cestě k cíli** (25 / 50 / 100 % cesty od počáteční k cílové váze z Tělo a cíl)
  - **Skryté** (ukážou se až po získání): **Novoroční** (trénink 1. 1.), **Víkendový válečník** (víkendy s tréninkem v sobotu i v neděli 1 / 5 / 10), **Lovec výzev** (splněné výzvy 1 / 5 / 10)
- [x] Obrazovka Odznaky: sekce Skryté s počtem ještě neobjevených; karta Další odznak skryté nenabízí
- [x] Počítá databáze jako dřív (achievement_metrics = původní ukazatele + nové), oslava, XP (+50, nejvyšší úroveň +100) a push fungují i pro nové odznaky
- [x] `profiles.trainer_since` se nastaví při připojení k trenérovi (dosavadní klienti: přijatá žádost, první termín nebo trénink od trenéra)

### Tělo a cíl → kolik čeho jíst (v0.11, bez nového APK)
- [x] Obrazovka **Tělo a cíl**: pohlaví, rok narození, výška, cíl (zhubnout / udržet / nabrat svaly), počáteční a cílová váha (nepovinná), aktivita (5 úrovní s popisem)
- [x] Hned pod tím **doporučená denní potřeba**: kalorie, bílkoviny, sacharidy, tuky, vláknina, cukry max, voda + vysvětlení (bazál, výdej, kolik ubíráme / přidáváme, tempo kg za týden, za kolik týdnů k cílové váze)
- [x] Výpočet: Mifflin–St Jeor × aktivita; hubnutí −20 % (nejvýš −750 kcal, ne pod bazál ani 1 200 / 1 500 kcal), nabírání +10 % (nejvýš +300 kcal); bílkoviny 2 / 1,6 / 1,8 g na kg (při BMI nad 25 z váhy při BMI 25); tuky 27 %; voda 35 ml/kg (+0,5 l při vyšší aktivitě)
- [x] Upozornění: cílová váha pod BMI 18,5, cíl jde opačným směrem než cílová váha, do 18 let jen udržení váhy
- [x] Počítá se s posledním vážením z Pokroku; počáteční váha se při prvním zadání zapíše i jako první vážení
- [x] Uložení rovnou nastaví denní cíle v Jídle (přepínač); odznaky a výzvy za jídlo pak počítají s nimi
- [x] **Jídlo** samo nabídne „Kolik čeho potřebuješ?“, dokud nejsou cíle; tlačítko Tělo a cíl je u cílů pořád
- [x] Klient s trenérem si cíle nastaví sám, dokud mu je trenér nenastavil; pak je mění trenér
- [x] Trenér: v Denních cílech klienta vidí výpočet z údajů klienta („Použít výpočet“) a může klientovi údaje zadat sám
- [x] Profil klienta → sekce Tělo a cíl
- [ ] Graf váhy se startem a cílem, „zbývá X kg“
- [ ] Upozornit, když se váha 3 týdny nehýbe, a nabídnout přepočet

### Profil trenéra: kapacita (v0.10, bez nového APK)
- [x] Trenér si v **Upravit veřejný profil → Kapacita (max. klientů)** nastaví, kolik klientů zvládne (1–500); prázdné = bez omezení; pod polem vidí, kolik klientů má teď a kolik zbývá míst
- [x] Při plné kapacitě: v seznamu trenérů je jako „Plno“ (a filtr „přijímá“ ho schová), na jeho stránce „Trenér má teď plnou kapacitu.“, žádost ani připojení kódem / QR neprojde (hlídá databáze)
- [x] Trenér nepřijme žádost nad kapacitu (dostane vysvětlení, jak ji zvýšit); odmítnout jde vždycky
- [x] Přehled trenéra ukáže kartu **Plná kapacita · 10 / 10** s tlačítkem Upravit kapacitu; záložka Klienti ukazuje „Kapacita 7 / 10“
- [x] Volná místa jsou vidět na stránce trenéra („Volná místa: 3“)
- [x] Snížení kapacity pod současný počet nikoho neodpojí – jen nikdo nový nepřibude

### Profil trenéra: délky tréninků (v0.9, bez nového APK)
- [x] Trenér si v **Upravit veřejný profil → Délka tréninku** vybere, jaké délky dělá (30 / 45 / 60 / 75 / 90 / 120 min); nic nevybráno = jakákoli
- [x] Klient při návrhu termínu vidí jen nabízené délky (a výchozí je první z nich, když trenér nedělá 60 min); trenér taky jen své
- [x] Databáze návrh s jinou délkou odmítne („Trenér nabízí tréninky jen v délkách: 45, 60 min.“)
- [x] Délky jsou na stránce trenéra a v seznamu trenérů jde filtrovat podle délky tréninku
- [ ] Další nápady na profil: fotka, pracovní doba / volné sloty, adresa posilovny s mapou, odkazy na sociální sítě, certifikáty

### Fáze 3 dokončená, připomínky, posouvání (v0.8, bez nového APK)
- [x] **Připomínky termínů**: push oběma stranám den předem (24 h) a hodinu před potvrzeným termínem („Zítra v 18:00 trénink“, „Trénink za chvíli“); posílá databáze (pg_cron každých 5 minut); přesunutý termín se připomene znovu; v Profilu → Upozornění jde vypnout („Připomínky termínů“)
- [x] **Odznaky pro trenéry**: Mentor (3 / 10 / 25 klientů), Plný kalendář (20 absolvovaných termínů v jednom měsíci), Vizitka (vyplněný veřejný profil), Hybatel (klienti splnili 10 / 50 výzev); oslava, obrazovka Odznaky (Profil → Moje odznaky), karta Další odznak na přehledu trenéra, push „Nový odznak“ když ho způsobí klient
- [x] **Sdílení odznaku**: tlačítko Sdílet v oslavě a v podrobnostech získaného odznaku (systémové sdílení – WhatsApp, Instagram, SMS…)
- [x] **Posouvání mezi záložkami prstem** doleva / doprava (s animací posunu); svislé posouvání obsahu má přednost
- [ ] Sdílení odznaku jako obrázek (potřebuje nativní knihovnu → nové APK)

### Ladění (v0.7)
- [x] Hlášení chyb z aplikace do Supabase (`client_errors`): JS chyby, chyby vykreslení, pády nativních částí (pojistka `nativeGuard`)
- [x] Ruční workflow **Databáze – chyby z aplikace** vypíše posledních 30 chyb
- [x] Spuštění s časovými limity a záchrannými tlačítky; aktualizace se po startu jen stáhne (bez restartu), použije se při dalším spuštění
- [x] Požadavek, který visí na mrtvém spojení (třeba po přepnutí Wi-Fi ↔ data), se po 12 s zkusí znovu na novém spojení – jen když je to bezpečné (načítání, přezdívka, vstup do komunity…); nový trénink, příspěvek ani komentář se neopakuje, aby se neuložil dvakrát. Místo „Fetch request has been canceled“ hláška „Spojení trvá moc dlouho…“; vypršení se zapíše do `client_errors` (jen cesta, bez dat) (v0.20.1)

### Upozornění v telefonu (v0.7, nové APK)
- [x] **Push upozornění** posílá databáze (Supabase, rozšíření pg_net → Expo Push Service) hned po události:
  - termíny: nový návrh, potvrzení, odmítnutí, zrušení (druhé straně, s časem a místem)
  - žádosti o trénink: nová žádost (trenérovi), přijetí / odmítnutí (klientovi)
  - klientovi: pochvala od trenéra (i se zprávou), cíl splněn, nová výzva, nový odznak a splněná výzva – jen když je způsobil někdo jiný (vlastní odznak klient vidí jako oslavu v aplikaci)
  - trenérovi: klient splnil výzvu nebo získal zlatý odznak (ne o vlastních akcích)
- [x] **Připomínka série**: v neděli v 17:00, když má klient v týdnu méně než 2 tréninky („Ještě 1 trénink a série 6 týdnů pokračuje“); plánuje přímo telefon
- [x] Klepnutí na upozornění otevře správnou obrazovku (Kalendář, Odznaky, Přehled, detail klienta, zápis tréninku)
- [x] Nabídka „Zapni upozornění“ na přehledu, dokud se uživatel nerozhodne (Teď ne → zmizí)
- [x] Profil → **Upozornění**: povolení v telefonu (zapnout / otevřít nastavení telefonu) a vypínání jednotlivých druhů
- [x] Po odhlášení telefon přestane dostávat upozornění pro daný účet
- [x] Přehled odeslaných upozornění v databázi (push_log, 30 dní) kvůli ladění
- [ ] Potřebuje nastavit Firebase (google-services.json v repozitáři + klíč FCM V1 na expo.dev) – návod v README

### Chytré hodinky přes Health Connect (v0.7) – ⚠️ v APK 0.4.2 dočasně vypnuté
APK 0.4.0 a 0.4.1 s Health Connect se na testovacím telefonu (Android 13, Xiaomi) nedala nainstalovat – instalace
se zasekla bez hlášky; 0.4.2 bez Health Connect se nainstaluje. Kód zůstává (`src/lib/health.android.ts`, `HEALTH_ENABLED`),
knihovna je vyřazená z nativní části. Před vrácením: zjistit, co instalaci blokuje (oprávnění ke zdravotním datům,
alias aktivity, `<queries>`), a v Expo Go knihovnu nenačítat (chybí tam – Metro pak hlásí pád).
- [x] Propojení v Profilu → **Hodinky** nebo z nabídky „Máš chytré hodinky?“ na přehledu (Android s Health Connect, dokud nepropojeno)
- [x] Čte z Health Connect: kroky, aktivní kalorie, tep (průměr), klidový tep, spánek, cvičení (druh, délka) – data, která tam zapisuje aplikace hodinek (Garmin Connect, Samsung Health, Fitbit, Mi Fitness, Zepp, Polar…)
- [x] Když chybí Health Connect, panel nabídne instalaci; odpojení v aplikaci, oprávnění v Health Connect
- [x] Synchronizace při otevření přehledu (nejvýš jednou za 15 minut) a tlačítkem; poprvé 30 dní zpět
- [x] Karta **Z hodinek** na přehledu klienta (poslední den + průměr 7 dní), obrazovka **Aktivita** (graf kroků, dny se cvičením a zdrojem)
- [x] Trenér vidí aktivitu klienta v detailu klienta (Z hodinek → Aktivita)
- [x] Pravidla v databázi: aktivitu zapisuje jen klient sám, čte klient a jeho trenér
- [ ] Živý tep přes Bluetooth během tréninku (hrudní pás / hodinky s vysíláním tepu)
- [ ] Na iPhonu Apple Health (HealthKit)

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
- [x] Zápis: jeden formulář na cvik (název, série, opakování, kg) → „Přidat cvik“ → seznam zapsaných cviků
- [x] Výběr cviku z nabídky (výchozí cviky + všechny dříve použité), série a opakování zůstanou pro další cvik
- [x] Klepnutím na zapsaný cvik se vrátí k úpravě, křížkem se odebere; rozepsaný cvik se při uložení přidá sám
- [x] Tlačítko Uložit je pořád dole na očích, ukazuje počet cviků a stav „Ukládám…“; chyba se ukáže přímo u něj
- [x] Den tréninku: Dnes, Včera a dalších 5 dní zpět jedním klepnutím
- [x] Časový limit spojení 20 s – při špatném signálu aplikace řekne, že se nepovedlo, místo nekonečného čekání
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

### Gamifikace – fáze 3 (návrh v `claude/posilka-achievementy.md`)
- [x] Push upozornění: nový odznak, pochvala, výzva, konec série se blíží (viz Upozornění v telefonu)
- [x] Odznaky pro trenéry a sdílení odznaku (v0.8)

### Další na řadě
- [x] Jídlo: celé uložené jídlo (recept) jedním klepnutím (v0.26)
- [x] Jídlo: týdenní přehled a graf kalorií (v0.37)
- [x] Jídlo: kopírovat včerejší snídani (v0.26)
- [x] Jídlo: hledání podle zbývajících maker – co doplní, co přešvihne limit (v0.42)
- [x] Jídlo: barvy potravin podle makra a karty (v0.43)
- [x] Jídlo: plán na týden, Doplň mi den, nákupní seznam – modul Jídelníček (v0.44)
- [ ] Sdílitelný odkaz na trenéra (https), který otevře jeho stránku v aplikaci
- [ ] Hodnocení trenérů od klientů
- [ ] Fotka trenéra v profilu
- [ ] Ukazatel splnění cíle (cíl s číslem a termínem, např. dřep 100 kg do 31. 3.) – je v návrhu C
- [ ] Počet čekajících návrhů na záložce Termíny (v návrhu C oranžové číslo)
- [x] Úprava existujícího tréninku (v0.36)
- [ ] Nativní výběr data a času (kalendářový picker)
- [ ] Obnova zapomenutého hesla
- [ ] Ikona a úvodní obrazovka (splash) Posilky
- [ ] Odebrání klienta trenérem
- [ ] Statistiky: technické údaje (verze aplikace a APK, chyby podle verze) – z dat, která už máme
- [x] Statistiky posilovny pro majitele (v0.60, zatím zdarma)
- [x] Statistiky posilovny: měsíční souhrn s porovnáním a export do CSV (v0.71)
- [ ] Statistiky posilovny: tržby (až budou platby)
- [x] Posilovny: automatické připomínky členům a novinky jen pro část lidí (v0.61)
- [x] Posilovny: živá obsazenost pro členy (v0.62)
- [x] Posilovny: docházka na lekcích a pravidlo proti absencím (v0.63)
- [x] Posilovny: docházka ve statistikách (v0.64)
- [x] Posilovny: osobní tréninky s trenéry posilovny (v0.65)
- [x] Posilovny: jednorázové akce (v0.66)
- [x] Posilovny: nahlášení závady (v0.67)
- [x] Posilovny: věrnostní odměny (v0.68)
- [x] Posilovny: tréninkové plány od posilovny (v0.69)
- [x] Posilovny: samoobslužný vstup – kiosk i kód u dveří (v0.70)
- [x] Posilovny: měsíční souhrn a export do CSV (v0.71)
- [x] Posilovny: víc poboček – síť, permanentka do všech poboček, čísla za síť (v0.72)
- [x] Posilovny: rozvrh na webu posilovny (v0.73)
- [x] Posilovny: zkušební vstup pro nováčky a členové, kteří přestávají chodit (v0.77)
- [ ] Posilovny: online platby permanentek a lekcí (až budou obchodní podmínky a DPA)
- [ ] Statistiky: volitelné anonymní události používání jen se souhlasem (co lidé otevírají a kde odcházejí)

### Tréninky a plány
- [x] Šablony tréninků (v0.36)
- [ ] Opakované tréninkové plány (týdenní rozpis)
- [x] Různé váhy v jednotlivých sériích (v0.36)
- [ ] Knihovna cviků s popisem a videem
- [x] Odhad 1RM (v0.36)
- [x] Objem tréninku po týdnech (v0.79)
- [x] Komentáře trenéra k tréninku klienta (v0.74)

### Pokrok
- [x] Další měření: obvody, % tuku (v0.25)
- [ ] Fotky pokroku (Supabase Storage)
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
- [x] Permanentky a evidence zaplacených tréninků (posilovny v0.54, trenéři – balíčky v0.75)
- [ ] Více trenérů v jednom studiu
- [ ] Vydání do App Store a Google Play přes EAS (vlastní podpisový klíč, AAB)
