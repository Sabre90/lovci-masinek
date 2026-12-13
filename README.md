# Lovci mašinek

Pozor: klíče v `localStorage` mají kvůli starším instalacím předponu `vindobona_`. Neměnit, jinak by se dětem ztratila uložená alba.

Hra pro rodiny s dětmi: jeďte za skutečnými historickými vlaky v Česku, „chyťte“ je na místě a doplňte si album známek.

Živá verze: https://sabre90.github.io/lovci-masinek/

## Pravidla dat (od 12. 12. 2026)

- **Vzácnost se neurčuje ručně**, plyne z dostupnosti: `permanent` = běžná, `seasonal` a `byArrangement` = vzácná, `eventOnly` = legendární. `tools/check-data.py` hlásí, když to nesedí.
- **Tratě mají zastávky.** Výletní vlaky (rychlíky, motoráčky, úzkokolejky) mají pole `stops` se seznamem stanic. Chytit je jde do 300 m od kterékoli z nich, nejen na konečné. Souřadnice stanic jsou z veřejných jízdních řádů CIS JŘ (GTFS export v repozitáři tangero/jizdni-rady-czech-republic).
- **Kontrola před vydáním:** `python3 tools/check-data.py`. Běží i automaticky na GitHubu při každém pushi a pull requestu.

## Kdy se dá chytat (od 12. 12. 2026)

Mašinku jde chytit, jen když tam opravdu je. Hlídá to `js/schedule.js` (testy: `node tools/test-schedule.js`):

- **Místa s polem `hours`** jdou chytit jen v uvedených časech. Pravidlo je `{ "from": "04-01", "to": "10-31", "days": [6, 7], "holidays": true, "time": "09:00-17:00" }`. `from`/`to` je sezóna (MM-DD, opakuje se každý rok, nevyplněno = celý rok), `days` dny v týdnu 1 = pondělí až 7 = neděle (nevyplněno = denně), `holidays` přidá státní svátky včetně Velikonoc, `closed` zavřené dny (MM-DD). Ke každému `hours` patří `hoursSource` (odkud) a `hoursChecked` (kdy ověřeno). Kontrola varuje, když je ověření starší než ~13 měsíců.
- **Akce z `events.json`** otevírají okno hodinu před začátkem až hodinu po konci. `time` je `"10:00-16:00"` (od–do) nebo `"10:05"` (odjezd, počítá se 3 h provozu). Bez `time` platí 9–17 (tedy 8–18 s rezervou) a appka čas označí jako orientační. Vícedenní akce mají `endDate`. Při akci se chytá na místě akce (`lat`/`lon`), jinak u místa a na jeho zastávkách.
- **Místa bez `hours`** dostanou náhradní orientační dobu: `permanent` a `byArrangement` denně 9–17, `seasonal` soboty, neděle a svátky od dubna do října 9–17, `eventOnly` jen při akcích. Appka u nich dítěti řekne, že čas je orientační.
- Mimo čas appka ukáže „Teď tu nic nejede / Teď je tu zavřeno, přijď v sobotu v 10:00“. Pro test času jde přidat `?now=2027-05-01T10:00`.
- Pomníkové lokomotivy a volně přístupné venkovní expozice mají `hours` 6–22 denně.
- U tratí z kalendáře KŽC (sezóna 2026) jsou ověřené dny, hodiny jsou orientační (8–19). Až vyjde kalendář 2027, je dobré dny zkontrolovat.

## Chycení s fotkou i bez

Chytit jde dvěma způsoby, oba platí jen na místě a ve správný čas: „Vyfotit a chytit“ nebo „Chytit bez fotky“ (pro ty, kdo nechtějí fotit, známka pak zůstane kreslená). Tlačítko s fotkou otevře foťák telefonu, fotka se zmenší (max 1024 px, JPEG) a uloží jen v telefonu do IndexedDB (`js/photos.js`). V albu pak nahradí kreslenou mašinku. Fotka se nijak nevyhodnocuje, důkaz je poloha a čas. `LM_PHOTOS.setBackend()` umožní později přidat cloud.

## Kalendář akcí a nová místa: týdenní aktualizace

Pořadatelé nevydávají termíny jednou za rok, ale průběžně, a občas přibude i nové muzeum, depo nebo výletní vlak. Proto data každý čtvrtek v 10:23 projde automatická úloha v Claude („Lovci mašinek – týdenní kalendář akcí a nová místa“):

