#!/usr/bin/env node
// Testy sad a odznaků: node tools/test-sets.js
"use strict";
const V = require("../js/vehicles.js");
const S = require("../js/sets.js");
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

const locs = {
  muzeum: { id: "muzeum", name: "Muzeum", status: "permanent" },
  jizda: { id: "jizda", name: "Jízda", status: "seasonal" },
  jizda2: { id: "jizda2", name: "Jízda 2", status: "seasonal" },
  akce: { id: "akce", name: "Akce", status: "eventOnly" },
};
const veh = [
  { id: "k1", number: "310.001", nickname: "Kafemlejnek", kind: "steam", state: "static", places: ["muzeum"] },
  { id: "k2", number: "310.002", nickname: "Kafemlejnek", kind: "steam", state: "static", places: ["muzeum"] },
  { id: "p1", number: "477.043", nickname: "Papoušek", kind: "steam", state: "operational", places: ["muzeum"] },
  { id: "m1", number: "M 131.1", nickname: "Hurvínek", kind: "railcar", state: "operational", places: ["jizda", "jizda2"] },
  { id: "m2", number: "M 131.2", nickname: "Hurvínek", kind: "railcar", state: "operational", places: ["jizda", "jizda2"] },
  { id: "m3", number: "M 152.1", kind: "railcar", state: "operational", places: ["jizda", "jizda2"] },
  { id: "l1", number: "423.009", kind: "steam", state: "operational", places: ["akce"] },
];
const sets = S.build(veh, locs);
const byId = {};
sets.forEach((s) => (byId[s.id] = s));
const album = (...ids) => {
  const a = {};
  ids.forEach((id) => (a[id in locs ? id : V.key(id)] = "2026-12-13T10:00:00Z"));
  return a;
};

t("rodiny jen pro přezdívky sdílené aspoň dvěma", () => {
  assert.ok(byId["rodina:Kafemlejnek"]);
  assert.ok(byId["rodina:Hurvínek"]);
  assert.ok(!byId["rodina:Papoušek"]);
  assert.strictEqual(byId["rodina:Kafemlejnek"].goal, 2);
  assert.strictEqual(byId["rodina:Kafemlejnek"].sub, "Celá rodina: 2 mašinky");
});

t("stupně druhu jen když je dost mašinek", () => {
  assert.ok(byId["druh:steam:3"]);
  assert.ok(!byId["druh:steam:10"]);
  assert.ok(byId["druh:railcar:3"]);
  assert.ok(!byId["druh:diesel:3"]);
  assert.strictEqual(byId["druh:steam:3"].sub, "3 parní mašinky");
  assert.strictEqual(byId["druh:railcar:3"].sub, "3 motoráky");
});

t("celé místo: jízdy se stejnou partou jen jednou", () => {
  assert.ok(byId["misto:muzeum"]);
  assert.ok(byId["misto:jizda"]);
  assert.ok(!byId["misto:jizda2"]);
  assert.ok(!byId["misto:akce"]);
});

t("postup a hotovo", () => {
  const p = S.progress(byId["rodina:Kafemlejnek"], album("k1"), veh, locs);
  assert.deepStrictEqual([p.got, p.goal, p.done], [1, 2, false]);
  assert.ok(S.progress(byId["rodina:Kafemlejnek"], album("k1", "k2"), veh, locs).done);
  // u stupně druhu se počítá kterákoli mašinka druhu, nejvýš do cíle
  const q = S.progress(byId["druh:steam:3"], album("k1", "k2", "p1", "l1"), veh, locs);
  assert.deepStrictEqual([q.got, q.done], [3, true]);
  // razítka míst se do rodin nepočítají
  assert.strictEqual(S.progress(byId["rodina:Kafemlejnek"], album("muzeum"), veh, locs).got, 0);
});

