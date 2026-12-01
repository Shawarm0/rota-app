// Writes frontend/dist/design-system.css, the stylesheet the Rota design system ships (cfg.cssEntry),
// from the app's compiled Tailwind stylesheet. Run by cfg.buildCmd after `npm run build`.
//
// The app bundles Geist from @fontsource-variable/geist as woff2 files under the family name
// "Geist Variable". The design system loads the same Geist from Google Fonts instead (family "Geist"),
// because an artifact's page may load Google Fonts and this way no font files have to be published.
import { readdirSync, readFileSync, writeFileSync } from "node:fs";

const dist = new URL("../frontend/dist/", import.meta.url);
const sheets = readdirSync(new URL("assets/", dist)).filter((f) => /^index-.*\.css$/.test(f));
if (sheets.length !== 1) {
  console.error(`design-system-css: expected one dist/assets/index-*.css, found ${sheets.length}`);
  process.exit(1);
}

let css = readFileSync(new URL(`assets/${sheets[0]}`, dist), "utf8");
let dropped = 0;
css = css.replace(/@font-face\s*\{[^}]*\}/g, (block) => (/Geist Variable/.test(block) ? (dropped++, "") : block));
if (dropped === 0) {
  console.error("design-system-css: no Geist @font-face rules found; the app's font setup changed, so update this script");
  process.exit(1);
}
css = css.replace(/(["']?)Geist Variable\1/g, '"Geist"');
css = `@import url("https://fonts.googleapis.com/css2?family=Geist:wght@100..900&display=swap");\n${css}`;

writeFileSync(new URL("design-system.css", dist), css);
console.log(`design-system-css: ${sheets[0]} -> design-system.css, ${dropped} Geist @font-face rules replaced by Google Fonts`);
