# Anonymní počítadlo používání

Appka (`js/stats.js`) jednou za den a jednou za měsíc přičte +1 do Firestore:

| Dokument | Pole | Význam |
|---|---|---|
| `stats/2026-12-13` | `active` | kolik telefonů appku ten den otevřelo |
| | `new` | z toho poprvé (nové telefony) |
| `stats/2026-12` | `active` | kolik telefonů appku ten měsíc otevřelo |

Neposílá se žádné ID, cookie, poloha ani nic z alba. Telefon si jen v `localStorage`
(`vindobona_stats`) pamatuje, za který den a měsíc už se započítal. Den je podle
českého času. Z `localhost` se nepočítá.

## Zapnutí (jednou)

Firebase konzole → projekt **lovci-masinek** → **Firestore Database** → záložka **Rules**
→ nahraď obsah textem z [`firestore.rules`](../firestore.rules) → **Publish**.
Dokud pravidla nejsou nahraná, počítadlo tiše selže a zkusí to při dalším otevření.

## Kde čísla vidět

Firebase konzole → **Firestore Database** → **Data** → kolekce `stats`.

Pozn.: Kdo si smaže data prohlížeče nebo appku přeinstaluje, započítá se jako nový telefon.
