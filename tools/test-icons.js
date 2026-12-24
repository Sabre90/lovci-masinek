// Ikony appky musí mít žluté pozadí až do krajů a být neprůhledné.
// (Do 24. 12. 2026 měly tři z nich žlutý jen levý horní roh: při zmenšení
// z icon.svg se pozadí zmenšilo dvakrát, mašinka jen jednou.)
const fs = require("fs");
const path = require("path");
const zlib = require("zlib");
const dir = path.join(__dirname, "..", "icons");
const YELLOW = [0xe6, 0xad, 0x2e];
const SIZES = {
  "apple-touch-icon.png": 180,
  "favicon-32.png": 32,
  "icon-192.png": 192,
  "icon-512.png": 512,
  "icon-maskable-512.png": 512,
};

// Malé čtení PNG bez knihoven: 8 bitů na kanál, RGB nebo RGBA, bez prokládání.
function readPng(file) {
  const buf = fs.readFileSync(file);
  const width = buf.readUInt32BE(16);
  const height = buf.readUInt32BE(20);
  const [depth, color, , , interlace] = buf.subarray(24, 29);
  const channels = { 2: 3, 6: 4 }[color];
  if (depth !== 8 || !channels || interlace) throw new Error(file + ": nečekaný druh PNG");
  const idat = [];
  for (let at = 8; at < buf.length; ) {
    const length = buf.readUInt32BE(at);
    if (buf.toString("latin1", at + 4, at + 8) === "IDAT") idat.push(buf.subarray(at + 8, at + 8 + length));
    at += length + 12;
  }
  const raw = zlib.inflateSync(Buffer.concat(idat));
  const stride = width * channels;
  const px = Buffer.alloc(stride * height);
  for (let y = 0; y < height; y++) {
    const filter = raw[y * (stride + 1)];
    for (let i = 0; i < stride; i++) {
      const a = i >= channels ? px[y * stride + i - channels] : 0;
      const b = y ? px[(y - 1) * stride + i] : 0;
      const c = y && i >= channels ? px[(y - 1) * stride + i - channels] : 0;
      const p = a + b - c;
      const [pa, pb, pc] = [Math.abs(p - a), Math.abs(p - b), Math.abs(p - c)];
      const paeth = pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
      px[y * stride + i] = raw[y * (stride + 1) + 1 + i] + [0, a, b, (a + b) >> 1, paeth][filter];
    }
  }
  return { width, height, at: (x, y) => [...px.subarray(y * stride + x * channels, y * stride + (x + 1) * channels)] };
}

let bad = 0;
for (const [name, size] of Object.entries(SIZES)) {
  const img = readPng(path.join(dir, name));
  if (img.width !== size || img.height !== size) {
    console.error(name + ": má " + img.width + "×" + img.height + ", čekám " + size + "×" + size);
    bad++;
    continue;
  }
  const wrong = [];
  for (let i = 0; i < size; i++) {
    for (const [x, y] of [[i, 0], [i, size - 1], [0, i], [size - 1, i]]) {
      const [r, g, b, alpha = 255] = img.at(x, y);
      if (alpha !== 255 || [r, g, b].some((v, k) => Math.abs(v - YELLOW[k]) > 2)) wrong.push(x + "," + y);
    }
  }
  if (wrong.length) {
    console.error(name + ": okraj není celý žlutý (" + wrong.length + " bodů, první " + wrong[0] + ")");
    bad++;
  }
}

// icon.svg: každá značka musí být zavřená, jinak ho prohlížeč vůbec neukáže.
const open = [];
for (const [, end, tag, self] of fs.readFileSync(path.join(dir, "icon.svg"), "utf8").matchAll(/<(\/?)([a-z]+)[^>]*?(\/?)>/g)) {
  if (self) continue;
  if (!end) open.push(tag);
  else if (open.pop() !== tag) open.push("?" + tag);
}
if (open.length) {
  console.error("icon.svg: značky nesedí (" + open.join(", ") + ")");
  bad++;
}

if (bad) process.exit(1);
console.log("OK: " + Object.keys(SIZES).length + " ikon se žlutým pozadím až do krajů, icon.svg v pořádku");
