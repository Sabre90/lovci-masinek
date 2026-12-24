// Optional album backup to a parent's account (Firebase Auth + Firestore).
// The app works fully without it: app.js keeps the album in localStorage and
// this module only mirrors it into albums/{uid} once someone signs in.
// Firebase is loaded from Google's CDN only when js/cloud-config.js is filled in.

const SDK = "https://www.gstatic.com/firebasejs/13.5.0/";
const UID_KEY = "vindobona_cloud_uid"; // album on this device already merged into this account
const SEZNAM_STATE_KEY = "vindobona_seznam_state";
const SEZNAM_AUTH = "https://login.seznam.cz/api/v1/oauth/auth";

const cfg = window.LOVCI_CLOUD || {};
const I = window.LM_I18N;
const t = I.t;
const area = document.getElementById("accountArea");
const Lend = window.LM_LEND; // půjčení alba do cizího telefonu (js/lend.js)
const albumNote = document.getElementById("albumCloudNote");

const PROVIDER_LABEL = {
  google: "Google",
  apple: "Apple",
  seznam: "Seznam",
  email: t("E-mail a heslo"),
};

let fb = null; // loaded SDK modules + instances
let user = null;
let unsubscribeAlbum = null;
let syncState = "idle"; // idle | syncing | synced | offline
let busy = false;
let nameTimer = null; // čekající zápis jména na průkazu do účtu
let emailOpen = false;
let message = null; // { text, kind: "error" | "info" }
let deleteOpen = false; // "Smazat účet" confirmation step shown

function esc(s) {
  return String(s == null ? "" : s).replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}

function albumReady() {
  if (window.LovciAlbum) return Promise.resolve(window.LovciAlbum);
  return new Promise((resolve) => {
    document.addEventListener("lovci:ready", () => resolve(window.LovciAlbum), { once: true });
  });
}

function providers() {
  const list = Array.isArray(cfg.providers) ? cfg.providers : ["google", "email"];
  return list.filter((p) => {
    if (!PROVIDER_LABEL[p]) return false;
    if (p === "seznam") return !!(cfg.seznam && cfg.seznam.clientId && cfg.seznam.workerUrl);
    return true;
  });
}

// ---------- Rendering ----------

function providerIcon(p) {
  // Simple one-colour marks in the app's ink style (not the brands' logos).
  const icons = {
    google: '<path d="M20 12.2c0-.6-.1-1.2-.2-1.7H12v3.3h4.5a4 4 0 0 1-1.7 2.6v2.1h2.8c1.6-1.5 2.4-3.7 2.4-6.3Z"/><path d="M12 20.5c2.3 0 4.2-.8 5.6-2l-2.8-2.1c-.7.5-1.7.8-2.8.8-2.2 0-4-1.5-4.7-3.4H4.4v2.2A8.5 8.5 0 0 0 12 20.5Z"/><path d="M7.3 13.8a5 5 0 0 1 0-3.6V8H4.4a8.5 8.5 0 0 0 0 8Z"/><path d="M12 6.8c1.3 0 2.4.4 3.3 1.3l2.5-2.5A8.5 8.5 0 0 0 4.4 8l2.9 2.2c.7-2 2.5-3.4 4.7-3.4Z"/>',
    apple: '<path d="M15.5 3.5c.1 1.1-.3 2.2-1 3-.7.8-1.7 1.3-2.7 1.2-.1-1 .4-2.1 1-2.8.7-.8 1.8-1.3 2.7-1.4ZM18.6 16.6c-.5 1.1-.7 1.6-1.3 2.6-.9 1.3-2.1 3-3.6 3-1.3 0-1.7-.9-3.5-.9s-2.2.9-3.5.9c-1.5 0-2.6-1.5-3.5-2.8-2.4-3.7-2.7-8-1.2-10.3 1.1-1.6 2.7-2.6 4.3-2.6s2.6.9 3.9.9c1.3 0 2.1-.9 3.9-.9 1.4 0 2.9.8 3.9 2.1-3.4 1.9-2.9 6.8.6 8Z"/>',
    seznam: '<path d="M17 5.5c-3-1.6-9.5-1-10.3 2.4-.9 3.6 9.4 4.2 9.2 7.6-.2 3.1-6.4 3.6-9.4 2.2"/>',
    email: '<rect x="3.5" y="6" width="17" height="12" rx="1.5"/><path d="m4 7 8 6 8-6"/>',
  };
  const filled = p === "google" || p === "apple";
  return `<svg class="acc-ico" viewBox="0 0 24 24" aria-hidden="true" ${filled ? 'fill="currentColor" stroke="none"' : 'fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"'}>${icons[p]}</svg>`;
}

