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
    assert.ok(/^<svg [^>]*viewBox="0 0 120 72"/.test(s) && /<\/svg>$/.test(s), v.id);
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
});
t("neznámá řada dostane výchozí podle druhu", () => {
  assert.strictEqual(P.lookFor({ number: "999.999", kind: "steam" }).shape, "steamTank");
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
console.log("Obrázky: " + n + " testů prošlo");
