// Finishes an `expo export --platform web` for hosting on a static site (GitHub Pages):
//   node scripts/web/finish-web-export.js <exportDir>
// Copies the cross-origin-isolation worker and its bootstrap next to index.html, loads the bootstrap first, and makes every
// unknown path under the app fall back to the app (a static host has no router). Adds the app's typefaces, which on Android are part of
// the APK (app.json, expo-font) and which a web export leaves out.
const fs = require('fs');
const path = require('path');
const dir = process.argv[2];
if (!dir || !fs.existsSync(path.join(dir, 'index.html'))) { console.error('usage: finish-web-export.js <exportDir containing index.html>'); process.exit(1); }
const here = __dirname;
for (const f of ['coi-sw.js', 'coi-bootstrap.js']) fs.copyFileSync(path.join(here, f), path.join(dir, f));

const indexPath = path.join(dir, 'index.html');
let html = fs.readFileSync(indexPath, 'utf8');
// where the app will live on its site ('' or '/Grimoire/app'); Git Bash turns such a value into 'C:/Program Files/Git/...' unless MSYS_NO_PATHCONV=1
const base = (html.match(/src="([^"]*)\/_expo\//) ?? [])[1];
if (base === undefined || !/^(\/[\w./-]*)?$/.test(base)) { console.error(`index.html loads the app from ${base}, which is not a path of a site`); process.exit(1); }

const fonts = path.join(here, '../../assets/fonts/ui');
fs.mkdirSync(path.join(dir, 'fonts'), { recursive: true });
for (const f of fs.readdirSync(fonts)) fs.copyFileSync(path.join(fonts, f), path.join(dir, 'fonts', f));   // the licences go with them
if (!html.includes('id="app-fonts"')) {
  const faces = [['Text', 'Regular', 400], ['Text', 'Medium', 500], ['Text', 'SemiBold', 600], ['Text', 'Bold', 700], ['Display', 'SemiBold', 600]]
    .map(([face, style, weight]) => `@font-face { font-family: "Grimoire ${face}"; font-weight: ${weight}; font-display: block; src: url("${base}/fonts/Grimoire${face}-${style}.ttf"); }`);
  html = html.replace('</head>', `<style id="app-fonts">\n${faces.join('\n')}\n</style>\n</head>`);
}
if (!html.includes('coi-bootstrap.js')) {
  if (!html.includes('<head>')) { console.error('index.html has no <head>'); process.exit(1); }
  html = html.replace('<head>', '<head>\n<script src="coi-bootstrap.js"></script>');
}
fs.writeFileSync(indexPath, html);
fs.writeFileSync(path.join(dir, '404.html'), html);   // a refresh on a deep link lands on the app, which reads the path
fs.writeFileSync(path.join(dir, '.nojekyll'), '');     // GitHub Pages would otherwise skip the _expo folder
console.log('finished', dir);
