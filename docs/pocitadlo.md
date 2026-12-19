# Anonymní počítadla

Appka (`js/stats.js`) přičítá +1 do sdílených počítadel ve Firestore. Neposílá se
žádné ID, cookie, poloha, jméno ani nic z alba. Telefon si jen v `localStorage`
pamatuje, co už započítal (`vindobona_stats`, `vindobona_stats_once`), a čísla,
která zatím nešla odeslat (`vindobona_stats_q`, třeba když byl venku bez signálu).
Ta odejdou, až bude telefon zase online. Den je podle českého času. Z `localhost`
se nepočítá.

## Co se počítá

**Den** – dokument `stats/2026-12-18`:

| Pole | Význam |
|---|---|
| `active` | kolik telefonů appku ten den otevřelo |
| `new` | z toho poprvé (nové telefony) |
| `back` | z toho telefony, které appku poprvé otevřely aspoň před 7 dny (vracejí se) |
| `home` | z toho otevřeno z ikony na ploše (appka přidaná na plochu) |
| `installs` | kolikrát někdo přidal appku na plochu tlačítkem prohlížeče (jen Android/PC, iPhone to neoznamuje) |
| `catches` | kolik mašinek a razítek míst se ten den chytilo (všechny telefony dohromady) |
| `geoDenied` | na kolika telefonech byla zakázaná poloha |
| `geoFail` | na kolika telefonech se polohu nepodařilo zjistit (vypnutá GPS, slabý signál) |
| `errors` | na kolika telefonech appka narazila na chybu v programu |
| `bots` | kolikrát appku otevřel robot: vyhledávače (Google, Bing, Seznam…), kontroly webu a automatické testy. Navíc návštěvy, které se zavřely bez jediného dotyku (typicky kontrola odkazů v e-mailech) |

**Lidé a roboti:** roboti se od 18. 12. 2026 počítají **jen** do `bots`. Všechna ostatní
čísla (`active`, `new`, `catches`…) jsou tedy jen lidé. Dny před tím mají roboty
přimíchané v `active` a `new` a zpětně se oddělit nedají.

Od 19. 12. 2026 se návštěva započítá jako člověk až po prvním dotyku, kliknutí,
posunutí nebo klávese (z ikony na ploše hned). Do té doby appka nic neposílá.
Kdo appku zavře bez jediného dotyku, přičte se do `bots`.

Pole se ve Firestore objeví až ve chvíli, kdy se do něj poprvé něco přičte.
Když `bots` nebo `geoDenied` v dokumentu chybí, je to nula.

**Měsíc** – dokument `stats/2026-12`:

| Pole | Význam |
|---|---|
| `active` | kolik telefonů appku ten měsíc otevřelo |
| `new` | z toho poprvé |
| `returned` | z telefonů, které **poprvé přišly v tomto měsíci**, kolik se později vrátilo aspoň po 7 dnech |

`returned / new` v jednom měsíci = kolik nových rodin se vrátilo. To je nejlepší
ukazatel, jestli appka děti baví. Číslo za měsíc ještě roste i v dalších měsících,
jak se lidé vracejí.

**Místa** – kolekce `statsPlaces`, dokument `2026-12_<id místa>` s polem `catches`:
kolik úlovků bylo ten měsíc na tom místě. Id místa je stejné jako v `data/locations.json`.

Telefony, které appku používaly před přidáním `back`/`returned` (do 18. 12. 2026),
mají jako první den ten poslední, kdy se započítaly, takže se vrátí „o něco později“.
Pole `new` v měsíčním dokumentu se počítá až od 18. 12. 2026.

## Zapnutí (po každé změně pravidel)

Firebase konzole → projekt **lovci-masinek** → **Firestore Database** → záložka **Rules**
→ nahraď obsah textem z [`firestore.rules`](../firestore.rules) → **Publish**.
Dokud nová pravidla nejsou nahraná, nová čísla se neodešlou a telefon je zkusí poslat později
(zůstane jich nejvýš 90 dokumentů).

## Kde čísla vidět

Firebase konzole → **Firestore Database** → **Data** → kolekce `stats` a `statsPlaces`.

Pozn.: Kdo si smaže data prohlížeče nebo appku přeinstaluje, započítá se jako nový telefon.
Dokud appku nepoužívají aspoň desítky rodin, čísla moc neřeknou.
