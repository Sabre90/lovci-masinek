#!/usr/bin/env node
// Vypíše mašinky, které mají jen obecný obrázek (žádné pravidlo pro jejich řadu
// v js/pictures.js, nebo u parní jen odhad pojezdu z čísla řady). Každá nová
// mašinka má dostat obrázek podle skutečnosti: tvar, nátěr a u parní uspořádání
// náprav (pravidlo v RULES / GEAR, nebo pole "look" ve vehicles.json).
// Spuštění: node tools/obrazky-obecne.js [--new <id,id,…>]   (s --new skončí chybou,
// když některá z vyjmenovaných mašinek obecný obrázek má)
"use strict";
const P = require("../js/pictures.js");
const vehicles = require("../data/vehicles.json");
const i = process.argv.indexOf("--new");
const only = i > 0 ? new Set((process.argv[i + 1] || "").split(",").filter(Boolean)) : null;
const generic = vehicles.filter((v) => (!only || only.has(v.id)) && P.lookFor(v).generic);
generic.forEach((v) => console.log("obecný obrázek: " + v.id + " (" + v.number + (v.nickname ? ", " + v.nickname : "") + ", " + v.kind + ")"));
console.log(generic.length ? generic.length + " mašinek má obecný obrázek" : "Všechny mašinky mají obrázek podle své řady.");
if (only && generic.length) process.exit(1);
