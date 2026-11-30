/*
 * Horloge 24 h : midi en haut, minuit en bas, heures croissantes dans le sens
 * inverse des aiguilles d'une montre (comme sur le croquis).
 * La partie sombre (nuit) va du coucher au lever du soleil pour la date choisie.
 */
(function () {
  'use strict';

  const SVG_NS = 'http://www.w3.org/2000/svg';
  const R_FACE = 180;
  const R_NUMBERS = 154;
  const STORAGE_KEY = 'day-night-clock:location';
  const DEFAULT_LOCATION = { lat: 48.8566, lon: 2.3522 }; // Paris

  const $ = (id) => document.getElementById(id);
  const mod24 = (h) => ((h % 24) + 24) % 24;
  const pad = (n) => String(n).padStart(2, '0');

  // ---------- Géométrie du cadran ----------

  /** Point du cadran pour une heure h (0–24) au rayon r. */
  function point(h, r) {
    const a = ((h - 12) / 24) * 2 * Math.PI;
    return { x: -r * Math.sin(a), y: -r * Math.cos(a) };
  }

  /** Secteur allant de h1 à h2 dans le sens du temps (anti-horaire à l'écran). */
  function sectorPath(h1, h2, r) {
    const span = mod24(h2 - h1);
    if (span < 1e-6) return '';
    if (span > 24 - 1e-6) return fullCircle(r);
    const p1 = point(h1, r);
    const p2 = point(h2, r);
    const large = span > 12 ? 1 : 0;
    return `M0 0 L${p1.x} ${p1.y} A${r} ${r} 0 ${large} 0 ${p2.x} ${p2.y} Z`;
  }

  const fullCircle = (r) => `M${-r} 0 A${r} ${r} 0 1 0 ${r} 0 A${r} ${r} 0 1 0 ${-r} 0 Z`;

  function el(name, attrs, parent) {
    const node = document.createElementNS(SVG_NS, name);
    for (const [k, v] of Object.entries(attrs)) node.setAttribute(k, v);
    if (parent) parent.appendChild(node);
    return node;
  }

  // ---------- État ----------

  const state = {
    date: null, // 'YYYY-MM-DD'
    followToday: true, // la date suit le jour réel tant que l'utilisateur n'en choisit pas une
    live: true,
    manualMinutes: 12 * 60,
    location: loadLocation(),
    sun: null, // résultat de calcul pour la date / le lieu
    weather: { status: 'idle', data: null, error: null }, // ensoleillement Open-Meteo
  };

  function loadLocation() {
    try {
      const saved = JSON.parse(localStorage.getItem(STORAGE_KEY));
      if (saved && Number.isFinite(saved.lat) && Number.isFinite(saved.lon)) return saved;
    } catch (_) { /* ignore */ }
    return { ...DEFAULT_LOCATION };
  }

  function saveLocation() {
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(state.location)); } catch (_) { /* ignore */ }
  }

  const isoDate = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;

  function selectedNoon() {
    const [y, m, d] = state.date.split('-').map(Number);
    return new Date(y, m - 1, d, 12, 0, 0);
  }

  /** Minuit local du jour choisi et minuit local suivant (en ms). */
  function selectedDayBounds() {
    const [y, m, d] = state.date.split('-').map(Number);
    return [new Date(y, m - 1, d).getTime(), new Date(y, m - 1, d + 1).getTime()];
  }

  const hoursOf = (date) => date.getHours() + date.getMinutes() / 60 + date.getSeconds() / 3600;

  // ---------- Construction statique du cadran ----------

  const ticks = [];
  const numbers = [];

  function buildFace() {
    const gTicks = $('ticks');
    for (let i = 0; i < 96; i++) {
      const h = i / 4;
      const kind = i % 4 === 0 ? 'hour' : i % 2 === 0 ? 'half' : 'quarter';
      const len = kind === 'hour' ? 12 : kind === 'half' ? 7 : 4;
      const a = point(h, R_FACE - 2);
      const b = point(h, R_FACE - 2 - len);
      ticks.push({ h, node: el('line', { class: `tick ${kind}`, x1: a.x, y1: a.y, x2: b.x, y2: b.y }, gTicks) });
    }

    const gNum = $('numbers');
    for (let n = 1; n <= 24; n++) {
      const p = point(n, R_NUMBERS);
      const major = n % 6 === 0;
      const node = el('text', { class: `number${major ? ' major' : ''}`, x: p.x, y: p.y }, gNum);
      node.textContent = n;
      numbers.push({ h: n % 24, node });
    }
  }

  // ---------- Soleil ----------

  /** Vrai si l'heure h se situe entre le coucher et le lever du soleil. */
  function isNight(h) {
    const s = state.sun;
    if (s.polar === 'night') return true;
    if (s.polar === 'day') return false;
    const set = hoursOf(s.sunset);
    const rise = hoursOf(s.sunrise);
    return mod24(h - set) < mod24(rise - set);
  }

  function updateSun() {
    const { lat, lon } = state.location;
    const s = (state.sun = Sun.getSunTimes(selectedNoon(), lat, lon));

    // Crépuscule (soleil sous l'horizon) puis nuit noire (sous -6°) par-dessus.
    let twilight = '';
    if (s.polar === 'night') twilight = fullCircle(R_FACE);
    else if (s.sunset) twilight = sectorPath(hoursOf(s.sunset), hoursOf(s.sunrise), R_FACE);

    let night = '';
    if (s.civilPolar === 'night') night = fullCircle(R_FACE);
    else if (s.dusk) night = sectorPath(hoursOf(s.dusk), hoursOf(s.dawn), R_FACE);

    $('twilight').setAttribute('d', twilight);
    $('night').setAttribute('d', night);

    // Traits du lever et du coucher, comme sur le croquis.
    const gB = $('boundaries');
    gB.replaceChildren();
    for (const t of [s.sunrise, s.sunset]) {
      if (!t) continue;
      const p = point(hoursOf(t), R_FACE);
      el('line', { class: 'boundary', x1: 0, y1: 0, x2: p.x, y2: p.y }, gB);
    }

    for (const t of ticks) t.node.classList.toggle('on-dark', isNight(t.h));
    for (const n of numbers) n.node.classList.toggle('on-dark', isNight(n.h));

    renderInfo();
    renderRing();
    scheduleWeather();
  }

  const fmtTime = (d) => (d ? d.toLocaleTimeString('fr-FR', { hour: '2-digit', minute: '2-digit' }) : '—');

  function fmtDuration(hours) {
    const total = Math.round(hours * 60);
    return `${Math.floor(total / 60)} h ${pad(total % 60)}`;
  }

  function renderInfo() {
    const s = state.sun;
    let dayHours;
    if (s.polar === 'day') dayHours = 24;
    else if (s.polar === 'night') dayHours = 0;
    else dayHours = (s.sunset - s.sunrise) / 3600000;

    const rows = [
      ['Lever', s.polar === 'day' ? 'soleil de minuit' : s.polar === 'night' ? 'nuit polaire' : fmtTime(s.sunrise)],
      ['Coucher', s.polar ? '—' : fmtTime(s.sunset)],
      ['Durée du jour', fmtDuration(dayHours)],
      ['Durée de la nuit', fmtDuration(24 - dayHours)],
      ['Ensoleillement', sunshineText(dayHours)],
      ['Midi solaire', fmtTime(s.solarNoon)],
      ['Aube civile', fmtTime(s.dawn)],
      ['Crépuscule civil', fmtTime(s.dusk)],
    ];
    const dl = $('info');
    dl.replaceChildren();
    for (const [k, v] of rows) {
      const dt = document.createElement('dt');
      dt.textContent = k;
      const dd = document.createElement('dd');
      dd.textContent = v;
      dl.append(dt, dd);
    }
  }

  // ---------- Couronne d'ensoleillement ----------

  const R_RING_IN = 186;
  const R_RING_OUT = 206;
  const SUN_RGB = [255, 194, 26];
  const CLOUD_RGB = [163, 169, 184];

  /** Intervalles [début, fin] (en heures) où le soleil est levé. */
  function dayIntervals() {
    const s = state.sun;
    if (s.polar === 'day') return [[0, 24]];
    if (s.polar === 'night') return [];
    const rise = hoursOf(s.sunrise);
    const set = hoursOf(s.sunset);
    return rise < set ? [[rise, set]] : [[0, set], [rise, 24]];
  }

  /** Portion de couronne entre h1 et h2 (moins de 12 h). */
  function ringPath(h1, h2) {
    const o1 = point(h1, R_RING_OUT);
    const o2 = point(h2, R_RING_OUT);
    const i2 = point(h2, R_RING_IN);
    const i1 = point(h1, R_RING_IN);
    return `M${o1.x} ${o1.y} A${R_RING_OUT} ${R_RING_OUT} 0 0 0 ${o2.x} ${o2.y} ` +
      `L${i2.x} ${i2.y} A${R_RING_IN} ${R_RING_IN} 0 0 1 ${i1.x} ${i1.y} Z`;
  }

  const mix = (ratio) =>
    `rgb(${CLOUD_RGB.map((c, i) => Math.round(c + (SUN_RGB[i] - c) * ratio)).join(',')})`;

  function renderRing() {
    const g = $('sun-ring');
    g.replaceChildren();
    g.classList.toggle('loading', state.weather.status === 'loading');
    const data = state.weather.data;
    if (!data) return;

    const days = dayIntervals();
    const [, dayEnd] = selectedDayBounds();
    for (const { startMs, endMs, sunshine, cloud } of data.hours) {
      if (sunshine === null) continue;
      // Heures d'horloge locale (un jour de changement d'heure peut en compter 23 ou 25).
      const slot = {
        start: hoursOf(new Date(startMs)),
        end: endMs >= dayEnd ? 24 : hoursOf(new Date(endMs)) || 24,
      };
      if (slot.end <= slot.start) continue;
      // Ne colorier que la partie de l'heure où le soleil est levé.
      const parts = days
        .map(([a, b]) => [Math.max(a, slot.start), Math.min(b, slot.end)])
        .filter(([a, b]) => b - a > 1 / 60);
      const daySeconds = parts.reduce((sum, [a, b]) => sum + (b - a) * 3600, 0);
      if (!daySeconds) continue;
      const ratio = Math.min(1, sunshine / daySeconds);
      const label =
        `${pad(Math.floor(slot.start))} h – ${pad(Math.floor(slot.end) % 24)} h : ` +
        `${Math.round(sunshine / 60)} min de soleil` +
        (cloud === null ? '' : `, nuages ${Math.round(cloud)} %`);
      for (const [a, b] of parts) {
        const path = el('path', { class: 'ring-seg', d: ringPath(a, b), fill: mix(ratio) }, g);
        el('title', {}, path).textContent = label;
      }
    }
  }

  function sunshineText(dayHours) {
    const w = state.weather;
    if (w.status === 'loading') return 'chargement…';
    if (w.status === 'error') return `indisponible (${w.error})`;
    if (!w.data) return '—';
    if (w.data.sunshine === null) return 'pas de donnée';
    const hours = w.data.sunshine / 3600;
    const pct = dayHours > 0 ? ` (${Math.round((100 * hours) / dayHours)} %)` : '';
    const kind =
      w.data.source === 'archive' ? 'archive'
        : state.date < isoDate(new Date()) ? 'passé' : 'prévision';
    return `${fmtDuration(hours)}${pct} · ${kind}`;
  }

  // ---------- Chargement des données Open-Meteo ----------

  let weatherTimer = null;
  let weatherAbort = null;

  /** Charge l'ensoleillement après un court délai (évite une requête par clic sur ◀ ▶). */
  function scheduleWeather() {
    clearTimeout(weatherTimer);
    if (weatherAbort) weatherAbort.abort();
    state.weather = { status: 'loading', data: state.weather.data, error: null };
    renderInfo();
    renderRing();
    weatherTimer = setTimeout(loadWeather, 300);
  }

  function loadWeather() {
    const { lat, lon } = state.location;
    const [dayStartMs, dayEndMs] = selectedDayBounds();
    const controller = (weatherAbort = new AbortController());
    Weather.fetchSunshine({
      lat, lon, dayStartMs, dayEndMs,
      isoDate: state.date,
      todayIso: isoDate(new Date()),
      signal: controller.signal,
    })
      .then((data) => {
        state.weather = { status: 'ok', data, error: null };
      })
      .catch((err) => {
        if (err.name === 'AbortError') return;
        const msg = err instanceof TypeError ? 'pas de connexion' : err.message;
        state.weather = { status: 'error', data: null, error: msg };
      })
      .finally(() => {
        if (controller.signal.aborted) return;
        renderInfo();
        renderRing();
      });
  }

  // ---------- Aiguille ----------

  function currentHours() {
    if (!state.live) return state.manualMinutes / 60;
    return hoursOf(new Date());
  }

  function tick() {
    const now = new Date();
    if (state.followToday && isoDate(now) !== state.date) {
      setDate(isoDate(now), true);
    }

    const h = currentHours();
    $('hand').setAttribute('transform', `rotate(${-(h - 12) * 15})`);
    const night = isNight(h);
    $('hand').classList.toggle('is-night', night);

    const hh = Math.floor(h);
    const mm = Math.floor((h - hh) * 60 + 1e-9);
    const digital = $('digital');
    digital.textContent = state.live ? `${pad(hh)}:${pad(mm)}:${pad(now.getSeconds())}` : `${pad(hh)}:${pad(mm)}`;
    const dateLabel = $('digital-date');
    dateLabel.textContent = selectedNoon().toLocaleDateString('fr-FR', {
      weekday: 'short', day: 'numeric', month: 'short', year: 'numeric',
    });
    // Le texte central se trouve juste sous le pivot, donc vers « 24 h ».
    const centerDark = isNight(0);
    digital.classList.toggle('on-dark', centerDark);
    dateLabel.classList.toggle('on-dark', centerDark);

    $('time-output').textContent = `${pad(hh)}:${pad(mm)}`;
    if (state.live) $('time-input').value = Math.floor(h * 60);
  }

  // ---------- Contrôles ----------

  function setDate(iso, follow) {
    state.date = iso;
    state.followToday = follow;
    $('date-input').value = iso;
    updateSun();
  }

  function shiftDate(days) {
    const d = selectedNoon();
    d.setDate(d.getDate() + days);
    setDate(isoDate(d), false);
    tick();
  }

  function setLocation(lat, lon, fromPreset) {
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) return;
    state.location = { lat: Math.max(-89.9, Math.min(89.9, lat)), lon: ((((lon + 180) % 360) + 360) % 360) - 180 };
    saveLocation();
    $('lat').value = +state.location.lat.toFixed(4);
    $('lon').value = +state.location.lon.toFixed(4);
    if (!fromPreset) syncPreset();
    updateSun();
    tick();
  }

  function syncPreset() {
    const { lat, lon } = state.location;
    const match = [...$('preset').options].find((o) => {
      if (!o.value) return false;
      const [a, b] = o.value.split(',').map(Number);
      return Math.abs(a - lat) < 1e-3 && Math.abs(b - lon) < 1e-3;
    });
    $('preset').value = match ? match.value : '';
  }

  function bindControls() {
    $('date-input').addEventListener('change', (e) => {
      if (!e.target.value) return;
      setDate(e.target.value, e.target.value === isoDate(new Date()));
      tick();
    });
    $('prev-day').addEventListener('click', () => shiftDate(-1));
    $('next-day').addEventListener('click', () => shiftDate(1));
    $('today').addEventListener('click', () => {
      setDate(isoDate(new Date()), true);
      state.live = true;
      $('live').checked = true;
      $('time-input').disabled = true;
      tick();
    });

    $('live').addEventListener('change', (e) => {
      state.live = e.target.checked;
      $('time-input').disabled = state.live;
      if (!state.live) state.manualMinutes = Number($('time-input').value);
      tick();
    });
    $('time-input').addEventListener('input', (e) => {
      state.manualMinutes = Number(e.target.value);
      tick();
    });

    $('preset').addEventListener('change', (e) => {
      if (!e.target.value) return;
      const [lat, lon] = e.target.value.split(',').map(Number);
      setLocation(lat, lon, true);
    });
    const onCoords = () => setLocation(parseFloat($('lat').value), parseFloat($('lon').value), false);
    $('lat').addEventListener('change', onCoords);
    $('lon').addEventListener('change', onCoords);

    const geoBtn = $('geolocate');
    if (!('geolocation' in navigator)) geoBtn.disabled = true;
    geoBtn.addEventListener('click', () => {
      geoBtn.disabled = true;
      geoBtn.textContent = 'Localisation…';
      navigator.geolocation.getCurrentPosition(
        (pos) => {
          setLocation(pos.coords.latitude, pos.coords.longitude, false);
          geoBtn.disabled = false;
          geoBtn.textContent = '📍 Utiliser ma position';
        },
        (err) => {
          geoBtn.disabled = false;
          geoBtn.textContent = '📍 Utiliser ma position';
          alert(`Position indisponible : ${err.message}`);
        },
        { timeout: 10000 }
      );
    });

    const tz = Intl.DateTimeFormat().resolvedOptions().timeZone;
    $('tz-note').textContent = `Heures affichées dans le fuseau horaire de l'appareil (${tz}).`;
  }

  // ---------- Démarrage ----------

  buildFace();
  bindControls();
  $('lat').value = state.location.lat;
  $('lon').value = state.location.lon;
  syncPreset();
  setDate(isoDate(new Date()), true);
  tick();
  setInterval(tick, 1000);
})();
