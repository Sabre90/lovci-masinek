#!/usr/bin/env node
// Testy akcí v okolí a textů upozornění: node tools/test-nearby.js
"use strict";
const N = require("../js/nearby.js");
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

const locById = {
  vm: { id: "vm", name: "Depo Valašské Meziříčí", lat: 49.4718, lon: 17.9712 },
  luzna: { id: "luzna", name: "Muzeum Lužná u Rakovníka", lat: 50.1251, lon: 13.7697 },
};
const vehById = { "423-041": { id: "423-041", number: "423.041", nickname: "Velký bejček" } };
const home = { lat: 49.55, lon: 18.0 }; // ~10 km od Valašského Meziříčí
const ev = [
  { id: "a", locationId: "vm", date: "2026-12-19", title: "Rožnovský vánoční expres", vehicles: ["423-041"] },
  { id: "b", locationId: "luzna", date: "2026-12-19", title: "Mikulášské jízdy" },
  { id: "c", locationId: "vm", date: "2026-12-10", endDate: "2026-12-20", title: "Vánoční výstava" },
  { id: "d", locationId: "vm", date: "2027-01-20", title: "Daleko v budoucnu" },
  { id: "e", locationId: "x", date: "2026-12-18", lat: 49.6, lon: 18.05, title: "Akce s vlastní polohou" },
];

t("soon: jen blízké, v okně, seřazené", () => {
  const r = N.soon(ev, locById, home, "2026-12-16", { days: 14, radiusKm: 50 });
  assert.deepStrictEqual(r.map((x) => x.event.id), ["c", "e", "a"]);
  assert.strictEqual(r[0].day, "2026-12-16"); // běžící akce = dnes
});
t("soon: from=1 vynechá už běžící akce", () => {
  const r = N.soon(ev, locById, home, "2026-12-16", { from: 1, days: 3, radiusKm: 50 });
  assert.deepStrictEqual(r.map((x) => x.event.id), ["e", "a"]);
});
t("soon: velký poloměr zahrne Lužnou", () => {
  const r = N.soon(ev, locById, { lat: 50.08, lon: 14.42 }, "2026-12-16", { days: 14, radiusKm: 50 });
  assert.deepStrictEqual(r.map((x) => x.event.id), ["b"]);
});
t("soon: bez polohy nic", () => assert.deepStrictEqual(N.soon(ev, locById, null, "2026-12-16"), []));

t("dayPhrase", () => {
  assert.strictEqual(N.dayPhrase("2026-12-16", "2026-12-16"), "Dnes");
  assert.strictEqual(N.dayPhrase("2026-12-17", "2026-12-16"), "Zítra");
  assert.strictEqual(N.dayPhrase("2026-12-19", "2026-12-16"), "V sobotu");
  assert.strictEqual(N.dayPhrase("2026-12-22", "2026-12-16"), "V úterý");
  assert.strictEqual(N.dayPhrase("2026-12-26", "2026-12-16"), "V sobotu 26. 12.");
  // přes změnu času
  assert.strictEqual(N.dayPhrase("2027-03-28", "2027-03-27"), "Zítra");
});
t("dayLabel", () => {
  assert.deepStrictEqual(N.dayLabel("2026-12-19", "2026-12-16"), { top: "so", bottom: "19. 12." });
  assert.deepStrictEqual(N.dayLabel("2026-12-17", "2026-12-16"), { top: "Zítra", bottom: "17. 12." });
});
t("kmPhrase", () => {
  assert.strictEqual(N.kmPhrase(1.2), "kousek od vás");
  assert.strictEqual(N.kmPhrase(7.4), "7 km od vás");
  assert.strictEqual(N.kmPhrase(21.9), "20 km od vás");
});
t("sentence", () => {
  const it = N.soon(ev, locById, home, "2026-12-16", { from: 1, days: 3 })[1];
  assert.strictEqual(N.sentence(it, "2026-12-16"), "V sobotu: Rožnovský vánoční expres, 9 km od vás.");
});
t("pushText: jedna akce", () => {
  const items = N.soon([ev[0]], locById, home, "2026-12-16", { from: 1, days: 3 });
  const m = N.pushText(items, "2026-12-16", vehById);
  assert.strictEqual(m.title, "V sobotu jedou mašinky 9 km od vás");
  assert.strictEqual(m.body, "Rožnovský vánoční expres (Depo Valašské Meziříčí). Pojede 423.041 Velký bejček.");
  assert.strictEqual(m.tag, "akce-a");
});
t("pushText: víc akcí", () => {
  const items = N.soon(ev, locById, home, "2026-12-16", { from: 1, days: 3 });
  const m = N.pushText(items, "2026-12-16", vehById);
  assert.strictEqual(m.title, "2 akce s mašinkami ve vašem okolí");
  assert.strictEqual(m.body, "Pá 18. 12.: Akce s vlastní polohou (7 km)\nSo 19. 12.: Rožnovský vánoční expres (9 km)");
  assert.strictEqual(N.pushText([], "2026-12-16"), null);
});
t("coarse: jen na desetinu stupně", () => {
  assert.deepStrictEqual(N.coarse({ lat: 49.4718, lon: 17.9712 }), { la: 495, lo: 180 });
  assert.deepStrictEqual(N.fromCoarse({ la: 495, lo: 180 }), { lat: 49.5, lon: 18 });
});

console.log("nearby: " + n + " testů OK");
