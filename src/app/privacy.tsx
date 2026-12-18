import { Stack } from 'expo-router';
import { Linking, Text, View } from 'react-native';
import { Flash, H2, P, Screen } from '@/components/ui';
import { fmtDate } from '@/lib/format';
import { tx } from '@/lib/i18n';
import { OPERATOR, operatorFilled } from '@/lib/operator';
import { colors } from '@/theme';

/**
 * Zásady ochrany osobních údajů a kontaktní místo podle DSA. Přístupné i bez přihlášení (registrace).
 * Text popisuje, co aplikace opravdu dělá – při změně zpracování (nová služba, nový druh údajů) upravit
 * i tady a posunout OPERATOR.effective.
 */
export default function Privacy() {
  const mail = <Text onPress={() => Linking.openURL(`mailto:${OPERATOR.email}`).catch(() => {})} style={{ textDecorationLine: 'underline', color: colors.ink }}>{OPERATOR.email}</Text>;
  const item = (t: string) => <P key={t} style={{ marginBottom: 4 }}>{'• '}{t}</P>;
  return (
    <Screen edges={['bottom']}>
      <Stack.Screen options={{ title: tx('OCHRANA ÚDAJŮ') }} />
      {!operatorFilled() && <Flash kind="warn" text={tx('Údaje provozovatele ještě nejsou doplněné. Před zveřejněním aplikace je doplníme.')} />}
      <P small muted>{tx('Platné od {date}', { date: fmtDate(OPERATOR.effective) })}</P>

      <H2>{tx('Kdo se o tvoje údaje stará')}</H2>
      <P>{tx('Správce osobních údajů je {name}, IČO {ico}, {address}.', { name: OPERATOR.name, ico: OPERATOR.ico, address: OPERATOR.address })}</P>
      <P>{tx('Kontakt:')} {mail}</P>

      <H2>{tx('Jaké údaje zpracováváme')}</H2>
      {[
        tx('Účet: e-mail a heslo (heslo jen v nečitelné, zašifrované podobě).'),
        tx('Profil: jméno, a když je vyplníš, pohlaví, rok narození, výška, cíl, přezdívka, popis, fotka a posilovna.'),
        tx('Co do aplikace zapíšeš: tréninky, sporty, jídlo, vodu, váhu a míry těla, cíle, jídelníček a nákupní seznam.'),
        tx('Hra: XP, odznaky, úkoly, postava a železo.'),
        tx('Komunita (jen když do ní vstoupíš): přátelé, příspěvky, komentáře, reakce, zprávy, skupiny, výzvy a nahlášení.'),
        tx('Správa posilovny (jen když o ni požádáš): IČO, kontakt pro ověření a údaje posilovny, které vyplníš. Údaje posilovny jsou veřejné.'),
        tx('Lekce v posilovnách (jen když se přihlásíš): přihlášky; tým posilovny u lekce vidí tvoje jméno a přezdívku.'),
        tx('Docházka na lekcích: tým posilovny zapíše, jestli jsi na lekci přišel/přišla (sama se zapíše při vstupu přes kartu). Neomluvené absence se počítají 30 dní; když to posilovna zapne, po několika absencích se nějakou dobu nepůjde přihlašovat.'),
        tx('Osobní tréninky s trenéry posilovny (jen když o trénink požádáš): termín, délka a poznámka; trenér a vedení posilovny vidí tvoje jméno a přezdívku, potvrzení, zrušení a docházku. Po 180 dnech se smažou.'),
        tx('Samoobslužný vstup: když se odbavíš sám (kiosk u vstupu nebo kód u dveří), zapíše se vstup stejně jako na recepci; obrazovka u vstupu ukáže jen tvoje křestní jméno a stav permanentky.'),
        tx('Export a měsíční souhrn: majitel a správce posilovny si mohou stáhnout seznam svých členů, vstupů a permanentek (CSV) – jako správce těchto údajů za ně odpovídají; souhrn za měsíc obsahuje jen čísla bez jmen. Ukončená členství v exportu nejsou.'),
        tx('Pobočky: když ti posilovna zapíše permanentku do všech svých poboček a přijdeš s ní do jiné pobočky stejného provozovatele, staneš se i jejím členem a ta pobočka uvidí totéž co tvoje původní (jméno, přezdívku, návštěvy, permanentky). Členství v pobočce můžeš kdykoli ukončit.'),
        tx('Rozvrh na webu: když ho posilovna zapne, je na jejím webu veřejně vidět rozvrh lekcí a akcí včetně jmen trenérů, kteří je vedou, a počtu volných míst. Jména přihlášených se nezveřejňují nikdy.'),
        tx('Komentáře k tréninkům: když máš trenéra, můžete si u tvého tréninku psát komentáře. Vidíš je ty a tvůj současný trenér; po změně trenéra je nový trenér nevidí. Trenér z tvých tréninků a jídla vidí i souhrnné upozornění (např. jak dlouho jsi necvičil/a) – nic, co by už neviděl.'),
        tx('Programy na víc týdnů: tvoje programy (dny, váhy, postup) vidíš ty a tvůj současný trenér, který ti je může i posílat. Program je tvůj – můžeš ho upravit i smazat.'),
        tx('Balíčky tréninků: když ti trenér zapíše balíček, ukládáme počet tréninků, cenu, zaplacené částky a odečtené tréninky (i automaticky po proběhlém termínu). Vidíš je ty a trenér, který je zapsal; platí se mimo aplikaci.'),
        tx('Věrnostní odměny posilovny: z tvých zapsaných vstupů se počítá postup a vznikají poukazy; tým posilovny vidí tvoje poukazy, když je uplatňuje.'),
        tx('Nahlášené závady v posilovně (jen když nějakou nahlásíš): co nefunguje a podrobnosti; tým posilovny vidí tvoje jméno, ostatní jen hlášení. Vyřízená hlášení se po 180 dnech smažou.'),
        tx('Členství v posilovně (jen s tvým souhlasem): permanentky a návštěvy. Posilovna je vidí a odpovídá za ně; Posilka je pro ni jen uchovává. Po ukončení členství je posilovna nevidí a po roce se smažou.'),
        tx('Výzvy a žebříček posilovny (jen když se přidáš): lidé z posilovny vidí tvoje jméno, přezdívku a výsledek ve výzvě nebo v pořadí.'),
        tx('Připomínky a novinky z posilovny: když je posilovna zapne, pošleme ti upozornění, že ti končí permanentka nebo že jsi dlouho nepřišel/la, a novinky jen pro některé členy (třeba bez permanentky). Posilovna vidí jen počet příjemců, ne kdo to je. Vypneš je v Upozornění.'),
        tx('Zkušební vstup a „Přestávají chodit“: když si v posilovně vezmeš zkušební vstup, staneš se jejím členem (stejný souhlas jako u členství) a posilovna uvidí, jestli jsi přišel/přišla a jestli sis pak koupil/a permanentku; že jsi zkoušku měl/a, si pamatujeme rok. Z tvých návštěv posilovna uvidí, když jsi dřív chodil/a pravidelně a teď ne, a může ti poslat upozornění „Chybíš nám“ (nejvýš jednou za 14 dní; vypneš ho v Upozornění).'),
        tx('Obsazenost posilovny: z návštěv počítáme, kolik lidí je teď v posilovně a kdy tam bývá plno. Ukazujeme jen zaokrouhlená čísla bez jmen a pod 3 lidi jen „skoro prázdno“.'),
        tx('Role trenéra (jen když si ji zapneš): veřejný profil trenéra, který vidí všichni přihlášení, a žádost o štítek Ověřený trenér s popisem kvalifikace – ten vidí jen admini Posilky.'),
        tx('Technické údaje: token pro upozornění v telefonu a záznamy chyb aplikace (bez obsahu tvých zápisů).'),
      ].map(item)}

      <H2>{tx('Proč je zpracováváme')}</H2>
      <P>{tx('Hlavně proto, aby ti aplikace fungovala – to je smlouva mezi námi, když si vytvoříš účet (čl. 6 odst. 1 písm. b GDPR). Váhu, míry a jídlo zapisuješ sám a používáme je jen pro tvoje přehledy a výpočty.')}</P>
      <P>{tx('Záznamy chyb a ochranu proti zneužití (limity, moderování komunity) děláme z oprávněného zájmu na bezpečném provozu (čl. 6 odst. 1 písm. f GDPR).')}</P>
      <P>{tx('Abychom věděli, co v aplikaci funguje, počítáme z toho, co už v ní je, souhrnná čísla (kolik lidí je aktivních, kolik se jich vrací, které části používají). Admini vidí jen počty, nikdy jména ani obsah zápisů. Nic navíc nesledujeme a nepoužíváme analytické služby třetích stran (oprávněný zájem, čl. 6 odst. 1 písm. f GDPR).')}</P>
      <P>{tx('Údaje neprodáváme a nepoužíváme je k reklamě.')}</P>

      <H2>{tx('Kdo je uvidí')}</H2>
      <P>{tx('Svoje údaje vidíš ty. V komunitě ostatní uvidí jen to, co povolíš v Profilu a soukromí – váha je ve výchozím stavu jen pro tebe a jídlo se nesdílí nikdy. Moderátoři uvidí obsah, který někdo nahlásí.')}</P>

      <H2>{tx('Kdo nám pomáhá')}</H2>
      {[
        tx('Supabase – databáze, přihlášení a fotky; servery v EU (Irsko).'),
        tx('Expo a Google Firebase – doručení upozornění do telefonu.'),
        tx('Open Food Facts – hledání potravin; posílá se jen hledaný text nebo čárový kód.'),
        tx('OpenFreeMap a OpenStreetMap – mapa posiloven; poloha se nikam neukládá.'),
        tx('Shoptet – e-shop, jen když ho sám otevřeš.'),
        tx('ARES (Ministerstvo financí) – ověření IČO u žádosti o správu posilovny; posílá se jen IČO.'),
      ].map(item)}
      <P small muted>{tx('Když služba zpracovává údaje mimo EU, děje se to se zárukami podle GDPR.')}</P>

      <H2>{tx('Jak dlouho')}</H2>
      <P>{tx('Dokud máš účet. Když účet smažeš (Nastavení → Účet), smaže se se vším, co jsi zapsal. Záznamy chyb a odeslaných upozornění mažeme po 30 dnech.')}</P>

      <H2>{tx('Tvoje práva')}</H2>
      <P>{tx('Můžeš chtít přístup ke svým údajům, jejich opravu, výmaz, omezení, přenesení nebo vznést námitku. Napiš nám na kontakt výše; většinu zvládneš i sám v aplikaci. Když nebudeš spokojený, můžeš si stěžovat u Úřadu pro ochranu osobních údajů (www.uoou.gov.cz).')}</P>

      <H2>{tx('Věk')}</H2>
      <P>{tx('Komunita (profil, přátelé, příspěvky, zprávy) je od 15 let.')}</P>

      <H2>{tx('Kontaktní místo a nahlášení obsahu')}</H2>
      <P>{tx('Pro úřady i uživatele (nařízení o digitálních službách, DSA):')} {mail} {tx('– píšeme česky a anglicky.')}</P>
      <P>{tx('Nevhodný příspěvek, komentář, zprávu nebo účet nahlásíš přímo v aplikaci. Když obsah skryjeme, autor dostane upozornění s důvodem.')}</P>

      <View style={{ height: 24 }} />
    </Screen>
  );
}
