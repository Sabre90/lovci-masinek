# Podklady do obchodů

- **Texty:** [`cs.md`](cs.md) a [`en.md`](en.md). Každé pole má nadpis s limitem znaků. `node tools/test-store.js` (běží i v CI) hlídá, že se vejdou.
- **Obrázky:** `node tools/store-assets.js` je vyrobí z aktuální appky do `store/out/` (ta složka není v gitu). Hotová sada z 13. 12. 2026 je v souborech projektu ve složce `lovci-masinek/obchody/`.

| Soubor | Kam | Rozměr |
|---|---|---|
| `play-icon-512.png` | Google Play: ikona aplikace | 512 × 512 |
| `cs/play/feature-graphic.png`, `en/…` | Google Play: hlavní obrázek | 1024 × 500 |
| `cs/play/phone-1..5.png`, `en/…` | Google Play: snímky obrazovky telefonu | 1080 × 2160 |
| `appstore-icon-1024.png` | App Store: ikona | 1024 × 1024, bez průhlednosti |
| `cs/appstore/iphone-1..5.png`, `en/…` | App Store: snímky iPhone 6,9" | 1320 × 2868 |

Snímky ukazují: 1 Lovit u muzea v Lužné, 2 mašinky v místě, 3 razítko Uloveno!, 4 album s odznaky, 5 jízdní řád. Popisky nad nimi jsou v `CAPTIONS` v `tools/store-assets.js`. Mapa ve snímcích není, protože v prostředí, kde se fotí, nejdou načíst mapové dlaždice.

## Google Play: Obsah aplikace (App content)

Odpovědi odpovídají tomu, co appka dělá k 13. 12. 2026 (viz `soukromi.html`). Když se změní, co appka posílá na internet, je potřeba upravit obojí.

- **Zásady ochrany soukromí:** `https://sabre90.github.io/lovci-masinek/soukromi.html`
- **Reklamy:** Ne.
- **Přístup k aplikaci:** Všechny funkce jsou dostupné bez zvláštního přístupu (účet je dobrovolný).
- **Hodnocení obsahu (IARC):** kategorie Ostatní / Referenční, nic z násilí, sexu, hazardu, drog; uživatelé spolu nekomunikují, nesdílí polohu s ostatními, nejsou nákupy. Čekaný výsledek PEGI 3.
- **Cílová skupina a obsah:** věk **6–8, 9–12 a 18+** (appka je pro rodiny, účet a upozornění zapíná rodič). Appka **není jen pro děti**, takže platí pravidla pro smíšené publikum. Odpověď „Mohla by appka zaujmout děti?“: Ano. Žádné reklamy, žádné identifikátory zařízení.
  - Proč ne jen pro děti: zásady Google zakazují appkám výhradně pro děti žádat o polohu a chytání polohu potřebuje (počítá se jen v telefonu).
  - Přihlášení přes Google je jen pro rodiče a je dobrovolné. Kdyby Google při kontrole chtěl, přidáme před přihlášení „rodičovskou zábranu“ (jednoduchý příklad pro dospělé).
- **Kategorie:** Cestování a místní informace. Štítky: Rodina, Vzdělávání.
- **Kontakt:** e-mail vývojáře `lovcimasinek@gmail.com` (povinný, bude veřejný), web `https://sabre90.github.io/lovci-masinek/`.

### Bezpečnost dat (Data safety)

- Shromažďuje nebo sdílí appka údaje? **Ano** (shromažďuje, nesdílí).
- Šifrováno při přenosu? **Ano.**
- Mohou uživatelé požádat o smazání? **Ano.** URL pro smazání účtu: `https://sabre90.github.io/lovci-masinek/soukromi.html#smazani`

| Typ údaje (Play) | Shromažďováno | Volitelné | Účel |
|---|---|---|---|
| Osobní údaje → E-mailová adresa | Ano | Ano (jen s účtem) | Funkce aplikace, Správa účtu |
| Osobní údaje → Jméno | Ano | Ano (z účtu Google; jméno z průkazu lovce jen s účtem) | Správa účtu, Funkce aplikace |
| Osobní údaje → ID uživatele | Ano | Ano | Funkce aplikace, Správa účtu |
| Poloha → Přibližná poloha | Ano | Ano (jen s upozorněními) | Funkce aplikace |
| Aktivita v aplikaci → Jiné akce (seznam chycených mašinek) | Ano | Ano (jen s účtem) | Funkce aplikace |
| Identifikátory zařízení nebo jiné ID (adresa pro doručení upozornění) | Ano | Ano (jen s upozorněními) | Funkce aplikace |

Neuvádí se: přesná poloha a fotky (zůstávají v telefonu, Google za „shromažďování“ počítá jen to, co opustí zařízení) a anonymní počítadlo (jen +1 k součtu, bez identifikátoru, nejde o údaje o uživateli).

## App Store (až bude Apple účet)

- **Kategorie:** Cestování, vedlejší Vzdělávání. Ne kategorie Děti (ta zakazuje odkazy ven bez rodičovské zábrany a má přísnější kontrolu).
- **Věkové hodnocení:** 4+.
- **Soukromí (App Privacy):** Kontaktní údaje (e-mail, jméno; i jméno z průkazu lovce, když je účet), Identifikátory (ID uživatele, zařízení pro upozornění), Poloha (přibližná), Obsah uživatele (album). Vše „spojené s uživatelem“, ne „ke sledování“. Účel: funkce aplikace.
- **Podpora:** e-mail `lovcimasinek@gmail.com`, web `https://sabre90.github.io/lovci-masinek/`.
