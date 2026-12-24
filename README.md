# Lovci mašinek

Pozor: klíče v `localStorage` mají kvůli starším instalacím předponu `vindobona_`. Neměnit, jinak by se dětem ztratila uložená alba.

Hra pro rodiny s dětmi: jeďte za skutečnými historickými vlaky v Česku, „chyťte“ je na místě a doplňte si album známek.

Živá verze: https://lovcimasinek.cz/

## Chytají se jednotlivé lokomotivy (od 13. 12. 2026)

Známka v albu je jedna konkrétní lokomotiva nebo motorák (např. 477.043 Papoušek), ne místo. Muzeum s dvaceti mašinkami tak dává dvacet známek.

- **`data/vehicles.json`**: `id` (malá písmena, číslice, pomlčky), `number` (např. `477.043`), volitelně `nickname`, `kind` (`steam`, `diesel`, `electric`, `railcar`), volitelně `built`, `state` (`operational` jezdí, `repair` v opravě, `static` vystavená), `places` (id míst z `locations.json`, kde bydlí; první je domov, může být prázdné), volitelně `whereabouts` (kde asi je, když nemá veřejné místo), `desc` (pro děti), `source` (konkrétní stránka) a volitelně `verifyNote`.
- **Přidávat jen ověřené.** Každá lokomotiva musí mít zdroj, který ji u daného místa uvádí. Když není jasné, kde stojí, `places` zůstane prázdné a `whereabouts` to řekne.
- **Akce** mají volitelné pole `vehicles` se seznamem id ohlášených lokomotiv. Ukážou se v jízdním řádu a v detailu místa jako „Dnes tu jsou ohlášené“.
- **Vzácnost lokomotivy se počítá** (`js/vehicles.js`): vystavená v místě otevřeném denně = běžná, v sezóně nebo po domluvě = vzácná, jen na akcích nebo bez veřejného místa = legendární. Provozní lokomotiva je vždy aspoň vzácná.
- **Chytání:** dítě musí být u otevřeného místa nebo na běžící akci (stejná pravidla jako dřív). V detailu místa vybere mašinku, kterou vidí, a chytí ji s fotkou nebo bez. Když ji v seznamu nevidí, najde ji podle čísla nebo přezdívky. Navíc si může orazítkovat návštěvu místa.
- **Album a staré úlovky:** klíč lokomotivy je `v:<id>`, razítko místa má klíč id místa. Úlovky ze starší verze (místa) tak zůstaly beze změny jako razítka míst, v telefonu i v účtu. Kdo dřív chytil místo, kde bydlí jediná známá lokomotiva, dostane navíc i její známku (`migrate` v `js/vehicles.js`). Úroveň hráče počítá známky i razítka.
- **Kreslené obrázky mašinek** (`js/pictures.js`): každá mašinka má obrázek, aby ji poznaly i děti, které neumí číst. Tvar (parní s tendrem, tendrovka, motorová s kabinou uprostřed, skříňová, motorák…) a nátěr se berou podle řady z čísla (`RULES`), neznámá řada dostane výchozí podle `kind`. Konkrétní mašinku jde upřesnit volitelným polem `look`, např. `"look": {"shape": "steamTank", "livery": "green"}` nebo vlastními barvami `"look": {"livery": {"body": "#2a5d9f"}}`. Barvy podle skutečných nátěrů (Wikipedie): Papoušek modrý s červeným pojezdem, Albatros modrobílý, Mikádo a Rosnička zelené, Hurvínek vínový, Hektor modrokrémový, Sergej zelený se žlutým pruhem; ostatní parní černé s červenými koly, motoráky a motorové červené s krémovým pruhem.
- **Sady a odznaky** (`js/sets.js`): počítají se samy z dat, nic se neukládá (plynou z alba). Rodiny podle přezdívky sdílené aspoň dvěma mašinkami (všechny Kafemlejnky), 3/10/25 mašinek jednoho druhu (parní, motorové, motoráky, elektrické; stupeň jen když je v datech dost mašinek), celé místo s aspoň 3 mašinkami (jízdy se stejnou partou mašinek jen jednou), Výletník 3/5/10 míst a Legendární lovec 1/3. Odznak je medaile s kreslenou mašinkou a tečkou za každou mašinku v sadě, aby postup viděly i děti, které nečtou; hotový dostane barvu a stužky a při dokončení se ukáže oslava.
- **Hlas pro děti, které neumí číst** (`js/voice.js`): appka mluví jen po klepnutí na reproduktor u nadpisu detailu mašinky, místa nebo odznaku (nikdy sama): řekne jméno a co se děje („Papoušek. Parní lokomotiva.“ + „Můžeš ji chytit!“). Pouští nahrávky neuronového hlasu Azure `cs-CZ-Grant:MAI-Voice-2.1` (vybral Tomas z ukázek, `tools/voice-samples.mjs` + ručně spouštěný workflow „Ukázky hlasů“) z `audio/` (`audio/index.json` = text → soubor). Vyrábí je `tools/make-audio.mjs` ve workflow „Nahrávky hlasu“ po každé změně dat a ukládá rovnou do main; potřebuje GitHub Secrets `AZURE_SPEECH_KEY` a `AZURE_SPEECH_REGION` (bezplatná úroveň F0 stačí, ~7 000 znaků). Chybí-li nahrávka některé věty, reproduktor se neukáže. Vypnutí: Nastavení > Hlas > Mlčet (klíč `vindobona_voice`).
- Testy: `node tools/test-vehicles.js`, `node tools/test-pictures.js`, `node tools/test-voice.js`, `node tools/test-sets.js`, `node tools/test-i18n.js`.

