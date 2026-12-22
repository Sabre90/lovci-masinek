// Půjčení alba na dvou telefonech naráz (rodič přihlášený, děda ne) proti
// emulátoru Firebase, včetně pravidel z firestore.rules. Spuštění:
//   mkdir /tmp/fbt && cd /tmp/fbt && npm init -y && npm i firebase-tools@14 firebase@13.5.0
//   cp <repo>/firestore.rules . && echo '{"firestore":{"rules":"firestore.rules"},"emulators":{"auth":{"port":9099},"firestore":{"port":8080},"ui":{"enabled":false}}}' > firebase.json
//   npx firebase emulators:exec --project demo-lovci "node <repo>/tools/e2e-loan.js <repo> /tmp/shots /tmp/fbt/node_modules/firebase"
// (emulátor chce Javu 21; playwright musí být nainstalovaný)
const { chromium, devices } = require("playwright");
const http = require("http"), fs = require("fs"), path = require("path"), assert = require("assert");
const root = path.resolve(process.argv[2] || "."), out = process.argv[3] || "/tmp/shots", sdk = process.argv[4];
fs.mkdirSync(out, { recursive: true });
const PROJECT = "demo-lovci";
const FS = `http://127.0.0.1:8080/v1/projects/${PROJECT}/databases/(default)/documents`;
const MIME = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".json": "application/json", ".svg": "image/svg+xml", ".png": "image/png", ".woff2": "font/woff2" };
const srv = http.createServer((q, r) => {
  let p = path.join(root, decodeURIComponent(q.url.split("?")[0]));
  if (p.endsWith("/")) p += "index.html";
  fs.readFile(p, (e, d) => {
    if (e) { r.writeHead(404); return r.end(); }
    if (p.endsWith("cloud-config.js")) d = `window.LOVCI_CLOUD={emulator:true,providers:["google","email"],firebase:{apiKey:"x",authDomain:"localhost",projectId:"${PROJECT}",appId:"1:1:web:1"}};`;
    r.writeHead(200, { "content-type": MIME[path.extname(p)] || "application/octet-stream" });
    r.end(d);
  });
}).listen(8767);
const WHEN = "?now=2027-05-15T11:00";
const BASE = "http://localhost:8767/" + WHEN;
const step = (s) => console.log("ok  " + s);
const admin = { Authorization: "Bearer owner" };
const getDoc = (p) => fetch(FS + p, { headers: admin }).then((r) => (r.ok ? r.json() : null));
const until = async (fn, what, ms = 15000) => {
  const end = Date.now() + ms;
  for (;;) {
    if (await fn()) return;
    if (Date.now() > end) throw new Error("nestalo se: " + what);
    await new Promise((r) => setTimeout(r, 150));
  }
};

