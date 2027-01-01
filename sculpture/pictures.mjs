// Saves the pictures of the signed-in pages to frontend/src/art/. Start the site first (npm run dev),
// then run this with Playwright: node sculpture/pictures.mjs [name ...]
import { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

// The size on the page, and the part to keep if the scene is drawn wider than that.
const SIZES = {
  portrait: [1040, 1080],
  justice: [760, 240],
  android: [1280, 240, 760],
  documents: [760, 240],
  columns: [760, 240],
  sword: [760, 240],
  scales: [560, 400],
  hall: [1280, 300],
  "android-open": [500, 680],
};
const names = process.argv.slice(2);
const browser = await chromium.launch({ args: ["--enable-unsafe-swiftshader"] });
for (const [name, [width, height, keep = width]] of Object.entries(SIZES)) {
  if (names.length && !names.includes(name)) continue;
  const page = await browser.newPage({
    viewport: { width, height },
    deviceScaleFactor: 2,
    reducedMotion: "reduce",
  });
  await page.goto(`http://localhost:3000/pictures.html?name=${name}`);
  await page.waitForFunction(() => document.title === "ready", null, { timeout: 120_000 });
  await page.waitForTimeout(1500);
  const path = fileURLToPath(new URL(`../frontend/src/art/${name}.png`, import.meta.url));
  await page.screenshot({ path, clip: { x: 0, y: 0, width: keep, height } });
  await page.close();
}
await browser.close();