t("výletník: razítka i domovy mašinek z jednoho místa", () => {
  // m1 bydlí na dvou místech, takže nevíme kde, nepočítá se
  assert.deepStrictEqual(S.placesVisited(album("k1", "m1"), veh, locs), ["muzeum"]);
  assert.deepStrictEqual(S.placesVisited(album("k1", "l1", "jizda"), veh, locs).sort(), ["akce", "jizda", "muzeum"]);
  assert.ok(S.progress(byId["vylet:3"], album("k1", "l1", "jizda"), veh, locs).done);
});

t("legendární lovec", () => {
  assert.deepStrictEqual(byId["legenda:1"].members, ["l1"]);
  assert.ok(!byId["legenda:3"]);
  assert.ok(S.progress(byId["legenda:1"], album("l1"), veh, locs).done);
});

t("nově získané odznaky", () => {
  const won = S.newlyDone(sets, album("k1"), album("k1", "k2"), veh, locs).map((s) => s.id);
  assert.deepStrictEqual(won, ["rodina:Kafemlejnek"]);
  assert.deepStrictEqual(S.newlyDone(sets, album("k1", "k2"), album("k1", "k2"), veh, locs), []);
});

t("pořadí: hotové první, ze stupňů jen nejnižší nesplněný", () => {
  const rows = S.ordered(sets, album("k1", "k2"), veh, locs);
  assert.strictEqual(rows[0].set.id, "rodina:Kafemlejnek");
  assert.ok(rows[0].p.done);
  const vylet = rows.filter((r) => r.set.id.indexOf("vylet:") === 0).map((r) => r.set.id);
  assert.deepStrictEqual(vylet, ["vylet:3"]);
});

t("velká sada se dělí na malé kroky, další krok až po předchozím", () => {
  const big = [];
  for (let i = 1; i <= 12; i++) big.push({ id: "o" + i, number: "475." + i, nickname: "Orchestrion", kind: "steam", state: "static", places: ["muzeum"] });
  const ss = S.build(big, locs);
  const fam = ss.filter((s) => s.ladder === "rodina:Orchestrion").map((s) => [s.id, s.goal, s.tier]);
  assert.deepStrictEqual(fam, [
    ["rodina:Orchestrion:5", 5, 1],
    ["rodina:Orchestrion:10", 10, 2],
    ["rodina:Orchestrion", 12, 3],
  ]);
  const al = {};
  const vis = (n) => {
    for (let i = 1; i <= n; i++) al[V.key("o" + i)] = "x";
    return S.visible(ss, al, big, locs).filter((r) => r.set.ladder === "rodina:Orchestrion").map((r) => r.set.id);
  };
  assert.deepStrictEqual(vis(0), ["rodina:Orchestrion:5"]);
  assert.deepStrictEqual(vis(5), ["rodina:Orchestrion:5", "rodina:Orchestrion:10"]);
  // malá rodina se nedělí
  assert.ok(!byId["rodina:Kafemlejnek"].tier);
});

t("stupně druhu po malých krocích", () => {
  assert.deepStrictEqual(S.TIERS, [3, 6, 10, 15, 20, 25]);
  for (let i = 1; i < S.TIERS.length; i++) assert.ok(S.TIERS[i] - S.TIERS[i - 1] <= 5);
});

t("skutečná data: každá sada má členy, cíl a obrázek", () => {
  const vehicles = require("../data/vehicles.json");
  const L = {};
  require("../data/locations.json").forEach((l) => (L[l.id] = l));
  const all = S.build(vehicles, L);
  assert.ok(all.length >= 10);
  const ids = new Set(vehicles.map((v) => v.id));
  const seen = new Set();
  all.forEach((s) => {
    assert.ok(!seen.has(s.id), "duplicitní sada " + s.id);
    seen.add(s.id);
    assert.ok(s.goal >= 1);
    if (s.members) {
      assert.ok(s.members.length >= s.goal, s.id);
      s.members.forEach((m) => assert.ok(ids.has(m), s.id + " " + m));
    }
    if (s.icon.vehicle) assert.ok(ids.has(s.icon.vehicle), s.id);
  });
});

console.log("OK – " + n + " testů sad a odznaků");
