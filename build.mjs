// Bouwt de app voor Firebase Hosting (workflow "App naar Firebase Hosting"): kopieert de app naar dist/ en de externe onderdelen uit node_modules naar dist/lib/.
// Ontbreekt een onderdeel, dan gaat het publiceren gewoon door; de app gebruikt dan voor dat onderdeel de oude externe plek.
import fs from 'fs';
import path from 'path';
import { execSync } from 'child_process';

// Onderdelen met vaste versies. Elk pakket wordt los geinstalleerd: mislukt er een, dan gaat het publiceren door.
const PKGS = [['pdfjs-dist', '6.5.438'], ['jspdf', '2.5.1'], ['pdf-lib', '1.17.1'], ['jszip', '3.10.1'],
  ['tesseract.js', '5.1.1'], ['tesseract.js-core', '5.1.1'], ['@tesseract.js-data/nld', '1.0.0'], ['firebase', '10.12.2']];
// elk pakket in een eigen map (.mitlibs/<naam>), zodat een volgende installatie de vorige niet opruimt
const BASE = process.env.MIT_LIBDIR || '.mitlibs';
const dirOf = n => path.join(BASE, n.replace(/[@/]/g, '_'));
if (!process.env.MIT_SKIP_INSTALL) {
  for (const [n, v] of PKGS) {
    const d = dirOf(n);
    try { fs.mkdirSync(d, { recursive: true }); fs.writeFileSync(path.join(d, 'package.json'), '{"private":true}');
      execSync(`npm install --prefix "${d}" --no-audit --no-fund --ignore-scripts ${n}@${v}`, { stdio: 'inherit' }); }
    catch (e) { console.warn(`LET OP: ${n}@${v} kon niet worden opgehaald.`); }
  }
}
// map van een pakket na installatie
const P = n => path.join(dirOf(n), 'node_modules', n);

// LET OP: alles onder lib/ wordt door de browser een jaar bewaard (firebase.json: immutable). Een nieuwe versie van een
// onderdeel krijgt daarom altijd een NIEUWE map- of bestandsnaam (zoals lib/pdfjs/ bij pdf.js 6.5), anders blijft de oude hangen.
const OUT = 'dist', LIB = path.join(OUT, 'lib');
const APP = ['index.html', 'beheer.html', 'sw.js', 'manifest.webmanifest', 'fb.js', 'rooster.js', 'logboek.js', 'qr.js', 'libs.js',
  'firebase-config.js', 'herstel.html', 'handleiding.pdf', 'lmra.png', 'icon-192.png', 'sc-nieuw.png', 'sc-plan.png', 'sc-week.png', 'icon-512.png', 'icon-maskable-512.png', 'kantoor.webmanifest', 'agenda-parse.js', 'sw-kantoor.js', 'kantoor-192.png', 'kantoor-512.png', 'kantoor-maskable-512.png'];
const log = [], miss = [];

fs.rmSync(OUT, { recursive: true, force: true });
fs.mkdirSync(LIB, { recursive: true });

function copy(from, to) {
  try { fs.mkdirSync(path.dirname(to), { recursive: true }); fs.copyFileSync(from, to); log.push(to.replace(OUT + '/', '')); return true; }
  catch (e) { miss.push(from); return false; }
}
for (const f of APP) if (!copy(f, path.join(OUT, f))) console.warn('LET OP: app-bestand ontbreekt:', f);
// kantoorpagina: dezelfde code als beheer.html, die aan het adres (kantoor.html) ziet dat hij in kantoor-stand moet.
// Met een eigen manifest, zodat kantoor hem op Windows als programma kan installeren (Edge/Chrome).
try {
  const k = fs.readFileSync('beheer.html', 'utf8').replace('<title>MIT Werkbon beheer</title>',
    '<title>MIT Werkbon kantoor</title>\n<link rel="manifest" href="kantoor.webmanifest">\n<link rel="icon" href="kantoor-192.png">\n<link rel="apple-touch-icon" href="kantoor-192.png">\n<meta name="theme-color" content="#1a147f">');
  fs.writeFileSync(path.join(OUT, 'kantoor.html'), k); log.push('kantoor.html');
} catch (e) { miss.push('kantoor.html'); console.warn('LET OP: kantoor.html kon niet worden gemaakt.'); }


// losse onderdelen
// v253: pdf.js 6.5, legacy-build (werkt ook op oudere telefoons); module-bestanden als .js opgeslagen (altijd het goede MIME-type)
copy(`${P('pdfjs-dist')}/legacy/build/pdf.min.mjs`, `${LIB}/pdfjs/pdf.min.js`);
copy(`${P('pdfjs-dist')}/legacy/build/pdf.worker.min.mjs`, `${LIB}/pdfjs/pdf.worker.min.js`);
copy(`${P('jspdf')}/dist/jspdf.umd.min.js`, `${LIB}/jspdf.umd.min.js`);
copy(`${P('pdf-lib')}/dist/pdf-lib.min.js`, `${LIB}/pdf-lib.min.js`);
copy(`${P('jszip')}/dist/jszip.min.js`, `${LIB}/jszip.min.js`);

