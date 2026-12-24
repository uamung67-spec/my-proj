/* Rebuilds every file in public/brand plus the favicons from src/components/brand/logo-geometry.ts. */
import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import sharp from "sharp";
import * as g from "../src/components/brand/logo-geometry.ts";

const root = new URL("../public/", import.meta.url).pathname;
rmSync(`${root}brand`, { recursive: true, force: true });
mkdirSync(`${root}brand`, { recursive: true });
const C = g.BRAND_COLORS;
const svg = (w, h, body) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${w} ${h}">${body}</svg>\n`;
const symbol = (c) =>
  typeof c === "string"
    ? `<g fill="${c}"><path d="${g.SYMBOL_UPPER_PATH}"/><path d="${g.SYMBOL_LOWER_PATH}"/></g>`
    : `<defs><linearGradient id="g" x1="70" y1="5" x2="40" y2="95" gradientUnits="userSpaceOnUse"><stop offset="0" stop-color="${c.from}"/><stop offset="1" stop-color="${c.to}"/></linearGradient><clipPath id="u"><path d="${g.SYMBOL_UPPER_PATH}"/></clipPath><clipPath id="l"><path d="${g.SYMBOL_LOWER_PATH}"/></clipPath></defs><path d="${g.SYMBOL_UPPER_PATH}" fill="url(#g)"/><path d="${g.SYMBOL_LOWER_PATH}" fill="url(#g)"/><polygon points="${g.SYMBOL_UPPER_FOLD}" fill="${c.fold}" clip-path="url(#u)"/><polygon points="${g.SYMBOL_LOWER_FOLD}" fill="${c.fold}" clip-path="url(#l)"/>`;
const at = (x, y, s, body) => `<g transform="translate(${x} ${y}) scale(${s})">${body}</g>`;
const word = (fill) => `<g fill="${fill}" fill-rule="evenodd">${g.WORDMARK_PATHS.map((d) => `<path d="${d}"/>`).join("")}</g>`;
const subtitle = (stroke) => `<g fill="none" stroke="${stroke}" stroke-width="1.8">${g.SUBTITLE_LETTERS.map((l) => `<path transform="translate(${l.x} 0)" d="${l.path}"/>`).join("")}</g>`;
const horizontal = (s, t) => svg(382, 100, at(0, 0, 1, symbol(s)) + at(126, 22, 0.455, word(t)));
const stacked = (s, t, sub) => svg(320, 250, at(90, 0, 1.4, symbol(s)) + at(28, 160, 0.475, word(t)) + at(36, 232, 1.033, subtitle(sub)));
const icon = (bg, s, pad = 17, rx = 24) => svg(100, 100, `<rect width="100" height="100" rx="${rx}" fill="${bg}"/>` + at(pad, pad, (100 - pad * 2) / 100, symbol(s)));

const variants = {
  dark: [g.SYMBOL_ON_DARK, C.softWhite, "#8fa9c2"],
  light: [g.SYMBOL_ON_LIGHT, C.deepNavy, C.sonicBlue],
  white: ["#ffffff", "#ffffff", "#ffffff"],
  black: ["#000000", "#000000", "#000000"],
};
const save = (name, content) => writeFileSync(root + name, content);
const png = (name, content, size) => sharp(Buffer.from(content), { density: 600 }).resize({ width: size }).png().toFile(root + name);

for (const [name, [s, t, sub]] of Object.entries(variants)) {
  save(`brand/symbol-${name}.svg`, svg(100, 100, symbol(s)));
  save(`brand/wordmark-${name}.svg`, svg(g.WORDMARK_WIDTH, g.WORDMARK_HEIGHT, word(t)));
  save(`brand/logo-horizontal-${name}.svg`, horizontal(s, t));
  save(`brand/logo-stacked-${name}.svg`, stacked(s, t, sub));
  await png(`brand/logo-horizontal-${name}.png`, horizontal(s, t), 1600);
}
await png("brand/symbol-512.png", svg(100, 100, symbol(g.SYMBOL_ON_DARK)), 512);
const icons = { dark: icon(C.deepNavy, g.SYMBOL_ON_DARK), blue: icon("#0f6fe0", "#ffffff"), light: icon("#ffffff", g.SYMBOL_ON_LIGHT) };
for (const [name, content] of Object.entries(icons)) {
  save(`brand/app-icon-${name}.svg`, content);
  await png(`brand/app-icon-${name}-512.png`, content, 512);
}
await png("brand/app-icon-dark-192.png", icons.dark, 192);
// Full-bleed square: the system applies its own mask.
const square = icon(C.deepNavy, g.SYMBOL_ON_DARK, 22, 0);
await png("brand/app-icon-maskable-512.png", square, 512);
await png("apple-touch-icon.png", icon(C.deepNavy, g.SYMBOL_ON_DARK, 16, 0), 180);
// Small sizes get less padding so the ribbons stay open.
const favicon = icon(C.deepNavy, g.SYMBOL_ON_DARK, 7, 22);
save("favicon.svg", favicon);
await png("favicon-32x32.png", favicon, 32);
await png("favicon-16x16.png", favicon, 16);
console.log("brand files generated");
