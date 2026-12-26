// MIT Werkbon - automatische test van de Firestore-regels (firestore-regels.txt).
// Draait in GitHub Actions vóór het publiceren van de regels (workflow "Firestore-regels naar Firebase"):
// gaat er een test mis, dan worden de regels NIET gepubliceerd en blijven de oude staan.
// Zelf draaien (met Java 21+):
//   npm i --no-save firebase-tools@14 @firebase/rules-unit-testing@4 firebase@11
//   npx firebase emulators:exec --only firestore --project demo-mit "node --test tests/*.test.mjs"
import {test, before, after, beforeEach} from 'node:test';
import {readFileSync} from 'node:fs';
import {initializeTestEnvironment, assertSucceeds, assertFails} from '@firebase/rules-unit-testing';
import {doc, getDoc, setDoc, updateDoc, deleteDoc, collection, query, where, getDocs} from 'firebase/firestore';

const [host, port] = String(process.env.FIRESTORE_EMULATOR_HOST || '127.0.0.1:8080').split(':');
let env;
const ADMIN = {uid: 'uAdmin', email: 'a.f.vanderhulst@gmail.com'};
const KANTOOR = {uid: 'uK', email: 'kantoor@mit-installatietechniek.com'};
const JAN = {uid: 'uA', email: 'jan@mit-installatietechniek.com'};
const PIET = {uid: 'uB', email: 'piet@mit-installatietechniek.com'};
const VREEMD = {uid: 'uX', email: 'iemand@gmail.com'};
const EXTK = {uid: 'uE', email: 'planner@extern.nl'}; // v271: kantoor-collega zonder MIT-adres
const GEBLOKT = {uid: 'uG', email: 'weg@mit-installatietechniek.com'};
const db = (p) => env.authenticatedContext(p.uid, {email: p.email, email_verified: true}).firestore();
const anon = () => env.unauthenticatedContext().firestore();
const onbevestigd = (p) => env.authenticatedContext(p.uid, {email: p.email, email_verified: false}).firestore();

before(async () => {
  env = await initializeTestEnvironment({projectId: 'demo-mit', firestore: {rules: readFileSync(new URL('../firestore-regels.txt', import.meta.url), 'utf8'), host, port: +port}});
});
after(async () => { await env.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await env.withSecurityRulesDisabled(async (c) => {
    const f = c.firestore();
    await setDoc(doc(f, 'kantoor/' + KANTOOR.email), {t: 1});
    await setDoc(doc(f, 'kantoor/' + EXTK.email), {t: 1});
    await setDoc(doc(f, 'geblokkeerd/' + GEBLOKT.email), {volledig: true});
    await setDoc(doc(f, 'inbox/i1'), {voor: JAN.uid, status: 'klaar', t: 1, opm: ''});
    await setDoc(doc(f, 'inbox/i2'), {voor: PIET.uid, status: 'klaar', t: 1});
    await setDoc(doc(f, 'agenda/a1'), {voor: JAN.uid, pd: '2026-11-23', wb: '29145', oms: 'x'});
    await setDoc(doc(f, 'correctie/c1'), {voor: JAN.uid, wb: '29145', reden: ['Uren kloppen niet'], opm: '', door: KANTOOR.email, t: 1, status: 'open'});
    await setDoc(doc(f, 'bonpdf/uA_b1'), {uid: JAN.uid, wb: '29145', parts: 1});
    await setDoc(doc(f, 'wlpdf/uA_2026-48'), {uid: JAN.uid, wk: '2026-48', parts: 1});
    await setDoc(doc(f, 'wlpdf/uA_2026-48/parts/0'), {d: 'QUJD'});
    await setDoc(doc(f, 'mailuit/m1'), {uid: JAN.uid, status: 'ok'});
    await setDoc(doc(f, 'instellingen/app'), {planAan: true});
    await setDoc(doc(f, 'users/uB/backups/x'), {t: 1});
  });
});

// ---------- eigen back-ups ----------
test('monteur mag zijn eigen back-up schrijven en lezen', async () => {
  await assertSucceeds(setDoc(doc(db(JAN), 'users/uA/backups/x'), {t: 1}));
  await assertSucceeds(getDoc(doc(db(JAN), 'users/uA/backups/x')));
});
test('monteur mag de back-up van een collega niet lezen of schrijven', async () => {
  await assertFails(getDoc(doc(db(JAN), 'users/uB/backups/x')));
  await assertFails(setDoc(doc(db(JAN), 'users/uB/backups/y'), {t: 1}));
});
test('beheerder mag back-ups lezen', async () => { await assertSucceeds(getDoc(doc(db(ADMIN), 'users/uB/backups/x'))); });
test('vreemd adres (niet toegelaten) krijgt geen back-up', async () => { await assertFails(setDoc(doc(db(VREEMD), 'users/uX/backups/x'), {t: 1})); });
test('geblokkeerde gebruiker kan niets meer', async () => { await assertFails(setDoc(doc(db(GEBLOKT), 'users/uG/backups/x'), {t: 1})); });
test('niet ingelogd: niets', async () => {
  await assertFails(getDoc(doc(anon(), 'inbox/i1')));
  await assertFails(getDoc(doc(anon(), 'instellingen/app')));
});

// ---------- klaargezette bonnen (inbox) ----------
test('kantoor mag een bon klaarzetten', async () => { await assertSucceeds(setDoc(doc(db(KANTOOR), 'inbox/n1'), {voor: JAN.uid, status: 'klaar', t: 1, opm: 'sleutel bij buren'})); });
test('kantoor: te lange opmerking wordt geweigerd', async () => { await assertFails(setDoc(doc(db(KANTOOR), 'inbox/n2'), {voor: JAN.uid, status: 'klaar', t: 1, opm: 'x'.repeat(600)})); });
test('kantoor: te groot PDF-deel wordt geweigerd', async () => {
  await assertSucceeds(setDoc(doc(db(KANTOOR), 'inbox/i1/parts/0'), {d: 'A'.repeat(1000)}));
  await assertFails(setDoc(doc(db(KANTOOR), 'inbox/i1/parts/1'), {d: 'A'.repeat(500000)}));
});
test('monteur ziet alleen zijn eigen klaargezette bonnen', async () => {
  await assertSucceeds(getDoc(doc(db(JAN), 'inbox/i1')));
  await assertFails(getDoc(doc(db(JAN), 'inbox/i2')));
  await assertSucceeds(getDocs(query(collection(db(JAN), 'inbox'), where('voor', '==', JAN.uid))));
});
test('monteur mag alleen status/verstuurd terugmelden, niet de bon wijzigen', async () => {
  await assertSucceeds(updateDoc(doc(db(JAN), 'inbox/i1'), {status: 'opgehaald', verstuurd: 2, gereed: 'ja'}));
  await assertFails(updateDoc(doc(db(JAN), 'inbox/i1'), {status: 'opgehaald', voor: PIET.uid}));
  await assertFails(setDoc(doc(db(JAN), 'inbox/n3'), {voor: JAN.uid, status: 'klaar'}));
});