function messageHTML() {
  if (!message) return "";
  return `<p class="acc-msg ${message.kind === "error" ? "err" : ""}" role="${message.kind === "error" ? "alert" : "status"}">${esc(message.text)}</p>`;
}

function signedOutHTML() {
  const list = providers();
  const buttons = list
    .filter((p) => p !== "email")
    .map((p) => `<button type="button" class="acc-btn" data-provider="${p}" ${busy ? "disabled" : ""}>${providerIcon(p)}<span>${t("Přihlásit přes {name}", { name: PROVIDER_LABEL[p] })}</span></button>`)
    .join("");
  const email = list.includes("email")
    ? emailOpen
      ? `<form class="acc-form" id="accEmailForm" novalidate>
          <label>${t("E-mail")}<input type="email" name="email" autocomplete="username" required inputmode="email" /></label>
          <label>${t("Heslo")}<input type="password" name="password" autocomplete="current-password" minlength="6" required /></label>
          <div class="acc-form-row">
            <button type="submit" class="acc-btn acc-primary" data-email-action="signin" ${busy ? "disabled" : ""}>${t("Přihlásit")}</button>
            <button type="submit" class="acc-btn" data-email-action="signup" ${busy ? "disabled" : ""}>${t("Založit účet")}</button>
          </div>
          <button type="button" class="btn-link" id="accReset">${t("Zapomenuté heslo")}</button>
        </form>`
      : `<button type="button" class="acc-btn" id="accEmailOpen" ${busy ? "disabled" : ""}>${providerIcon("email")}<span>${t("Přihlásit e-mailem")}</span></button>`
    : "";
  return `<div class="pass">
      <div class="pass-top"><span class="ticket-label">${t("Rodičovská průkazka")}</span><span class="pass-state">${t("Nepřihlášeno")}</span></div>
      <div class="pass-body">
        <p class="pass-lead">${t("Album je teď jen v tomto telefonu. Po přihlášení se uloží do účtu, přežije výměnu telefonu a jde mít na více zařízeních.")}</p>
        <div class="acc-list">${buttons}${email}</div>
        ${messageHTML()}
        <p class="pass-fine">${t("Přihlašuje se rodič. Dítě účet nepotřebuje a appka jde dál používat i bez přihlášení.")} ${t("Po přihlášení můžete album půjčit třeba dědovi do jeho telefonu.")}</p>
      </div>
    </div>`;
}

function signedInHTML() {
  const name = user.displayName || user.email || t("Rodič");
  const via = (user.providerData[0] && user.providerData[0].providerId) || "";
  const viaLabel = via === "google.com" ? "Google" : via === "apple.com" ? "Apple" : via === "password" ? t("e-mail") : "Seznam";
  const state =
    syncState === "synced" ? t("Uloženo v účtu") : syncState === "offline" ? t("Bez připojení, uloží se později") : t("Ukládám…");
  return `<div class="pass is-on">
      <div class="pass-top"><span class="ticket-label">${t("Rodičovská průkazka")}</span><span class="pass-state on">${t("Platná")}</span></div>
      <div class="pass-body">
        <p class="pass-name">${esc(name)}</p>
        <p class="pass-via">${esc(t("Přihlášeno přes {name}", { name: viaLabel }))}</p>
        <div class="pass-perf"></div>
        <p class="pass-sync"><span class="dot ${syncState}"></span>${esc(state)}</p>
        ${messageHTML()}
        ${Lend.html()}
        <button type="button" class="btn-link" id="accSignOut">${t("Odhlásit")}</button>
        ${deleteHTML(via)}
      </div>
    </div>`;
}