## Nápady převzaté od podobných appek (od 13. 12. 2026)

Průzkum trhu nenašel appku, která dělá totéž, ale tři nápady od příbuzných appek appka zvládne sama, bez spolupráce s muzei:

- **První mašinka nové řady** (podle „first of class“ v LocoSnap a „prvního pozorování druhu“ v Seek): když dítě chytí první mašinku řady (477, T 435, M 131…), razítko „Uloveno!“ dostane pásku „Nová řada 477“. V albu je počítadlo „Řady mašinek v albu: X z Y“. Řada se bere z čísla (`series` v `js/vehicles.js`), mašinky bez řadového čísla (Adolf, Krauss 1518) se nepočítají.
- **Deník výletů** (podle deníku návštěv v Ekimemo a sbírky zážitků v Placerionu): v albu jsou úlovky seskupené po dnech, s místem a kreslenými mašinkami. Nic se neukládá navíc, plyne z dat úlovků (`diary` v `js/vehicles.js`).
- **Tisk alba** (podle exportu alba do PDF v TrainKeeperu a papírových pasů s razítky): tlačítko „Vytisknout album“ připraví tiskovou stránku se známkami (s fotkou, když je) a deníkem výletů. Rodič ji vytiskne, nebo uloží jako PDF.

## Po chycení: Hotovo, úkol a překvapivé odznaky (od 15. 12. 2026)

Podle průzkumu motivace (odměna jako nečekaná oslava, ne slib; žádné série dní, „jen dnes“ ani náhodné balíčky):