(async () => {
  const b = await chromium.launch();
  const errors = [];
  async function phone(name, dev, opts) {
    const ctx = await b.newContext({ ...devices[dev], locale: "cs-CZ", timezoneId: "Europe/Prague", permissions: ["geolocation"], geolocation: { latitude: 50.08, longitude: 14.42 }, serviceWorkers: "block", ...opts });
    await ctx.route(/^https?:\/\/(?!localhost|127\.0\.0\.1)/, (r) => {
      const m = /firebasejs\/[\d.]+\/(firebase-\w+\.js)$/.exec(r.request().url());
      return m ? r.fulfill({ path: path.join(sdk, m[1]), contentType: "text/javascript", headers: { "access-control-allow-origin": "*" } }) : r.abort();
    });
    const p = await ctx.newPage();
    p.on("pageerror", (e) => errors.push(name + ": " + e.message));
    return { ctx, p, shot: async (n) => { await p.evaluate(() => document.getElementById("toast").classList.remove("show")); await p.waitForTimeout(400); return p.screenshot({ path: `${out}/${n}.png` }); } };
  }
  const album = (p) => p.evaluate(() => window.LovciAlbum.get());
  const settings = (p) => p.click('nav.tabbar button[data-tab="settings"]');

  // Rodič: album se dvěma známkami, účet, jméno.
  const dad = await phone("rodič", "iPhone 13");
  await dad.p.clock.install();
  await dad.p.goto(BASE);
  await dad.p.evaluate(() => {
    localStorage.setItem("vindobona_v1", JSON.stringify({ "v:477-043": "2026-10-03T09:00:00.000Z", "v:498-022": "2026-10-04T09:00:00.000Z" }));
    localStorage.setItem("vindobona_hunter_name", "Kuba");
  });
  await dad.p.reload();
  await settings(dad.p);
  await dad.p.click("#accEmailOpen");
  await dad.p.fill('input[name="email"]', "rodic@example.com");
  await dad.p.fill('input[name="password"]', "heslo123");
  await dad.p.click('[data-email-action="signup"]');
  await dad.p.waitForSelector("#lendOpen");
  await dad.p.click("#lendOpen");
  assert.ok(await dad.p.isDisabled("#lendCreate"), "bez zvolené doby nejde půjčit");
  step("appka se ptá na dobu, bez ní nejde půjčit");
  await dad.p.click('[data-days="date"]');
  await dad.p.fill("#lendDate", "2030-01-01");
  assert.ok(await dad.p.isDisabled("#lendCreate"), "datum za měsíc a dál nejde");
  const d3 = await dad.p.evaluate(() => { const d = new Date(Date.now() + 5 * 864e5); return d.getFullYear() + "-" + String(d.getMonth() + 1).padStart(2, "0") + "-" + String(d.getDate()).padStart(2, "0"); });
  await dad.p.fill("#lendDate", d3);
  assert.ok(!(await dad.p.isDisabled("#lendCreate")), "vlastní datum");
  await dad.p.click('[data-days="3"]');
  await dad.p.evaluate(() => document.querySelector(".lend-form").scrollIntoView({ block: "center" }));
  await dad.shot("1-rodic-na-jak-dlouho");
  await dad.p.click("#lendCreate");
  await dad.p.waitForSelector(".lend-qr svg");
  await dad.p.evaluate(() => document.querySelector(".lend-item").scrollIntoView({ block: "center" }));
  await dad.shot("2-rodic-qr");
  const token = await dad.p.getAttribute("[data-token]", "data-token");
  const uid = await dad.p.evaluate(() => localStorage.getItem("vindobona_cloud_uid"));
  step("půjčka založená, QR kód");

  // Děda: vlastní album s jinou známkou, odkaz, půjčení.
  const gpa = await phone("děda", "Pixel 7");
  await gpa.p.goto(BASE);
  await gpa.p.evaluate(() => localStorage.setItem("vindobona_v1", JSON.stringify({ "v:310-076": "2026-05-01T09:00:00.000Z" })));
  await gpa.p.goto(BASE + "#pujcit=" + token); // appka už běží: hashchange
  await gpa.p.waitForSelector("#loanStart");
  await gpa.shot("3-deda-odkaz");
  await gpa.p.click("#loanStart");
  await gpa.p.waitForSelector(".loan-bar");
  await gpa.p.waitForFunction(() => window.LovciAlbum);
  assert.deepStrictEqual(Object.keys(await album(gpa.p)).sort(), ["v:477-043", "v:498-022"]);
  assert.ok(!(await gpa.p.evaluate(() => location.hash.includes("pujcit"))), "kód zmizel z adresy");
  step("děda vidí půjčené album bez přihlášení");

  // Děda chytá na místě.
  const target = await gpa.p.evaluate(() => {
    for (const l of LM_APP.locations()) {
      const v = LM_APP.vehiclesAt(l).filter((x) => !["477-043", "498-022"].includes(x.id));
      if (LM_APP.catchState(l).open && v.length > 3 && l.lat) return { id: l.id, lat: l.lat, lon: l.lon, v: v.slice(0, 3).map((x) => x.id) };
    }
  });
  await gpa.ctx.setGeolocation({ latitude: target.lat, longitude: target.lon });
  await gpa.p.waitForFunction((id) => LM_APP.catchState(LM_APP.locations().find((l) => l.id === id)).ready, target.id);
  async function catchOne(vid, photo) {
    await gpa.p.evaluate((id) => LM_APP.openSheet(id), target.id);
    await gpa.p.click(`#sheetContent [data-vid="${vid}"]`);
    if (photo) {
      const [fc] = await Promise.all([gpa.p.waitForEvent("filechooser"), gpa.p.click("#catchBtn")]);
      await fc.setFiles(path.join(root, "icons/icon-512.png"));
    } else await gpa.p.click("#catchNoPhotoBtn");
    await gpa.p.waitForFunction((k) => window.LovciAlbum.get()[k], "v:" + vid);
    await gpa.p.waitForSelector("#doneBtn");
    await gpa.p.keyboard.press("Escape");
  }
  const added = async () => Object.keys((((await getDoc("/loans/" + token)) || {}).fields.added.mapValue || {}).fields || {});
  await catchOne(target.v[0], true);
  await until(async () => (await added()).includes("v:" + target.v[0]), "úlovek odeslaný");
  await gpa.p.waitForTimeout(9500); // oslavy
  await gpa.shot("4-deda-lovi");
  step("úlovek odeslaný z dědova telefonu");

  // Omyl.
  await catchOne(target.v[1]);
  await until(async () => (await added()).includes("v:" + target.v[1]), "druhý úlovek");
  await gpa.p.waitForTimeout(500);
  await gpa.p.evaluate((id) => LM_APP.openSheet(id), target.id);
  await gpa.p.click(`#sheetContent [data-vid="${target.v[1]}"]`);
  await gpa.p.click("#uncatchBtn");
  await until(async () => !(await added()).includes("v:" + target.v[1]), "vrácený úlovek zmizel");
  step("omyl jde vrátit");

  // Rodič: hned ne, po dvou minutách ano.
  await dad.p.waitForTimeout(1500);
  assert.ok(!(await album(dad.p))["v:" + target.v[0]], "čerstvý úlovek ještě čeká");
  await dad.p.clock.fastForward("03:10");
  await dad.p.waitForFunction((k) => window.LovciAlbum.get()[k], "v:" + target.v[0]);
  await until(async () => JSON.stringify(await getDoc("/albums/" + uid)).includes("v:" + target.v[0]), "úlovek v účtu");
  await until(async () => (await added()).length === 0, "fronta převzatá");
  assert.ok(!(await album(dad.p))["v:" + target.v[1]], "vrácený úlovek se nepřevzal");
  step("úlovek je v albu dítěte i v účtu");
  await gpa.p.reload();
  await gpa.p.waitForFunction((k) => window.LovciAlbum && window.LovciAlbum.get()[k], "v:" + target.v[0]);
  await gpa.p.evaluate((id) => LM_APP.openSheet(id), target.id);
  await gpa.p.click(`#sheetContent [data-vid="${target.v[0]}"]`);
  assert.strictEqual(await gpa.p.locator("#uncatchBtn").count(), 0, "převzatou známku děda nevrátí");
  await gpa.p.keyboard.press("Escape");

  // Bez signálu + rodič mezitím půjčku ukončí: úlovek se nesmí ztratit.
  await gpa.ctx.setOffline(true);
  await catchOne(target.v[2]);
  await gpa.p.waitForSelector(".loan-wait");
  await dad.p.waitForTimeout(300);
  await dad.p.locator('[data-lend="hide"]').click();
  await dad.p.click('[data-lend="end"]');
  await dad.p.click('[data-lend="endYes"]');
  await until(async () => new Date((await getDoc("/loans/" + token)).fields.until.timestampValue) <= new Date(Date.now() + 2000), "konec půjčky");
  assert.strictEqual((await fetch(`${FS}/loans/${token}`)).status, 403, "po konci už album cizí telefon nepřečte");
  await gpa.ctx.setOffline(false);
  await gpa.p.waitForSelector("#loanEndOk");
  await gpa.p.waitForSelector(".loan-photos img");
  await gpa.shot("5-deda-vraceno");
  assert.deepStrictEqual(Object.keys(await album(gpa.p)), ["v:310-076"], "děda má zpátky jen svoje");
  await gpa.p.click("#loanEndOk");
  await gpa.p.reload();
  await gpa.p.waitForFunction(() => window.LovciAlbum);
  assert.strictEqual(await gpa.p.locator("#loanBar *").count(), 0);
  step("po ukončení má děda svoje album, fotky dostal nabídnuté");
  // Hodiny rodiče už jsou o 3 minuty napřed, takže čerstvý úlovek převezme hned.
  await dad.p.waitForFunction((k) => window.LovciAlbum.get()[k], "v:" + target.v[2]);
  await until(async () => JSON.stringify(await getDoc("/albums/" + uid)).includes("v:" + target.v[2]), "doposlaný úlovek v účtu");
  step("úlovek bez signálu se po ukončení doposlal");
  await gpa.p.goto(BASE + "#pujcit=" + token);
  await gpa.p.waitForSelector("text=Tahle půjčka už skončila");
  step("starý odkaz už nefunguje");

  // Pravidla: co s odkazem nejde.
  await dad.p.click("#lendOpen");
  await dad.p.click('[data-days="0"]');
  await dad.p.click("#lendCreate");
  await dad.p.waitForSelector(".lend-qr svg");
  const tok2 = await dad.p.getAttribute("[data-token]", "data-token");
  const patch = (mask, fields, p = "/loans/" + tok2) => fetch(`${FS}${p}?` + mask.map((m) => "updateMask.fieldPaths=" + m).join("&"), { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ fields }) }).then((r) => r.status);
  assert.strictEqual((await fetch(`${FS}/loans/${tok2}`)).status, 200);
  assert.strictEqual((await fetch(`${FS}/loans`)).status, 403, "výpis půjček");
  assert.strictEqual((await fetch(`${FS}/albums/${uid}`)).status, 403, "album v účtu");
  assert.strictEqual(await patch(["until"], { until: { timestampValue: "2027-01-10T00:00:00Z" } }), 403, "prodloužení");
  assert.strictEqual(await patch(["base"], { base: { mapValue: {} } }), 403, "přepsání alba");
  assert.strictEqual(await patch(["name"], { name: { stringValue: "x" } }), 403, "jméno");
  assert.strictEqual(await patch(["caught"], { caught: { mapValue: {} } }, "/albums/" + uid), 403, "zápis do účtu");
  assert.strictEqual((await fetch(`${FS}/loans/${tok2}`, { method: "DELETE" })).status, 403, "smazání");
  assert.strictEqual(await patch(["added"], { added: { mapValue: { fields: { "v:x": { stringValue: "2026-12-22T10:00:00.000Z" } } } } }), 200, "připsání");
  assert.strictEqual(await patch(["owner", "name", "until", "base", "added"], { owner: { stringValue: uid }, name: { stringValue: "" }, until: { timestampValue: "2026-12-30T00:00:00Z" }, base: { mapValue: {} }, added: { mapValue: {} } }, "/loans/aaaaaaaaaaaaaaaaaaaaaaaa"), 403, "půjčka bez přihlášení");
  step("pravidla: s odkazem jde jen číst album a připisovat");

  // Smazání účtu smaže i půjčky.
  await dad.p.click("#accDeleteOpen");
  await dad.p.fill('#accDeleteForm input[name="password"]', "heslo123");
  await dad.p.click("#accDeleteForm .acc-danger");
  await until(async () => !(await getDoc("/loans/" + tok2)) && !(await getDoc("/loans/" + token)) && !(await getDoc("/albums/" + uid)), "smazaný účet i půjčky");
  step("smazání účtu smaže i půjčky");

  assert.deepStrictEqual(errors, []);
  await b.close();
  srv.close();
  console.log("all ok");
})().catch((e) => { console.error("FAIL", e); process.exit(1); });
