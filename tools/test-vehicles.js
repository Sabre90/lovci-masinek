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


t("řada z čísla", () => {
  assert.equal(V.series({ number: "477.043" }), "477");
  assert.equal(V.series({ number: "T 435.0058" }), "T 435");
  assert.equal(V.series({ number: "M 131.1302" }), "M 131");
  assert.equal(V.series({ number: "T 211.0 (VTM Lešany)" }), "T 211");
  assert.equal(V.series({ number: "354.7152" }), "354");
  assert.equal(V.series({ number: "Adolf" }), null);
  assert.equal(V.series({ number: "Krauss 1518" }), null);
  assert.equal(V.series({ number: "BN 60 H" }), null);
  assert.equal(V.series({ number: "I.103" }), null);
});
t("první z řady", () => {
  const vs = [
    { id: "a", number: "498.022" },
    { id: "b", number: "498.112" },
    { id: "c", number: "Adolf" },
  ];
  assert.equal(V.newSeries(vs[0], {}, vs), "498");
  assert.equal(V.newSeries(vs[1], { "v:a": "2026-01-01" }, vs), null);
  assert.equal(V.newSeries(vs[2], {}, vs), null);
  assert.deepEqual(V.seriesCount({ "v:a": "x" }, vs), { got: 1, total: 1 });
});
t("deník výletů po dnech", () => {
  const vs = [
    { id: "a", number: "1.1", places: ["muzeum"] },
    { id: "b", number: "2.1", places: ["depo", "muzeum"] },
    { id: "c", number: "3.1", places: [] },
  ];
  const album = {
    "v:a": new Date(2026, 4, 1, 11).toISOString(),
    "v:b": new Date(2026, 4, 1, 10).toISOString(),
    muzeum: new Date(2026, 4, 1, 12).toISOString(),
    "v:c": new Date(2026, 5, 2, 9).toISOString(),
  };
  const d = V.diary(album, vs, ["muzeum", "depo"]);
  assert.equal(d.length, 2);
  assert.equal(d[0].day, "2026-06-02");
  assert.deepEqual(d[0].vehicles, ["c"]);
  assert.deepEqual(d[0].places, []);
  assert.equal(d[1].day, "2026-05-01");
  assert.deepEqual(d[1].vehicles, ["b", "a"]);
  assert.deepEqual(d[1].places, ["muzeum"]);
  const d2 = V.diary({ "v:b": album["v:b"] }, vs, ["muzeum", "depo"]);
  assert.deepEqual(d2[0].places, ["depo"]);
});

t("album: podle řady, přeznačené hned za původní řadou", () => {
  const num = (kind, list) => V.albumOrder(list.map((number, i) => ({ id: String(i), number, kind }))).map((v) => v.number);
  assert.deepEqual(num("diesel", ["714.015", "BND 30", "T 478.3101", "701.460", "T 478.1215", "T 36.002", "BN 60 H", "T 211.0533", "T 478.1006", "700.618", "T 211.0101"]),
    ["T 36.002", "T 211.0101", "T 211.0533", "700.618", "701.460", "T 478.1006", "T 478.1215", "T 478.3101", "714.015", "BN 60 H", "BND 30"]);
  assert.deepEqual(num("railcar", ["810.157", "M 262.056", "M 152.0517", "854.225", "M 262.1168", "M 152.0002", "M 262.0124", "M 286.1008"]),
    ["M 152.0002", "M 152.0517", "810.157", "M 262.056", "M 262.0124", "M 262.1168", "M 286.1008", "854.225"]);
  assert.deepEqual(num("steam", ["Krauss 7485", "U 46.002", "900 BS 200", "BS 80 (ČKD 3195)", "556.0271", "52 8141", "Krauss 1518", "555.129", "555.0153", "317 (Lupěné)", "310.901", "317.123", "310.0134"]),
    ["310.0134", "310.901", "317 (Lupěné)", "317.123", "555.129", "555.0153", "52 8141", "556.0271", "U 46.002", "900 BS 200", "BS 80 (ČKD 3195)", "Krauss 1518", "Krauss 7485"]);
});
t("skutečná data: v albu nic nechybí a stejná řada je pohromadě", () => {
  for (const kind of V.KINDS) {
    const list = real.filter((v) => v.kind === kind);
    const out = V.albumOrder(list);
    assert.deepEqual(out.map((v) => v.id).sort(), list.map((v) => v.id).sort());
    const runs = out.map(V.series).filter((s, i, a) => s && s !== a[i - 1]);
    assert.equal(new Set(runs).size, runs.length, kind + ": " + runs.join(", "));
  }
});
t("vyřazená je jen mašinka, která má všechna místa vyřazená", () => {
  const l = { a: { id: "a", retired: true }, b: { id: "b" } };
  assert.equal(V.retired({ places: ["a"] }, l), true);
  assert.equal(V.retired({ places: ["a", "b"] }, l), false);
  assert.equal(V.retired({ places: [] }, l), false);
  assert.equal(V.retired({}, l), false);
});

console.log("Lokomotivy: " + n + " testů prošlo");
