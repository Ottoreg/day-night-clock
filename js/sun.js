/*
 * Calcul des heures de lever / coucher du soleil (équation du lever du soleil,
 * algorithme simplifié de l'astronomie de position, précision ~1 minute).
 *
 * Utilisable dans le navigateur (window.Sun) et dans Node (module.exports).
 */
(function (root) {
  'use strict';

  const RAD = Math.PI / 180;
  const DAY_MS = 86400000;
  const J1970 = 2440587.5;
  const J2000 = 2451545;
  const J0 = 0.0009;
  const OBLIQUITY = RAD * 23.4397;

  /** Altitudes du centre du soleil (en degrés) définissant chaque événement. */
  const ALT_SUNRISE = -0.833; // réfraction + demi-diamètre apparent
  const ALT_CIVIL = -6; // crépuscule civil

  const toJulian = (date) => date.valueOf() / DAY_MS + J1970;
  const fromJulian = (j) => new Date((j - J1970) * DAY_MS);
  const toDays = (date) => toJulian(date) - J2000;

  const solarMeanAnomaly = (d) => RAD * (357.5291 + 0.98560028 * d);

  function eclipticLongitude(M) {
    const C = RAD * (1.9148 * Math.sin(M) + 0.02 * Math.sin(2 * M) + 0.0003 * Math.sin(3 * M));
    const perihelion = RAD * 102.9372;
    return M + C + perihelion + Math.PI;
  }

  const declination = (L) => Math.asin(Math.sin(OBLIQUITY) * Math.sin(L));
  const julianCycle = (d, lw) => Math.round(d - J0 - lw / (2 * Math.PI));
  const approxTransit = (Ht, lw, n) => J0 + (Ht + lw) / (2 * Math.PI) + n;
  const solarTransitJ = (ds, M, L) => J2000 + ds + 0.0053 * Math.sin(M) - 0.0069 * Math.sin(2 * L);

  /**
   * Calcule les événements solaires pour un jour donné.
   *
   * @param {Date} date  n'importe quel instant du jour voulu (idéalement midi local)
   * @param {number} lat latitude en degrés (nord positif)
   * @param {number} lon longitude en degrés (est positif)
   * @returns {{
   *   solarNoon: Date,
   *   sunrise: Date|null, sunset: Date|null,   // soleil à -0.833°
   *   dawn: Date|null, dusk: Date|null,         // crépuscule civil (-6°)
   *   polar: 'day'|'night'|null,                // jour/nuit polaire (lever/coucher absent)
   *   civilPolar: 'day'|'night'|null            // idem pour le crépuscule civil
   * }}
   */
  function getSunTimes(date, lat, lon) {
    const lw = RAD * -lon;
    const phi = RAD * lat;
    const d = toDays(date);
    const n = julianCycle(d, lw);
    const ds = approxTransit(0, lw, n);
    const M = solarMeanAnomaly(ds);
    const L = eclipticLongitude(M);
    const dec = declination(L);
    const jNoon = solarTransitJ(ds, M, L);

    function event(altitudeDeg) {
      const cosW =
        (Math.sin(RAD * altitudeDeg) - Math.sin(phi) * Math.sin(dec)) /
        (Math.cos(phi) * Math.cos(dec));
      if (cosW > 1) return { polar: 'night' }; // le soleil n'atteint jamais cette altitude
      if (cosW < -1) return { polar: 'day' }; // le soleil ne descend jamais sous cette altitude
      const w = Math.acos(cosW);
      const jSet = solarTransitJ(approxTransit(w, lw, n), M, L);
      const jRise = jNoon - (jSet - jNoon);
      return { rise: fromJulian(jRise), set: fromJulian(jSet), polar: null };
    }

    const main = event(ALT_SUNRISE);
    const civil = event(ALT_CIVIL);

    return {
      solarNoon: fromJulian(jNoon),
      sunrise: main.rise || null,
      sunset: main.set || null,
      dawn: civil.rise || null,
      dusk: civil.set || null,
      polar: main.polar,
      civilPolar: civil.polar,
    };
  }

  const api = { getSunTimes, ALT_SUNRISE, ALT_CIVIL };

  if (typeof module !== 'undefined' && module.exports) {
    module.exports = api;
  } else {
    root.Sun = api;
  }
})(typeof window !== 'undefined' ? window : globalThis);
