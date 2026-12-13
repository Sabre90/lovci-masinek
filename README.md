# Lovci mašinek

Pozor: klíče v `localStorage` mají kvůli starším instalacím předponu `vindobona_`. Neměnit, jinak by se dětem ztratila uložená alba.

Hra pro rodiny s dětmi: jeďte za skutečnými historickými vlaky v Česku, „chyťte“ je na místě a doplňte si album známek.

Živá verze: https://sabre90.github.io/lovci-masinek/

## Pravidla dat (od 12. 12. 2026)

- **Vzácnost se neurčuje ručně**, plyne z dostupnosti: `permanent` = běžná, `seasonal` a `byArrangement` = vzácná, `eventOnly` = legendární. `tools/check-data.py` hlásí, když to nesedí.
- **Tratě mají zastávky.** Výletní vlaky (rychlíky, motoráčky, úzkokolejky) mají pole `stops` se seznamem stanic. Chytit je jde do 300 m od kterékoli z nich, nejen na konečné. Souřadnice stanic jsou z veřejných jízdních řádů CIS JŘ (GTFS export v repozitáři tangero/jizdni-rady-czech-republic).
- **Kontrola před vydáním:** `python3 tools/check-data.py`. Běží i automaticky na GitHubu při každém pushi a pull requestu.

## Kalendář akcí: čtvrtletní aktualizace

Pořadatelé nevydávají termíny jednou za rok, ale průběžně, takže kalendář se doplňuje každé čtvrtletí (1. ledna, dubna, července a října):

1. Projdou se zdroje: [ČD nostalgické vlaky](https://www.cd.cz/cs/e-shop/nostalgicke-vlaky/default.htm), [KŽC kalendář](https://kzc.cz/), [Hravé stroje – kalendář parních vlaků](https://www.hravestroje.cz/kalendar-dopravnich-akci/kalendar-parnich-vlaku/) a weby spolků z `locations.json`.
2. Do `data/events.json` se přidají akce na příštích zhruba 6 měsíců (každá se zdrojem), prošlé akce se smažou.
3. `tools/check-data.py` musí projít a hlásí, když na příští 3 měsíce zbývají méně než 3 akce.
4. Když kontrola projde, změna jde rovnou do `main` a appka se sama nasadí. Nic se neschvaluje.

Tohle dělá automatická čtvrtletní úloha v Claude: projde zdroje, upraví data, spustí kontrolu a sama změnu sloučí do `main`.

## Instalace do telefonu

Appka běží z GitHub Pages na https://sabre90.github.io/lovci-masinek/ (HTTPS je pro instalaci PWA nutné). V telefonu otevřít adresu v Safari / Chrome a zvolit „Přidat na plochu“.

## Jak to funguje

- Čisté HTML/CSS/JS bez backendu a bez build kroku, nasazené jako statická PWA. Funguje i offline.
- Album se ukládá v telefonu (`localStorage`). Volitelně se rodič může přihlásit (Google, e-mail, Apple, Seznam) a album se zálohuje do Firebase a synchronizuje mezi zařízeními, viz [docs/prihlaseni.md](docs/prihlaseni.md). Bez vyplněného `js/cloud-config.js` se nic nikam neposílá.
- Chytit jde mašinku jen do 300 m od místa (`CATCH_RADIUS_KM` v `js/app.js`). U tratí platí kterákoli zastávka ze `stops`, u akcí i místo konání.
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
- `js/cloud.js`, `js/cloud-config.js` – volitelné přihlášení rodiče a záloha alba (Firebase), načítá se jen po vyplnění konfigurace
- `firestore.rules` – pravidla Firestore (každý účet vidí jen své `albums/{uid}`)
- `tools/seznam-worker/` – Cloudflare Worker pro přihlášení přes Seznam
- `data/locations.json` – 75 ověřených míst (muzea, depa, úzkokolejky, výletní vlaky, pomníkové lokomotivy)
- `data/events.json` – termíny akcí pro jízdní řád
- `tools/check-data.py` – kontrola dat, běží i v GitHub Actions
- `manifest.webmanifest`, `sw.js`, `icons/`, `fonts/` – instalace do telefonu a offline režim
- `admin.html` – lokální editor dat

## Co dál

- U míst s poznámkou `verifyNote` je něco k ověření (např. Depo Turnov, Depo Praha-Vršovice, pomník v Nymburce mají jen přibližnou polohu, muzeum v Nové Bystřici možná nefunguje).
- Rozpoznávání vlaku z fotky a synchronizace alba mezi zařízeními by potřebovaly backend. Zatím odloženo.
