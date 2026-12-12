// Nastavení zálohy alba do účtu (Firebase). Dokud je `firebase` null,
// appka funguje jako dřív: album jen v telefonu, bez přihlašování.
// Postup, odkud hodnoty vzít, je v docs/prihlaseni.md.
window.LOVCI_CLOUD = {
  // Z Firebase konzole: Nastavení projektu → Vaše aplikace → Konfigurace SDK.
  // Tyto hodnoty nejsou tajné, patří do kódu webu.
  firebase: null,
  // firebase: {
  //   apiKey: "…",
  //   authDomain: "lovci-masinek.firebaseapp.com",
  //   projectId: "lovci-masinek",
  //   appId: "…",
  // },

  // Které způsoby přihlášení ukázat. Každý musí být zapnutý i ve Firebase konzoli.
  providers: ["google", "email"], // + "apple", "seznam" po nastavení

  // Přihlášení přes Seznam: Seznam není OpenID poskytovatel, takže přihlášení
  // dokončuje malý worker (tools/seznam-worker), který vydá Firebase token.
  seznam: {
    clientId: "",
    workerUrl: "", // např. https://lovci-seznam.<účet>.workers.dev
  },
};
