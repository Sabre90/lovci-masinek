#!/usr/bin/env node
// Testy hlasu (věty a výběr českého hlasu): node tools/test-voice.js
"use strict";
const H = require("../js/voice.js");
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
const papousek = { number: "477.043", nickname: "Papoušek", kind: "steam" };
const bezJmena = { number: "354.7152", kind: "steam" };

t("číslo se čte bez „tečka“", () => {
  assert.equal(H.spokenNumber("477.043"), "477, 043");
  assert.equal(H.spokenNumber("T 478.3101"), "T 478, 3101");
});
t("mašinka s přezdívkou", () => {
  assert.equal(H.vehiclePhrase(papousek), "Papoušek. Parní lokomotiva.");
  assert.equal(H.vehiclePhrase(papousek, "ready"), "Papoušek. Parní lokomotiva. Můžeš ji chytit!");
  assert.equal(H.vehiclePhrase(papousek, "caught"), "Papoušek. Parní lokomotiva. Už ji máš v albu.");
});
t("mašinka bez přezdívky", () => {
  assert.equal(H.vehiclePhrase(bezJmena), "Parní lokomotiva 354, 7152.");
  assert.equal(H.catchPhrase(bezJmena), "Hurá! Nová mašinka v albu: parní lokomotiva 354, 7152.");
});
t("úlovek a razítko", () => {
  assert.equal(H.catchPhrase(papousek), "Hurá! Nová mašinka v albu: Papoušek.");
  assert.equal(H.stampPhrase({ name: "Výtopna Zdice" }), "Hurá! Máš razítko: Výtopna Zdice.");
  assert.equal(H.placePhrase({ name: "Výtopna Zdice" }, true), "Výtopna Zdice. Jsi na místě, můžeš chytat!");
});
t("každá mašinka z dat má rozumnou větu", () => {
  vehicles.forEach((v) => {
    const s = H.vehiclePhrase(v, "ready") + H.catchPhrase(v);
    assert.ok(!/undefined|null|\.\d/.test(s), v.id + ": " + s);
  });
});
t("výběr českého hlasu", () => {
  const en = { name: "Samantha", lang: "en-US", localService: true, default: true };
  const zuzanaC = { name: "Zuzana (compact)", lang: "cs-CZ", localService: true };
  const zuzanaE = { name: "Zuzana (Enhanced)", lang: "cs-CZ", localService: true };
  const google = { name: "Google čeština", lang: "cs-CZ", localService: false };
  const android = { name: "cs-cz-x-jfs-local", lang: "cs_CZ", localService: true };
  assert.equal(H.pickVoice([en]), null);
  assert.equal(H.pickVoice([]), null);
  assert.equal(H.pickVoice([en, google, zuzanaC, zuzanaE]), zuzanaE);
  assert.equal(H.pickVoice([google, android]), android);
  assert.ok(!H.isCzech({ lang: "csb-PL" }));
});
console.log("Hlas: " + n + " testů OK");
