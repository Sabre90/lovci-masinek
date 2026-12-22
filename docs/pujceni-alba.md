# Půjčení alba

Syn jede na výlet s dědou a chytá v dědově telefonu. Děda nepotřebuje rodičův telefon, e-mail ani heslo.

1. Rodič (přihlášený): Nastavení > Účet > **Půjčit album do jiného telefonu**. Appka se zeptá, na jak dlouho: jen dnes, 3 dny, týden, nebo do vybraného data (nejdéle měsíc). Platí vždy do konce dne.
2. Ukáže se QR kód a **Poslat odkaz** (`https://lovcimasinek.cz/#pujcit=<kód>`).
3. Děda odkaz otevře a klepne na **Začít lovit**. Nahoře vidí, čí album má a do kdy, a může ho kdykoli vrátit.
4. Úlovky přibudou v albu dítěte, jakmile rodič otevře appku (když ji má otevřenou, zhruba do tří minut).

## Jak to je udělané

- `js/lend.js` = rodič, `js/loan.js` = druhý telefon. Dokument `loans/{kód}` má `owner`, `name`, `until`, `createdAt`, `base` (kopie alba) a `added` (úlovky z druhého telefonu).
- **Kód v odkazu** je 128 náhodných bitů a je to jediný klíč. Je za `#`, takže se neposílá na web server. Kdo ho má, přečte kopii alba a smí jen připisovat do `added`. Do `albums/{uid}` nevidí ani nezapisuje, úlovky si přebere telefon rodiče.
- **Omyl:** úlovek mladší dvou minut se ještě nepřebírá, aby ho dítě mohlo vrátit. Po převzetí jde vrátit jen v telefonu rodiče.
- **Bez signálu** úlovky čekají v dědově telefonu. Doposlat se dají ještě týden po konci půjčky, i když ji rodič ukončil dřív.
- **Vlastní album a účet** na dědově telefonu se po dobu půjčky nečtou ani nemění. Přepnutí tam i zpátky appku znovu načte.
- **Fotky** zůstávají v dědově telefonu. Po vrácení je appka nabídne k poslání a pak smaže.
- Záznam půjčky smaže telefon rodiče týden po jejím konci. Smazání účtu smaže i půjčky.

## Firebase

Potřebuje pravidla `loans/{token}` z [`firestore.rules`](../firestore.rules): Firestore Database > Rules > vložit celý soubor > **Publish**. Bez nich se půjčka nezaloží („Album se nepodařilo půjčit“), zbytek appky běží dál.
