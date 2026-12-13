# Google Play: co zbývá v lednu

Vše, co šlo připravit zdarma, je hotové:

- **Balíček** `android/`: Android appka typu Trusted Web Activity (TWA). Otevře web appky v Chromu na celou obrazovku, bez adresního řádku. Appku tedy dál stačí měnit na webu, Android verze se sama aktualizuje. Vyrobil ji Bubblewrap (`android/twa-manifest.json`).
- **Sestavení** dělá GitHub: workflow „Android balíček (Google Play)“ (`.github/workflows/android.yml`) při každé změně v `android/` nebo ručně přes **Actions → Android balíček → Run workflow**. Vyrobí `.aab` pro Google Play a `.apk` na zkoušku, zkontroluje je (jméno balíčku, podpis, žádné oprávnění k poloze ani reklamnímu id) a spustí appku v emulátoru Androidu.
- **Texty a obrázky** do obchodu jsou ve `store/` (viz `store/README.md`).
- **Zásady ochrany soukromí:** https://sabre90.github.io/lovci-masinek/soukromi.html (anglicky `privacy.html`). Smazání účtu: v appce Nastavení → Účet → Smazat účet, na webu `soukromi.html#smazani`.

Jméno balíčku je **`io.github.sabre90.lovcimasinek`**. Po prvním nahrání do Google Play už nejde změnit.

## Postup (asi 2 hodiny práce + 14 dní testování)

### 1. Účet vývojáře (25 USD, jednou)

https://play.google.com/console/signup → osobní účet. Google chce ověřit totožnost (doklad) a telefon. Trvá to pár dní.

**Pozor:** nové osobní účty musí před zveřejněním nechat appku **14 dní v uzavřeném testu s aspoň 12 testery**, kteří jsou přihlášení celou dobu bez přerušení ([pravidlo Google](https://support.google.com/googleplay/android-developer/answer/14151465)). Testeři = lidé s Androidem a účtem Google (rodina, kamarádi, rodiče od dětí). Seznam e-mailů je dobré mít připravený dopředu.

### 2. Klíč pro nahrávání (zdarma, jednou)

Google podepisuje appku vlastním klíčem (Play App Signing). My potřebujeme jen klíč pro nahrávání. Na Macu v Terminálu (Java je potřeba: `brew install openjdk`, nebo stačí říct Claudovi, ať klíč vyrobí):

```sh
keytool -genkeypair -v -keystore lovci-upload.jks -alias upload \
  -keyalg RSA -keysize 2048 -validity 10000 -dname "CN=Lovci masinek"
base64 -i lovci-upload.jks | pbcopy   # zkopíruje obsah do schránky
```

Soubor `lovci-upload.jks` a heslo si uložte bezpečně (správce hesel). Do repozitáře nepatří.

GitHub → repozitář → **Settings → Secrets and variables → Actions → New repository secret**:

- `ANDROID_UPLOAD_KEYSTORE` = obsah schránky (base64 klíče),
- `ANDROID_UPLOAD_KEYSTORE_PASSWORD` = heslo.

Pak **Actions → Android balíček (Google Play) → Run workflow** (versionCode nechat prázdné). V Artifacts bude `lovci-masinek-aab` (bez „jen-na-zkousku“ v názvu). Dokud tajemství chybí, workflow podepíše dočasným klíčem a artefakt se jmenuje `lovci-masinek-aab-jen-na-zkousku`: ten do Google Play nenahrávat.

### 3. Appka v Play Console

1. **Vytvořit aplikaci:** název „Lovci mašinek“, výchozí jazyk čeština, Aplikace, Zdarma.
2. **Obsah aplikace** (Policy → App content), odpovědi jsou v `store/README.md`: zásady ochrany soukromí, reklamy (ne), přístup k appce (vše bez přihlášení), hodnocení obsahu, cílová skupina, bezpečnost dat, smazání účtu.
3. **Záznam v obchodě:** texty ze `store/cs.md` a `store/en.md` (přidat překlad English), obrázky z `store/out/` (vyrobí `node tools/store-assets.js`, hotové jsou i v souborech projektu `lovci-masinek/obchody/`).
4. **Testování → Uzavřené testování → Vytvořit verzi** → nahrát `app-release.aab` → přidat testery (seznam e-mailů) → odeslat ke kontrole. Testerům poslat odkaz na připojení.
5. **Po 14 dnech:** Produkce → požádat o přístup k produkci (Google se ptá na průběh testu) → vytvořit verzi ze stejného `.aab`.

### 4. Ověření webu (aby nebyl vidět adresní řádek)

Android pozná, že appka a web patří k sobě, podle souboru `https://sabre90.github.io/.well-known/assetlinks.json`. Musí být v kořeni domény, ne v `/lovci-masinek/`, a proto ho GitHub Pages ukáže jen z repozitáře **`Sabre90/sabre90.github.io`**.

1. Play Console → appka → **Nastavení → Integrita aplikace → Podepisování aplikace**: zkopírovat **SHA-256 otisk klíče podpisu aplikace** (Google) a **klíče pro nahrávání**. Otisk klíče pro nahrávání je i v souhrnu běhu workflow.
2. Vytvořit veřejný repozitář `sabre90.github.io` (nebo říct Claudovi) se dvěma soubory:
   - `.well-known/assetlinks.json` = `android/assetlinks.json` s doplněnými otisky,
   - `.nojekyll` (prázdný, jinak GitHub složku s tečkou nezveřejní).
3. V repozitáři Settings → Pages → Deploy from branch `main`.
4. Kontrola: https://developers.google.com/digital-asset-links/tools/generator (doména `sabre90.github.io`, balíček `io.github.sabre90.lovcimasinek`, otisk).

Bez toho appka funguje taky, jen nahoře ukazuje lištu s adresou.

## Další verze

Změny webu se do Android appky dostanou samy. Nový `.aab` je potřeba jen při změně v `android/` (ikona, barvy, jméno): Run workflow s vyšším **versionCode** (výchozí je číslo běhu workflow, takže stačí nechat prázdné) a nahrát v Play Console.

Změna nastavení v `android/twa-manifest.json` se do projektu promítne přes Bubblewrap: `npx @bubblewrap/cli update` ve složce `android/` (potřebuje přístup na sabre90.github.io a JDK 17).

## Co jsme rozhodli a proč

- **TWA místo přepisu do nativní appky:** jeden kód pro web, Android i iPhone na ploše. Google Play TWA povoluje, protože web je náš.
- **Bez oprávnění k poloze v Android balíčku:** polohu chce web přes Chrome (jako dosud), ne Android appka. Zásady Google pro dětské appky zakazují appkám jen pro děti žádat o polohu, proto cílovou skupinu doporučujeme „rodiny“ včetně dospělých (viz `store/README.md`).
- **App Store (iPhone)** připravený není: Apple účet stojí 99 USD ročně a webové obaly často odmítá (pravidlo 4.2). Na iPhonu appka už teď funguje přes Safari → Sdílet → Přidat na plochu. Texty a obrázky pro App Store ve `store/` jsou pro případ, že se do toho pustíme.