test('monteur mag een overgenomen, niet verstuurde bon terugzetten naar klaargezet (v230)', async () => {
  await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'inbox/i3'), {voor: JAN.uid, status: 'opgehaald', opgehaald: 5, t: 1}); await setDoc(doc(c.firestore(), 'inbox/i4'), {voor: JAN.uid, status: 'opgehaald', opgehaald: 5, verstuurd: 9, t: 1}); });
  await assertSucceeds(updateDoc(doc(db(JAN), 'inbox/i3'), {status: 'klaar', opgehaald: 0}));
  await assertFails(updateDoc(doc(db(JAN), 'inbox/i4'), {status: 'klaar', opgehaald: 0}));
  await assertFails(updateDoc(doc(db(PIET), 'inbox/i3'), {status: 'klaar'}));
});

// ---------- agenda ----------
test('monteur mag in de agenda alleen bezig/verstuurd terugmelden', async () => {
  await assertSucceeds(updateDoc(doc(db(JAN), 'agenda/a1'), {bezig: 5}));
  await assertFails(updateDoc(doc(db(JAN), 'agenda/a1'), {pd: '2026-11-24'}));
});
test('bijlagen bij een afspraak: kantoor schrijft, alleen de eigen monteur leest (v234)', async () => {
  await assertSucceeds(setDoc(doc(db(KANTOOR), 'agenda/a1/parts/b0_0'), {d: 'QUJD'}));
  await assertFails(setDoc(doc(db(KANTOOR), 'agenda/a1/parts/b0_1'), {d: 'A'.repeat(500000)}));
  await assertFails(setDoc(doc(db(JAN), 'agenda/a1/parts/b1_0'), {d: 'QUJD'}));
  await assertSucceeds(getDoc(doc(db(JAN), 'agenda/a1/parts/b0_0')));
  await assertFails(getDoc(doc(db(PIET), 'agenda/a1/parts/b0_0')));
  await assertSucceeds(updateDoc(doc(db(KANTOOR), 'agenda/a1'), {bijl: [{naam: 'tekening.pdf', type: 'application/pdf', size: 3, n: 1}]}));
});
test('kantoor: te lange omschrijving in de agenda wordt geweigerd', async () => {
  await assertSucceeds(setDoc(doc(db(KANTOOR), 'agenda/a2'), {voor: JAN.uid, pd: '2026-11-24', oms: 'kort'}));
  await assertFails(setDoc(doc(db(KANTOOR), 'agenda/a3'), {voor: JAN.uid, pd: '2026-11-24', oms: 'x'.repeat(1200)}));
  await assertSucceeds(deleteDoc(doc(db(KANTOOR), 'agenda/a1')));
});

// ---------- verstuurde werkbonnen (bonlog) ----------
test('monteur meldt zijn eigen verstuurde werkbon, niet die van een ander', async () => {
  const ok = {voor: JAN.uid, wb: '1', klant: 'k', adres: '', plaats: '', tel: '', pr: '', mis: [], dagen: [], van: '2026-11-23', tot: '2026-11-23', verstuurd: 1, gereed: 'ja', repm: false, t: 1};
  await assertSucceeds(setDoc(doc(db(JAN), 'bonlog/uA_b1'), ok));
  await assertFails(setDoc(doc(db(JAN), 'bonlog/uB_b1'), Object.assign({}, ok, {voor: PIET.uid})));
  await assertFails(setDoc(doc(db(JAN), 'bonlog/uA_b2'), Object.assign({}, ok, {extra: 'x'})));
  await assertSucceeds(setDoc(doc(db(JAN), 'bonlog/uA_b3'), Object.assign({}, ok, {hist: [{t: 1, w: 'aangemaakt', d: 'jan'}]})));
  await assertFails(setDoc(doc(db(JAN), 'bonlog/uA_b4'), Object.assign({}, ok, {hist: Array(25).fill({t: 1, w: 'x', d: ''})})));
  await assertFails(getDoc(doc(db(JAN), 'bonlog/uA_b1')));
  await assertSucceeds(getDoc(doc(db(KANTOOR), 'bonlog/uA_b1')));
});

// ---------- correctie gevraagd ----------
test('alleen kantoor/beheer vraagt een correctie', async () => {
  const c = {voor: JAN.uid, voorNaam: 'Jan', wb: '1', bon: '', ib: '', klant: '', reden: ['Handtekening ontbreekt'], opm: '', door: KANTOOR.email, t: 1, status: 'open'};
  await assertSucceeds(setDoc(doc(db(KANTOOR), 'correctie/c2'), c));
  await assertFails(setDoc(doc(db(KANTOOR), 'correctie/c3'), Object.assign({}, c, {door: 'iemand@anders.nl'})));
  await assertFails(setDoc(doc(db(JAN), 'correctie/c4'), Object.assign({}, c, {door: JAN.email})));
});
test('correctie op een weeklijst met dagen (v276)', async () => {
  const c = {voor: JAN.uid, voorNaam: 'Jan', wb: '', bon: '', ib: '', klant: '', reden: ['Uren kloppen niet'], opm: 'di 8-12', door: KANTOOR.email, t: 1, status: 'open', soort: 'wl', wk: '2026-50', sd: false, dagen: ['2026-12-08']};
  await assertSucceeds(setDoc(doc(db(KANTOOR), 'correctie/w1'), c));
  await assertFails(setDoc(doc(db(KANTOOR), 'correctie/w2'), Object.assign({}, c, {soort: 'iets'})));
  await assertFails(setDoc(doc(db(KANTOOR), 'correctie/w3'), Object.assign({}, c, {wk: 'week 50'})));
  await assertFails(setDoc(doc(db(KANTOOR), 'correctie/w4'), Object.assign({}, c, {dagen: Array(20).fill('2026-12-08')})));
  await assertSucceeds(getDoc(doc(db(JAN), 'correctie/w1')));
  await assertSucceeds(updateDoc(doc(db(JAN), 'correctie/w1'), {gezien: 5}));
  await assertSucceeds(updateDoc(doc(db(JAN), 'correctie/w1'), {status: 'opnieuw', opnieuw: 6}));
  await assertFails(getDoc(doc(db(PIET), 'correctie/w1')));
});
test('monteur leest en beantwoordt alleen zijn eigen correctie', async () => {
  await assertSucceeds(getDoc(doc(db(JAN), 'correctie/c1')));
  await assertFails(getDoc(doc(db(PIET), 'correctie/c1')));
  await assertSucceeds(updateDoc(doc(db(JAN), 'correctie/c1'), {status: 'opnieuw', opnieuw: 2}));
  await assertFails(updateDoc(doc(db(JAN), 'correctie/c1'), {reden: []}));
});