// Deleting the account (required by the app stores): album in the account and
// the login itself. The album on this phone stays.
function deleteHTML(via) {
  if (!deleteOpen)
    return `<button type="button" class="btn-link acc-del-open" id="accDeleteOpen">${t("Smazat účet")}</button>`;
  const pwd = via === "password"
    ? `<label>${t("Heslo")}<input type="password" name="password" autocomplete="current-password" required /></label>`
    : "";
  return `<form class="acc-form acc-del" id="accDeleteForm" novalidate>
      <p class="acc-del-lead">${t("Smaže se účet i album uložené v účtu. Album v tomto telefonu zůstane. Vrátit to nejde.")}</p>
      ${pwd}
      <div class="acc-form-row">
        <button type="submit" class="acc-btn acc-danger" ${busy ? "disabled" : ""}>${t("Smazat účet natrvalo")}</button>
        <button type="button" class="acc-btn" id="accDeleteCancel" ${busy ? "disabled" : ""}>${t("Nechat")}</button>
      </div>
    </form>`;
}

function render() {
  if (!area) return;
  if (!cfg.firebase || !cfg.firebase.apiKey) {
    area.innerHTML = `<div class="note"><p>${t("Album je uložené jen v tomto telefonu. Ukládání do účtu se připravuje.")}</p></div>`;
    if (albumNote) albumNote.innerHTML = "";
    return;
  }
  if (window.LM_LOAN.active()) {
    // Půjčené album: vlastní účet tohoto telefonu se do něj nesmí zapsat.
    area.innerHTML = `<div class="note"><p>${t("Teď lovíte do půjčeného alba. Účet se tu zase ukáže, až ho vrátíte.")}</p></div>`;
    if (albumNote) albumNote.innerHTML = "";
    return;
  }
  if (!fb) {
    area.innerHTML = `<div class="note"><p>${message ? esc(message.text) : t("Načítám…")}</p></div>`;
    return;
  }
  area.innerHTML = user ? signedInHTML() : signedOutHTML();
  if (albumNote) {
    albumNote.innerHTML = user
      ? ""
      : `<button type="button" class="notice album-cloud" id="albumCloudBtn">${t("Album je jen v tomto telefonu.")} <strong>${t("Uložit do účtu rodiče")}</strong></button>`;
    const b = document.getElementById("albumCloudBtn");
    if (b) b.addEventListener("click", goToAccount);
  }
  bind();
  if (user) Lend.bind(area);
}

function goToAccount() {
  const tab = document.querySelector('nav.tabbar button[data-tab="settings"]');
  if (tab) tab.click();
  window.setTimeout(() => (document.getElementById("setAccount") || area).scrollIntoView({ behavior: "smooth", block: "start" }), 50);
}

function bind() {
  area.querySelectorAll("[data-provider]").forEach((b) =>
    b.addEventListener("click", () => signIn(b.getAttribute("data-provider")))
  );
  const open = document.getElementById("accEmailOpen");
  if (open)
    open.addEventListener("click", () => {
      emailOpen = true;
      message = null;
      render();
      const input = area.querySelector('input[name="email"]');
      if (input) input.focus();
    });
  const form = document.getElementById("accEmailForm");
  if (form) {
    let action = "signin";
    form.querySelectorAll("[data-email-action]").forEach((b) =>
      b.addEventListener("click", () => (action = b.getAttribute("data-email-action")))
    );
    form.addEventListener("submit", (ev) => {
      ev.preventDefault();
      emailSignIn(action, form.email.value.trim(), form.password.value);
    });
    document.getElementById("accReset").addEventListener("click", () => resetPassword(form.email.value.trim()));
  }
  const out = document.getElementById("accSignOut");
  if (out) out.addEventListener("click", signOut);
  const delOpen = document.getElementById("accDeleteOpen");
  if (delOpen)
    delOpen.addEventListener("click", () => {
      deleteOpen = true;
      message = null;
      render();
    });
  const delCancel = document.getElementById("accDeleteCancel");
  if (delCancel)
    delCancel.addEventListener("click", () => {
      deleteOpen = false;
      render();
    });
  const delForm = document.getElementById("accDeleteForm");
  if (delForm)
    delForm.addEventListener("submit", (ev) => {
      ev.preventDefault();
      deleteAccount(delForm.password ? delForm.password.value : "");
    });
}