- **Klidná obrazovka „Hotovo“:** po chycení se dítě nevrací rovnou k dalšímu lovu. Uvidí „Hotovo! Papoušek je v albu.“, malý úkol a velké tlačítko „Hotovo, jdeme na výlet“. K dalším mašinkám na místě vede jen nenápadný odkaz.
- **Obrázkový úkol** (`taskFor` v `js/moments.js`): „Najdi komín“, „Najdi tendr“, „Spočítej velká kola“, „Zamávej mašince“… Úkol je pro stejnou mašinku vždy stejný (nic se nelosuje) a když se týká části mašinky, kreslený obrázek ji ukáže čárkovaným kroužkem (`spots` v `js/pictures.js`, úkol se nabídne jen, když tvar tu část má). Nic se nehodnotí, „Splněno“ jen orazítkuje „Šikovné!“. Reproduktor úkol přečte.
- **Překvapivé odznaky za zážitek** (`js/moments.js`): dítě je dopředu nevidí, v albu („Zážitky“) jsou jen získané. Samy se poznají: První úlovek, Výlet vlakem (trať se zastávkami), Na slavnosti (běží akce), Ranní ptáče (před 9:00), Zimní lovec, Vánoční mašinka (24.–26. 12.), Velký lovecký den (5 mašinek za den), Dvě místa za den, Zase tady (místo z dřívějšího výletu). Na obrazovce Hotovo může rodič nepovinně klepnout, kdo byl s nimi (babička, děda, máma, táta, sourozenec, kamarád) a jaké je počasí (slunce, déšť, sníh), což dá odznaky jako „Lov s babičkou“ nebo „Mašinka v dešti“.
- **Ukládání:** odznak je v albu jako klíč `z:<id>` s datem, takže se zálohuje do účtu stejně jako úlovky (pravidla Firestore se nemění). Kdo s kým jel ani počasí se neukládá, jen případný odznak. Hodnosti, sady, deník ani počty klíče `z:` nepočítají.
- **Řekni dítěti** (`tell` v `js/moments.js`): v detailu mašinky je pod jedním zavřeným řádkem věta pro rodiče, co dítěti říct (podle druhu: pára, nafta, motorák, elektřina), a otázka („Proč jí asi říkají Papoušek?“, „Postavili ji v roce 1963. Byl už tehdy na světě někdo z naší rodiny?“). Skládá se jen z ověřených dat, takže ji má každá mašinka.
- Testy: `node tools/test-moments.js`.

## Jazyky: čeština a angličtina (od 13. 12. 2026)

Appka umí česky a anglicky. Jazyk se volí v Nastavení > Jazyk (Čeština / English, klíč `vindobona_lang`). Dokud si ho nikdo nevybere, platí jazyk podle telefonu: čeština pro každého, kdo má mezi jazyky telefonu češtinu nebo slovenštinu, ostatním angličtina. Po změně se appka načte znovu.

- **Texty v kódu jsou česky** a `t("…")` / `tn(n, "…", "…", "…")` z `js/i18n.js` je přeloží. Český text je zároveň klíč do slovníku `js/lang/en.js`. Chybí-li překlad, ukáže se česky. Pevné texty v `index.html` se překládají samy (každý text, který má ve slovníku překlad).
- **Data:** popisy míst a mašinek, `whereabouts` a názvy akcí jsou anglicky v `data/en.json`. Jména míst, mašinek a přezdívky zůstávají česky. Co v `data/en.json` chybí, ukáže se česky a `tools/check-data.py` na to upozorní varováním.
- **Hlas:** anglické nahrávky jsou v `audio/en/`, mluví je vícejazyčný hlas Azure `en-US-AndrewMultilingualNeural`. Česká jména jsou ve větě v «…» a hlas je vysloví česky. Vyrábí je stejný workflow „Nahrávky hlasu“ jako české.
- **Upozornění** chodí v jazyce, který byl zvolený při zapnutí (pole `lang` v `push/{id}`, jen u angličtiny). Nová pravidla Firestore s polem `lang` je potřeba publikovat (viz `docs/upozorneni.md`); dokud nejsou, anglický odběr se uloží bez jazyka a upozornění chodí česky.
- **Další jazyk:** `js/lang/<kód>.js`, `data/<kód>.json`, kód do `LANGS` v `js/i18n.js`, hlas do `VOICES` v `tools/make-audio.mjs`, tlačítko do Nastavení a jazyk do pravidla `lang` ve `firestore.rules`.
- Testy: `node tools/test-i18n.js` (každý text v kódu i v `index.html` má překlad se stejnými `{proměnnými}`).

