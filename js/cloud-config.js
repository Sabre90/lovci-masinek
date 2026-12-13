// Nastavení zálohy alba do účtu (Firebase). Dokud je `firebase` null,
// appka funguje jako dřív: album jen v telefonu, bez přihlašování.
// Postup, odkud hodnoty vzít, je v docs/prihlaseni.md.
window.LOVCI_CLOUD = {
  // Z Firebase konzole: Nastavení projektu → Vaše aplikace → Konfigurace SDK.
  // Tyto hodnoty nejsou tajné, patří do kódu webu.
  firebase: {
    apiKey: "AIzaSyDYx26gpIQimRgnhPxOjPA0gG4NsG4QrKc",
    authDomain: "lovci-masinek.firebaseapp.com",
    projectId: "lovci-masinek",
    appId: "1:365878987738:web:cdc819e01a8abf8bd08ee3",
  },

  // Upozornění na akce v okolí (Web Push, docs/upozorneni.md). Veřejný klíč,
  // není tajný. Soukromý klíč k němu je jen v GitHub tajemství VAPID_PRIVATE_KEY.
  vapidPublicKey: "BGlqt7mf_L3JFvs2XZTI5KGJ7Bhrbu9oqEuRIVWtZMXcqoX2WNSpT3IiFCsACrFCPzI42HHpR1Yd3tzdjRQmX0U",

  // Které způsoby přihlášení ukázat. Každý musí být zapnutý i ve Firebase konzoli.
  providers: ["google", "email"], // + "apple", "seznam" po nastavení

  // Přihlášení přes Seznam: Seznam není OpenID poskytovatel, takže přihlášení
  // dokončuje malý worker (tools/seznam-worker), který vydá Firebase token.
  seznam: {
    clientId: "",
    workerUrl: "", // např. https://lovci-seznam.<účet>.workers.dev
  },
};