// ---------- Errors ----------

function errorText(err) {
  const code = (err && err.code) || "";
  const map = {
    "auth/invalid-email": t("Tohle nevypadá jako e-mailová adresa."),
    "auth/missing-password": t("Vyplňte heslo."),
    "auth/weak-password": t("Heslo musí mít aspoň 6 znaků."),
    "auth/email-already-in-use": t("Účet s tímto e-mailem už existuje. Zkuste se přihlásit."),
    "auth/invalid-credential": t("E-mail nebo heslo nesedí."),
    "auth/wrong-password": t("E-mail nebo heslo nesedí."),
    "auth/user-not-found": t("Účet s tímto e-mailem neexistuje. Můžete ho založit."),
    "auth/too-many-requests": t("Příliš mnoho pokusů. Zkuste to za chvíli."),
    "auth/network-request-failed": t("Chybí připojení k internetu."),
    "auth/popup-closed-by-user": t("Přihlášení bylo zavřeno."),
    "auth/cancelled-popup-request": t("Přihlášení bylo zavřeno."),
    "auth/account-exists-with-different-credential":
      t("Tenhle e-mail už má účet s jiným způsobem přihlášení. Přihlaste se prosím tím původním."),
    "auth/unauthorized-domain": t("Tahle adresa není ve Firebase povolená (Authentication → Settings → Authorized domains)."),
    "auth/operation-not-allowed": t("Tenhle způsob přihlášení není ve Firebase zapnutý."),
  };
  return map[code] || t("Přihlášení se nepovedlo. Zkuste to prosím znovu.");
}

function fail(err) {
  console.warn("[účet]", err);
  busy = false;
  message = { kind: "error", text: errorText(err) };
  render();
}

// ---------- Sign in / out ----------

async function signIn(p) {
  if (p === "seznam") return seznamStart();
  const a = fb.auth;
  let provider;
  if (p === "google") {
    provider = new a.GoogleAuthProvider();
    provider.setCustomParameters({ prompt: "select_account" });
  } else if (p === "apple") {
    provider = new a.OAuthProvider("apple.com");
    provider.addScope("email");
    provider.addScope("name");
    provider.setCustomParameters({ locale: I.lang() === "cs" ? "cs_CZ" : "en_GB" });
  } else return;
  busy = true;
  message = null;
  render();
  try {
    await a.signInWithPopup(fb.authInstance, provider);
  } catch (err) {
    // Installed home-screen apps and some browsers refuse popups; a full-page
    // redirect works there instead.
    if (err && (err.code === "auth/popup-blocked" || err.code === "auth/operation-not-supported-in-this-environment")) {
      try {
        await a.signInWithRedirect(fb.authInstance, provider);
        return;
      } catch (err2) {
        return fail(err2);
      }
    }
    return fail(err);
  }
  busy = false;
}

async function emailSignIn(action, email, password) {
  const a = fb.auth;
  busy = true;
  message = null;
  render();
  try {
    if (action === "signup") await a.createUserWithEmailAndPassword(fb.authInstance, email, password);
    else await a.signInWithEmailAndPassword(fb.authInstance, email, password);
    busy = false;
    emailOpen = false;
  } catch (err) {
    fail(err);
    const input = area.querySelector('input[name="email"]');
    if (input) input.value = email;
  }
}

