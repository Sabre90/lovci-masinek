#!/usr/bin/env node
// Testy logiky lokomotiv (vzácnost, hledání, převod starších alb): node tools/test-vehicles.js
"use strict";
const V = require("../js/vehicles.js");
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
  muzeum: { id: "muzeum", status: "permanent" },
  depo: { id: "depo", status: "byArrangement" },
  akce: { id: "akce", status: "eventOnly" },
  pomnik: { id: "pomnik", status: "permanent" },
};
const vehicles = [
  { id: "477-043", number: "477.043", nickname: "Papoušek", state: "operational", places: ["muzeum"] },
  { id: "498-022", number: "498.022", nickname: "Albatros", state: "static", places: ["muzeum"] },
  { id: "314-303", number: "314.303", nickname: "Kocour", state: "operational", places: ["depo"] },
  { id: "423-041", number: "423.041", state: "operational", places: ["akce"] },
  { id: "556-0506", number: "556.0506", nickname: "Štokr", state: "operational", places: [] },
  { id: "adolf", number: "Adolf", state: "static", places: ["pomnik"] },
];

t("vystavená v denně otevřeném muzeu = běžná", () => assert.equal(V.rarity(vehicles[1], locs), "common"));
t("provozní v denně otevřeném muzeu = vzácná", () => assert.equal(V.rarity(vehicles[0], locs), "rare"));
t("po domluvě = vzácná", () => assert.equal(V.rarity(vehicles[2], locs), "rare"));
t("jen na akcích = legendární", () => assert.equal(V.rarity(vehicles[3], locs), "legendary"));
t("bez veřejného místa = legendární", () => assert.equal(V.rarity(vehicles[4], locs), "legendary"));

t("hledání podle čísla", () => assert.deepEqual(V.search(vehicles, "477").map((v) => v.id), ["477-043"]));
t("hledání bez diakritiky a velikosti písmen", () => assert.deepEqual(V.search(vehicles, "papousek").map((v) => v.id), ["477-043"]));
t("hledání čísla bez tečky", () => assert.deepEqual(V.search(vehicles, "5560506").map((v) => v.id), ["556-0506"]));
t("prázdné hledání nic nevrací", () => assert.equal(V.search(vehicles, "  ").length, 0));

t("klíče alba", () => {
  assert.equal(V.key(vehicles[0]), "v:477-043");
  assert.ok(V.isVehicleKey("v:477-043"));
  assert.ok(!V.isVehicleKey("muzeum"));
  assert.equal(V.idFromKey("v:477-043"), "477-043");
});

const ids = Object.keys(locs);
t("převod: místo s jedinou lokomotivou dá i její známku", () => {
  const r = V.migrate({ pomnik: "2026-06-01T10:00:00.000Z" }, vehicles, ids, []);
  assert.equal(r.album.pomnik, "2026-06-01T10:00:00.000Z");
  assert.equal(r.album["v:adolf"], "2026-06-01T10:00:00.000Z");
  assert.deepEqual(r.added, [{ key: "v:adolf", at: "2026-06-01T10:00:00.000Z" }]);
});
t("převod: místo s víc lokomotivami zůstane jen razítkem", () => {
  const r = V.migrate({ muzeum: "2026-06-01" }, vehicles, ids, []);
  assert.deepEqual(Object.keys(r.album), ["muzeum"]);
  assert.equal(r.added.length, 0);
});
t("převod: nic se neztratí, ani neznámé záznamy", () => {
  const old = { muzeum: "a", zruseno: "b", "v:477-043": "c" };
  const r = V.migrate(old, vehicles, ids, []);
  for (const k of Object.keys(old)) assert.equal(r.album[k], old[k]);
});
t("převod: vrácenou známku znovu nepřidá", () => {
  const r = V.migrate({ pomnik: "x" }, vehicles, ids, ["v:adolf"]);
  assert.equal(r.album["v:adolf"], undefined);
});
t("převod: už chycenou známku nepřepíše", () => {
  const r = V.migrate({ pomnik: "x", "v:adolf": "y" }, vehicles, ids, []);
  assert.equal(r.album["v:adolf"], "y");
  assert.equal(r.added.length, 0);
});
t("akce: neznámá id se vynechají", () => {
  const byId = Object.fromEntries(vehicles.map((v) => [v.id, v]));
  assert.deepEqual(V.forEvent({ vehicles: ["477-043", "neni"] }, byId).map((v) => v.id), ["477-043"]);
});
t("popisek", () => assert.equal(V.label(vehicles[0]), "Papoušek 477.043"));

// Skutečná data: každá lokomotiva má platnou vzácnost.
const fs = require("fs");
const path = require("path");
const real = JSON.parse(fs.readFileSync(path.join(__dirname, "../data/vehicles.json"), "utf8"));
const realLocs = Object.fromEntries(JSON.parse(fs.readFileSync(path.join(__dirname, "../data/locations.json"), "utf8")).map((l) => [l.id, l]));
t("skutečná data: vzácnost pro všechny", () => real.forEach((v) => assert.ok(V.RANK[V.rarity(v, realLocs)], v.id)));

console.log("Lokomotivy: " + n + " testů prošlo");
