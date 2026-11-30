/*
 * Données d'ensoleillement réelles depuis Open-Meteo (gratuit, sans clé).
 *
 * - API « forecast » : de J-91 à J+14 (passé récent + prévisions)
 * - API « archive »  : historique depuis 1940 (réanalyse ERA5)
 *
 * Les valeurs horaires `sunshine_duration` (secondes) et `cloud_cover` (%)
 * portent sur l'heure qui PRÉCÈDE l'horodatage : « 13:00 » = 12 h – 13 h.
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
      hourly: 'sunshine_duration,cloud_cover',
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
   *   hours: Array<{startMs: number, endMs: number, sunshine: number|null, cloud: number|null}>,
   *   sunshine: number|null   // secondes de soleil sur la journée
   * }}
   */
  function parseResponse(json, dayStartMs, dayEndMs) {
    if (!json || json.error) throw new Error((json && json.reason) || 'réponse invalide');
    const h = json.hourly || {};
    const hours = [];
    let total = 0;
    let any = false;
    (h.time || []).forEach((t, i) => {
      const endMs = Date.parse(`${t}:00Z`);
      const startMs = endMs - HOUR_MS;
      if (startMs < dayStartMs || endMs > dayEndMs) return;
      const sunshine = num(h.sunshine_duration, i);
      hours.push({ startMs, endMs, sunshine, cloud: num(h.cloud_cover, i) });
      if (sunshine !== null) { total += sunshine; any = true; }
    });
    return { hours, sunshine: any ? total : null };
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
