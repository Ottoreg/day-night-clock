/*
 * Données d'ensoleillement réelles depuis Open-Meteo (gratuit, sans clé).
 *
 * - API « forecast » : de J-91 à J+14 (passé récent + prévisions)
 * - API « archive »  : historique depuis 1940 (réanalyse ERA5)
 *
 * Valeurs horaires utilisées, toutes portant sur l'heure qui PRÉCÈDE
 * l'horodatage (« 13:00 » = 12 h – 13 h) :
 * - `shortwave_radiation` : rayonnement solaire global moyen (W/m²), la « force » du soleil
 * - `sunshine_duration`   : secondes de soleil dans l'heure
 * - `cloud_cover`         : couverture nuageuse (%)
 *
 * Les données sont demandées en UTC puis converties en heure locale par le
 * navigateur : Open-Meteo applique un seul décalage horaire à toute une
 * réponse, ce qui décale d'une heure les dates de l'autre côté du changement
 * d'heure été / hiver.
 *
 * Utilisable dans le navigateur (window.Weather) et dans Node (module.exports).
 */
(function (root) {
  'use strict';

  const FORECAST_URL = 'https://api.open-meteo.com/v1/forecast';
  const ARCHIVE_URL = 'https://archive-api.open-meteo.com/v1/archive';
  // On demande la veille et le lendemain (en UTC) pour couvrir toute la journée locale.
  const FORECAST_PAST_DAYS = 91;
  const FORECAST_FUTURE_DAYS = 14;
  const FIRST_ARCHIVE_DATE = '1940-01-02';

  const HOUR_MS = 3600000;
  const DAY_MS = 86400000;
  const isoToUTC = (iso) => Date.UTC(+iso.slice(0, 4), +iso.slice(5, 7) - 1, +iso.slice(8, 10));
  const shiftIso = (iso, days) => new Date(isoToUTC(iso) + days * DAY_MS).toISOString().slice(0, 10);

  /** Choisit la source adaptée à la date, ou null si aucune donnée n'existe. */
  function pickSource(isoDate, todayIso) {
    const offset = Math.round((isoToUTC(isoDate) - isoToUTC(todayIso)) / DAY_MS);
    if (offset > FORECAST_FUTURE_DAYS) return null;
    if (offset >= -FORECAST_PAST_DAYS) return 'forecast';
    if (isoDate >= FIRST_ARCHIVE_DATE) return 'archive';
    return null;
  }

  function buildUrl(source, lat, lon, isoDate) {
    const params = new URLSearchParams({
      latitude: lat.toFixed(4),
      longitude: lon.toFixed(4),
      hourly: 'shortwave_radiation,sunshine_duration,cloud_cover',
      timezone: 'GMT',
      start_date: shiftIso(isoDate, -1),
      end_date: shiftIso(isoDate, 1),
    });
    return `${source === 'archive' ? ARCHIVE_URL : FORECAST_URL}?${params}`;
  }

  /**
   * Garde les créneaux horaires compris dans [dayStartMs, dayEndMs]
   * (minuit local → minuit local suivant).
   * @returns {{
   *   hours: Array<{startMs, endMs, radiation: number|null, sunshine: number|null, cloud: number|null}>,
   *   sunshine: number|null,  // secondes de soleil sur la journée
   *   energy: number|null,    // énergie solaire reçue sur la journée (Wh/m²)
   *   peak: {startMs: number, radiation: number}|null  // heure la plus forte
   * }}
   */
  function parseResponse(json, dayStartMs, dayEndMs) {
    if (!json || json.error) {
      const reason = (json && json.reason) || 'réponse invalide';
      throw new Error(/limit exceeded/i.test(reason) ? 'limite de requêtes Open-Meteo atteinte' : reason);
    }
    const h = json.hourly || {};
    const hours = [];
    (h.time || []).forEach((t, i) => {
      const endMs = Date.parse(`${t}:00Z`);
      const startMs = endMs - HOUR_MS;
      if (startMs < dayStartMs || endMs > dayEndMs) return;
      hours.push({
        startMs,
        endMs,
        radiation: num(h.shortwave_radiation, i),
        sunshine: num(h.sunshine_duration, i),
        cloud: num(h.cloud_cover, i),
      });
    });

    const sum = (key) => {
      const vals = hours.map((x) => x[key]).filter((v) => v !== null);
      return vals.length ? vals.reduce((a, b) => a + b, 0) : null;
    };
    // Moyenne en W/m² sur une heure = Wh/m² reçus pendant cette heure.
    const energy = sum('radiation');
    let peak = null;
    for (const x of hours) {
      if (x.radiation !== null && (!peak || x.radiation > peak.radiation)) {
        peak = { startMs: x.startMs, radiation: x.radiation };
      }
    }
    return { hours, sunshine: sum('sunshine'), energy, peak };
  }

  function num(arr, i) {
    const v = arr && arr[i];
    return typeof v === 'number' && Number.isFinite(v) ? v : null;
  }

  const cache = new Map();

  /**
   * Récupère l'ensoleillement d'une journée locale (avec cache).
   * @returns {Promise<{source: 'forecast'|'archive', hours, sunshine}>}
   */
  function fetchSunshine({ lat, lon, isoDate, todayIso, dayStartMs, dayEndMs, signal }) {
    const source = pickSource(isoDate, todayIso);
    if (!source) return Promise.reject(new Error('pas de données pour cette date'));
    const url = buildUrl(source, lat, lon, isoDate);
    const parse = (json) => ({ source, ...parseResponse(json, dayStartMs, dayEndMs) });

    // Les prévisions changent : on ne les garde qu'une heure.
    const hit = cache.get(url);
    if (hit && (source === 'archive' || Date.now() - hit.time < HOUR_MS)) {
      return Promise.resolve(parse(hit.json));
    }
    return fetch(url, { signal })
      .then((r) => r.json())
      .then((json) => {
        const data = parse(json); // lève une erreur si l'API en renvoie une
        cache.set(url, { time: Date.now(), json });
        return data;
      });
  }

  const api = { shiftIso, pickSource, buildUrl, parseResponse, fetchSunshine };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.Weather = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