## Akce v okolí a upozornění (od 13. 12. 2026)

V záložce Lovit je „Brzy v okolí“ (akce na 14 dní do zvolené vzdálenosti) a v Nastavení si rodič může zapnout upozornění do telefonu, která chodí 1–3 dny před akcí. Rozesílá je každý den GitHub Action. Podrobnosti, co se ukládá, nastavení a omezení (iPhone jen z plochy): [`docs/upozorneni.md`](docs/upozorneni.md). Testy: `node tools/test-nearby.js`.

## Pravidla dat (od 12. 12. 2026)

- **Pořadí v albu se neurčuje ručně:** uvnitř druhu se řadí podle řady a čísla (`albumOrder` v `js/vehicles.js`), takže nová mašinka se ve `vehicles.json` prostě přidá na konec. Přeznačené řady (810, 701…) stojí hned za původní řadou.
- **Mašinka jen na vyřazených místech** (`retired`) se v albu, počtech, sadách ani hledání neukazuje, dokud ji nehlásí akce. Komu už v albu je, tomu zůstane.
- **Vzácnost se neurčuje ručně**, plyne z dostupnosti: `permanent` = běžná, `seasonal` a `byArrangement` = vzácná, `eventOnly` = legendární. `tools/check-data.py` hlásí, když to nesedí.
- **Tratě mají zastávky.** Výletní vlaky (rychlíky, motoráčky, úzkokolejky) mají pole `stops` se seznamem stanic. Chytit je jde do 300 m od kterékoli z nich, nejen na konečné. Souřadnice stanic jsou z veřejných jízdních řádů CIS JŘ (GTFS export v repozitáři tangero/jizdni-rady-czech-republic).
- **Kontrola před vydáním:** `python3 tools/check-data.py`. Běží i automaticky na GitHubu při každém pushi a pull requestu.

## Kdy se dá chytat (od 12. 12. 2026)

Mašinku jde chytit, jen když tam opravdu je. Hlídá to `js/schedule.js` (testy: `node tools/test-schedule.js`):

- **Místa s polem `hours`** jdou chytit jen v uvedených časech. Pravidlo je `{ "from": "04-01", "to": "10-31", "days": [6, 7], "holidays": true, "time": "09:00-17:00" }`. `from`/`to` je sezóna (MM-DD, opakuje se každý rok, nevyplněno = celý rok), `days` dny v týdnu 1 = pondělí až 7 = neděle (nevyplněno = denně), `holidays` přidá státní svátky včetně Velikonoc, `closed` zavřené dny (MM-DD). Ke každému `hours` patří `hoursSource` (odkud) a `hoursChecked` (kdy ověřeno). Kontrola varuje, když je ověření starší než ~13 měsíců.
- **Akce z `events.json`** otevírají okno hodinu před začátkem až hodinu po konci. `time` je `"10:00-16:00"` (od–do) nebo `"10:05"` (odjezd, počítá se 3 h provozu). Bez `time` platí 9–17 (tedy 8–18 s rezervou) a appka čas označí jako orientační. Vícedenní akce mají `endDate`. Při akci se chytá na místě akce (`lat`/`lon`), jinak u místa a na jeho zastávkách.
- **Akce jinde než obvykle** (festival se přestěhuje, spolek jede z jiného města): akce zůstane u svého místa (`locationId`), ale dostane `lat`/`lon` a `place` (název, kde to je, např. „Čerčany, nádraží“). Chytá se pak jen tam, detail na změnu upozorní a navigace vede na nové místo. Jsou-li jinde všechny ohlášené akce, přesune se i značka na mapě a vzdálenost. Kontrola `place` vyžaduje, když je akce přes 1 km od místa. Když se spolek nebo sbírka přestěhuje natrvalo, změní se souřadnice, název a popis místa, ale `id` zůstane, ať nezmizí razítka v albech. Když je akce na místě, které už v `locations.json` je, použije se jeho `locationId`.
- **Putovní akce** (`"touring": true`, jen u `eventOnly`): Národní den železnice, Parní sobota nebo nostalgické jízdy ČD jsou pokaždé jinde. V nabídce a na mapě se objeví, až když je v `events.json` ohlášený termín, a to na místě konání; jejich akce proto musí mít `place` a `lat`/`lon`. Souřadnice samotného záznamu se nepoužívají (stačí poslední známé místo). Razítko v albu zůstává jedno pro všechny ročníky.
- **Místa bez `hours`** dostanou náhradní orientační dobu: `permanent` a `byArrangement` denně 9–17, `seasonal` soboty, neděle a svátky od dubna do října 9–17, `eventOnly` jen při akcích. Appka u nich dítěti řekne, že čas je orientační.
- **Místa „jen na akci“ bez ohlášené akce** (`isDormant` v `js/schedule.js`) appka řadí až na konec seznamu a na mapě je ukáže vybledlá. V detailu napíše „Zatím bez termínu“, schová plán výletu a nabídne dvě nejbližší místa, kde je do 14 dnů co chytit. Jakmile v `events.json` přibude akce, vrátí se samo mezi ostatní.
- Mimo čas appka ukáže „Teď tu nic nejede / Teď je tu zavřeno, přijď v sobotu v 10:00“. Pro test času jde přidat `?now=2027-05-01T10:00`.
- Pomníkové lokomotivy a volně přístupné venkovní expozice mají `hours` 6–22 denně.
- U tratí z kalendáře KŽC (sezóna 2026) jsou ověřené dny, hodiny jsou orientační (8–19). Až vyjde kalendář 2027, je dobré dny zkontrolovat.

