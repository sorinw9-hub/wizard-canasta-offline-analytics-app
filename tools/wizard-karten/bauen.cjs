// Zeichnet die Wizard-Karten und legt sie als WebP in src/assets/wizard ab. Alle Figuren sind eigene Zeichnungen.
// Braucht Playwright mit Chromium (nicht Teil der App):  NODE_PATH=$(npm root -g) node tools/wizard-karten/bauen.cjs [name …]
const { chromium } = require('playwright');
const fs = require('fs');
const path = require('path');

const W = 320;
const H = 595;
const ALL = ['zauberer', 'narr', 'blau', 'rot', 'gelb', 'gruen'];

(async () => {
  const names = process.argv.slice(2);
  const browser = await chromium.launch();
  const page = await browser.newPage({ viewport: { width: 344, height: 640 }, deviceScaleFactor: 2 });
  for (const n of names.length ? names : ALL) {
    const svg = (await import(path.join(__dirname, `${n}.mjs`))).default;
    await page.setContent(`<style>body{margin:0}svg{display:block}</style>${svg}`);
    const png = (await page.screenshot()).toString('base64');
    const webp = await page.evaluate(
      async ({ png, W, H }) => {
        const im = new Image();
        im.src = `data:image/png;base64,${png}`;
        await im.decode();
        const cv = document.createElement('canvas');
        cv.width = W;
        cv.height = H;
        const g = cv.getContext('2d');
        g.imageSmoothingQuality = 'high';
        g.drawImage(im, 0, 0, W, H);
        return cv.toDataURL('image/webp', 0.78).split(',')[1];
      },
      { png, W, H },
    );
    const out = path.join(__dirname, '../../src/assets/wizard', `${n}.webp`);
    fs.writeFileSync(out, Buffer.from(webp, 'base64'));
    console.log(path.relative(process.cwd(), out), fs.statSync(out).size);
  }
  await browser.close();
})();
