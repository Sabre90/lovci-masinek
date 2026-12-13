#!/usr/bin/env node
// Testy pravidel "kdy se dá chytat": node tools/test-schedule.js
"use strict";
const S = require("../js/schedule.js");
const assert = require("assert");
let n = 0;
function t(name, fn) {
  fn();
  n++;
}
const d = (s) => new Date(s); // místní čas

const museum = { id: "m", name: "M", lat: 50, lon: 14, status: "permanent", hours: [{ days: [2, 3, 4, 5, 6, 7], time: "09:00-18:00" }] };
const seasonal = { id: "s", name: "S", lat: 50, lon: 14, status: "seasonal", hours: [{ from: "04-01", to: "10-31", days: [6, 7], holidays: true, time: "09:00-16:00" }] };
const legend = { id: "l", name: "L", lat: 49.78, lon: 14.69, status: "eventOnly", stops: [{ name: "Benešov", lat: 49.78, lon: 14.68 }] };
const noData = { id: "x", name: "X", lat: 50, lon: 14, status: "seasonal" };
const ev = [
  { id: "e1", locationId: "l", date: "2027-09-25", time: "10:00-16:00", title: "Festival" },
  { id: "e2", locationId: "l", date: "2027-10-02", title: "Bez času", lat: 50.1, lon: 14.5 },
];

t("muzeum otevřeno v úterý 10:00", () => assert.equal(S.openNow(museum, [], d("2027-05-04T10:00")).length, 1));
t("muzeum v pondělí zavřeno", () => assert.equal(S.openNow(museum, [], d("2027-05-03T10:00")).length, 0));
t("muzeum po zavírací době zavřeno", () => assert.equal(S.openNow(museum, [], d("2027-05-04T18:00")).length, 0));
t("příště v úterý 9:00", () => {
  const w = S.nextWindow(museum, [], d("2027-05-03T10:00"));
  assert.equal(w.start.getTime(), d("2027-05-04T09:00").getTime());
  assert.equal(S.whenText(w.start, d("2027-05-03T10:00")), "zítra v 9:00");
});
t("sezóna: v prosinci zavřeno, příště první dubnová sobota", () => {
  assert.equal(S.openNow(seasonal, [], d("2026-12-12T10:00")).length, 0);
  const w = S.nextWindow(seasonal, [], d("2026-12-12T10:00"));
  assert.equal(S.isoDate(w.start), "2027-04-03");
});
t("sezóna: svátek ve všední den otevřeno (8. 5. 2028 je pondělí)", () => {
  assert.equal(S.openNow(seasonal, [], d("2028-05-08T10:00")).length, 1);
});
t("Velikonoční pondělí 2027 je svátek", () => assert.ok(S.isHoliday(d("2027-03-29T12:00"))));
t("akce: hodinu před začátkem už jde chytit", () => {
  assert.equal(S.openNow(legend, ev, d("2027-09-25T09:00")).length, 1);
  assert.equal(S.openNow(legend, ev, d("2027-09-25T08:59")).length, 0);
});
t("akce: hodinu po konci ještě jde, pak ne", () => {
  assert.equal(S.openNow(legend, ev, d("2027-09-25T16:59")).length, 1);
  assert.equal(S.openNow(legend, ev, d("2027-09-25T17:00")).length, 0);
});
t("legendární mimo akci nejde nikdy", () => assert.equal(S.openNow(legend, ev, d("2027-09-26T12:00")).length, 0));
t("akce bez času: 8–18, místo akce", () => {
  const w = S.openNow(legend, ev, d("2027-10-02T08:30"))[0];
  assert.ok(w && w.approx);
  assert.equal(w.places[0].lat, 50.1);
  assert.equal(S.openNow(legend, ev, d("2027-10-02T18:00")).length, 0);
});
t("akce s časem odjezdu: 10:05 → 9:05 až 14:05", () => {
  const e = [{ id: "e", locationId: "l", date: "2027-01-01", time: "10:05" }];
  assert.equal(S.openNow(legend, e, d("2027-01-01T09:05")).length, 1);
  assert.equal(S.openNow(legend, e, d("2027-01-01T14:05")).length, 0);
});
t("vícedenní akce platí i druhý den", () => {
  const e = [{ id: "e", locationId: "l", date: "2027-06-05", endDate: "2027-06-06", time: "10:00-15:00" }];
  assert.equal(S.openNow(legend, e, d("2027-06-06T12:00")).length, 1);
  assert.equal(S.openNow(legend, e, d("2027-06-07T12:00")).length, 0);
});
t("bez dat: sezónní místo jen o víkendech duben–říjen, orientačně", () => {
  const w = S.openNow(noData, [], d("2027-07-03T10:00"))[0];
  assert.ok(w && w.approx);
  assert.equal(S.openNow(noData, [], d("2027-07-13T10:00")).length, 0); // obyčejné úterý
  assert.equal(S.openNow(noData, [], d("2027-07-05T10:00")).length, 1); // 5. 7. svátek
});
t("Benešov v prosinci bez akce: nic", () => {
  assert.equal(S.openNow(legend, [], d("2026-12-12T11:00")).length, 0);
  assert.equal(S.nextWindow(legend, [], d("2026-12-12T11:00")), null);
});
t("texty kdy", () => {
  const now = d("2027-05-03T10:00"); // pondělí
  assert.equal(S.whenText(d("2027-05-08T10:00"), now), "v sobotu v 10:00");
  assert.equal(S.whenText(d("2027-05-15T10:00"), now), "v sobotu 15. 5. v 10:00");
  assert.equal(S.whenShort(d("2027-05-08T09:30"), now), "so 9:30");
});
console.log("schedule: " + n + " testů prošlo");