async function resetPassword(email) {
  if (!email) {
    message = { kind: "error", text: t("Nejdřív napište e-mail, pošleme na něj odkaz pro nové heslo.") };
    return render();
  }
  try {
    await fb.auth.sendPasswordResetEmail(fb.authInstance, email);
    message = { kind: "info", text: t("Pokud účet existuje, poslali jsme odkaz pro nové heslo na {email}.", { email: email }) };
    render();
    const input = area.querySelector('input[name="email"]');
    if (input) input.value = email;
  } catch (err) {
    fail(err);
  }
}

async function signOut() {
  Lend.stop();
  if (unsubscribeAlbum) unsubscribeAlbum();
  unsubscribeAlbum = null;
  try {
    window.localStorage.removeItem(UID_KEY);
  } catch (e) {}
  await fb.auth.signOut(fb.authInstance);
  message = { kind: "info", text: t("Odhlášeno. Album zůstává v tomto telefonu.") };
  render();
}

async function deleteAccount(password) {
  const a = fb.auth;
  const f = fb.fs;
  const u = user;
  const via = (u.providerData[0] && u.providerData[0].providerId) || "";
  busy = true;
  message = null;
  render();
  try {
    // Firebase deletes a login only right after signing in, so confirm first.
    if (via === "password") {
      await a.reauthenticateWithCredential(u, a.EmailAuthProvider.credential(u.email, password));
    } else if (via === "google.com") {
      const p = new a.GoogleAuthProvider();
      p.setCustomParameters({ prompt: "select_account", login_hint: u.email || "" });
      await a.reauthenticateWithPopup(u, p);
    } else if (via === "apple.com") {
      await a.reauthenticateWithPopup(u, new a.OAuthProvider("apple.com"));
    }
    // Stop mirroring first, or the emptied account would empty this phone's album.
    if (unsubscribeAlbum) unsubscribeAlbum();
    unsubscribeAlbum = null;
    await Lend.removeAll();
    await f.deleteDoc(f.doc(fb.db, "albums", u.uid));
    await a.deleteUser(u);
    try {
      window.localStorage.removeItem(UID_KEY);
    } catch (e) {}
    busy = false;
    deleteOpen = false;
    message = { kind: "info", text: t("Účet je smazaný. Album zůstává v tomto telefonu.") };
    render();
  } catch (err) {
    console.warn("[účet] smazání", err);
    busy = false;
    const code = (err && err.code) || "";
    if (code === "auth/requires-recent-login")
      message = { kind: "error", text: t("Z bezpečnosti se prosím odhlaste, znovu přihlaste a smažte účet hned potom.") };
    else message = { kind: "error", text: code.startsWith("auth/") ? errorText(err) : t("Smazání se nepovedlo. Zkuste to prosím znovu.") };
    render();
    if (user && !unsubscribeAlbum) startSync(user);
  }
}

// ---------- Seznam (OAuth 2 → worker → Firebase custom token) ----------

function seznamRedirectUri() {
  return window.location.origin + window.location.pathname;
}

function seznamStart() {
  const state = Array.from(crypto.getRandomValues(new Uint8Array(16)), (b) => b.toString(16).padStart(2, "0")).join("");
  try {
    window.sessionStorage.setItem(SEZNAM_STATE_KEY, state);
  } catch (e) {}
  const q = new URLSearchParams({
    client_id: cfg.seznam.clientId,
    scope: "identity",
    response_type: "code",
    redirect_uri: seznamRedirectUri(),
    state,
  });
  window.location.href = SEZNAM_AUTH + "?" + q.toString();
}

