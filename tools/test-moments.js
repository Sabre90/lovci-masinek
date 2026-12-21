#!/usr/bin/env node
// Testy zážitků a úkolů po chycení: node tools/test-moments.js
"use strict";
const M = require("../js/moments.js");
const V = require("../js/vehicles.js");
const P = require("../js/pictures.js");
const Voice = require("../js/voice.js");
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

const veh = [
  { id: "a", number: "477.043", kind: "steam", places: ["muzeum"] },
  { id: "b", number: "310.001", kind: "steam", places: ["muzeum"] },
  { id: "c", number: "M 131.1", kind: "railcar", places: ["trat"] },
  { id: "d", number: "T 435.001", kind: "diesel", places: ["muzeum", "trat"] },
  { id: "e", number: "423.009", kind: "steam", places: ["depo"] },
  { id: "f", number: "433.001", kind: "steam", places: ["depo"] },
];
const locIds = ["muzeum", "trat", "depo"];
const at = (s) => new Date(s);
const ids = (l) => l.map((m) => m.id).sort();
const local = (d, h) => new Date(2027, 4, d, h, 0).toISOString();

t("každý zážitek má id, obrázek, název a popis", () => {
  const seen = {};
  M.list().forEach((m) => {
    assert.ok(/^[a-z-]+$/.test(m.id), m.id);
    assert.ok(!seen[m.id], "duplicitní " + m.id);
    seen[m.id] = true;
    assert.ok(M.PICTS[m.pict], "chybí obrázek " + m.pict);
    assert.ok(m.title && m.sub);
    if (m.how !== "auto") assert.ok(m.label, "volba bez popisku " + m.id);
  });
  assert.equal(M.picks("with").length, 6);
  assert.equal(M.picks("weather").length, 3);
});

t("klíč zážitku v albu se neplete s mašinkou ani místem", () => {
  assert.equal(M.key("rano"), "z:rano");
  assert.ok(M.isKey("z:rano"));
  assert.ok(!V.isVehicleKey("z:rano"));
});

t("první úlovek jen u prázdného alba (zážitky se nepočítají)", () => {
  const ctx = { at: at("2027-05-01T10:00:00"), places: ["muzeum"] };
  assert.deepEqual(ids(M.onCatch({}, { "v:a": local(1, 10) }, ctx, veh, locIds)), ["prvni-ulovek"]);
  assert.deepEqual(ids(M.onCatch({ "z:s-babickou": local(1, 9) }, { "v:a": local(1, 10) }, ctx, veh, locIds)), ["prvni-ulovek"]);
  assert.deepEqual(ids(M.onCatch({ "v:b": local(1, 9) }, { "v:b": local(1, 9), "v:a": local(1, 10) }, ctx, veh, locIds)), []);
});

t("už získaný zážitek se nedá podruhé", () => {
  const ctx = { at: new Date(2027, 4, 1, 8, 0), places: ["muzeum"] };
  const before = { "v:b": local(1, 8), "z:rano": local(1, 8) };
  assert.deepEqual(ids(M.onCatch(before, Object.assign({ "v:a": local(1, 8) }, before), ctx, veh, locIds)), []);
});

t("čas, zima, Vánoce, výlet vlakem, akce", () => {
  const base = { "v:b": "2026-01-01T10:00:00Z" };
  const after = Object.assign({ "v:a": new Date(2026, 11, 24, 8, 30).toISOString() }, base); // a bydlí v muzeu, chycena na trati
  const got = ids(M.onCatch(base, after, { at: new Date(2026, 11, 24, 8, 30), places: ["trat"], ride: true, event: true }, veh, locIds));
  assert.deepEqual(got, ["rano", "slavnost", "vanoce", "vylet-vlakem", "zima"]);
  const summer = ids(M.onCatch(base, base, { at: new Date(2027, 6, 1, 14, 0), places: ["depo"] }, veh, locIds));
  assert.deepEqual(summer, []);
});

t("velký lovecký den: pět mašinek za den", () => {
  const before = { "v:a": local(3, 10), "v:b": local(3, 10), "v:c": local(3, 11), "v:d": local(3, 11) };
  const after = Object.assign({ "v:e": local(3, 12) }, before);
  const got = ids(M.onCatch(before, after, { at: new Date(2027, 4, 3, 12, 0), places: ["depo"] }, veh, locIds));
  assert.ok(got.indexOf("velky-den") >= 0, got);
  assert.ok(got.indexOf("dve-mista") >= 0, got); // muzeum, trať, depo
});

t("dvě místa za den i podle toho, kde dítě právě je", () => {
  const before = { "v:a": local(3, 10) }; // muzeum
  const after = Object.assign({ "v:e": local(3, 15) }, before);
  assert.ok(ids(M.onCatch(before, after, { at: new Date(2027, 4, 3, 15, 0), places: ["depo"] }, veh, locIds)).indexOf("dve-mista") >= 0);
  const same = Object.assign({ "v:b": local(3, 11) }, before);
  assert.ok(ids(M.onCatch(before, same, { at: new Date(2027, 4, 3, 11, 0), places: ["muzeum"] }, veh, locIds)).indexOf("dve-mista") < 0);
});