// tekstherkenning: programma, worker, kern (wasm) en Nederlandse taaldata
copy(`${P('tesseract.js')}/dist/tesseract.min.js`, `${LIB}/tesseract/tesseract.min.js`);
copy(`${P('tesseract.js')}/dist/worker.min.js`, `${LIB}/tesseract/worker.min.js`);
try {
  for (const f of fs.readdirSync(P('tesseract.js-core'))) if (/^tesseract-core.*\.(js|wasm)$/.test(f)) copy(`${P('tesseract.js-core')}/${f}`, `${LIB}/tesseract-core/${f}`);
} catch (e) { miss.push('tesseract.js-core'); }
(function lang() {
  const base = P('@tesseract.js-data/nld');
  const cand = ['4.0.0_best_int', '4.0.0', ''];
  for (const c of cand) { const p = path.join(base, c, 'nld.traineddata.gz'); if (fs.existsSync(p)) { copy(p, `${LIB}/tessdata/nld.traineddata.gz`); return; } }
  miss.push('nld.traineddata.gz');
})();

// Firebase (moderne modules): onderlinge verwijzingen naar gstatic omzetten naar het eigen adres
for (const f of ['firebase-app.js', 'firebase-auth.js', 'firebase-firestore.js', 'firebase-app-check.js']) {
  try {
    const src = fs.readFileSync(`${P('firebase')}/${f}`, 'utf8').replace(/https:\/\/www\.gstatic\.com\/firebasejs\/[\d.]+\//g, './');
    fs.mkdirSync(`${LIB}/firebase`, { recursive: true }); fs.writeFileSync(`${LIB}/firebase/${f}`, src); log.push(`lib/firebase/${f}`);
  } catch (e) { miss.push(`firebase/${f}`); }
}

// v190: de kantoor-app ook op een EIGEN adres (Firebase-site mit-kantoor, map dist-kantoor), zodat hij los van de
// werkbon-app te installeren is (zelfde adres = de browser denkt dat hij al geinstalleerd is).
const OUTK = 'dist-kantoor';
try {
  fs.rmSync(OUTK, { recursive: true, force: true }); fs.mkdirSync(OUTK, { recursive: true });
  const k = fs.readFileSync(path.join(OUT, 'kantoor.html'), 'utf8')
    .replace('<link rel="manifest" href="kantoor.webmanifest">', '<link rel="manifest" href="manifest.webmanifest">\n<script>window.MIT_KP=1;window.MIT_KP_SITE=1</script>');
  fs.writeFileSync(path.join(OUTK, 'index.html'), k);
  const m = JSON.parse(fs.readFileSync('kantoor.webmanifest', 'utf8'));
  Object.assign(m, { id: './', start_url: './', scope: './' });
  fs.writeFileSync(path.join(OUTK, 'manifest.webmanifest'), JSON.stringify(m, null, 2));
  for (const f of ['fb.js', 'libs.js', 'rooster.js', 'agenda-parse.js', 'logboek.js', 'qr.js', 'firebase-config.js', 'icon-192.png', 'icon-512.png', 'icon-maskable-512.png', 'kantoor-192.png', 'kantoor-512.png', 'kantoor-maskable-512.png']) fs.copyFileSync(f, path.join(OUTK, f));
  fs.copyFileSync('sw-kantoor.js', path.join(OUTK, 'sw.js'));
  fs.cpSync(LIB, path.join(OUTK, 'lib'), { recursive: true });
  console.log('Kantoor-app klaar in ' + OUTK + '/.');
} catch (e) { console.warn('LET OP: dist-kantoor kon niet worden gemaakt:', e && e.message); }

// v262: beheer ook op een EIGEN adres (Firebase-site mit-beheer, map dist-beheer), zodat beheer als eigen app te installeren is
// (op mit-werkbon.web.app/beheer.html zegt de browser dat de werkbon-app al geinstalleerd is).
const OUTB = 'dist-beheer';
try {
  fs.rmSync(OUTB, { recursive: true, force: true }); fs.mkdirSync(OUTB, { recursive: true });
  const b = fs.readFileSync(path.join(OUT, 'beheer.html'), 'utf8').replace('<title>MIT Werkbon beheer</title>',
    '<title>MIT Werkbon beheer</title>\n<link rel="manifest" href="manifest.webmanifest">\n<link rel="icon" href="beheer-192.png">\n<link rel="apple-touch-icon" href="beheer-192.png">\n<meta name="theme-color" content="#c62828">\n<script>window.MIT_BP_SITE=1</script>');
  if (b.indexOf('MIT_BP_SITE=1') < 0) throw new Error('titel van beheer.html niet gevonden');
  fs.writeFileSync(path.join(OUTB, 'index.html'), b);
  fs.copyFileSync('beheer.webmanifest', path.join(OUTB, 'manifest.webmanifest'));
  for (const f of ['fb.js', 'libs.js', 'rooster.js', 'agenda-parse.js', 'logboek.js', 'qr.js', 'firebase-config.js', 'beheer-192.png', 'beheer-512.png', 'beheer-maskable-512.png', 'icon-192.png']) fs.copyFileSync(f, path.join(OUTB, f));
  fs.copyFileSync('sw-beheer.js', path.join(OUTB, 'sw.js'));
  fs.cpSync(LIB, path.join(OUTB, 'lib'), { recursive: true });
  console.log('Beheer-app klaar in ' + OUTB + '/.');
} catch (e) { console.warn('LET OP: dist-beheer kon niet worden gemaakt:', e && e.message); }

fs.writeFileSync(`${LIB}/manifest.json`, JSON.stringify({ gebouwd: new Date().toISOString(), bestanden: log.filter(f => f.startsWith('lib/')), ontbreekt: miss }, null, 1));
console.log(`Klaar: ${log.length} bestanden in ${OUT}/.`);
if (miss.length) console.warn('Niet gevonden (app gebruikt hiervoor de externe terugval):', miss.join(', '));
