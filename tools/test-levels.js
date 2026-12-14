#!/usr/bin/env node
// Testy hodností, průkazu a diplomů: node tools/test-levels.js
"use strict";
const L = require("../js/levels.js");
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
const locs = { muzeum: { id: "muzeum" }, jizda: { id: "jizda" } };
const at = (i) => "2026-0" + (1 + Math.floor(i / 28)) + "-" + String(1 + (i % 28)).padStart(2, "0") + "T10:00:00Z";
function album(nv, places) {
  const a = {};
  for (let i = 0; i < nv; i++) a["v:x" + i] = at(i + 5);
  (places || []).forEach((p, i) => (a[p] = at(i)));
  return a;
}

t("prázdné album = začínající lovec, bez data", () => {
  const s = L.status({}, locs);
  assert.strictEqual(s.index, 0);
  assert.strictEqual(s.title, "Začínající lovec");
  assert.strictEqual(s.since, null);
  assert.strictEqual(s.next.missing, 3);
  assert.ok(s.levels.slice(1).every((l) => l.reached === null));
});

t("počítá mašinky i razítka známých míst, neznámá místa ne", () => {
  const a = album(1, ["muzeum", "jizda"]);
  a["zmizele-misto"] = at(0);
  const s = L.status(a, locs);
  assert.strictEqual(s.score, 3);
  assert.strictEqual(s.index, 1);
  assert.strictEqual(s.title, "Mladý výpravčí");
});

t("datum hodnosti = datum n-tého úlovku", () => {
  const a = album(10, ["muzeum"]);
  const s = L.status(a, locs);
  assert.strictEqual(s.index, 2);
  assert.strictEqual(s.since, at(0));
  assert.strictEqual(s.levels[1].reached, at(6)); // místo + 2 mašinky
  assert.strictEqual(s.levels[2].reached, at(13));
  assert.strictEqual(s.levels[3].reached, null);
  assert.strictEqual(s.next.missing, 9);
});

t("nejvyšší hodnost nemá další", () => {
  const s = L.status(album(70), locs);
  assert.strictEqual(s.index, L.LEVELS.length - 1);
  assert.strictEqual(s.next, null);
});

t("levelUp jen při překročení hranice", () => {
  assert.strictEqual(L.levelUp(album(1), album(2), locs), -1);
  assert.strictEqual(L.levelUp(album(2), album(3), locs), 1);
  assert.strictEqual(L.levelUp(album(9), album(10), locs), 2);
});

t("číslo průkazu je stabilní a z data prvního úlovku", () => {
  assert.strictEqual(L.cardNo(null), "");
  assert.match(L.cardNo(at(0)), /^LM 2026-\d{4}-\d{4}$/);
  assert.strictEqual(L.cardNo(at(0)), L.cardNo(at(0)));
});

console.log("ok: " + n + " testů hodností");
