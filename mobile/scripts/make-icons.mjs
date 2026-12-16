// Draws every Android and iOS icon and splash image of ADesign Mail from the
// brand mark in ../public/brand (the same strokes as the web app's icon).
// Needs Playwright with Chromium (`npm i -g playwright`, `npx playwright install chromium`).
// Run from mobile/: `npm run icons`.
import { readFileSync, writeFileSync, mkdirSync, rmSync, existsSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { chromium } = require("playwright");

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const brand = readFileSync(join(root, "..", "public", "brand", "app-icon.svg"), "utf8");
const strokes = [...brand.matchAll(/<path [^>]*\/>/g)].map((match) => match[0]).join("");

// The mark (strokes only), centred at (256, 264) in the brand file's 512 grid.
let maskId = 0;
const mark = (size, scale, { mono = false } = {}) => {
	const open = `<g transform="translate(${size / 2} ${size / 2}) scale(${scale}) translate(-256 -264)" fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="32">`;
	if (!mono) return `${open}${strokes}</g>`;
	// One colour: the white gap around the envelope becomes a cut-out in the letter.
	const paths = strokes.match(/<path [^>]*\/>/g).map((path) => path.replace(/stroke="#[0-9a-fA-F]{6}"/, 'stroke="#ffffff"'));
	const [letterA, letterB, gap, envelope] = paths;
	const id = `cut${maskId++}`;
	return `<defs><mask id="${id}" maskUnits="userSpaceOnUse" x="-2000" y="-2000" width="6000" height="6000"><rect x="-2000" y="-2000" width="6000" height="6000" fill="#ffffff"/>${open}${gap.replace('stroke="#ffffff"', 'stroke="#000000"')}</g></mask></defs><g mask="url(#${id})">${open}${letterA}${letterB}</g></g>${open}${envelope}</g>`;
};
const svg = (width, height, body) => `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">${body}</svg>`;

const jobs = [];
const add = (file, width, height, body, transparent = false) => jobs.push({ file, width, height, markup: svg(width, height, body), transparent });

// Android launcher icons.
const res = join(root, "android", "app", "src", "main", "res");
const densities = { mdpi: 1, hdpi: 1.5, xhdpi: 2, xxhdpi: 3, xxxhdpi: 4 };
for (const [name, factor] of Object.entries(densities)) {
	const legacy = 48 * factor;
	const fg = 108 * factor;
	// Legacy square icon: the brand tile itself.
	add(`${res}/mipmap-${name}/ic_launcher.png`, legacy, legacy, `<rect width="${legacy}" height="${legacy}" rx="${legacy * 0.227}" fill="#ffffff"/>${mark(legacy, (legacy * 0.7) / 364)}`, true);
	add(`${res}/mipmap-${name}/ic_launcher_round.png`, legacy, legacy, `<circle cx="${legacy / 2}" cy="${legacy / 2}" r="${legacy / 2}" fill="#ffffff"/>${mark(legacy, (legacy * 0.62) / 364)}`, true);
	// Adaptive icon layers: the mark stays inside the 66 dp safe zone.
	add(`${res}/mipmap-${name}/ic_launcher_foreground.png`, fg, fg, mark(fg, (fg * 0.56) / 364), true);
	add(`${res}/mipmap-${name}/ic_launcher_monochrome.png`, fg, fg, mark(fg, (fg * 0.56) / 364, { mono: true }), true);
	// Notification icon (white silhouette, 24 dp).
	add(`${res}/drawable-${name}/ic_stat_notify.png`, 24 * factor, 24 * factor, mark(24 * factor, (24 * factor * 0.92) / 364, { mono: true }), true);
}

// Android splash images (white, mark in the middle).
const splash = (file, width, height) => add(file, width, height, `<rect width="${width}" height="${height}" fill="#ffffff"/><g transform="translate(${(width - Math.min(width, height)) / 2} ${(height - Math.min(width, height)) / 2})">${mark(Math.min(width, height), (Math.min(width, height) * 0.36) / 364)}</g>`);
const splashSizes = { mdpi: [320, 480], hdpi: [480, 800], xhdpi: [720, 1280], xxhdpi: [960, 1600], xxxhdpi: [1280, 1920] };
for (const [name, [w, h]] of Object.entries(splashSizes)) {
	splash(`${res}/drawable-port-${name}/splash.png`, w, h);
	splash(`${res}/drawable-land-${name}/splash.png`, h, w);
}
splash(`${res}/drawable/splash.png`, 480, 320);

// iOS: one 1024 icon (opaque, iOS rounds it) and the splash image set.
const ios = join(root, "ios", "App", "App", "Assets.xcassets");
if (existsSync(ios)) {
	add(`${ios}/AppIcon.appiconset/AppIcon-512@2x.png`, 1024, 1024, `<rect width="1024" height="1024" fill="#ffffff"/>${mark(1024, (1024 * 0.7) / 364)}`);
	for (const suffix of ["", "-1", "-2"]) splash(`${ios}/Splash.imageset/splash-2732x2732${suffix}.png`, 2732, 2732);
}

const browser = await chromium.launch();
const page = await browser.newPage();
for (const job of jobs) {
	await page.setViewportSize({ width: Math.round(job.width), height: Math.round(job.height) });
	await page.setContent(`<html><body style="margin:0;background:transparent">${job.markup}</body></html>`);
	mkdirSync(dirname(job.file), { recursive: true });
	writeFileSync(job.file, await page.locator("svg").screenshot({ omitBackground: job.transparent }));
}
await browser.close();
// The template's vector foreground would win over the PNGs on some launchers.
rmSync(join(res, "drawable-v24", "ic_launcher_foreground.xml"), { force: true });
console.log(`Wrote ${jobs.length} images.`);