async function seznamFinish() {
  const params = new URLSearchParams(window.location.search);
  const code = params.get("code");
  const state = params.get("state");
  let expected = null;
  try {
    expected = window.sessionStorage.getItem(SEZNAM_STATE_KEY);
    window.sessionStorage.removeItem(SEZNAM_STATE_KEY);
  } catch (e) {}
  if (!state || !expected || (!code && !params.get("error"))) return;
  // Clean the address bar either way.
  params.delete("code");
  params.delete("state");
  params.delete("error");
  const rest = params.toString();
  window.history.replaceState(null, "", window.location.pathname + (rest ? "?" + rest : "") + window.location.hash);
  if (state !== expected || !code) {
    message = { kind: "error", text: t("Přihlášení přes Seznam bylo zrušeno.") };
    return;
  }
  busy = true;
  try {
    const res = await fetch(cfg.seznam.workerUrl, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ code, redirect_uri: seznamRedirectUri() }),
    });
    if (!res.ok) throw new Error("worker " + res.status);
    const data = await res.json();
    const cred = await fb.auth.signInWithCustomToken(fb.authInstance, data.token);
    if (data.name && !cred.user.displayName) {
      await fb.auth.updateProfile(cred.user, { displayName: data.name });
    }
    busy = false;
  } catch (err) {
    console.warn("[účet] Seznam", err);
    busy = false;
    message = { kind: "error", text: t("Přihlášení přes Seznam se nepovedlo. Zkuste to prosím znovu.") };
  }
}

// ---------- Album sync ----------

function mergeAlbums(a, b) {
  const out = Object.assign({}, a);
  Object.keys(b || {}).forEach((id) => {
    // Keep the earlier catch date when both sides have the same locomotive.
    if (!out[id] || (b[id] && b[id] < out[id])) out[id] = b[id];
  });
  return out;
}

async function startSync(u) {
  const f = fb.fs;
  const album = await albumReady();
  const ref = f.doc(fb.db, "albums", u.uid);
  syncState = "syncing";
  render();

  let mergedUid = null;
  try {
    mergedUid = window.localStorage.getItem(UID_KEY);
  } catch (e) {}
  if (mergedUid !== u.uid) {
    // First sign-in on this device: add what was caught here to the account.
    try {
      const snap = await f.getDoc(ref);
      const remote = (snap.exists() && snap.data().caught) || {};
      const local = album.get();
      const merged = mergeAlbums(remote, local);
      const added = Object.keys(merged).length - Object.keys(remote).length;
      // Jméno na průkazu: platí to z účtu, jinak se do účtu uloží to z telefonu.
      const remoteName = (snap.exists() && snap.data().name) || "";
      const localName = cleanName(album.name());
      await f.setDoc(ref, { caught: merged, updatedAt: f.serverTimestamp() }, { merge: true });
      album.replace(merged);
      // Jméno zvlášť: kdyby zápis jména selhal, album se uloží i tak.
      if (remoteName) album.setName(remoteName);
      else if (localName) onName({ detail: { name: localName } });
      window.localStorage.setItem(UID_KEY, u.uid);
      if (added > 0) album.toast(I.tn(added, "Do účtu přibyla {n} známka z tohoto telefonu", "Do účtu přibyly {n} známky z tohoto telefonu", "Do účtu přibylo {n} známek z tohoto telefonu"));
    } catch (err) {
      console.warn("[účet] sloučení", err);
      syncState = "offline";
      render();
      // Try again when the connection comes back.
      window.addEventListener("online", () => user && user.uid === u.uid && startSync(u), { once: true });
      return;
    }
  }

  Lend.start({ f, db: fb.db, uid: u.uid, album, render });
  if (unsubscribeAlbum) unsubscribeAlbum();
  unsubscribeAlbum = f.onSnapshot(
    ref,
    { includeMetadataChanges: true },
    (snap) => {
      const data = snap.exists() ? snap.data() : {};
      album.replace(data.caught || {});
      // Jméno se z účtu převezme, jen když nečeká vlastní zápis z telefonu.
      // Účet bez jména (třeba z doby před průkazem) dostane to z telefonu.
      if (!nameTimer && !snap.metadata.hasPendingWrites) {
        if (data.name) album.setName(data.name);
        else if (cleanName(album.name()) && !snap.metadata.fromCache) onName({ detail: { name: album.name() } });
      }
      if (!snap.metadata.fromCache) Lend.sync();
      const next = snap.metadata.hasPendingWrites || snap.metadata.fromCache ? (navigator.onLine ? "syncing" : "offline") : "synced";
      if (next !== syncState) {
        syncState = next;
        render();
      }
    },
    (err) => {
      console.warn("[účet] odběr", err);
      syncState = "offline";
      render();
    }
  );
}