1. **Akce:** projdou se zdroje ([ČD nostalgické vlaky](https://www.cd.cz/cs/e-shop/nostalgicke-vlaky/default.htm), [KŽC kalendář](https://kzc.cz/), [Hravé stroje – kalendář parních vlaků](https://www.hravestroje.cz/kalendar-dopravnich-akci/kalendar-parnich-vlaku/), [Valenta Rail](https://valenta-rail.cz/nostalgicke-vlaky/) a weby spolků z `locations.json`). Do `data/events.json` se přidají akce na příštích zhruba 6 měsíců (každá se zdrojem), prošlé akce se smažou.
2. **Nová místa:** úloha hledá nová železniční muzea, depa, úzkokolejky, výletní vlaky a pomníkové lokomotivy v Česku. Místo přidá jen po ověření: konkrétní stránka zdroje, která místo popisuje, souřadnice (u tratí zastávky z CIS JŘ GTFS), stav a vzácnost podle pravidel výše, otevírací doba s `hoursSource`, pokud ji zdroj uvádí. Co nejde ověřit, se nepřidá, jen se zmíní ve shrnutí. Stejně tak se smaže místo, které prokazatelně skončilo.
3. `tools/check-data.py` a `node tools/test-schedule.js` musí projít. Kontrola hlásí, když na příští 3 měsíce zbývají méně než 3 akce.
4. Když kontrola projde, změna jde rovnou do `main` a appka se sama nasadí. Nic se neschvaluje. Když se týden nic nezměnilo, nic se necommituje.

## Instalace do telefonu

Appka běží z GitHub Pages na https://sabre90.github.io/lovci-masinek/ (HTTPS je pro instalaci PWA nutné). V telefonu otevřít adresu v Safari / Chrome a zvolit „Přidat na plochu“.

## Jak to funguje

- Čisté HTML/CSS/JS bez backendu a bez build kroku, nasazené jako statická PWA. Funguje i offline.
- Album se ukládá v telefonu (`localStorage`). Volitelně se rodič může přihlásit (Google, e-mail, Apple, Seznam) a album se zálohuje do Firebase a synchronizuje mezi zařízeními, viz [docs/prihlaseni.md](docs/prihlaseni.md). Bez vyplněného `js/cloud-config.js` se nic nikam neposílá.
- Chytit jde mašinku jen do 300 m od místa (`CATCH_RADIUS_KM` v `js/app.js`) a jen v čase, kdy tam opravdu je (viz výše). U tratí platí kterákoli zastávka ze `stops`, u akcí i místo konání.
- Vzhled: tištěná jízdenka a album známek. Ploché barvy, černé obrysy, písmo Zilla Slab (OFL) přibalené v `fonts/`, světlý i tmavý režim.

## Spuštění na počítači

```
python3 -m http.server 8000
```

Pak otevřít http://localhost:8000. Polohu jde pro test podvrhnout parametry, např. NTM Praha: `http://localhost:8000/?lat=50.0976&lon=14.4248`.

## Úpravy dat

`admin.html` (např. http://localhost:8000/admin.html) je lokální editor míst a akcí. V Chrome/Edge ukládá rovnou do souborů v `data/`. V appce pro rodiny není odkazovaný.

## Struktura

- `index.html`, `css/style.css`, `js/app.js` – appka
- `js/schedule.js` – kdy se dá chytat (otevírací doby, sezóny, akce), `tools/test-schedule.js` – jeho testy
- `js/photos.js` – fotky úlovků v telefonu
- `js/cloud.js`, `js/cloud-config.js` – volitelné přihlášení rodiče a záloha alba (Firebase), načítá se jen po vyplnění konfigurace
- `firestore.rules` – pravidla Firestore (každý účet vidí jen své `albums/{uid}`)
- `tools/seznam-worker/` – Cloudflare Worker pro přihlášení přes Seznam
- `data/locations.json` – 74 ověřených míst (muzea, depa, úzkokolejky, výletní vlaky, pomníkové lokomotivy)
- `data/events.json` – termíny akcí pro jízdní řád
- `tools/check-data.py` – kontrola dat, běží i v GitHub Actions
- `manifest.webmanifest`, `sw.js`, `icons/`, `fonts/` – instalace do telefonu a offline režim
- `admin.html` – lokální editor dat

## Co dál

- U míst s poznámkou `verifyNote` je něco k ověření (např. Depo Turnov, Depo Praha-Vršovice, pomník v Nymburce mají jen přibližnou polohu, muzeum v Nové Bystřici možná nefunguje).
- Rozpoznávání vlaku z fotky by potřebovalo backend. Zatím odloženo.
- Otevírací doby zatím nemá 56 míst (běží na náhradní době). Doplňovat postupně, hlavně muzea a úzkokolejky.
