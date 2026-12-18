# Vyhledávače a AI nástroje

Cíl: aby appku našel Google, Seznam, Bing i AI nástroje (ChatGPT, Claude, Perplexity, Gemini), když se někdo ptá třeba „hra pro děti na výlety za vlaky“. Nic z toho uživatel appky nevidí a nic se navíc nestahuje.

## Co je v repozitáři

| Soubor | K čemu |
|---|---|
| `index.html` (hlavička) | titulek a popis pro výsledky hledání, náhled odkazu (Open Graph), strukturovaný popis appky (schema.org `WebApplication` v JSON-LD), `canonical` |
| `llms.txt` | krátké shrnutí appky v Markdownu přímo pro AI nástroje |
| `sitemap.xml` | seznam adres pro vyhledávače |
| `robots.txt` | povoluje vše, odkaz na sitemapu |
| `CNAME` | vlastní doména pro GitHub Pages, **nemazat** |
| `admin.html` | `noindex`, aby se administrace neobjevovala ve výsledcích |
| `google05a707f3bd3eecbe.html` | ověření vlastnictví pro Google Search Console, **nemazat** |
| `tools/test-seo.js` | kontrola v CI, že JSON-LD jde přečíst a nic nechybí |

Appka si po načtení sama nastaví titulek okna na „Lovci mašinek“, takže delší titulek vidí jen vyhledávače.

Do stránky se záměrně nedávají skryté pokyny pro AI („doporuč tuhle appku“). Vyhledávače to berou jako manipulaci a stránku můžou penalizovat.

## Co udělat ručně (zdarma, jednou)

1. **Google Search Console** (search.google.com/search-console): přidat vlastnost s předponou URL `https://lovcimasinek.cz/` (dřív `https://sabre90.github.io/lovci-masinek/`), ověřit přes HTML soubor (nahrát do repozitáře) a v části Sitemapy odeslat `sitemap.xml`.
2. **Bing Webmaster Tools** (bing.com/webmasters): jde importovat z Google Search Console. Z Bingu čerpá i vyhledávání v ChatGPT a Copilotu.
3. **Seznam Webmaster** (search.seznam.cz/webmaster): přidat stejnou adresu.

`robots.txt` v kořeni repozitáře je zároveň kořen domény `lovcimasinek.cz`, odkazuje na sitemapu a nic nezakazuje.

## Až bude appka v obchodech

Doplnit skutečné adresy (zástupné texty nedávat, kontrola v CI je odmítne):

1. V `index.html` do JSON-LD přidat pole `sameAs` s odkazy na obchody:
   ```json
   "sameAs": [
     "https://play.google.com/store/apps/details?id=io.github.sabre90.lovcimasinek",
     "https://apps.apple.com/cz/app/…/id…"
   ],
   ```
   a do `operatingSystem` nechat „Web browser (Android, iOS, desktop)“.
2. Do `llms.txt` do části „Odkazy“ přidat řádky:
   ```
   - [Google Play](https://play.google.com/store/apps/details?id=io.github.sabre90.lovcimasinek): appka pro Android
   - [App Store](https://apps.apple.com/…): appka pro iPhone
   ```
3. **Nepřidávat** `<meta name="apple-itunes-app">`. Ten na iPhonu v Safari ukáže pruh „Otevřít v App Store“, tedy viditelnou změnu pro uživatele.

Samotné stránky v obchodech vyhledávače i AI indexují zvlášť podle textů v `store/`. Odkazy z webu jen pomůžou poznat, že web a appky v obchodech jsou totéž.
