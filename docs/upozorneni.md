# Akce v okolí a upozornění

## Co to dělá

- **Brzy v okolí** (záložka Lovit, pod hlavním lístkem): akce z `data/events.json` na příští 2 týdny do zvolené vzdálenosti od telefonu (nebo od uloženého domova, když appka polohu nemá). Klepnutí otevře místo.
- **Nastavení → Akce v okolí**: rodič zvolí 25 / 50 / 100 km a může zapnout upozornění do telefonu.
- **Upozornění**: každý den v 17:00 (v létě v 18:00) GitHub Action [`upozorneni.yml`](../.github/workflows/upozorneni.yml) spustí `tools/send-push.mjs`. Ten pro každý odběr najde akce, které začnou **zítra až za 3 dny** do zvolené vzdálenosti od domova, a pošle **jedno** upozornění (víc akcí = jeden souhrn). Každá akce přijde jen jednou. Když telefon odběr zrušil, záznam se smaže.

Logika vzdáleností a textů je v `js/nearby.js` (testy `node tools/test-nearby.js`), obrazovky v `js/notify.js`, příjem upozornění v `sw.js`.

## Co se ukládá (Firestore `push/{id}`)

| Pole | Co to je |
|---|---|
| `endpoint`, `p256dh`, `auth` | adresa a klíče, přes které prohlížeč doručí upozornění (vydá je prohlížeč) |
| `la`, `lo` | domov jen na desetinu stupně (asi 11 × 7 km), celá čísla × 10 |
| `r` | vzdálenost 25 / 50 / 100 km |
| `since` | kdy zapnuto |
| `sent` | už oznámené akce (zapisuje jen server) |
| `lang` | jazyk upozornění, jen když není čeština (`en`); od 13. 12. 2026, pravidla je potřeba znovu publikovat |

Nic o dítěti ani o albu, žádný účet. Id záznamu je otisk adresy pro doručení, takže ho zná jen ten telefon. Z appky se nedá nic číst, jen zapsat a smazat (`firestore.rules`). Vypnutím upozornění se záznam smaže.

## Zapnutí (jednou, Tomas)

1. **Pravidla:** Firebase konzole → **Firestore Database** → **Rules** → vložit celý [`firestore.rules`](../firestore.rules) → **Publish**.
2. **Servisní účet:** Firebase konzole → ozubené kolo → **Project settings** → **Service accounts** → **Generate new private key** → stáhne se JSON soubor.
3. **Klíče pro upozornění:** Firebase konzole → **Project settings** → **Cloud Messaging** → dole **Web configuration / Web Push certificates** → **Generate key pair**. Zobrazí se veřejný klíč (dlouhý řetězec začínající `B…`); přes tři tečky → **Show private key** i soukromý. Veřejný patří do `js/cloud-config.js` jako `vapidPublicKey` (stačí ho poslat Claudovi), soukromý jen do tajemství níže.
4. **Tajemství na GitHubu:** repozitář → **Settings** → **Secrets and variables** → **Actions** → **New repository secret**:
   - `FIREBASE_SERVICE_ACCOUNT` = celý obsah staženého JSON souboru,
   - `VAPID_PRIVATE_KEY` = soukromý klíč z kroku 3 (do repozitáře nepatří).
5. Zkouška: **Actions** → **Upozornění na akce v okolí** → **Run workflow** (nechat zaškrtnuté „Jen vypsat“) → v logu je vidět, komu by co přišlo.

Dokud `vapidPublicKey` je prázdný, appka ukazuje jen „Brzy v okolí“ a u upozornění „brzy přibudou“. Dokud tajemství chybí, akce jen vypíše, co chybí, a skončí bez chyby.

Nový pár klíčů (kdyby unikl soukromý): ve Firebase konzoli znovu, veřejný do `js/cloud-config.js`, soukromý do tajemství. Dosavadní odběry pak přestanou fungovat a rodiče musí upozornění zapnout znovu.

## Omezení

- **iPhone a iPad:** upozornění chodí jen do appky přidané na plochu (Safari → Sdílet → Přidat na plochu), iOS 16.4 a novější. V Safari bez přidání na plochu appka rodiči řekne, jak na to.
- **Android:** funguje v Chrome i bez přidání na plochu.
- Domov je místo, kde rodič upozornění zapnul. Změní se tlačítkem „Domov je tady, kde právě jsem“.
- Upozornění se odvíjí od dat v `events.json`, která se doplňují každý čtvrtek. Akce přidaná ve čtvrtek na sobotu přijde ještě ve čtvrtek večer.
- GitHub plánované akce můžou mít zpoždění (obvykle minuty) a po 60 dnech bez změn v repozitáři je vypne. Týdenní aktualizace dat je udržuje v chodu.
