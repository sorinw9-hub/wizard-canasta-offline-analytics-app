// Malt die Wizard-Karten und legt sie als WebP (320 × 496) in src/assets/wizard ab. Alle Figuren sind eigene Entwürfe.
//
//   NODE_PATH=$(npm root -g) SCHRIFT=UncialAntiqua-Regular.ttf node tools/wizard-karten/bauen.cjs [zauberer narr blau rot gelb gruen]
//
// Braucht Playwright mit Chromium (nicht Teil der App) und für die Namen die Schrift „Uncial Antiqua“ (SIL Open Font License 1.1,
// © 2011 Brian J. Bonislawsky DBA Astigmatic). Ohne Grafikkarte dauert eine Karte etwa eine Minute. Die Zeichen in den Ecken
// zeichnet die App selbst, sie kommen aus `zeichen.py`.
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const KARTEN = {
  zauberer: 'der zauberer',
  narr: 'der narr',
  blau: 'der ritter',
  rot: 'der schmied',
  gelb: 'der bauer',
  gruen: 'die jägerin',
};
const read = (file) => fs.readFileSync(path.join(__dirname, file), 'utf8');

/** Läuft im Browser: Szene aus Abstandsfeldern beleuchten, mit dem Pinsel übermalen, Bänder und Namen darüberlegen */
async function malen({ src, title, font, seed }) {
  const w = 640;
  const h = 992;
  const canvas = (width, height) => Object.assign(document.createElement('canvas'), { width, height });

  // 1. Szene: zwei mal zwei Strahlen je Bildpunkt, in Streifen, damit die Grafik nicht zu lange blockiert
  const g = canvas(w, h).getContext('webgl2', { preserveDrawingBuffer: true, antialias: false });
  const shader = (type, text) => {
    const s = g.createShader(type);
    g.shaderSource(s, text);
    g.compileShader(s);
    if (!g.getShaderParameter(s, g.COMPILE_STATUS)) throw new Error(g.getShaderInfoLog(s));
    return s;
  };
  const prog = g.createProgram();
  g.attachShader(prog, shader(g.VERTEX_SHADER, '#version 300 es\nin vec2 a;void main(){gl_Position=vec4(a,0,1);}'));
  g.attachShader(prog, shader(g.FRAGMENT_SHADER, src));
  g.linkProgram(prog);
  if (!g.getProgramParameter(prog, g.LINK_STATUS)) throw new Error(g.getProgramInfoLog(prog));
  g.useProgram(prog);
  g.bindBuffer(g.ARRAY_BUFFER, g.createBuffer());
  g.bufferData(g.ARRAY_BUFFER, new Float32Array([-1, -1, 3, -1, -1, 3]), g.STATIC_DRAW);
  g.enableVertexAttribArray(0);
  g.vertexAttribPointer(0, 2, g.FLOAT, false, 0, 0);
  g.uniform2f(g.getUniformLocation(prog, 'R'), w, h);
  const jitter = g.getUniformLocation(prog, 'J');
  g.viewport(0, 0, w, h);
  g.enable(g.SCISSOR_TEST);
  const sum = new Float32Array(w * h * 4);
  const px = new Uint8Array(w * h * 4);
  for (let s = 0; s < 4; s++) {
    g.uniform2f(jitter, (s % 2) / 2 - 0.25, (s >> 1) / 2 - 0.25);
    for (let y = 0; y < h; y += 62) {
      g.scissor(0, y, w, 62);
      g.drawArrays(g.TRIANGLES, 0, 3);
      g.finish();
    }
    g.readPixels(0, 0, w, h, g.RGBA, g.UNSIGNED_BYTE, px);
    for (let i = 0; i < sum.length; i++) sum[i] += px[i];
  }

  // 2. Pinsel (pinsel.js); WebGL zählt die Zeilen von unten
  const raw = new Float32Array(w * h * 4);
  for (let y = 0; y < h; y++) for (let i = 0; i < w * 4; i++) raw[y * w * 4 + i] = sum[(h - 1 - y) * w * 4 + i] / 4 / 255;
  const art = paint(raw, w, h, { big: 9, small: 3.4, tens: 3.8, stroke: 0.11 });
  const card = canvas(w, h);
  const c = card.getContext('2d');
  const data = c.createImageData(w, h);
  for (let i = 0; i < art.length; i++) data.data[i] = i % 4 === 3 ? 255 : Math.max(0, Math.min(255, art[i] * 255 + 0.5));
  c.putImageData(data, 0, 0);

  // 3. Schwarze Bänder mit rauer Kante
  const ink = '#050304';
  let sd = seed;
  const rnd = () => (sd = (sd * 16807) % 2147483647) / 2147483647;
  for (const top of [true, false]) {
    const Y = (y) => (top ? y : h - y);
    const edge = top ? 40 : 44;
    for (const [off, alpha, blur] of [[38, 0.34, 17], [15, 0.55, 7], [0, 1, 1.5]]) {
      c.filter = `blur(${blur}px)`;
      c.globalAlpha = alpha;
      c.fillStyle = ink;
      c.beginPath();
      c.moveTo(-40, Y(-40));
      let y = edge + off;
      for (let x = -40; x <= 700; x += 9) {
        y += (rnd() - 0.5) * 9 + (edge + off - y) * 0.25;
        c.lineTo(x, Y(y));
      }
      c.lineTo(700, Y(-40));
      c.fill();
    }
  }
  c.filter = 'none';
  c.globalAlpha = 1;
  // Dunkler Grund hinter den Eckzeichen, damit sie auf jedem Bild lesbar sind
  for (const x of [92, 548]) {
    for (const y of [104, 888]) {
      const shade = c.createRadialGradient(x, y, 10, x, y, 128);
      shade.addColorStop(0, 'rgba(5,3,4,.46)');
      shade.addColorStop(0.55, 'rgba(5,3,4,.24)');
      shade.addColorStop(1, 'rgba(5,3,4,0)');
      c.fillStyle = shade;
      c.fillRect(x - 130, y - 130, 260, 260);
    }
  }
  c.filter = 'blur(5px)';
  c.globalAlpha = 0.5;
  c.strokeStyle = ink;
  c.lineWidth = 12;
  c.strokeRect(0, -20, w, h + 40);
  c.filter = 'none';
  c.globalAlpha = 1;

  // 4. Name im oberen Band
  const face = new FontFace('Uncial', `url(data:font/ttf;base64,${font})`);
  await face.load();
  document.fonts.add(face);
  c.font = '38px Uncial';
  const width = c.measureText(title).width;
  if (width > 262) c.font = `${(38 * 262) / width}px Uncial`;
  c.textAlign = 'center';
  c.lineJoin = 'round';
  c.shadowColor = '#000';
  c.shadowBlur = 9;
  c.strokeStyle = 'rgba(8,4,2,.92)';
  c.lineWidth = 8;
  c.strokeText(title, w / 2, 64);
  c.shadowBlur = 0;
  c.fillStyle = '#fbf7ee';
  c.fillText(title, w / 2, 64);

  const small = canvas(w / 2, h / 2);
  const sc = small.getContext('2d');
  sc.imageSmoothingQuality = 'high';
  sc.drawImage(card, 0, 0, w / 2, h / 2);
  return small.toDataURL('image/webp', 0.8).split(',')[1];
}