// ---------- overige ----------
test('verstuurde PDF: kantoor leest, monteur niet, niemand schrijft', async () => {
  await assertSucceeds(getDoc(doc(db(KANTOOR), 'bonpdf/uA_b1')));
  await assertFails(getDoc(doc(db(JAN), 'bonpdf/uA_b1')));
  await assertFails(setDoc(doc(db(KANTOOR), 'bonpdf/x'), {uid: 'u'}));
});
test('verstuurde werkbon verwijderen: alleen de beheerder (v231)', async () => {
  await assertFails(deleteDoc(doc(db(KANTOOR), 'bonpdf/uA_b1')));
  await assertFails(deleteDoc(doc(db(JAN), 'bonpdf/uA_b1')));
  await assertFails(deleteDoc(doc(db(KANTOOR), 'bonlog/uA_b1')));
  await assertSucceeds(deleteDoc(doc(db(ADMIN), 'bonpdf/uA_b1/parts/0')));
  await assertSucceeds(deleteDoc(doc(db(ADMIN), 'bonpdf/uA_b1')));
  await assertSucceeds(deleteDoc(doc(db(ADMIN), 'bonlog/uA_b1')));
});
test('verzonden mails: alleen de beheerder', async () => {
  await assertSucceeds(getDoc(doc(db(ADMIN), 'mailuit/m1')));
  await assertFails(getDoc(doc(db(KANTOOR), 'mailuit/m1')));
});
test('instellingen: iedereen leest, alleen de beheerder schrijft', async () => {
  await assertSucceeds(getDoc(doc(db(JAN), 'instellingen/app')));
  await assertFails(setDoc(doc(db(JAN), 'instellingen/app'), {planAan: false}));
  await assertFails(setDoc(doc(db(KANTOOR), 'instellingen/app'), {planAan: false}));
  await assertSucceeds(setDoc(doc(db(ADMIN), 'instellingen/app'), {planAan: false}));
});
test('kantoor geeft alleen MIT-adressen toegang tot kantoor', async () => {
  await assertSucceeds(setDoc(doc(db(KANTOOR), 'kantoor/nieuw@mit-installatietechniek.com'), {t: 1, door: KANTOOR.email}));
  await assertFails(setDoc(doc(db(KANTOOR), 'kantoor/iemand@gmail.com'), {t: 1, door: KANTOOR.email}));
  await assertFails(setDoc(doc(db(JAN), 'kantoor/jan@mit-installatietechniek.com'), {t: 1, door: JAN.email}));
});
test('opdrachtgevers (v295): monteur en kantoor vullen aan, vreemde niet; verwijderen alleen kantoor en beheerder', async () => {
  const o = {naam: 'El-tech', zoek: 'eltech', cps: [{n: 'Marco', t: '0612345678', m: [{a: 'marco@el-tech.nl', l: 'Klant'}], u: 1}], door: JAN.email, t: 1};
  await assertSucceeds(setDoc(doc(db(JAN), 'opdrachtgevers/eltech'), o));
  await assertSucceeds(getDoc(doc(db(PIET), 'opdrachtgevers/eltech')));
  await assertSucceeds(setDoc(doc(db(EXTK), 'opdrachtgevers/eltech'), Object.assign({}, o, {door: EXTK.email, t: 2})));
  await assertFails(setDoc(doc(db(JAN), 'opdrachtgevers/x1'), Object.assign({}, o, {door: PIET.email})));
  await assertFails(setDoc(doc(db(JAN), 'opdrachtgevers/x2'), Object.assign({}, o, {extra: 1})));
  await assertFails(setDoc(doc(db(JAN), 'opdrachtgevers/x3'), Object.assign({}, o, {naam: ''})));
  await assertFails(setDoc(doc(db(VREEMD), 'opdrachtgevers/x4'), Object.assign({}, o, {door: VREEMD.email})));
  await assertFails(getDoc(doc(db(VREEMD), 'opdrachtgevers/eltech')));
  await assertFails(getDoc(doc(db(GEBLOKT), 'opdrachtgevers/eltech')));
  await assertFails(deleteDoc(doc(db(JAN), 'opdrachtgevers/eltech')));
  await assertSucceeds(deleteDoc(doc(db(KANTOOR), 'opdrachtgevers/eltech')));
});
test('klantenbestand: collega mag een geldige klant opslaan, vreemde niet', async () => {
  const k = {naam: 'Klant', adres: 'Straat 1', plaats: 'Plaats', zoek: 'klant', door: JAN.email, t: 1};
  await assertSucceeds(setDoc(doc(db(JAN), 'klanten/k1'), k));
  await assertFails(setDoc(doc(db(JAN), 'klanten/k2'), Object.assign({}, k, {extra: 1})));
  await assertFails(setDoc(doc(db(VREEMD), 'klanten/k3'), Object.assign({}, k, {door: VREEMD.email})));
});
test('klantenbestand (v271): contactpersoon en particulier; kantoor mag bijwerken, alleen de beheerder verwijdert', async () => {
  const k = {naam: 'Fam. Jansen', adres: 'Straat 1', plaats: '1234 AB Plaats', zoek: 'famjansen', cp: 'Mevr. Jansen 06 12345678', part: true, door: EXTK.email, t: 1};
  await assertSucceeds(setDoc(doc(db(EXTK), 'klanten/k1'), k));
  await assertSucceeds(getDoc(doc(db(EXTK), 'klanten/k1')));
  await assertSucceeds(setDoc(doc(db(JAN), 'klanten/k1'), {naam: 'Fam. Jansen', adres: 'Straat 1', plaats: '1234 AB Plaats', zoek: 'x', door: JAN.email, t: 2}, {merge: true}));
  await assertFails(setDoc(doc(db(EXTK), 'klanten/k2'), Object.assign({}, k, {part: 'ja'})));
  await assertFails(setDoc(doc(db(EXTK), 'klanten/k3'), Object.assign({}, k, {cp: 'x'.repeat(121)})));
  await assertFails(setDoc(doc(db(EXTK), 'klanten/k4'), Object.assign({}, k, {email: 'a@b.nl'})));
  await assertSucceeds(setDoc(doc(db(JAN), 'klanten/k1'), {naam: 'Fam. Jansen', adres: 'Straat 1', plaats: '1234 AB Plaats', zoek: 'x', kn: 'Dhr. Jansen', ke: 'jansen@voorbeeld.nl', door: JAN.email, t: 3}, {merge: true}));
  await assertFails(setDoc(doc(db(JAN), 'klanten/k1'), {kn: 'x'.repeat(121), door: JAN.email, t: 4}, {merge: true}));
  await assertFails(setDoc(doc(db(JAN), 'klanten/k1'), {ke: 5, door: JAN.email, t: 4}, {merge: true}));
  await assertSucceeds(setDoc(doc(db(JAN), 'klanten/k1'), {kc: [{n: 'Dhr. Jansen', e: 'jansen@voorbeeld.nl', u: 5}], door: JAN.email, t: 5}, {merge: true}));
  await assertFails(setDoc(doc(db(JAN), 'klanten/k1'), {kc: Array.from({length: 11}, (x, i) => ({n: 'n' + i})), door: JAN.email, t: 6}, {merge: true}));
  await assertFails(deleteDoc(doc(db(EXTK), 'klanten/k1')));
  await assertFails(deleteDoc(doc(db(KANTOOR), 'klanten/k1')));
  await assertSucceeds(deleteDoc(doc(db(ADMIN), 'klanten/k1')));
  await assertSucceeds(setDoc(doc(db(EXTK), 'klantlog/l1'), {k: 'k1', soort: 'nieuw', naam: 'x', adres: '', plaats: '', cp: 'y', oud: null, door: EXTK.email, t: 1}));
  await assertFails(getDoc(doc(db(EXTK), 'klantlog/l1')));
  await assertFails(getDoc(doc(db(VREEMD), 'klanten/k1')));
});
test('monteurslijst: alleen je eigen naam', async () => {
  await assertSucceeds(setDoc(doc(db(JAN), 'monteurs/uA'), {email: JAN.email, naam: 'Jan', rooster: 'Jan Jansen'}));
  await assertFails(setDoc(doc(db(JAN), 'monteurs/uB'), {email: PIET.email, naam: 'Piet'}));
});
test('monteur vooraf aanmelden: alleen de beheerder (v236)', async () => {
  const pre = {email: 'nieuw@mit-installatietechniek.com', naam: 'Nieuw', vooraf: true, t: 1, door: ADMIN.email};
  await assertSucceeds(setDoc(doc(db(ADMIN), 'monteurs/pre_nieuw'), pre));
  await assertFails(setDoc(doc(db(KANTOOR), 'monteurs/pre_nieuw2'), pre));
  await assertFails(setDoc(doc(db(JAN), 'monteurs/pre_nieuw3'), pre));
  await assertSucceeds(getDocs(query(collection(db(ADMIN), 'monteurs'), where('vooraf', '==', true))));
  await assertSucceeds(setDoc(doc(db(KANTOOR), 'agenda/a9'), {voor: 'pre_nieuw', pd: '2026-12-01', oms: 'x'}));
});
test('kantoor: monteur vooraf aanmelden en uit dienst (v237)', async () => {
  const pre = {email: 'nieuw@mit-installatietechniek.com', naam: 'Nieuw', vooraf: true, t: 1, door: KANTOOR.email};
  await assertSucceeds(setDoc(doc(db(KANTOOR), 'monteurs/pre_nieuw'), pre));
  await assertFails(setDoc(doc(db(KANTOOR), 'monteurs/pre_g'), Object.assign({}, pre, {email: 'iemand@gmail.com'})));
  await assertFails(setDoc(doc(db(KANTOOR), 'monteurs/uX'), pre));
  await assertFails(setDoc(doc(db(JAN), 'monteurs/pre_j'), Object.assign({}, pre, {door: JAN.email})));
  await assertSucceeds(updateDoc(doc(db(KANTOOR), 'monteurs/pre_nieuw'), {uitn: 5})); // v313: uitnodiging opnieuw
  await assertFails(updateDoc(doc(db(KANTOOR), 'monteurs/pre_nieuw'), {uitn: 6, naam: 'Ander'}));
  await assertFails(updateDoc(doc(db(KANTOOR), 'monteurs/pre_nieuw'), {email: 'x@mit-installatietechniek.com'}));
  await assertFails(updateDoc(doc(db(JAN), 'monteurs/pre_nieuw'), {uitn: 7}));
  await assertSucceeds(deleteDoc(doc(db(KANTOOR), 'monteurs/pre_nieuw')));
  const ud = {volledig: true, uitdienst: true, t: 1, door: KANTOOR.email, naam: 'Piet'};
  await assertSucceeds(setDoc(doc(db(KANTOOR), 'geblokkeerd/' + PIET.email), ud));
  await assertSucceeds(getDocs(query(collection(db(KANTOOR), 'geblokkeerd'), where('uitdienst', '==', true))));
  await assertFails(getDoc(doc(db(KANTOOR), 'geblokkeerd/' + GEBLOKT.email)));
  await assertFails(setDoc(doc(db(KANTOOR), 'geblokkeerd/arjan@mit-installatietechniek.com'), ud));
  await assertFails(setDoc(doc(db(KANTOOR), 'geblokkeerd/' + KANTOOR.email), ud));
  await assertFails(setDoc(doc(db(KANTOOR), 'geblokkeerd/iemand@gmail.com'), ud));
  await assertFails(deleteDoc(doc(db(KANTOOR), 'geblokkeerd/' + GEBLOKT.email)));
  await assertFails(setDoc(doc(db(JAN), 'geblokkeerd/' + PIET.email), Object.assign({}, ud, {door: JAN.email})));
  await assertSucceeds(deleteDoc(doc(db(KANTOOR), 'geblokkeerd/' + PIET.email)));
});
test('aandachtspunten afhandelen: kantoor wel, monteur niet', async () => {
  await assertSucceeds(setDoc(doc(db(KANTOOR), 'afgehandeld/x'), {t: 1, door: KANTOOR.email}));
  await assertFails(setDoc(doc(db(JAN), 'afgehandeld/y'), {t: 1}));
});
test('beheerlogboek: kantoor/beheer schrijft, alleen beheer leest', async () => {
  const l = {t: 1, door: KANTOOR.email, actie: 'test', wat: ''};
  await assertSucceeds(setDoc(doc(db(KANTOOR), 'beheerlog/l1'), l));
  await assertFails(setDoc(doc(db(KANTOOR), 'beheerlog/l2'), Object.assign({}, l, {door: 'nep@mit-installatietechniek.com'})));
  await assertFails(setDoc(doc(db(JAN), 'beheerlog/l3'), Object.assign({}, l, {door: JAN.email})));
  await assertFails(getDoc(doc(db(KANTOOR), 'beheerlog/l1')));
  await assertSucceeds(getDoc(doc(db(ADMIN), 'beheerlog/l1')));
});
test('weeklijsten op kantoor (v239): kantoor leest, monteur niet, niemand schrijft; agenda verzetten', async () => {
  await assertSucceeds(getDocs(query(collection(db(KANTOOR), 'wlpdf'), where('wk', '==', '2026-48'))));
  await assertSucceeds(getDoc(doc(db(KANTOOR), 'wlpdf/uA_2026-48/parts/0')));
  await assertFails(getDoc(doc(db(JAN), 'wlpdf/uA_2026-48')));
  await assertFails(setDoc(doc(db(KANTOOR), 'wlpdf/x'), {uid: 'u'}));
  await assertFails(setDoc(doc(db(JAN), 'wlpdf/uA_2026-49'), {uid: JAN.uid}));
  await assertFails(deleteDoc(doc(db(KANTOOR), 'wlpdf/uA_2026-48')));
  await assertSucceeds(setDoc(doc(db(KANTOOR), 'agenda/a1'), {voor: PIET.uid, pd: '2026-11-24', pt: '08:00', min: 120, bezig: 0, verzet: {t: 1, door: KANTOOR.email, pd: '2026-11-23', pt: '', voor: JAN.uid}}, {merge: true}));
  await assertSucceeds(setDoc(doc(db(KANTOOR), 'agendaimport/v1'), {voor: PIET.uid, door: KANTOOR.email, t: 1, n: 1, eerste: false, gew: 1, wijz: ['Verzet: x'], via: 'verzet'}));
});
test('herinnering weeklijst (v240): kantoor maakt aan, monteur niet', async () => {
  const h = {voor: JAN.uid, voorNaam: 'Jan', wk: '2026-48', door: KANTOOR.email, t: 1};
  await assertSucceeds(setDoc(doc(db(KANTOOR), 'herinnering/h1'), h));
  await assertFails(setDoc(doc(db(KANTOOR), 'herinnering/h2'), Object.assign({}, h, {door: 'nep@mit-installatietechniek.com'})));
  await assertFails(setDoc(doc(db(KANTOOR), 'herinnering/h3'), Object.assign({}, h, {extra: 1})));
  await assertFails(setDoc(doc(db(JAN), 'herinnering/h4'), Object.assign({}, h, {door: JAN.email})));
  await assertSucceeds(getDocs(query(collection(db(KANTOOR), 'herinnering'), where('wk', '==', '2026-48'))));
  await assertFails(getDoc(doc(db(JAN), 'herinnering/h1')));
});
test('kantoor-app online (v249): alleen eigen regel, alleen beheerder leest', async () => {
  const o = {email: KANTOOR.email, t: 1, sinds: 1, dev: 'Windows · Edge', tab: 'Planning', site: 'mit-kantoor', weg: false, v: '249'};
  await assertSucceeds(setDoc(doc(db(KANTOOR), 'kantooronline/' + KANTOOR.uid), o));
  await assertFails(setDoc(doc(db(KANTOOR), 'kantooronline/' + JAN.uid), o));
  await assertFails(setDoc(doc(db(KANTOOR), 'kantooronline/' + KANTOOR.uid), Object.assign({}, o, {email: 'nep@mit-installatietechniek.com'})));
  await assertFails(setDoc(doc(db(KANTOOR), 'kantooronline/' + KANTOOR.uid), Object.assign({}, o, {extra: 1})));
  await assertFails(setDoc(doc(db(JAN), 'kantooronline/' + JAN.uid), Object.assign({}, o, {email: JAN.email})));
  await assertFails(getDoc(doc(db(KANTOOR), 'kantooronline/' + KANTOOR.uid)));
  await assertSucceeds(getDocs(collection(db(ADMIN), 'kantooronline')));
  await assertSucceeds(setDoc(doc(db(ADMIN), 'kantooronline/' + ADMIN.uid), Object.assign({}, o, {email: ADMIN.email})));
});
test('werkbon-app online (v249): alleen eigen regel, alleen beheerder leest', async () => {
  const o = {email: JAN.email, t: 1, sinds: 1, dev: 'Android-telefoon · Chrome (app)', wat: 'Werkbonnen', v: '249', weg: false};
  await assertSucceeds(setDoc(doc(db(JAN), 'apponline/' + JAN.uid), o));
  await assertFails(setDoc(doc(db(JAN), 'apponline/' + PIET.uid), o));
  await assertFails(setDoc(doc(db(JAN), 'apponline/' + JAN.uid), Object.assign({}, o, {email: PIET.email})));
  await assertFails(setDoc(doc(db(JAN), 'apponline/' + JAN.uid), Object.assign({}, o, {extra: 1})));
  await assertFails(setDoc(doc(db(VREEMD), 'apponline/' + VREEMD.uid), Object.assign({}, o, {email: VREEMD.email})));
  await assertFails(setDoc(doc(db(GEBLOKT), 'apponline/' + GEBLOKT.uid), Object.assign({}, o, {email: GEBLOKT.email})));
  await assertFails(getDoc(doc(db(JAN), 'apponline/' + JAN.uid)));
  await assertSucceeds(getDocs(collection(db(ADMIN), 'apponline')));
});
test('meekijken (v250): beheer vraagt, alleen de monteur zelf antwoordt en deelt', async () => {
  const v = {voor: JAN.uid, door: ADMIN.email, t: 1, status: 'vraag'};
  await assertSucceeds(setDoc(doc(db(ADMIN), 'meekijk/' + JAN.uid), v));
  await assertFails(setDoc(doc(db(KANTOOR), 'meekijk/' + PIET.uid), Object.assign({}, v, {voor: PIET.uid, door: KANTOOR.email})));
  await assertFails(setDoc(doc(db(ADMIN), 'meekijk/' + JAN.uid), Object.assign({}, v, {voor: PIET.uid})));
  await assertSucceeds(getDocs(query(collection(db(JAN), 'meekijk'), where('voor', '==', JAN.uid))));
  await assertFails(getDoc(doc(db(PIET), 'meekijk/' + JAN.uid)));
  await assertSucceeds(updateDoc(doc(db(JAN), 'meekijk/' + JAN.uid), {status: 'toegestaan', ok: 2}));
  await assertSucceeds(updateDoc(doc(db(JAN), 'meekijk/' + JAN.uid), {bon: {wb: '29145'}, tw: 3}));
  await assertFails(updateDoc(doc(db(JAN), 'meekijk/' + JAN.uid), {door: JAN.email}));
  await assertFails(updateDoc(doc(db(JAN), 'meekijk/' + JAN.uid), {status: 'vraag'}));
  await assertFails(updateDoc(doc(db(PIET), 'meekijk/' + JAN.uid), {status: 'gestopt'}));
  await assertSucceeds(setDoc(doc(db(ADMIN), 'meekijk/' + JAN.uid), {voor: JAN.uid, door: ADMIN.email, status: 'gestopt', t: 4}, {merge: true}));
  await assertSucceeds(getDoc(doc(db(ADMIN), 'meekijk/' + JAN.uid)));
});
test('onbevestigd e-mailadres (v252): niet als monteur bij kantoor, geen klaargezet werk', async () => {
  const NEP = {uid: 'uN', email: 'verzonnen@mit-installatietechniek.com'};
  await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'inbox/iN'), {voor: NEP.uid, status: 'klaar', t: 1}); await setDoc(doc(c.firestore(), 'agenda/aN'), {voor: NEP.uid, pd: '2026-11-23', oms: 'x'}); });
  await assertFails(setDoc(doc(onbevestigd(NEP), 'monteurs/uN'), {email: NEP.email, naam: 'Nep Monteur'}));
  await assertFails(setDoc(doc(onbevestigd(NEP), 'bonlog/uN_b1'), {voor: NEP.uid, wb: '1', klant: 'k', dagen: [], t: 1}));
  await assertFails(getDoc(doc(onbevestigd(NEP), 'inbox/iN')));
  await assertFails(getDocs(query(collection(onbevestigd(NEP), 'agenda'), where('voor', '==', NEP.uid))));
  await assertFails(setDoc(doc(onbevestigd(NEP), 'apponline/uN'), {email: NEP.email, t: 1}));
  await assertSucceeds(setDoc(doc(onbevestigd(NEP), 'users/uN/backups/x'), {t: 1}));
  await assertSucceeds(setDoc(doc(db(NEP), 'monteurs/uN'), {email: NEP.email, naam: 'Nep Monteur'}));
  await assertSucceeds(getDoc(doc(db(NEP), 'inbox/iN')));
});
test('herstellinks (v256): alleen de server kan erbij', async () => {
  await env.withSecurityRulesDisabled(async (c) => { await setDoc(doc(c.firestore(), 'herstel/abc'), {uid: JAN.uid, email: JAN.email, tot: 9e12}); });
  await assertFails(getDoc(doc(db(ADMIN), 'herstel/abc')));
  await assertFails(getDoc(doc(db(JAN), 'herstel/abc')));
  await assertFails(setDoc(doc(db(ADMIN), 'herstel/x'), {uid: JAN.uid}));
  await assertFails(getDoc(doc(anon(), 'herstel/abc')));
});
test('testmelding vanuit beheer (v259): alleen de beheerder, alleen soort test', async () => {
  await assertSucceeds(setDoc(doc(db(ADMIN), 'users/' + JAN.uid + '/pushq/b1'), {soort: 'test', door: 'beheer', t: 1, van: ADMIN.email}));
  await assertSucceeds(getDoc(doc(db(ADMIN), 'users/' + JAN.uid + '/pushq/b1')));
  await assertSucceeds(deleteDoc(doc(db(ADMIN), 'users/' + JAN.uid + '/pushq/b1')));
  await assertFails(setDoc(doc(db(ADMIN), 'users/' + JAN.uid + '/pushq/b2'), {soort: 'iets', door: 'beheer', t: 1}));
  await assertFails(setDoc(doc(db(ADMIN), 'users/' + JAN.uid + '/pushq/b3'), {soort: 'test', door: 'beheer', t: 1, title: 'nep'}));
  await assertFails(setDoc(doc(db(ADMIN), 'users/' + JAN.uid + '/push/x'), {sub: {endpoint: 'https://x'}}));
  await assertFails(setDoc(doc(db(PIET), 'users/' + JAN.uid + '/pushq/b4'), {soort: 'test', door: 'beheer', t: 1}));
  await assertSucceeds(setDoc(doc(db(JAN), 'users/' + JAN.uid + '/pushq/b5'), {soort: 'test', t: 1}));
});
test('correctie door de beheerder (v286): alleen beheer maakt aan, monteur leest en meldt terug, kantoor-overzicht bijwerken', async () => {
  const c = {soort: 'wb', bon: 'b1', wb: '29145', wijz: {f: {naam: 'X'}}, tekst: 'eindtijd aangepast', pdf: true, door: ADMIN.email, t: 1, status: 'open'};
  await assertSucceeds(setDoc(doc(db(ADMIN), 'users/uA/bcorr/c1'), c));
  await assertFails(setDoc(doc(db(KANTOOR), 'users/uA/bcorr/c2'), Object.assign({}, c, {door: KANTOOR.email})));
  await assertFails(setDoc(doc(db(ADMIN), 'users/uA/bcorr/c3'), Object.assign({}, c, {status: 'toegepast'})));
  await assertFails(setDoc(doc(db(ADMIN), 'users/uA/bcorr/c4'), Object.assign({}, c, {extra: 1})));
  await assertFails(setDoc(doc(db(PIET), 'users/uA/bcorr/c5'), Object.assign({}, c, {door: PIET.email})));
  // v305: weeklijst laten versturen en adres leidinggevende aanpassen
  await assertSucceeds(setDoc(doc(db(ADMIN), 'users/uA/bcorr/s1'), {soort: 'wls', y: 2026, w: 51, sd: false, tekst: '', door: ADMIN.email, t: 1, status: 'open'}));
  await assertSucceeds(setDoc(doc(db(ADMIN), 'users/uA/bcorr/m1'), {soort: 'mgr', a: 'leiding@mit-installatietechniek.com', tekst: '', door: ADMIN.email, t: 1, status: 'open'}));
  await assertFails(setDoc(doc(db(ADMIN), 'users/uA/bcorr/m2'), {soort: 'mgr', a: 'x'.repeat(201), tekst: '', door: ADMIN.email, t: 1, status: 'open'}));
  await assertFails(setDoc(doc(db(ADMIN), 'users/uA/bcorr/m3'), {soort: 'iets', tekst: '', door: ADMIN.email, t: 1, status: 'open'}));
  await assertFails(setDoc(doc(db(PIET), 'users/uA/bcorr/m4'), {soort: 'mgr', a: 'a@b.nl', tekst: '', door: PIET.email, t: 1, status: 'open'}));
  await assertSucceeds(getDoc(doc(db(JAN), 'users/uA/bcorr/c1')));
  await assertSucceeds(updateDoc(doc(db(JAN), 'users/uA/bcorr/c1'), {status: 'toegepast', toegepast: 2, verstuurd: true}));
  await assertFails(getDoc(doc(db(PIET), 'users/uA/bcorr/c1')));
  await env.withSecurityRulesDisabled(async (x) => { await setDoc(doc(x.firestore(), 'bonlog/uA_b1'), {voor: JAN.uid, wb: '29145', klant: 'k', dagen: [], verstuurd: 5, t: 1}); });
  await assertSucceeds(setDoc(doc(db(ADMIN), 'bonlog/uA_b1'), {klant: 'Nieuw', dagen: [{pd: '2026-12-08', ws: '08:00'}], t: 2}, {merge: true}));
  await assertFails(setDoc(doc(db(ADMIN), 'bonlog/uA_b1'), {voor: PIET.uid}, {merge: true}));
  await assertFails(setDoc(doc(db(KANTOOR), 'bonlog/uA_b1'), {klant: 'Nep'}, {merge: true}));
  await assertFails(deleteDoc(doc(db(ADMIN), 'users/uA/bcorr/c1'))); // al doorgevoerd: niet meer intrekken
});
test("correcties in de kantoor-app (v290): alleen aangevinkte kantoor-collega's", async () => {
  await env.withSecurityRulesDisabled(async (x) => {
    const f = x.firestore();
    await setDoc(doc(f, 'users/uA/archief/a1'), {k: 'mit-wr:b1', d: '{}'});
    await setDoc(doc(f, 'users/uA/archief/a1/parts/0'), {d: 'x'});
    await setDoc(doc(f, 'users/uA/backups/b'), {t: 1});
    await setDoc(doc(f, 'bonlog/uA_b1'), {voor: JAN.uid, wb: '29145', klant: 'k', dagen: [], verstuurd: 5, t: 1});
  });
  const c = {soort: 'wb', bon: 'b1', wb: '29145', wijz: {f: {naam: 'X'}}, tekst: 'eindtijd aangepast', pdf: true, door: KANTOOR.email, t: 1, status: 'open'};
  // niet aangevinkt: niets
  await assertFails(getDoc(doc(db(KANTOOR), 'users/uA/archief/a1')));
  await assertFails(setDoc(doc(db(KANTOOR), 'users/uA/bcorr/k1'), c));
  await assertFails(setDoc(doc(db(KANTOOR), 'bonlog/uA_b1'), {klant: 'Nieuw'}, {merge: true}));
  // aangevinkt
  await env.withSecurityRulesDisabled(async (x) => { await setDoc(doc(x.firestore(), 'instellingen/app'), {planAan: true, corrMag: [KANTOOR.email]}); });
  await assertSucceeds(getDoc(doc(db(KANTOOR), 'users/uA/archief/a1')));
  await assertSucceeds(getDoc(doc(db(KANTOOR), 'users/uA/archief/a1/parts/0')));
  await assertFails(getDoc(doc(db(KANTOOR), 'users/uA/backups/b')));
  await assertSucceeds(setDoc(doc(db(KANTOOR), 'users/uA/bcorr/k1'), c));
  await assertFails(setDoc(doc(db(KANTOOR), 'users/uA/bcorr/k2'), Object.assign({}, c, {door: ADMIN.email})));
  await assertSucceeds(getDocs(collection(db(KANTOOR), 'users/uA/bcorr')));
  await assertSucceeds(setDoc(doc(db(KANTOOR), 'bonlog/uA_b1'), {klant: 'Nieuw'}, {merge: true}));
  await assertSucceeds(deleteDoc(doc(db(KANTOOR), 'users/uA/bcorr/k1')));
  // andere kantoor-collega (niet aangevinkt) en monteur: niet
  await assertFails(getDoc(doc(db(EXTK), 'users/uA/archief/a1')));
  await assertFails(setDoc(doc(db(EXTK), 'users/uA/bcorr/k3'), Object.assign({}, c, {door: EXTK.email})));
  await assertFails(setDoc(doc(db(PIET), 'users/uA/bcorr/k4'), Object.assign({}, c, {door: PIET.email})));
  await assertFails(getDoc(doc(db(PIET), 'users/uA/archief/a1')));
});

