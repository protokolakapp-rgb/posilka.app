# Posilka – přehled funkcí

Aplikace pro osobní trenéry a jejich klienty: sledování pokroku v tréninku a domlouvání termínů.

Verze: **v0.1 – klikatelný prototyp** (jen frontend, data v prohlížeči)

---

## ✅ Hotovo (v0.1)

### Obecné
- [x] Dvě role: **trenér** a **klient**, každá má vlastní přehled a navigaci
- [x] Demo přihlášení výběrem uživatele + přepínání uživatelů
- [x] Ukázková data (1 trenér, 3 klienti, tréninky, měření, termíny)
- [x] Ukládání do `localStorage` (data přežijí obnovení stránky)
- [x] Záloha: export do JSON a import zpět, obnovení ukázkových dat
- [x] Mobilní rozhraní (tmavý motiv, spodní navigace, velká tlačítka)
- [x] Čeština v celém rozhraní, česká data a desetinná čárka

### Trenér
- [x] Přehled: počet klientů, potvrzené termíny, návrhy čekající na reakci, tréninky za posledních 7 dní
- [x] Seznam klientů (cíl, poslední trénink, další termín)
- [x] Přidání nového klienta (jméno, cíl, kontakt)
- [x] Detail klienta se záložkami: Přehled / Tréninky / Pokrok / Termíny / Plán
- [x] Psaní tréninkového plánu a úprava cíle klienta (klient ho vidí na svém přehledu)
- [x] Zápis tréninku za klienta

### Klient
- [x] Přehled: cíl, příští trénink, návrhy termínů, plán od trenéra, poslední trénink
- [x] Vlastní zápis tréninků
- [x] Stránka „Můj pokrok“

### Tréninky
- [x] Zápis tréninku: datum, název, cviky (série × opakování × kg), poznámka
- [x] Našeptávání názvů cviků
- [x] Přidávání a odebírání řádků cviků
- [x] Upozornění na **nový osobní rekord** po uložení
- [x] Mazání tréninku (s potvrzením druhým klepnutím)
- [x] U každého tréninku je vidět, kdo ho zapsal (trenér/klient)

### Pokrok
- [x] Graf vývoje maximální váhy ve zvoleném cviku
- [x] Tabulka osobních rekordů po cvicích
- [x] Měření tělesné váhy + graf

### Termíny
- [x] Trenér navrhuje termín klientovi, klient žádá o termín trenéra
- [x] Druhá strana termín **potvrdí / odmítne**
- [x] Stažení vlastního návrhu, zrušení potvrzeného termínu
- [x] Stavy: čeká na potvrzení / potvrzeno / odmítnuto / zrušeno / proběhlo
- [x] Upozornění na **kolizi** s jiným potvrzeným tréninkem trenéra
- [x] Kalendář nadcházejících termínů po dnech (Dnes, Zítra, …) + historie
- [x] Počítadlo čekajících návrhů ve spodní navigaci

---

## 🗓 Plánováno

### Další verze (v0.2 – skutečné účty)
- [ ] Backend a databáze (např. Supabase / Firebase), skutečná registrace a přihlášení
- [ ] Pozvání klienta trenérem přes odkaz nebo e-mail
- [ ] Data sdílená mezi trenérem a klientem v reálném čase
- [ ] Úprava existujícího tréninku (zatím jen smazat a zapsat znovu)

### Tréninky a plány
- [ ] Šablony tréninků a opakované tréninkové plány (týdenní rozpis)
- [ ] Různé váhy v jednotlivých sériích
- [ ] Knihovna cviků s popisem a videem
- [ ] Odhad 1RM a objem tréninku (série × opakování × kg)
- [ ] Komentáře trenéra k tréninku klienta

### Pokrok
- [ ] Další měření: obvody, % tuku, fotky pokroku
- [ ] Porovnání období, cíle s termínem a ukazatel splnění

### Termíny
- [ ] Dostupnost trenéra (volné sloty) a rezervace klientem jedním klepnutím
- [ ] Opakované termíny (každé úterý 17:00)
- [ ] Týdenní kalendářní pohled
- [ ] Připomínky (push / e-mail / SMS)
- [ ] Export do Google / Apple kalendáře (.ics)

### Ostatní
- [ ] PWA – instalace na plochu telefonu, offline režim
- [ ] Chat trenér ↔ klient
- [ ] Permanentky a evidence zaplacených tréninků
- [ ] Více trenérů v jednom studiu
