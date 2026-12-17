# Doména lovcimasinek.cz

Appka běží z GitHub Pages na `https://lovcimasinek.cz/`. Doména je registrovaná u Wedos, DNS spravuje Wedos.

## DNS záznamy (Wedos → Domény → lovcimasinek.cz → DNS záznamy)

Nejdřív smazat výchozí záznamy, které Wedos vytvořil: `A`/`AAAA` pro prázdný název a záznam `*` (hvězdička). Pak přidat:

| Název | Typ | Hodnota |
|---|---|---|
| (prázdné) | A | 185.199.108.153 |
| (prázdné) | A | 185.199.109.153 |
| (prázdné) | A | 185.199.110.153 |
| (prázdné) | A | 185.199.111.153 |
| (prázdné) | AAAA | 2606:50c0:8000::153 |
| (prázdné) | AAAA | 2606:50c0:8001::153 |
| (prázdné) | AAAA | 2606:50c0:8002::153 |
| (prázdné) | AAAA | 2606:50c0:8003::153 |
| www | CNAME | sabre90.github.io |

`MX` záznamy pro poštu nechat, jestli tam jsou. Na konci v Wedosu potvrdit „Uložit změny“ (bez toho se nic nepoužije).

Ochrana před převzetím domény: GitHub → profil → Settings → Pages → Add a domain → `lovcimasinek.cz` → GitHub ukáže `TXT` záznam `_github-pages-challenge-sabre90` → přidat ho ve Wedosu → Verify.

## GitHub Pages

Soubor `CNAME` v kořeni repozitáře nastaví doménu. V repozitáři → Settings → Pages musí být `lovcimasinek.cz` a zaškrtnuté **Enforce HTTPS** (jde zaškrtnout až po vydání certifikátu, do hodiny po funkčním DNS). Stará adresa `https://sabre90.github.io/lovci-masinek/` pak sama přesměruje na novou.

## Co závisí na adrese

- `index.html` (canonical, Open Graph, JSON-LD), `sitemap.xml`, `robots.txt`, `llms.txt`, `tools/test-seo.js`
- Firebase → Authentication → Settings → Authorized domains: `lovcimasinek.cz`, `www.lovcimasinek.cz`
- Google Search Console a Bing Webmaster: nová vlastnost `https://lovcimasinek.cz/`, sitemap `https://lovcimasinek.cz/sitemap.xml`
- Android (TWA): `host` = `lovcimasinek.cz`, `startUrl` = `/?zdroj=android`, `assetlinks.json` v `.well-known/` přímo v tomto repozitáři

## Stará adresa a nainstalovaná appka

Album bez přihlášení je uložené v telefonu pro konkrétní adresu. Kdo měl appku z `sabre90.github.io` a nebyl přihlášený, na nové adrese uvidí prázdné album. Přihlášení album vrátí. Starou ikonu na ploše je lepší smazat a přidat appku znovu z `lovcimasinek.cz`.