## Chycení s fotkou i bez

Chytit jde dvěma způsoby, oba platí jen na místě a ve správný čas: „Vyfotit a chytit“ nebo „Chytit bez fotky“ (pro ty, kdo nechtějí fotit, známka pak zůstane kreslená). Tlačítko s fotkou otevře foťák telefonu, fotka se zmenší (max 1024 px, JPEG) a uloží jen v telefonu do IndexedDB (`js/photos.js`). V albu pak nahradí kreslenou mašinku. Fotka se nijak nevyhodnocuje, důkaz je poloha a čas. `LM_PHOTOS.setBackend()` umožní později přidat cloud.

## Kalendář akcí a nová místa: týdenní aktualizace

Pořadatelé nevydávají termíny jednou za rok, ale průběžně, a občas přibude i nové muzeum, depo nebo výletní vlak. Proto data každý čtvrtek v 10:23 projde automatická úloha v Claude („Lovci mašinek – týdenní kalendář akcí a nová místa“):

1. **Akce:** projdou se zdroje ([ČD nostalgické vlaky](https://www.cd.cz/cs/e-shop/nostalgicke-vlaky/default.htm), [KŽC kalendář](https://kzc.cz/), [Hravé stroje – kalendář parních vlaků](https://www.hravestroje.cz/kalendar-dopravnich-akci/kalendar-parnich-vlaku/), [Valenta Rail](https://valenta-rail.cz/nostalgicke-vlaky/) a weby spolků z `locations.json`; [Tybůrcovo](https://tyburcovo.nafoceno.cz/NOSTALGICKE-VLAKY-Kalendar-jizd.html) slouží jen jako vodítko, termín se vždy ověřuje u pořadatele). Do `data/events.json` se přidají akce na příštích zhruba 6 měsíců (každá se zdrojem), prošlé akce se smažou.
2. **Nová místa:** úloha hledá nová železniční muzea, depa, úzkokolejky, výletní vlaky a pomníkové lokomotivy v Česku. Místo přidá jen po ověření: konkrétní stránka zdroje, která místo popisuje, souřadnice (u tratí zastávky z CIS JŘ GTFS), stav a vzácnost podle pravidel výše, otevírací doba s `hoursSource`, pokud ji zdroj uvádí. Co nejde ověřit, se nepřidá, jen se zmíní ve shrnutí. Stejně tak se smaže místo, které prokazatelně skončilo.
3. **Lokomotivy:** doplní ověřené lokomotivy do `data/vehicles.json` (hlavně u míst, kde zatím žádná není), opraví stav a místo, když se lokomotiva přestěhovala nebo šla do opravy, a k akcím zapíše do `vehicles`, které lokomotivy pořadatel ohlásil.
   **Místa „jen na akci“ bez budoucí akce:** kontrola je vypíše. Úloha u nich hledá další termín a datum hledání zapíše do `eventsChecked` (kontrola varuje po 4 týdnech bez hledání). Když maže proběhlou akci, zapíše její datum do `lastEvent` (varování po 13 měsících bez akce). Když pořadatel konec potvrdí a na místě už není co chytit, dostane místo `"retired": true`: zmizí z nabídky, razítka v albech zůstanou. Vyřazená místa se nevracejí.
4. `tools/check-data.py`, `node tools/test-schedule.js`, `node tools/test-vehicles.js`, `node tools/test-pictures.js`, `node tools/test-voice.js` a `node tools/test-sets.js` musí projít. Kontrola hlásí, když na příští 3 měsíce zbývají méně než 3 akce.
5. Když kontrola projde, změna jde rovnou do `main` a appka se sama nasadí. Nic se neschvaluje. Datum kontroly se pokaždé zapíše do `data/updated.json`, i když se jinak nic nezměnilo: appka podle něj v jízdním řádu píše, kdy se naposledy aktualizovalo a kdy zas (nejbližší čtvrtek, počítá `updateInfo` v `js/schedule.js`; když se kontrola zpozdí, další datum se neukáže). Při změně dne úlohy je potřeba změnit i `UPDATE_WEEKDAY`.

## Hlídání webu a odkazů

- **Živý web, každý den ráno:** `.github/workflows/hlidani-webu.yml` spustí `tools/check-live.mjs`. V Chromu otevře web a ověří, že se appka spustí, že všechny soubory appky jsou stejné jako v `main`, že kalendář není starší než 8 dní a že nekončí certifikát. Při potížích to zkusí třikrát po 6 minutách, pak založí issue přiřazené Sabre90 (přijde e-mail). Po nápravě se issue samo zavře. Zkouška upozornění: Actions → Hlídání webu → Run workflow → zaškrtnout zkoušku.
- **Odkazy, jednou měsíčně:** úloha v Claude spustí `.github/workflows/odkazy.yml` (`tools/check-links.mjs`), ručně ověří, co neprošlo, a data opraví. Samotný neúspěch nestačí, některé weby automatické návštěvy blokují.

## Instalace do telefonu

Appka běží z GitHub Pages na https://lovcimasinek.cz/ (HTTPS je pro instalaci PWA nutné). V telefonu otevřít adresu v Safari / Chrome a zvolit „Přidat na plochu“.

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

## Mapa (od 13. 12. 2026)

Záložka Mapa (`js/map.js`) ukazuje všechna místa jako malé lístky s kreslenou mašinkou (při oddálení jen barevné tečky), tratě výletních vlaků podle `stops` a polohu dítěte. Co je dnes otevřené nebo jede, má žlutý štítek „Dnes“, co právě teď zelený; přepínač „Jen dnes“ schová zbytek a pod mapou je seznam dnešních míst. Místa „po domluvě“ s jen odhadnutou dobou se jako „dnes“ neukazují. Klepnutí na značku otevře detail místa.

Mapová knihovna Leaflet 1.9.4 je přímo v repozitáři (`vendor/leaflet/`, licence BSD) a načte se až při otevření mapy. Podklad jsou dlaždice OpenStreetMap (`tile.openstreetmap.org`) s povinným uvedením „© přispěvatelé OpenStreetMap“ v rohu mapy. Ty jsou zdarma jen pro malý provoz podle [pravidel OSM](https://operations.osmfoundation.org/policies/tiles/), proto se nic nestahuje dopředu: `sw.js` si ukládá jen dlaždice, které si někdo v appce sám prohlédl (nejvýš 600, čerstvost podle hlaviček serveru), aby mapa aspoň částečně fungovala i bez signálu. Kdyby appka hodně vyrostla, je potřeba přejít na jiného poskytovatele dlaždic (stačí změnit `TILE_URL` v `js/map.js`).

## Půjčení alba (od 22. 12. 2026)

Rodič může album na zvolenou dobu půjčit do jiného telefonu (třeba dědovi) odkazem nebo QR kódem. Děda se nepřihlašuje a jeho vlastní album zůstane stranou. Jak to funguje a co je potřeba ve Firebase: [`docs/pujceni-alba.md`](docs/pujceni-alba.md). Test: `node tools/e2e-loan.js .` (potřebuje emulátor Firebase).

## Struktura

- `index.html`, `css/style.css`, `js/app.js` – appka
- `js/schedule.js` – kdy se dá chytat (otevírací doby, sezóny, akce), `tools/test-schedule.js` – jeho testy
- `js/map.js`, `vendor/leaflet/` – mapa míst a dnešních jízd
- `js/photos.js` – fotky úlovků v telefonu
- `js/cloud.js`, `js/cloud-config.js` – volitelné přihlášení rodiče a záloha alba (Firebase), načítá se jen po vyplnění konfigurace
- `firestore.rules` – pravidla Firestore (každý účet vidí jen své `albums/{uid}`)
- `tools/seznam-worker/` – Cloudflare Worker pro přihlášení přes Seznam
- `data/locations.json` – 81 ověřených míst (muzea, depa, úzkokolejky, výletní vlaky, pomníkové lokomotivy)
- `data/events.json` – termíny akcí pro jízdní řád (s ohlášenými lokomotivami)
- `data/updated.json` – den poslední kontroly kalendáře
- `data/vehicles.json` – jednotlivé lokomotivy a motoráky, `js/vehicles.js` – jejich vzácnost, hledání a převod starších alb
- `tools/check-data.py` – kontrola dat, běží i v GitHub Actions
- `manifest.webmanifest`, `sw.js`, `icons/`, `fonts/` – instalace do telefonu a offline režim (slabý signál: po 3,5 s uložená kopie; nahrávky a prohlédnuté dlaždice mapy se ukládají zvlášť; test `node tools/e2e-offline.js .`)
- `node tools/e2e-ulozeni.js .` – test, že appka po úlovku požádá prohlížeč o trvalé uložení alba a jednou nabídne účet rodiče, a že barevné písmo v tmavém režimu má dost kontrastu
- `admin.html` – lokální editor dat

## Co dál

- U míst s poznámkou `verifyNote` je něco k ověření (např. Depo Turnov, Depo Praha-Vršovice, pomník v Nymburce mají jen přibližnou polohu, muzeum v Nové Bystřici možná nefunguje).
- Rozpoznávání vlaku z fotky by potřebovalo backend. Zatím odloženo.
- Otevírací doby zatím nemá 61 míst (běží na náhradní době). Doplňovat postupně, hlavně muzea a úzkokolejky.

## Ochrana soukromí (od 18. 12. 2026)

- **Ochrana soukromí a podmínky:** `soukromi.html` (česky) a `privacy.html` (anglicky), odkaz v Nastavení > Jak to funguje > Pro rodiče. Kontakt `lovcimasinek@gmail.com`. Když appka začne posílat na internet něco nového, je potřeba stránky upravit.
- **Smazání účtu:** Nastavení > Účet > Smazat účet (smaže `albums/{uid}` i přihlášení, album v telefonu zůstane).