t("zase tady: místo z dřívějšího výletu", () => {
  const before = { "v:e": local(1, 10) }; // depo 1. 5.
  const after = Object.assign({ "v:f": local(8, 10) }, before);
  assert.ok(ids(M.onCatch(before, after, { at: new Date(2027, 4, 8, 10, 0), places: ["depo"] }, veh, locIds)).indexOf("zase-tady") >= 0);
  assert.ok(ids(M.onCatch(before, after, { at: new Date(2027, 4, 8, 10, 0), places: ["muzeum"] }, veh, locIds)).indexOf("zase-tady") < 0);
  // stejný den = ještě ne „zase“
  const sameDay = Object.assign({ "v:f": local(1, 12) }, before);
  assert.ok(ids(M.onCatch(before, sameDay, { at: new Date(2027, 4, 1, 12, 0), places: ["depo"] }, veh, locIds)).indexOf("zase-tady") < 0);
});

t("získané zážitky od nejnovějšího, nezískané se neukážou", () => {
  const e = M.earned({ "z:rano": "2027-01-02T08:00:00Z", "z:s-dedou": "2027-03-01T10:00:00Z", "v:a": "2027-01-01T10:00:00Z", "z:neznamy": "2027-01-01T10:00:00Z" });
  assert.deepEqual(e.map((x) => x.m.id), ["s-dedou", "rano"]);
  assert.equal(M.earned({}).length, 0);
});

t("úkol je pro stejnou mašinku vždy stejný a sedí k obrázku", () => {
  vehicles.forEach((v) => {
    const sp = P.spots(v);
    const a = M.taskFor(v, sp);
    const b = M.taskFor(v, sp);
    assert.equal(a.id, b.id);
    assert.ok(a.text);
    if (a.mark) assert.ok(sp[a.mark], v.id + ": " + a.mark);
    assert.ok(!(a.id === "komin" && v.kind !== "steam" && !sp.chimney));
  });
  const kinds = new Set(vehicles.map((v) => M.taskFor(v, P.spots(v)).id));
  assert.ok(kinds.size >= 6, "málo různých úkolů: " + [...kinds]);
});

t("kroužek se nakreslí jen pro část, kterou mašinka má", () => {
  const steam = { id: "x", number: "498.022", kind: "steam" };
  assert.ok(P.svg(steam, { mark: "tender" }).indexOf("vpic-mark") > 0);
  assert.ok(P.svg(steam, { mark: "panto" }).indexOf("vpic-mark") < 0);
  assert.ok(P.svg(steam).indexOf("vpic-mark") < 0);
});

t("hlas má věty pro zážitky, úkoly a obrazovku Hotovo", () => {
  const all = new Set(Voice.allTexts([], [], []));
  M.list().forEach((m) => Voice.momentPhrases(m).forEach((s) => assert.ok(all.has(s), s)));
  M.tasks().forEach((tk) => assert.ok(all.has(tk.text), tk.text));
  Voice.donePhrases(true, M.tasks()[0]).forEach((s) => assert.ok(all.has(s), s));
  Voice.donePhrases(false, null).forEach((s) => assert.ok(all.has(s), s));
});

t("řekni dítěti: věta a otázka pro každou mašinku", () => {
  vehicles.forEach((v) => {
    const x = M.tell(v, 2026);
    assert.ok(x.fact, "chybí věta: " + v.id);
    assert.ok(x.ask && x.ask.endsWith("?"), v.id);
  });
  assert.equal(M.tell({ kind: "steam", nickname: "Papoušek", built: "1955" }, 2026).ask, "Proč jí asi říkají Papoušek?");
  assert.ok(M.tell({ kind: "diesel", built: "1963" }, 2026).ask.indexOf("1963") > 0);
  assert.ok(M.tell({ kind: "diesel", state: "operational" }, 2026).ask.indexOf("výlet") > 0);
});

t("řekni dítěti: na „proč“ a na rok je vždy odpověď, bez ověřeného původu se „proč“ neptá", () => {
  vehicles.forEach((v) => {
    const x = M.tell(v, 2026);
    if (/^Proč|v roce/.test(x.ask)) assert.ok(x.answer, "chybí odpověď: " + v.id + " " + x.ask);
  });
  const p = M.tell({ kind: "steam", nickname: "Papoušek", built: "1955" }, 2026);
  assert.ok(p.answer.indexOf("modr") >= 0);
  const m = M.tell({ kind: "steam", nickname: "Matylda" }, 2026);
  assert.ok(!/^Proč/.test(m.ask), m.ask);
  assert.equal(M.tell({ kind: "diesel", built: "1963" }, 2026).answer, "Je jí 63 let. Kdo z rodiny je starší?");
  // Každá vysvětlená přezdívka patří aspoň jedné mašince (překlep by tiše zmizel).
  const nicks = new Set(vehicles.map((v) => v.nickname).filter(Boolean));
  ["Kladno", "Kafemlejnek", "Bardotka", "Orchestrion", "Tisícovka"].forEach((n) => {
    assert.ok(nicks.has(n), n);
    assert.ok(M.nickWhy(n), n);
  });
});

console.log("ok", n, "testů zážitků");
