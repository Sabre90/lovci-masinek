#!/usr/bin/env node
// Testy hlasu (věty a jména nahrávek): node tools/test-voice.js
"use strict";
const H = require("../js/voice.js");
const Sets = require("../js/sets.js");
const vehicles = require("../data/vehicles.json");
const locations = require("../data/locations.json");
const assert = require("assert");
const fs = require("fs");
const path = require("path");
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
const papousek = { number: "477.043", nickname: "Papoušek", kind: "steam" };
const bezJmena = { number: "354.7152", kind: "steam" };
const byId = Object.fromEntries(locations.map((l) => [l.id, l]));
const sets = Sets.build(vehicles, byId);
const all = H.allTexts(vehicles, locations, sets);

t("číslo se čte bez „tečka“", () => {
  assert.equal(H.spokenNumber("477.043"), "477, 043");
  assert.equal(H.spokenNumber("T 478.3101"), "T 478, 3101");
});
t("mašinka s přezdívkou", () => {
  assert.deepEqual(H.vehiclePhrases(papousek), ["Papoušek. Parní lokomotiva."]);
  assert.deepEqual(H.vehiclePhrases(papousek, "ready"), ["Papoušek. Parní lokomotiva.", "Můžeš ji chytit!"]);
  assert.deepEqual(H.vehiclePhrases(papousek, "caught"), ["Papoušek. Parní lokomotiva.", "Už ji máš v albu."]);
});
t("mašinka bez přezdívky", () => assert.deepEqual(H.vehiclePhrases(bezJmena), ["Parní lokomotiva 354, 7152."]));
t("místo bez závorek", () => {
  assert.deepEqual(H.placePhrases({ name: "Posázavský motoráček (Praha–Vrané)" }, true), ["Posázavský motoráček.", "Jsi na místě, můžeš chytat!"]);
});
t("odznak", () => {
  assert.deepEqual(H.setPhrases({ title: "Albatros" }, { got: 1, goal: 2, done: false }), ["Odznak Albatros.", "Máš 1 z 2."]);
  assert.deepEqual(H.setPhrases({ title: "Albatros" }, { got: 2, goal: 2, done: true }), ["Odznak Albatros.", "Hotovo, odznak je tvůj!"]);
});
t("pro každou větu, kterou appka může říct, se vyrobí nahrávka", () => {
  const set = new Set(all);
  vehicles.forEach((v) => ["", "ready", "caught"].forEach((s) => H.vehiclePhrases(v, s).forEach((x) => assert.ok(set.has(x), x))));
  locations.forEach((l) => [true, false].forEach((r) => H.placePhrases(l, r).forEach((x) => assert.ok(set.has(x), x))));
  sets.forEach((s) => {
    for (let g = 0; g <= s.goal; g++) H.setPhrases(s, { got: g, goal: s.goal, done: g >= s.goal }).forEach((x) => assert.ok(set.has(x), x));
  });
  H.badgesPhrases().forEach((x) => assert.ok(set.has(x), x));
});
t("věty bez undefined a „tečka“", () => all.forEach((x) => assert.ok(!/undefined|null|\.\d/.test(x), x)));
t("jména souborů bez kolizí", () => {
  const seen = {};
  all.forEach((x) => {
    const f = H.fileFor(x);
    assert.ok(/^[0-9a-f]{8}\.mp3$/.test(f), f);
    assert.ok(!seen[f] || seen[f] === x, f);
    seen[f] = x;
  });
  assert.equal(H.fileFor("Papoušek. Parní lokomotiva."), H.fileFor("Papoušek. Parní lokomotiva."));
});
t("audio/index.json ukazuje jen na existující soubory", () => {
  const dir = path.join(__dirname, "..", "audio");
  const m = JSON.parse(fs.readFileSync(path.join(dir, "index.json"), "utf8"));
  Object.keys(m).forEach((k) => {
    assert.equal(m[k], H.fileFor(k), k);
    assert.ok(fs.existsSync(path.join(dir, m[k])), m[k]);
  });
});
console.log("Hlas: " + n + " testů OK");
