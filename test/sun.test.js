// Lancer avec : npm test   (ou TZ=Europe/Paris node --test test/)
const test = require('node:test');
const assert = require('node:assert');
const { getSunTimes } = require('../js/sun.js');

const PARIS = [48.8566, 2.3522];
const TROMSO = [69.6496, 18.956];

/** Heure locale (Europe/Paris) d'un instant, en minutes depuis minuit. */
function parisMinutes(date) {
  const parts = new Intl.DateTimeFormat('fr-FR', {
    timeZone: 'Europe/Paris',
    hour: '2-digit',
    minute: '2-digit',
    hourCycle: 'h23',
  }).formatToParts(date);
  const get = (t) => Number(parts.find((p) => p.type === t).value);
  return get('hour') * 60 + get('minute');
}

function assertTime(date, hhmm, tolerance = 3) {
  const [h, m] = hhmm.split(':').map(Number);
  const diff = Math.abs(parisMinutes(date) - (h * 60 + m));
  assert.ok(diff <= tolerance, `attendu ~${hhmm}, obtenu ${date.toISOString()} (écart ${diff} min)`);
}

// Références : éphémérides de l'IMCCE / timeanddate.com pour Paris.
test('Paris, solstice d’été 2026', () => {
  const t = getSunTimes(new Date('2026-06-21T12:00:00+02:00'), ...PARIS);
  assertTime(t.sunrise, '05:47');
  assertTime(t.sunset, '21:58');
  assert.strictEqual(t.polar, null);
});

test('Paris, solstice d’hiver 2026', () => {
  const t = getSunTimes(new Date('2026-12-21T12:00:00+01:00'), ...PARIS);
  assertTime(t.sunrise, '08:42');
  assertTime(t.sunset, '16:56');
});

test('Paris, équinoxe de printemps 2026', () => {
  const t = getSunTimes(new Date('2026-03-20T12:00:00+01:00'), ...PARIS);
  assertTime(t.sunrise, '06:52');
  assertTime(t.sunset, '19:03');
  assert.ok(t.dawn < t.sunrise && t.dusk > t.sunset, 'crépuscule civil autour du lever/coucher');
});

test('Tromsø : nuit polaire en décembre', () => {
  const t = getSunTimes(new Date('2026-12-21T12:00:00+01:00'), ...TROMSO);
  assert.strictEqual(t.polar, 'night');
  assert.strictEqual(t.sunrise, null);
  assert.strictEqual(t.civilPolar, null, 'il reste un crépuscule civil à midi');
});

test('Tromsø : soleil de minuit en juin', () => {
  const t = getSunTimes(new Date('2026-06-21T12:00:00+02:00'), ...TROMSO);
  assert.strictEqual(t.polar, 'day');
  assert.strictEqual(t.sunset, null);
});
