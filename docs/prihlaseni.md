# Přihlášení rodiče a záloha alba

Album se dál ukládá v telefonu (localStorage) a appka jde používat bez přihlášení i bez internetu. Když se rodič přihlásí, album se zkopíruje do jeho účtu ve Firebase (Firestore, dokument `albums/{uid}`) a od té doby se drží stejné na všech zařízeních, kde je přihlášený.

- **Sloučení:** při prvním přihlášení na telefonu se úlovky z telefonu přidají k těm v účtu (nic se neztratí, u stejné mašinky zůstane dřívější datum).
- **Offline:** chycení bez signálu se uloží v telefonu a do účtu se pošle, až bude připojení.
- **Odhlášení:** album zůstane v telefonu, jen se přestane synchronizovat.
- **Půjčení alba** do telefonu bez přihlášení: [pujceni-alba.md](pujceni-alba.md).
- **Co se ukládá:** ID chycených mašinek, datum úlovku a jméno na průkazu lovce, pokud ho dítě vyplnilo (pole `name`, nanejvýš 30 znaků; stačí křestní jméno nebo přezdívka). Žádná poloha, žádné fotky.

| Způsob | Co je potřeba | Cena |
| --- | --- | --- |
| Google | jen zapnout ve Firebase | zdarma |
| E-mail a heslo | jen zapnout ve Firebase | zdarma |
| Apple | účet Apple Developer Program | 99 USD ročně |
| Seznam | registrace aplikace u Seznamu + malý worker na Cloudflare | zdarma |

Firebase na tarifu Spark (zdarma, bez karty) bohatě stačí: Firestore má 50 000 čtení a 20 000 zápisů denně.

## 1. Firebase projekt (Google + e-mail)

1. Otevři <https://console.firebase.google.com> → **Create a project** → název `lovci-masinek`. Google Analytics můžeš vypnout.
2. **Build → Authentication → Get started → Sign-in method**
   - **Google** → Enable → vyplň support e-mail → Save.
   - **Email/Password** → Enable (první přepínač, „Email link“ nech vypnutý) → Save.
3. **Authentication → Settings → Authorized domains → Add domain** → `lovcimasinek.cz` a `www.lovcimasinek.cz` (starou `sabre90.github.io` nechat).
4. **Build → Firestore Database → Create database** → lokace `eur3 (europe-west)` → **Start in production mode**.
5. Ve Firestore záložka **Rules** → nahraď obsah textem ze souboru [`firestore.rules`](../firestore.rules) → **Publish**.
6. **Project settings (ozubené kolo) → General → Your apps → ikona `</>` (Web)** → název `Lovci mašinek`, Firebase Hosting nezaškrtávat → Register app.
7. Zobrazí se `const firebaseConfig = { … }`. **Pošli mi hodnoty `apiKey`, `authDomain`, `projectId` a `appId`** (nejsou tajné, patří do kódu webu) a já je doplním do [`js/cloud-config.js`](../js/cloud-config.js).

Tím fungují Google a e-mail.

## 2. Apple (volitelné, placené)

Potřebuješ členství v Apple Developer Program (99 USD/rok).

1. <https://developer.apple.com/account/resources/identifiers> → **+** → **App IDs** → App → popis `Lovci masinek`, Bundle ID např. `cz.lovcimasinek.app` → zaškrtni **Sign in with Apple** → Register.
2. Znovu **+** → **Services IDs** → popis `Lovci masinek web`, identifier např. `cz.lovcimasinek.web` → Register. Otevři ho, zaškrtni **Sign in with Apple → Configure**:
   - Primary App ID: to z kroku 1
   - Domains: `lovci-masinek.firebaseapp.com` (podle tvého `authDomain`)
   - Return URLs: `https://lovci-masinek.firebaseapp.com/__/auth/handler`
3. **Keys → +** → název `Lovci masinek`, zaškrtni **Sign in with Apple** → Configure → vyber App ID → Register → **stáhni `.p8` soubor** (jde jen jednou) a poznamenej si **Key ID**. Team ID je vpravo nahoře v účtu.
4. Ve Firebase: **Authentication → Sign-in method → Apple** → Enable → Services ID, Team ID, Key ID a obsah `.p8` souboru → Save.
5. Napiš mi, že je hotovo, a přidám `"apple"` do seznamu tlačítek.

## 3. Seznam (volitelné, zdarma)

Seznam nabízí OAuth 2, ale ne OpenID Connect, takže ho Firebase neumí napojit přímo. Přihlášení dokončí malý worker na Cloudflare ([`tools/seznam-worker/worker.js`](../tools/seznam-worker/worker.js)): převezme od Seznamu jednorázový kód a vydá Firebase token pro účet `seznam:<id>`. Klientské tajemství tak nikdy není v kódu webu.

1. **Seznam:** <https://vyvojari.seznam.cz/oauth/admin> → přihlas se → přidej službu:
   - název `Lovci mašinek`, URL `https://lovcimasinek.cz/`
   - redirect URI: `https://lovcimasinek.cz/` (přesně takhle, s lomítkem na konci)
   - oprávnění (scope): `identity`
   - Poznamenej si **client_id** a **client_secret**.
2. **Firebase servisní klíč:** Project settings → **Service accounts** → **Generate new private key** → stáhne se JSON. Ten je tajný, nikam ho neposílej, vložíš ho jen do Cloudflare.
3. **Cloudflare:** <https://dash.cloudflare.com> (účet zdarma) → **Workers & Pages → Create → Create Worker** → název `lovci-seznam` → Deploy → **Edit code** → nahraď obsah souborem `tools/seznam-worker/worker.js` → Deploy.
4. Ve workeru **Settings → Variables and Secrets → Add** (typ **Secret**):
   - `SEZNAM_CLIENT_ID` = client_id ze Seznamu
   - `SEZNAM_CLIENT_SECRET` = client_secret ze Seznamu
   - `FIREBASE_SERVICE_ACCOUNT` = celý obsah staženého JSON
   - `ALLOWED_ORIGIN` = `https://lovcimasinek.cz`
   - `ALLOWED_REDIRECT` = `https://lovcimasinek.cz/`
5. **Pošli mi client_id ze Seznamu a adresu workeru** (`https://lovci-seznam.<něco>.workers.dev`). Obojí je veřejné, doplním do `js/cloud-config.js`.

## Na co si dát pozor

- **iPhone a appka na ploše:** Google a Apple se přihlašují v okně (popupu). Pokud ho appka spuštěná z plochy nepustí, zkusí se přesměrování, které na GitHub Pages v Safari nemusí projít. E-mail a Seznam tímhle netrpí. Kdyby to na iPhonu zlobilo, řešením je vlastní doména pro appku.
- **Děti:** přihlašuje se rodič, dítě účet nepotřebuje. Appka neukládá polohu. Jméno dítěte jen to, které si samo napíše na průkaz lovce (křestní jméno nebo přezdívka); bez přihlášení zůstane jen v telefonu.
- **Smazání účtu:** stačí smazat uživatele v Authentication → Users a jeho dokument v `albums` ve Firestore.

## Lokální test bez skutečného Firebase

```
npx firebase-tools emulators:start --project demo-lovci --only auth,firestore
```

a v `js/cloud-config.js` dočasně nastav libovolné `firebase` hodnoty s `projectId: "demo-lovci"` a `emulator: true`.