// ---------- v313: logboek per klant ----------
const logRegel = (o = {}) => { const x = Object.assign({voor: JAN.uid, kl: 'zwembad_1234ab', d: '2026-12-18', v: '2026-12-18', naam: 'Zwembad', plaats: '1234 AB Plaats', mon: 'Jan', wb: '29145', pr: '', st: 'Pomp valt uit', wk: 'Pomp gereinigd', ger: 'ja', vs: 100, t: 1}, o); if (!x.ks) x.ks = x.kl + '|' + x.d + '|uA_b1'; return x; };
const logZoek = (p) => getDocs(query(collection(db(p), 'logboek'), where('ks', '>=', 'zwembad_1234ab|'), where('ks', '<', 'zwembad_1234ab|~')));
const zetZicht = (z) => env.withSecurityRulesDisabled(async (x) => { await setDoc(doc(x.firestore(), 'instellingen/app'), z ? {logZicht: z} : {planAan: true}); });

test('logboek (v313): monteur meldt alleen zijn eigen werkbon, met geldige gegevens', async () => {
  await assertSucceeds(setDoc(doc(db(JAN), 'logboek/uA_b1'), logRegel()));
  await assertFails(setDoc(doc(db(PIET), 'logboek/uA_b2'), logRegel({ks: 'zwembad_1234ab|2026-12-18|uA_b2'})));
  await assertFails(setDoc(doc(db(JAN), 'logboek/uB_b1'), logRegel({ks: 'zwembad_1234ab|2026-12-18|uB_b1'})));
  await assertFails(setDoc(doc(db(JAN), 'logboek/uA_b3'), logRegel())); // ks hoort bij een andere regel
  await assertFails(setDoc(doc(db(JAN), 'logboek/uA_b4'), logRegel({ks: 'zwembad_1234ab|2026-12-18|uA_b4', tel: '0612345678'})));
  await assertFails(setDoc(doc(db(JAN), 'logboek/uA_b5'), logRegel({ks: 'zwembad_1234ab|2026-12-18|uA_b5', wk: 'x'.repeat(4001)})));
  await assertFails(setDoc(doc(db(VREEMD), 'logboek/uX_b1'), logRegel({voor: VREEMD.uid, ks: 'zwembad_1234ab|2026-12-18|uX_b1'})));
  await assertFails(setDoc(doc(db(GEBLOKT), 'logboek/uG_b1'), logRegel({voor: GEBLOKT.uid, ks: 'zwembad_1234ab|2026-12-18|uG_b1'})));
  await assertFails(setDoc(doc(onbevestigd(JAN), 'logboek/uA_b6'), logRegel({ks: 'zwembad_1234ab|2026-12-18|uA_b6'})));
});
test('logboek (v313): beginstand is alleen de beheerder', async () => {
  await assertSucceeds(setDoc(doc(db(JAN), 'logboek/uA_b1'), logRegel()));
  for (const z of ['', 'beheer', 'onzin']) {
    await zetZicht(z);
    await assertSucceeds(logZoek(ADMIN));
    await assertFails(logZoek(KANTOOR)); await assertFails(logZoek(JAN)); await assertFails(logZoek(PIET));
    await assertFails(getDoc(doc(db(JAN), 'logboek/uA_b1')));
  }
  await env.withSecurityRulesDisabled(async (x) => { await deleteDoc(doc(x.firestore(), 'instellingen/app')); });
  await assertSucceeds(logZoek(ADMIN)); await assertFails(logZoek(KANTOOR)); await assertFails(logZoek(JAN));
  await assertFails(getDoc(doc(anon(), 'logboek/uA_b1')));
});
test('logboek (v313): openzetten voor kantoor en voor monteurs; externen, vreemden en geblokkeerden nooit', async () => {
  const EXTM = {uid: 'uZ', email: 'zzp@extern.nl'};
  await env.withSecurityRulesDisabled(async (x) => { await setDoc(doc(x.firestore(), 'toegang/' + EXTM.email), {t: 1}); });
  await assertSucceeds(setDoc(doc(db(JAN), 'logboek/uA_b1'), logRegel()));
  await assertSucceeds(setDoc(doc(db(EXTM), 'logboek/uZ_b1'), logRegel({voor: EXTM.uid, ks: 'zwembad_1234ab|2026-12-18|uZ_b1'})));
  await zetZicht('kantoor');
  await assertSucceeds(logZoek(KANTOOR)); await assertSucceeds(logZoek(EXTK)); await assertFails(logZoek(JAN));
  await zetZicht('monteurs');
  await assertSucceeds(logZoek(KANTOOR)); await assertSucceeds(logZoek(JAN)); await assertSucceeds(logZoek(PIET));
  await assertFails(logZoek(EXTM)); await assertFails(logZoek(VREEMD)); await assertFails(logZoek(GEBLOKT));
  await assertFails(setDoc(doc(db(JAN), 'instellingen/app'), {logZicht: 'monteurs'}));
});
test('logboek (v313): aanpassing van kantoor blijft staan tot de bon opnieuw verstuurd wordt', async () => {
  await assertSucceeds(setDoc(doc(db(JAN), 'logboek/uA_b1'), logRegel()));
  await assertFails(setDoc(doc(db(KANTOOR), 'logboek/uA_b1'), {wk: 'Nieuw', door: KANTOOR.email, ta: 5}, {merge: true}));
  await zetZicht('monteurs');
  await assertSucceeds(setDoc(doc(db(KANTOOR), 'logboek/uA_b1'), {wk: 'Nieuw', door: KANTOOR.email, ta: 5}, {merge: true}));
  await assertSucceeds(setDoc(doc(db(KANTOOR), 'logboek/uA_b1'), {weg: true, door: KANTOOR.email}, {merge: true}));
  await assertFails(setDoc(doc(db(KANTOOR), 'logboek/uA_b1'), {mon: 'Piet', door: KANTOOR.email}, {merge: true}));
  await assertFails(setDoc(doc(db(KANTOOR), 'logboek/uA_b1'), {wk: 'Y', door: ADMIN.email}, {merge: true}));
  await assertFails(setDoc(doc(db(PIET), 'logboek/uA_b1'), {wk: 'Z', door: PIET.email}, {merge: true}));
  await assertFails(setDoc(doc(db(JAN), 'logboek/uA_b1'), logRegel()));             // zelfde versie: geweigerd
  await assertSucceeds(setDoc(doc(db(JAN), 'logboek/uA_b1'), logRegel({vs: 200}))); // opnieuw verstuurd
  await assertFails(deleteDoc(doc(db(KANTOOR), 'logboek/uA_b1'))); await assertFails(deleteDoc(doc(db(JAN), 'logboek/uA_b1')));
  await assertSucceeds(setDoc(doc(db(ADMIN), 'logboek/uA_b1'), {kl: 'zwembaddemeer_1234ab', ks: 'zwembaddemeer_1234ab|2026-12-18|uA_b1', door: ADMIN.email}, {merge: true}));
  await assertSucceeds(deleteDoc(doc(db(ADMIN), 'logboek/uA_b1')));
});