function onCatch(ev) {
  if (!user || !fb) return;
  const f = fb.fs;
  const ref = f.doc(fb.db, "albums", user.uid);
  f.setDoc(ref, { caught: { [ev.detail.id]: ev.detail.at }, updatedAt: f.serverTimestamp() }, { merge: true }).catch((e) =>
    console.warn("[účet] uložení", e)
  );
}

function onUncatch(ev) {
  if (!user || !fb) return;
  const f = fb.fs;
  const ref = f.doc(fb.db, "albums", user.uid);
  f.updateDoc(ref, new f.FieldPath("caught", ev.detail.id), f.deleteField(), "updatedAt", f.serverTimestamp()).catch((e) =>
    console.warn("[účet] uložení", e)
  );
}

// Jméno na průkazu lovce: nanejvýš 30 znaků (stejně jako firestore.rules).
function cleanName(v) {
  return String(v || "").replace(/\s+/g, " ").trim().slice(0, 30);
}

// Dítě píše po písmenkách, do účtu se jméno uloží až chvíli po dopsání.
function onName(ev) {
  if (!user || !fb) return;
  const uid = user.uid;
  window.clearTimeout(nameTimer);
  nameTimer = window.setTimeout(() => {
    nameTimer = null;
    if (!user || user.uid !== uid) return;
    const f = fb.fs;
    const name = cleanName(ev.detail.name);
    f.setDoc(f.doc(fb.db, "albums", uid), { name: name || f.deleteField(), updatedAt: f.serverTimestamp() }, { merge: true }).catch((e) =>
      console.warn("[účet] jméno", e)
    );
  }, 800);
}

// ---------- Boot ----------

async function boot() {
  render();
  document.addEventListener("lovci:account", goToAccount); // nabídka po úlovku (js/app.js)
  if (!cfg.firebase || !cfg.firebase.apiKey || window.LM_LOAN.active()) return;
  try {
    const [app, auth, fs] = await Promise.all([
      import(SDK + "firebase-app.js"),
      import(SDK + "firebase-auth.js"),
      import(SDK + "firebase-firestore.js"),
    ]);
    const fbApp = app.initializeApp(cfg.firebase);
    const authInstance = auth.getAuth(fbApp);
    authInstance.languageCode = I.lang();
    let db;
    try {
      db = fs.initializeFirestore(fbApp, {
        localCache: fs.persistentLocalCache({ tabManager: fs.persistentMultipleTabManager() }),
      });
    } catch (e) {
      db = fs.getFirestore(fbApp);
    }
    if (cfg.emulator) {
      // Local testing only (firebase emulators:start).
      auth.connectAuthEmulator(authInstance, "http://127.0.0.1:9099", { disableWarnings: true });
      fs.connectFirestoreEmulator(db, "127.0.0.1", 8080);
    }
    fb = { auth, fs, authInstance, db };
  } catch (err) {
    console.warn("[účet] Firebase se nenačetl", err);
    message = { kind: "info", text: t("Účet teď není dostupný (bez připojení?). Album se ukládá v telefonu.") };
    render();
    window.addEventListener("online", () => window.location.reload(), { once: true });
    return;
  }

  document.addEventListener("lovci:catch", onCatch);
  document.addEventListener("lovci:uncatch", onUncatch);
  document.addEventListener("lovci:name", onName);

  await seznamFinish();
  fb.auth.getRedirectResult(fb.authInstance).catch(fail);

  fb.auth.onAuthStateChanged(fb.authInstance, (u) => {
    user = u;
    busy = false;
    if (u) {
      message = null;
      startSync(u);
    } else {
      if (unsubscribeAlbum) unsubscribeAlbum();
      unsubscribeAlbum = null;
      Lend.stop();
      syncState = "idle";
    }
    render();
  });
  window.addEventListener("online", () => user && render());
  window.addEventListener("offline", () => {
    if (user) {
      syncState = "offline";
      render();
    }
  });
}

boot();