(async () => {
  const names = process.argv.slice(2);
  const unknown = names.filter((n) => !KARTEN[n]);
  if (unknown.length || !process.env.SCHRIFT) {
    console.error(unknown.length ? `Unbekannte Karte: ${unknown.join(', ')}` : 'Bitte SCHRIFT=<Pfad zu UncialAntiqua-Regular.ttf> setzen.');
    process.exit(1);
  }
  const font = fs.readFileSync(process.env.SCHRIFT).toString('base64');
  const target = process.env.ZIEL || path.join(__dirname, '../../src/assets/wizard');
  const browser = await chromium.launch({ args: ['--use-angle=swiftshader', '--enable-unsafe-swiftshader', '--ignore-gpu-blocklist'] });
  const page = await browser.newPage();
  await page.addScriptTag({ content: read('pinsel.js') });
  for (const name of names.length ? names : Object.keys(KARTEN)) {
    const src = read('lib.glsl') + read(`${name}.glsl`) + read('licht.glsl');
    const webp = await page.evaluate(malen, { src, title: KARTEN[name], font, seed: 5 + name.length * 131 });
    const out = path.join(target, `${name}.webp`);
    fs.writeFileSync(out, Buffer.from(webp, 'base64'));
    console.log(path.relative(process.cwd(), out), fs.statSync(out).size);
  }
  await browser.close();
})();
