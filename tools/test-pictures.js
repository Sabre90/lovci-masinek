#!/usr/bin/env node
// Testy kreslených obrázků mašinek: node tools/test-pictures.js
"use strict";
const P = require("../js/pictures.js");
const vehicles = require("../data/vehicles.json");
const assert = require("assert");
let n = 0;
function t(name, fn) {
  try {
    fn();
  } catch (e) {
    console.error("SELHALO:", name);
    throw e;
  }
  n++;
}

t("každá mašinka má obrázek se známým tvarem a nátěrem", () => {
  vehicles.forEach((v) => {
    const look = P.lookFor(v);
    assert.ok(P.SHAPES[look.shape], v.id + ": neznámý tvar " + look.shape);
    assert.ok(look.colors && look.colors.body, v.id + ": chybí barva");
    if (v.look && typeof v.look.livery === "string") assert.ok(P.LIVERIES[v.look.livery], v.id + ": neznámý nátěr " + v.look.livery);
    const s = P.svg(v);
    const m = /^<svg [^>]*viewBox="0 0 (\d+) 72"/.exec(s);
    assert.ok(m && +m[1] >= 100 && +m[1] <= 220 && /<\/svg>$/.test(s), v.id + ": viewBox");
    assert.ok(!/undefined|NaN/.test(s), v.id + ": v SVG je undefined/NaN");
  });
});
t("skutečné barvy známých mašinek", () => {
  const c = (number, kind) => P.lookFor({ number, kind }).colors.body;
  assert.strictEqual(P.lookFor({ number: "477.043", kind: "steam" }).livery, "papousek");
  assert.strictEqual(P.lookFor({ number: "498.022", kind: "steam" }).livery, "albatros");
  assert.strictEqual(c("464.202", "steam"), P.LIVERIES.green.body);
  assert.strictEqual(P.lookFor({ number: "T 478.1006", kind: "diesel" }).shape, "box");
  assert.strictEqual(P.lookFor({ number: "M 131.1454", kind: "railcar" }).livery, "wine");
  assert.strictEqual(P.lookFor({ number: "714.015", kind: "diesel" }).livery, "purpleGrey");
  assert.strictEqual(P.lookFor({ number: "854.225", kind: "railcar" }).livery, "hydra");
});
t("neznámá řada dostane výchozí podle druhu", () => {
  assert.strictEqual(P.lookFor({ number: "Neznámá 1", kind: "steam" }).shape, "steamTank");
  assert.strictEqual(P.lookFor({ number: "X 1", kind: "railcar" }).shape, "railcar");
  assert.strictEqual(P.lookFor({ number: "X 1", kind: "nesmysl" }).shape, "steamTank");
});
t("look ve vehicles.json přebije pravidlo", () => {
  const l = P.lookFor({ number: "475.111", kind: "steam", look: { livery: "green", shape: "steamTank" } });
  assert.strictEqual(l.shape, "steamTank");
  assert.strictEqual(l.colors.body, P.LIVERIES.green.body);
  const l2 = P.lookFor({ number: "475.111", kind: "steam", look: { livery: { body: "#123456" } } });
  assert.strictEqual(l2.colors.body, "#123456");
  assert.strictEqual(l2.colors.wheels, P.LIVERIES.black.wheels);
});
t("parní řady ČSD mají pojezd podle čísla a skutečného uspořádání", () => {
  const g = (number) => {
    const l = P.lookFor({ number, kind: "steam" });
    assert.strictEqual(l.shape, "steam", number);
    return [l.lead, l.drivers, l.trail, !!l.tank].join("-");
  };
  assert.strictEqual(g("310.072"), "0-3-0-true"); // Kafemlejnek C
  assert.strictEqual(g("375.007"), "1-3-2-false"); // Hrboun 1'C2'
  assert.strictEqual(g("387.043"), "2-3-1-false"); // Mikádo 2'C1'
  assert.strictEqual(g("475.101"), "2-4-1-false"); // Šlechtična 2'D1'
  assert.strictEqual(g("477.043"), "2-4-2-true"); // Papoušek 2'D2't
  assert.strictEqual(g("498.022"), "2-4-2-false"); // Albatros 2'D2'
  assert.strictEqual(g("556.0506"), "1-5-0-false"); // Štokr 1'E
  assert.strictEqual(g("354.195"), "2-3-1-true"); // 354.1 2'C1't
  assert.strictEqual(g("354.7152"), "1-3-1-false"); // 354.7 1'C1'
  assert.strictEqual(g("423.094"), "1-4-1-true"); // Velký Bejček 1'D1't
  assert.strictEqual(g("331.059"), "1-3-1-true"); // Maďarka 1'C1't
  assert.strictEqual(g("312.3629"), "0-3-0-true"); // Zubačka, ČKD CS 400 = C
  assert.strictEqual(g("213.901"), "0-2-0-true"); // ČKD BS 200 = B
  // úzkokolejky a nejstarší mašina zůstávají u svých tvarů
  assert.strictEqual(P.lookFor({ number: "U 46.101", kind: "steam" }).shape, "steamTank");
  assert.strictEqual(P.lookFor({ number: "I.103", kind: "steam" }).shape, "steamOld");
  // ruční look.shape přebije pojezd
  assert.strictEqual(P.lookFor({ number: "310.072", kind: "steam", look: { shape: "steamTank" } }).shape, "steamTank");
});
t("kroužek u kol obepíná jen velká kola a leží v obrázku", () => {
  vehicles.forEach((v) => {
    const sp = P.spots(v);
    const m = /viewBox="0 0 (\d+) 72"/.exec(P.svg(v));
    for (const k in sp) {
      const [cx, cy, rx, ry] = sp[k];
      assert.ok([cx, cy, rx, ry].every(Number.isFinite), v.id + " " + k);
      assert.ok(cx - rx >= -4 && cx + rx <= +m[1] + 4 && cy - ry >= -6 && cy + ry <= 76, v.id + ": " + k + " mimo obrázek");
    }
  });
});
t("kulisy míst: každé místo má známou kulisu, obrázek s kulisou je platné SVG", () => {
  const locs = require("../data/locations.json");
  const v = vehicles[0];
  locs.forEach((l) => {
    const k = P.sceneFor(l);
    assert.ok(P.SCENES.includes(k), l.id + ": " + k);
    const s = P.svg(v, { scene: k });
    assert.ok(/class="vpic-svg has-scene"/.test(s) && !/undefined|NaN/.test(s), l.id);
  });
  const by = (name) => P.sceneFor({ name });
  assert.strictEqual(by("Nár. technické muzeum – Doprava"), "museum");
  assert.strictEqual(by("ČD Muzeum Lužná u Rakovníka"), "depot");
  assert.strictEqual(by("Zubačka Tanvald–Kořenov"), "mountains");
  assert.strictEqual(by("Jindřichohradecké úzkokolejky (JHMD)"), "forest");
  assert.strictEqual(by("Pomníková lokomotiva 702.521-6 Nymburk"), "monument");
  assert.strictEqual(by("Festival parních lokomotiv (Depo Benešov)"), "event");
  assert.strictEqual(by("Rakovnický rychlík"), "hills");
  assert.strictEqual(P.sceneFor({ name: "Muzeum X", scene: "forest" }), "forest");
  assert.strictEqual(P.sceneFor({ name: "Muzeum X", scene: "nesmysl" }), "museum");
  assert.ok(!/has-scene/.test(P.svg(v)), "bez kulisy, když se nechce");
});
console.log("Obrázky: " + n + " testů prošlo");
