// Hodnosti lovce, průkaz a diplomy: „Mladý výpravčí“, „Strojvůdce“…
// Čistá logika bez DOM, aby šla testovat: node tools/test-levels.js
//
// Hodnost plyne z alba (mašinky + razítka míst), nic se neukládá navíc.
// Datum, kdy dítě hodnost získalo, je datum n-tého úlovku, takže diplom
// má pravé datum i po přihlášení na jiném telefonu.
(function (root) {
  "use strict";

  var V = root.LM_VEHICLES || (typeof require === "function" ? require("./vehicles.js") : null);
  var I = root.LM_I18N || (typeof require === "function" ? require("./i18n.js") : null);

  // [kolik úlovků, název]. Texty jsou česky, překlad přes I.t při použití:
  // I.t("Začínající lovec") I.t("Mladý výpravčí") I.t("Pomocník strojvůdce")
  // I.t("Strojvůdce") I.t("Mistr mašinek") I.t("Legenda kolejí")
  var LEVELS = [
    [0, "Začínající lovec"],
    [3, "Mladý výpravčí"],
    [10, "Pomocník strojvůdce"],
    [20, "Strojvůdce"],
    [40, "Mistr mašinek"],
    [70, "Legenda kolejí"],
  ];

  // Úlovky, které se počítají do hodnosti: každá mašinka a každé razítko
  // známého místa. Vrací časy seřazené od nejstaršího.
  function times(album, locById) {
    locById = locById || {};
    return Object.keys(album || {})
      .filter(function (k) {
        return V.isVehicleKey(k) || locById[k];
      })
      .map(function (k) {
        return album[k];
      })
      .sort();
  }

  // Index hodnosti pro daný počet úlovků.
  function indexFor(score) {
    var idx = 0;
    LEVELS.forEach(function (l, i) {
      if (score >= l[0]) idx = i;
    });
    return idx;
  }

  function title(i) {
    return I ? I.t(LEVELS[i][1]) : LEVELS[i][1];
  }

  // Přehled pro průkaz: hodnost, kdy začal lovit, další hodnost a všechny
  // stupně s datem, kdy je dítě získalo (null = ještě ne).
  function status(album, locById) {
    var ts = times(album, locById);
    var score = ts.length;
    var idx = indexFor(score);
    var next = idx + 1 < LEVELS.length ? LEVELS[idx + 1] : null;
    return {
      score: score,
      index: idx,
      title: title(idx),
      since: ts.length ? ts[0] : null,
      next: next ? { index: idx + 1, title: title(idx + 1), at: next[0], missing: next[0] - score } : null,
      levels: LEVELS.map(function (l, i) {
        return { index: i, title: title(i), at: l[0], reached: l[0] === 0 ? ts[0] || null : ts[l[0] - 1] || null };
      }),
    };
  }

  // Nová hodnost po úlovku (index), jinak -1.
  function levelUp(before, after, locById) {
    var a = indexFor(times(before, locById).length);
    var b = indexFor(times(after, locById).length);
    return b > a ? b : -1;
  }

  // Číslo průkazu: z data prvního úlovku, ať je na každém telefonu stejné.
  function cardNo(since) {
    if (!since) return "";
    var d = new Date(since);
    function p(n) {
      return (n < 10 ? "0" : "") + n;
    }
    return "LM " + d.getFullYear() + "-" + p(d.getMonth() + 1) + p(d.getDate()) + "-" + p(d.getHours()) + p(d.getMinutes());
  }

  var api = { LEVELS: LEVELS, times: times, indexFor: indexFor, status: status, levelUp: levelUp, cardNo: cardNo };
  if (typeof module !== "undefined" && module.exports) module.exports = api;
  else root.LM_LEVELS = api;
})(this);
