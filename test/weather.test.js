const test = require('node:test');
const assert = require('node:assert');
const { pickSource, buildUrl, parseResponse, shiftIso } = require('../js/weather.js');

const H = 3600000;

test('choix de la source selon la date', () => {
  const today = '2026-11-30';
  assert.strictEqual(pickSource('2026-11-30', today), 'forecast');
  assert.strictEqual(pickSource('2026-12-14', today), 'forecast');
  assert.strictEqual(pickSource('2026-12-15', today), null, 'au-delà des prévisions');
  assert.strictEqual(pickSource('2026-08-31', today), 'forecast');
  assert.strictEqual(pickSource('2026-08-30', today), 'archive');
  assert.strictEqual(pickSource('1950-06-21', today), 'archive');
  assert.strictEqual(pickSource('1940-01-01', today), null);
});

test('décalage de date à travers mois et années', () => {
  assert.strictEqual(shiftIso('2026-12-31', 1), '2027-01-01');
  assert.strictEqual(shiftIso('2028-03-01', -1), '2028-02-29');
});

test('URL : en UTC, de la veille au lendemain', () => {
  const url = new URL(buildUrl('archive', 48.85, 2.35, '2026-03-29'));
  assert.strictEqual(url.hostname, 'archive-api.open-meteo.com');
  assert.strictEqual(url.searchParams.get('timezone'), 'GMT');
  assert.strictEqual(url.searchParams.get('start_date'), '2026-03-28');
  assert.strictEqual(url.searchParams.get('end_date'), '2026-03-30');
});

/** Réponse Open-Meteo en UTC : 72 heures à partir de startIso, soleil = index en secondes. */
function fakeResponse(startIso) {
  const t0 = Date.parse(`${startIso}T00:00Z`);
  const time = [];
  const sun = [];
  for (let i = 0; i < 72; i++) {
    time.push(new Date(t0 + i * H).toISOString().slice(0, 16));
    sun.push(i);
  }
  // Rayonnement en cloche centré sur 12 h UTC (index 36).
  const radiation = sun.map((i) => Math.max(0, 800 - 100 * Math.abs(i - 36)));
  return { hourly: { time, shortwave_radiation: radiation, sunshine_duration: sun, cloud_cover: sun.map(() => 50) } };
}

test('Paris en hiver (UTC+1) : 24 créneaux de 00 h à 24 h locales', () => {
  const dayStart = Date.parse('2026-11-30T00:00+01:00');
  const dayEnd = Date.parse('2026-12-01T00:00+01:00');
  const r = parseResponse(fakeResponse('2026-11-29'), dayStart, dayEnd);
  assert.strictEqual(r.hours.length, 24);
  assert.strictEqual(r.hours[0].startMs, dayStart);
  assert.strictEqual(r.hours[23].endMs, dayEnd);
  // « 2026-11-30T00:00 » UTC = 01:00 locale : couvre 00 h – 01 h locales → index 24.
  assert.strictEqual(r.hours[0].sunshine, 24);
  assert.strictEqual(r.sunshine, (24 + 47) * 12);
  // 800 + 2 × (700 + 600 + … + 100) = 6400 Wh/m² ; « 12:00Z » couvre 11 h – 12 h UTC.
  assert.strictEqual(r.energy, 6400);
  assert.deepStrictEqual(r.peak, { startMs: Date.parse('2026-11-30T11:00Z'), radiation: 800 });
  assert.strictEqual(r.hours[12].radiation, 800); // 12 h – 13 h locales = 11 h – 12 h UTC
});

test('passage à l’heure d’été : journée de 23 heures', () => {
  const dayStart = Date.parse('2026-03-29T00:00+01:00');
  const dayEnd = Date.parse('2026-03-30T00:00+02:00');
  const r = parseResponse(fakeResponse('2026-03-28'), dayStart, dayEnd);
  assert.strictEqual(r.hours.length, 23);
});

test('passage à l’heure d’hiver : journée de 25 heures', () => {
  const dayStart = Date.parse('2026-10-25T00:00+02:00');
  const dayEnd = Date.parse('2026-10-26T00:00+01:00');
  const r = parseResponse(fakeResponse('2026-10-24'), dayStart, dayEnd);
  assert.strictEqual(r.hours.length, 25);
});

test('valeurs manquantes et erreurs de l’API', () => {
  const json = fakeResponse('2026-11-29');
  json.hourly.sunshine_duration = json.hourly.sunshine_duration.map(() => null);
  delete json.hourly.shortwave_radiation;
  const r = parseResponse(json, Date.parse('2026-11-30T00:00Z'), Date.parse('2026-12-01T00:00Z'));
  assert.strictEqual(r.sunshine, null);
  assert.strictEqual(r.energy, null);
  assert.strictEqual(r.peak, null);
  assert.throws(() => parseResponse({ error: true, reason: 'Limite atteinte' }, 0, 1), /Limite atteinte/);
  const limit = { error: true, reason: 'Daily API request limit exceeded. Please try again tomorrow.' };
  assert.throws(() => parseResponse(limit, 0, 1), /limite de requêtes/);
});
