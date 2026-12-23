/* ==========================================================================
   Ensemble Weather — compare forecasts from many weather models
   No build step, no dependencies. Works on GitHub Pages.
   ========================================================================== */
'use strict';
(() => {

/* ---------------------------------------------------------------- utils */
const $ = (s, r = document) => r.querySelector(s);
const $$ = (s, r = document) => Array.from(r.querySelectorAll(s));
const esc = (s) => String(s ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
const isNum = (v) => typeof v === 'number' && isFinite(v);
const HOUR = 3600e3;
const LS = {
  get(k, d) { try { const v = localStorage.getItem(k); return v == null ? d : JSON.parse(v); } catch { return d; } },
  set(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch { /* quota */ } },
};
function median(arr) {
  const a = arr.filter(isNum).sort((x, y) => x - y);
  if (!a.length) return null;
  const m = a.length >> 1;
  return a.length % 2 ? a[m] : (a[m - 1] + a[m]) / 2;
}
const sum = (a) => a.reduce((s, v) => s + v, 0);
const minOf = (a) => { const v = a.filter(isNum); return v.length ? Math.min(...v) : null; };
const maxOf = (a) => { const v = a.filter(isNum); return v.length ? Math.max(...v) : null; };

/* --------------------------------------------------------------- sources */
// Categorical colours in a fixed, CVD-checked order. Sources 9+ reuse a slot with a dashed line.
const COLORS = ['#338ced', '#e76624', '#00a888', '#d28e05', '#e24d8b', '#0aac23', '#9887ef', '#eb6263'];

const SOURCES = [
  { id: 'ecmwf', name: 'ECMWF', full: 'ECMWF IFS', org: 'European Centre for Medium-Range Weather Forecasts', kind: 'om', models: ['ecmwf_ifs', 'ecmwf_ifs025'], slot: 0, def: true, note: '9 km · 15 days' },
  { id: 'gfs', name: 'GFS', full: 'NOAA GFS + HRRR', org: 'NOAA, USA', kind: 'om', models: ['gfs_seamless', 'ncep_gfs_seamless'], slot: 1, def: true, note: '3–13 km · 16 days' },
  { id: 'icon', name: 'ICON', full: 'DWD ICON', org: 'Deutscher Wetterdienst, Germany', kind: 'om', models: ['icon_seamless'], slot: 2, def: true, note: '2–13 km · 7.5 days' },
  { id: 'nws', name: 'NWS', full: 'National Weather Service', org: 'NOAA forecasters · US locations only', kind: 'nws', slot: 3, def: true, note: 'Human-edited · 7 days' },
  { id: 'ukmo', name: 'UK Met', full: 'UK Met Office', org: 'Met Office, United Kingdom', kind: 'om', models: ['ukmo_seamless'], slot: 4, def: true, note: '2–10 km · 7 days' },
  { id: 'gem', name: 'GEM', full: 'Canadian GEM', org: 'Environment and Climate Change Canada', kind: 'om', models: ['gem_seamless'], slot: 5, def: true, note: '2.5–15 km · 10 days' },
  { id: 'metno', name: 'Yr', full: 'MET Norway (Yr)', org: 'Norwegian Meteorological Institute', kind: 'metno', slot: 6, def: true, note: 'yr.no · ~9 days' },
  { id: 'nbm', name: 'NBM', full: 'NOAA National Blend (NBM)', org: 'NOAA statistical blend of ~30 models · US only', kind: 'om', models: ['ncep_nbm_conus'], usOnly: true, slot: 7, def: true, note: '2.5 km · 11 days' },
  { id: 'mf', name: 'Météo-France', full: 'Météo-France ARPEGE/AROME', org: 'Météo-France', kind: 'om', models: ['meteofrance_seamless'], slot: 7, dash: true, def: false, note: '1–25 km · 4 days' },
  { id: 'jma', name: 'JMA', full: 'Japan Meteorological Agency', org: 'JMA, Japan', kind: 'om', models: ['jma_seamless'], slot: 0, dash: true, def: false, note: '5–55 km · 11 days' },
  { id: 'aifs', name: 'ECMWF AI', full: 'ECMWF AIFS (AI model)', org: 'ECMWF machine-learning forecast', kind: 'om', models: ['ecmwf_aifs025_single', 'ecmwf_aifs025'], slot: 1, dash: true, def: false, note: '6-hourly · 15 days' },
  { id: 'cma', name: 'CMA', full: 'CMA GRAPES', org: 'China Meteorological Administration', kind: 'om', models: ['cma_grapes_global'], slot: 2, dash: true, def: false, note: '15 km · 10 days' },
  { id: 'vc', name: 'Visual Crossing', full: 'Visual Crossing', org: 'Commercial blend · free API key', kind: 'vc', key: true, slot: 3, dash: true, def: false, note: '15 days', signup: 'https://www.visualcrossing.com/sign-up' },
  { id: 'tio', name: 'Tomorrow.io', full: 'Tomorrow.io', org: 'Commercial · free API key', kind: 'tio', key: true, slot: 4, dash: true, def: false, note: '5 days', signup: 'https://app.tomorrow.io/signup' },
  { id: 'wapi', name: 'WeatherAPI', full: 'WeatherAPI.com', org: 'Commercial · free API key', kind: 'wapi', key: true, slot: 5, dash: true, def: false, note: '3 days free', signup: 'https://www.weatherapi.com/signup.aspx' },
  { id: 'owm', name: 'OpenWeather', full: 'OpenWeatherMap', org: 'Commercial · free API key', kind: 'owm', key: true, slot: 6, dash: true, def: false, note: '5 days · 3-hourly', signup: 'https://home.openweathermap.org/users/sign_up' },
];
SOURCES.forEach((s) => { s.color = COLORS[s.slot]; });
const SRC = Object.fromEntries(SOURCES.map((s) => [s.id, s]));

/* -------------------------------------------------------------- settings */
const deviceTZ = (() => { try { return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC'; } catch { return 'UTC'; } })();
const defaultSettings = () => ({
  units: /^en-(US|LR|MM)/i.test(navigator.language || 'en-US') ? 'imperial' : 'metric',
  enabled: Object.fromEntries(SOURCES.map((s) => [s.id, s.def])),
  keys: {},
});
const settings = Object.assign(defaultSettings(), LS.get('wx.settings', {}));
settings.enabled = Object.assign(defaultSettings().enabled, settings.enabled || {});
settings.keys = settings.keys || {};
const saveSettings = () => LS.set('wx.settings', settings);
const imperial = () => settings.units === 'imperial';

/* ----------------------------------------------------------------- units */
const U = {
  temp: (c) => (imperial() ? c * 9 / 5 + 32 : c),
  tdelta: (d) => (imperial() ? d * 9 / 5 : d),
  wind: (k) => (imperial() ? k / 1.609344 : k),
  precip: (mm) => (imperial() ? mm / 25.4 : mm),
  pres: (h) => (imperial() ? h * 0.0295300 : h),
  vis: (km) => (imperial() ? km / 1.609344 : km),
  snow: (cm) => (imperial() ? cm / 2.54 : cm),
  snowU: () => (imperial() ? 'in' : 'cm'),
  elev: (m) => (imperial() ? m * 3.28084 : m),
  elevU: () => (imperial() ? 'ft' : 'm'),
  windU: () => (imperial() ? 'mph' : 'km/h'),
  precipU: () => (imperial() ? 'in' : 'mm'),
  presU: () => (imperial() ? 'inHg' : 'hPa'),
  visU: () => (imperial() ? 'mi' : 'km'),
};
const fT = (c) => (isNum(c) ? Math.round(U.temp(c)) + '°' : '—');
function fPrecip(mm, withUnit) {
  if (!isNum(mm)) return '—';
  const v = U.precip(mm);
  let s;
  if (imperial()) s = v < 0.005 ? '0' : v < 1 ? v.toFixed(2).replace(/^0/, '') : v.toFixed(1);
  else s = v < 0.05 ? '0' : v < 10 ? v.toFixed(1) : String(Math.round(v));
  return withUnit ? `${s} ${U.precipU()}` : s;
}
function fSnow(cm, withUnit) {
  if (!isNum(cm)) return '—';
  const v = U.snow(cm);
  const s = v < 0.05 ? '0' : v < 10 ? v.toFixed(1).replace(/\.0$/, '') : String(Math.round(v));
  return withUnit ? s + (imperial() ? '″' : ' cm') : s;
}
const fElev = (m) => (isNum(m) ? (Math.round(U.elev(m) / 100) * 100).toLocaleString('en-US') : '—');
const rangeTxt = (a, b, f) => (f(a) === f(b) ? f(a) : `${f(a)}–${f(b)}`);
const fWind = (k) => (isNum(k) ? String(Math.round(U.wind(k))) : '—');
const fPct = (v) => (isNum(v) ? Math.round(v) + '%' : '—');

const METRICS = {
  temp: { label: 'Temp', key: 'temp', conv: (v) => U.temp(v), fmt: (v) => fT(v), d: (v) => Math.round(U.tdelta(v)) + '°', unit: () => '°' },
  feels: { label: 'Feels like', key: 'feels', conv: (v) => U.temp(v), fmt: (v) => fT(v), d: (v) => Math.round(U.tdelta(v)) + '°', unit: () => '°' },
  pop: { label: 'Rain chance', key: 'pop', conv: (v) => v, fmt: fPct, d: (v) => Math.round(v) + '%', fixed: [0, 100], seq: true, unit: () => '%' },
  precip: { label: 'Precip', key: 'precip', conv: (v) => U.precip(v), fmt: (v) => fPrecip(v), d: (v) => fPrecip(Math.abs(v)), min0: true, seq: true, unit: () => U.precipU() + '/h' },
  wind: { label: 'Wind', key: 'wind', conv: (v) => U.wind(v), fmt: fWind, d: (v) => fWind(Math.abs(v)), min0: true, seq: true, unit: () => U.windU() },
  gust: { label: 'Gusts', key: 'gust', conv: (v) => U.wind(v), fmt: fWind, d: (v) => fWind(Math.abs(v)), min0: true, seq: true, unit: () => U.windU() },
  cloud: { label: 'Clouds', key: 'cloud', conv: (v) => v, fmt: fPct, d: (v) => Math.round(v) + '%', fixed: [0, 100], seq: true, unit: () => '%' },
  snow: { label: 'Snowfall', key: 'snow', conv: (v) => U.snow(v), fmt: (v) => fSnow(v), d: (v) => fSnow(Math.abs(v)), min0: true, seq: true, unit: () => U.snowU() + '/h' },
  frz: { label: 'Freezing level', key: 'frz', conv: (v) => U.elev(v), fmt: (v) => fElev(v) + ' ' + U.elevU(), d: (v) => fElev(Math.abs(v)) + ' ' + U.elevU(), seq: true, unit: () => U.elevU() },
  rh: { label: 'Humidity', key: 'rh', conv: (v) => v, fmt: fPct, d: (v) => Math.round(v) + '%', fixed: [0, 100], seq: true, unit: () => '%' },
};

/* ------------------------------------------------------------ time (tz) */
let TZ = deviceTZ;
const _fmt = {};
function dtf(opts) {
  const k = TZ + JSON.stringify(opts);
  if (!_fmt[k]) {
    try { _fmt[k] = new Intl.DateTimeFormat('en-US', { timeZone: TZ, ...opts }); }
    catch { _fmt[k] = new Intl.DateTimeFormat('en-US', opts); }
  }
  return _fmt[k];
}
const _dk = new Map();
function dateKey(ms) {
  const k = TZ + '|' + Math.floor(ms / 900e3);
  let v = _dk.get(k);
  if (!v) {
    const p = dtf({ year: 'numeric', month: '2-digit', day: '2-digit' }).formatToParts(ms);
    const g = (t) => p.find((x) => x.type === t).value;
    v = `${g('year')}-${g('month')}-${g('day')}`;
    _dk.set(k, v);
  }
  return v;
}
function localHour(ms) {
  const h = parseInt(dtf({ hour: 'numeric', hourCycle: 'h23' }).format(ms), 10);
  return h === 24 ? 0 : h;
}
function hourLabel(ms) {
  if (imperial()) return dtf({ hour: 'numeric' }).format(ms).replace(' ', '').replace(':00', '');
  return String(localHour(ms)).padStart(2, '0');
}
function whenLabel(ms) { return dayShort(dateKey(ms)) + ' ' + (imperial() ? hourLabel(ms) : hourLabel(ms) + ':00'); }
function clockLabel(ms) {
  return dtf({ hour: 'numeric', minute: '2-digit', hour12: imperial() }).format(ms);
}
function keyToUTC(key) { const [y, m, d] = key.split('-').map(Number); return Date.UTC(y, m - 1, d, 12); }
function dayShort(key) { return new Intl.DateTimeFormat('en-US', { weekday: 'short', timeZone: 'UTC' }).format(keyToUTC(key)); }
function dayLong(key) { return new Intl.DateTimeFormat('en-US', { weekday: 'long', month: 'short', day: 'numeric', timeZone: 'UTC' }).format(keyToUTC(key)); }
function addDays(key, n) { const d = new Date(keyToUTC(key) + n * 864e5); return d.toISOString().slice(0, 10); }

/* -------------------------------------------------------- weather codes */
const WMO = {
  0: 'Clear', 1: 'Mostly Clear', 2: 'Partly Cloudy', 3: 'Cloudy', 45: 'Fog', 48: 'Freezing Fog',
  51: 'Light Drizzle', 53: 'Drizzle', 55: 'Heavy Drizzle', 56: 'Freezing Drizzle', 57: 'Freezing Drizzle',
  61: 'Light Rain', 63: 'Rain', 65: 'Heavy Rain', 66: 'Freezing Rain', 67: 'Freezing Rain',
  71: 'Light Snow', 73: 'Snow', 75: 'Heavy Snow', 77: 'Snow Grains', 80: 'Showers', 81: 'Showers', 82: 'Heavy Showers',
  85: 'Snow Showers', 86: 'Heavy Snow Showers', 95: 'Thunderstorms', 96: 'Thunderstorms & Hail', 99: 'Severe Storms',
};
const SEV = { 0: 0, 1: 1, 2: 2, 3: 3, 45: 4, 48: 4, 51: 5, 53: 6, 55: 7, 56: 8, 57: 8, 61: 6, 63: 7, 65: 9, 66: 9, 67: 10, 71: 8, 73: 9, 75: 10, 77: 8, 80: 6, 81: 7, 82: 9, 85: 8, 86: 10, 95: 11, 96: 12, 99: 12 };
function condLabel(code, day = true) {
  if (code == null) return '—';
  if (code === 0) return day ? 'Sunny' : 'Clear';
  if (code === 1) return day ? 'Mostly Sunny' : 'Mostly Clear';
  return WMO[code] || 'Mixed';
}
function textToWmo(raw) {
  const t = String(raw || '').toLowerCase();
  if (!t) return null;
  const light = /light|slight|patchy|chance|few|isolated|scattered|possible/.test(t);
  const heavy = /heavy|torrential|violent|blizzard|severe/.test(t);
  if (/thunder|t-storm|tstorm/.test(t)) return heavy ? 99 : 95;
  if (/freezing|sleet|ice pellet|icepellet|wintry|hail/.test(t)) return /drizzle/.test(t) ? 56 : 66;
  if (/snow|flurr|blizzard/.test(t)) {
    if (/shower/.test(t)) return heavy ? 86 : 85;
    return heavy ? 75 : light || /flurr/.test(t) ? 71 : 73;
  }
  if (/drizzle/.test(t)) return heavy ? 55 : light ? 51 : 53;
  if (/shower/.test(t)) return heavy ? 82 : light ? 80 : 81;
  if (/rain/.test(t)) return heavy ? 65 : light ? 61 : 63;
  if (/fog|mist|haze|smoke|dust/.test(t)) return 45;
  if (/partly|partial/.test(t)) return 2;
  if (/mostly cloud|mostlycloud|considerable cloud|overcast|^cloudy|[^y]cloudy|cloudy$/.test(t) && !/mostly clear|mostly sunny/.test(t)) return 3;
  if (/mostly (sunny|clear)|fair|few cloud/.test(t)) return 1;
  if (/clear|sunny/.test(t)) return 0;
  if (/cloud/.test(t)) return 3;
  if (/wind/.test(t)) return 1;
  return null;
}
const TIO_CODES = { 1000: 0, 1100: 1, 1101: 2, 1102: 3, 1001: 3, 2000: 45, 2100: 45, 4000: 53, 4001: 63, 4200: 61, 4201: 65, 5000: 73, 5001: 71, 5100: 71, 5101: 75, 6000: 56, 6001: 66, 6200: 66, 6201: 67, 7000: 66, 7101: 67, 7102: 66, 8000: 95 };
function owmToWmo(id) {
  if (id >= 200 && id < 300) return 95;
  if (id >= 300 && id < 400) return 53;
  if (id === 500) return 61; if (id === 501) return 63; if (id >= 502 && id <= 504) return 65;
  if (id === 511) return 66; if (id >= 520 && id < 600) return id === 520 ? 80 : 81;
  if (id === 600) return 71; if (id === 601) return 73; if (id === 602) return 75;
  if (id >= 611 && id <= 616) return 66; if (id >= 620) return id === 622 ? 86 : 85;
  if (id >= 700 && id < 800) return 45;
  return { 800: 0, 801: 1, 802: 2, 803: 3, 804: 3 }[id] ?? null;
}
function dominantCode(items) { // items: [{code, w}]
  const tally = {};
  items.forEach(({ code, w }) => { if (code != null) tally[code] = (tally[code] || 0) + (w || 1); });
  const codes = Object.keys(tally).map(Number);
  if (!codes.length) return null;
  const significant = codes.filter((c) => tally[c] >= 3 && (SEV[c] ?? 0) >= 5).sort((a, b) => SEV[b] - SEV[a]);
  if (significant.length) return significant[0];
  return codes.sort((a, b) => tally[b] - tally[a] || (SEV[b] ?? 0) - (SEV[a] ?? 0))[0];
}
const isWetCode = (c) => c != null && (SEV[c] ?? 0) >= 5;
function precipNoun(code) {
  if (code == null) return 'Rain';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'Snow';
  if ([56, 57, 66, 67].includes(code)) return 'Freezing rain';
  if (code >= 95) return 'Thunderstorms';
  if ([51, 53, 55].includes(code)) return 'Drizzle';
  if ([80, 81, 82].includes(code)) return 'Showers';
  return 'Rain';
}

/* --------------------------------------------------------- weather icons */
const SUN = (cx, cy, r) => {
  let rays = '';
  for (let k = 0; k < 8; k++) {
    const a = (k * Math.PI) / 4, c = Math.cos(a), s = Math.sin(a);
    rays += `<line x1="${(cx + c * (r + 4)).toFixed(1)}" y1="${(cy + s * (r + 4)).toFixed(1)}" x2="${(cx + c * (r + 8.5)).toFixed(1)}" y2="${(cy + s * (r + 8.5)).toFixed(1)}"/>`;
  }
  return `<g stroke="#FFC83D" stroke-width="${(r * 0.26).toFixed(1)}" stroke-linecap="round">${rays}</g><circle cx="${cx}" cy="${cy}" r="${r}" fill="url(#gSun)"/>`;
};
const MOON = (cx, cy, R) => {
  const p = (x, y) => `${(cx + x * R).toFixed(1)} ${(cy + y * R).toFixed(1)}`;
  return `<path d="M${p(-0.04, -0.999)} A${R} ${R} 0 1 0 ${p(0.952, 0.303)} A${(R * 0.82).toFixed(1)} ${(R * 0.82).toFixed(1)} 0 1 1 ${p(-0.04, -0.999)}Z" fill="url(#gMoon)"/>`;
};
const CLOUD = (tx, ty, s, dark) => `<g transform="translate(${tx} ${ty}) scale(${s})" fill="url(#${dark ? 'gCloudDark' : 'gCloud'})"><circle cx="21" cy="36" r="10"/><circle cx="33" cy="28" r="13"/><circle cx="45" cy="35" r="11"/><rect x="21" y="34" width="24" height="12"/></g>`;
const DROPS = (xs, y1, len, color = '#5AB0FF') => `<g stroke="${color}" stroke-width="3" stroke-linecap="round">${xs.map((x) => `<line x1="${x}" y1="${y1}" x2="${x - 3}" y2="${y1 + len}"/>`).join('')}</g>`;
const FLAKES = (pts) => `<g fill="#fff">${pts.map(([x, y]) => `<circle cx="${x}" cy="${y}" r="2.7"/>`).join('')}</g>`;
const BOLT = '<polygon points="33,38 25,52 31.5,52 27,63 40,46 33.5,46 38,38" fill="#FFD43B"/>';

function iconKey(code, day) {
  if (code == null) return 'na';
  if (code === 0) return day ? 'clear-day' : 'clear-night';
  if (code === 1 || code === 2) return day ? 'partly-day' : 'partly-night';
  if (code === 3) return 'cloudy';
  if (code === 45 || code === 48) return 'fog';
  if (code >= 51 && code <= 55) return 'drizzle';
  if ([56, 57, 66, 67].includes(code)) return 'sleet';
  if (code === 61 || code === 63) return 'rain';
  if (code === 65 || code === 82) return 'heavy';
  if (code === 80 || code === 81) return day ? 'showers-day' : 'showers-night';
  if (code >= 71 && code <= 77) return 'snow';
  if (code === 85 || code === 86) return 'snow';
  if (code >= 95) return 'thunder';
  return 'cloudy';
}
const ICON_BODIES = {
  'clear-day': () => SUN(32, 32, 12),
  'clear-night': () => MOON(32, 32, 17),
  'partly-day': () => SUN(22, 21, 9) + CLOUD(6, 8, 0.9),
  'partly-night': () => MOON(23, 20, 11) + CLOUD(6, 8, 0.9),
  cloudy: () => CLOUD(14, -6, 0.72, true) + CLOUD(-1, 2, 1),
  fog: () => CLOUD(0, -8, 1) + '<g stroke="#C9D6E8" stroke-width="3" stroke-linecap="round"><line x1="12" y1="47" x2="50" y2="47"/><line x1="17" y1="54" x2="54" y2="54"/><line x1="12" y1="61" x2="44" y2="61"/></g>',
  drizzle: () => CLOUD(0, -8, 1) + DROPS([23, 33, 43], 46, 5),
  rain: () => CLOUD(0, -8, 1) + DROPS([22, 32, 42], 45, 10),
  heavy: () => CLOUD(0, -8, 1, true) + DROPS([18, 27, 36, 45], 44, 13, '#3E9BFF'),
  'showers-day': () => SUN(20, 16, 8) + CLOUD(4, -2, 0.9) + DROPS([26, 36, 46], 47, 9),
  'showers-night': () => MOON(21, 15, 10) + CLOUD(4, -2, 0.9) + DROPS([26, 36, 46], 47, 9),
  sleet: () => CLOUD(0, -8, 1) + DROPS([22, 40], 45, 9) + FLAKES([[31, 50], [49, 56]]),
  snow: () => CLOUD(0, -8, 1) + FLAKES([[21, 47], [32, 51], [43, 47], [26, 58], [38, 59]]),
  thunder: () => CLOUD(0, -10, 1, true) + BOLT + DROPS([19, 47], 42, 8),
  na: () => '<circle cx="32" cy="32" r="6" fill="rgba(255,255,255,.3)"/>',
};
const _ic = {};
function wxIcon(code, day = true) {
  const k = iconKey(code, day);
  return (_ic[k] ||= `<svg class="wx" viewBox="0 0 64 64" aria-hidden="true">${ICON_BODIES[k]()}</svg>`);
}

/* --------------------------------------------------------- weather math */
function apparentTemp(t, rh, windKmh) { // °C
  if (!isNum(t)) return null;
  if (t <= 10 && isNum(windKmh) && windKmh > 4.8) {
    const v = Math.pow(windKmh, 0.16);
    return 13.12 + 0.6215 * t - 11.37 * v + 0.3965 * t * v;
  }
  if (t >= 26.7 && isNum(rh) && rh >= 40) {
    const T = t * 9 / 5 + 32, R = rh;
    const hi = -42.379 + 2.04901523 * T + 10.14333127 * R - 0.22475541 * T * R - 0.00683783 * T * T - 0.05481717 * R * R + 0.00122874 * T * T * R + 0.00085282 * T * R * R - 0.00000199 * T * T * R * R;
    return (hi - 32) * 5 / 9;
  }
  return t;
}
const CARD = { N: 0, NNE: 22.5, NE: 45, ENE: 67.5, E: 90, ESE: 112.5, SE: 135, SSE: 157.5, S: 180, SSW: 202.5, SW: 225, WSW: 247.5, W: 270, WNW: 292.5, NW: 315, NNW: 337.5 };
const degToCard = (d) => (isNum(d) ? Object.keys(CARD)[Math.round(((d % 360) + 360) % 360 / 22.5) % 16] : '—');
function isoHours(dur) { // "PT3H", "P1DT6H"
  const m = /P(?:(\d+)D)?(?:T(?:(\d+)H)?(?:(\d+)M)?)?/.exec(dur || '');
  if (!m) return 1;
  return (+m[1] || 0) * 24 + (+m[2] || 0) + (+m[3] || 0) / 60 || 1;
}
function moonInfo(ms) {
  const syn = 29.530588853;
  const ref = Date.UTC(2000, 0, 6, 18, 14);
  let p = (((ms - ref) / 864e5) % syn) / syn;
  if (p < 0) p += 1;
  const illum = (1 - Math.cos(2 * Math.PI * p)) / 2;
  const names = ['New Moon', 'Waxing Crescent', 'First Quarter', 'Waxing Gibbous', 'Full Moon', 'Waning Gibbous', 'Last Quarter', 'Waning Crescent'];
  const name = names[Math.floor(((p * 8) + 0.5) % 8)];
  const toFull = ((0.5 - p + 1) % 1) * syn;
  const toNew = ((1 - p) % 1) * syn;
  return { p, illum, name, nextFull: ms + toFull * 864e5, nextNew: ms + toNew * 864e5 };
}

/* ----------------------------------------------------------------- fetch
   Every request goes through a small queue per host, so the app never fires
   a burst of requests at a free API. Identical requests that are already in
   flight are shared, and responses are kept for a few minutes. A "too many
   requests" reply pauses that host and retries with a growing delay.         */
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const hostOf = (url) => { try { return new URL(url).host; } catch { return ''; } };
const isOMHost = (h) => /(^|\.)open-meteo\.com$/.test(h);

const lanes = {};
function lane(host) {
  if (/-runs-api\.open-meteo\.com$/.test(host)) host = 'api.open-meteo.com'; // archives share the forecast queue
  const max = isOMHost(host) ? 2 : 3;
  return (lanes[host] ||= { active: 0, queue: [], last: 0, pausedUntil: 0, timer: null, max, normalMax: max, slowUntil: 0 });
}
function pump(L) {
  if (L.timer) return;
  if (L.slowUntil && Date.now() > L.slowUntil) { L.slowUntil = 0; L.max = L.normalMax; }
  while (L.active < L.max && L.queue.length) {
    const wait = Math.max(L.pausedUntil, L.last + 120) - Date.now();
    if (wait > 0) { L.timer = setTimeout(() => { L.timer = null; pump(L); }, wait); return; }
    L.active++; L.last = Date.now();
    let done = false;
    L.queue.shift()(() => { if (!done) { done = true; L.active--; pump(L); } });
  }
}
const acquire = (host) => new Promise((resolve) => { const L = lane(host); L.queue.push(resolve); pump(L); });
// after a "too many requests" reply: wait, then send one at a time for 30 seconds
function pauseHost(host, ms) {
  const L = lane(host);
  L.pausedUntil = Math.max(L.pausedUntil, Date.now() + ms);
  L.max = 1; L.slowUntil = Date.now() + ms + 30e3;
}

// Open-Meteo's free tier allows 600 calls a minute. Requests with many variables,
// models or locations count as several calls, so the app keeps its own tally and
// stays under 480 a minute. The tally is saved so it survives reopening the app.
const OM_BUDGET = 480;
let omLog = LS.get('wx.omlog', []).filter((x) => Array.isArray(x) && Date.now() - x[0] < 60e3);
function omWeight(url) {
  let q; try { q = new URL(url).searchParams; } catch { return 1; }
  const count = (k) => (q.get(k) ? q.get(k).split(',').filter(Boolean).length : 0);
  const locs = Math.max(1, count('latitude'));
  const vars = count('hourly') + count('daily') + count('current') + count('minutely_15');
  const models = Math.max(1, count('models'));
  const days = (+q.get('forecast_days') || 7) + (+q.get('past_days') || 0);
  return locs * Math.max(1, (vars * models) / 10) * Math.max(1, days / 14);
}
async function omReserve(weight, maxWait) {
  for (;;) {
    const now = Date.now();
    omLog = omLog.filter((x) => now - x[0] < 60e3);
    const used = sum(omLog.map((x) => x[1]));
    if (used + weight <= OM_BUDGET || !omLog.length) { omLog.push([now, weight]); LS.set('wx.omlog', omLog); return; }
    // wait until enough of the last minute's calls have aged out
    let left = used, wait = 60e3;
    for (const [ts, w] of omLog) { left -= w; if (left + weight <= OM_BUDGET) { wait = ts + 60e3 - now + 300; break; } }
    if (wait > maxWait) {
      const e = new Error(`Free API limit for this minute reached. Try again in ${Math.ceil(wait / 1000)} s.`);
      e.status = 429; e.final = true; throw e;
    }
    await sleep(wait);
  }
}

const _cache = new Map();    // url -> { ts, data, sticky }
const _inflight = new Map(); // url -> promise
let cacheFloor = 0;          // a manual refresh ignores cached answers older than this
function cached(url, ttl) {
  const c = _cache.get(url);
  if (!c || Date.now() - c.ts > ttl || (!c.sticky && c.ts < cacheFloor)) return undefined;
  return c.data;
}
function getJSON(url, { timeout = 15000, retries = 1, ttl = 0, sticky = false, maxWait = 45e3, retry429 = true } = {}) {
  if (ttl) { const c = cached(url, ttl); if (c !== undefined) return Promise.resolve(c); }
  if (_inflight.has(url)) return _inflight.get(url);
  const p = fetchWithRetry(url, { timeout, retries, maxWait, retry429 }).then((data) => {
    if (ttl) {
      _cache.set(url, { ts: Date.now(), data, sticky });
      if (_cache.size > 80) { const cut = Date.now() - 6 * HOUR; for (const [k, v] of _cache) if (v.ts < cut) _cache.delete(k); }
    }
    return data;
  }).finally(() => _inflight.delete(url));
  _inflight.set(url, p);
  return p;
}
async function fetchWithRetry(url, { timeout, retries, maxWait, retry429 }) {
  const host = hostOf(url), om = isOMHost(host);
  let attempt = 0, busy = 0;
  for (;;) {
    if (om) await omReserve(omWeight(url), maxWait);
    const release = await acquire(host);
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), timeout);
    let delay = 0;
    try {
      const r = await fetch(url, { signal: ctl.signal });
      if (!r.ok) {
        let msg = `HTTP ${r.status}`;
        try {
          const j = await r.json();
          msg = j.reason || j.message || j.detail || j.title || (j.error && (j.error.message || j.error)) || msg;
        } catch { /* not json */ }
        const e = new Error(String(msg).slice(0, 140)); e.status = r.status;
        const ra = parseFloat(r.headers.get('Retry-After'));
        if (isNum(ra)) e.retryAfter = ra * 1000;
        throw e;
      }
      return await r.json();
    } catch (err) {
      const e = err.name === 'AbortError' ? new Error('Timed out') : err;
      if (e.status === 429) {
        const site = om ? 'Open-Meteo' : host.replace(/^api\./, '');
        if (/hour|daily|day/i.test(e.message)) {
          const x = new Error(`${site}’s free limit is used up for now. Try again later.`); x.status = 429; x.final = true; throw x;
        }
        const wait = isNum(e.retryAfter) ? e.retryAfter : /minute/i.test(e.message) ? 20e3 : 1500 * 2 ** busy + Math.random() * 1000;
        if (!retry429 || busy >= 3 || wait > maxWait) {
          const x = new Error(`${site} is busy (too many requests).`); x.status = 429; throw x;
        }
        busy++;
        pauseHost(host, wait); // everything queued for this host waits too
        renderSoon();
      } else if ((e.status && e.status < 500) || attempt >= retries) {
        throw e;
      } else {
        delay = 800 * 2 ** attempt;
        attempt++;
      }
    } finally {
      clearTimeout(timer);
      release();
    }
    if (delay) await sleep(delay);
  }
}
const c4 = (n) => Number(n).toFixed(4);

/* ---------------------------------------------------------- adapters
   Every adapter returns { hourly:[rec], daily:[drec] | null, ... }
   rec  = { t, temp, feels, pop, precip(mm/h), wind(km/h), gust, dir, cloud, rh, code, dur(h) }
   drec = { date? , t?, hi, lo, pop, precip(mm), code, wind }
   All internal units are metric (°C, mm, km/h).                                    */
const OM_HOURLY = 'temperature_2m,apparent_temperature,precipitation_probability,precipitation,snowfall,freezing_level_height,weather_code,wind_speed_10m,wind_gusts_10m,wind_direction_10m,cloud_cover,relative_humidity_2m';
const OM_DAILY = 'weather_code,temperature_2m_max,temperature_2m_min,precipitation_sum,snowfall_sum,precipitation_probability_max,wind_speed_10m_max';

function parseOMHourly(h) {
  const out = [];
  if (!h || !h.time) return out;
  for (let i = 0; i < h.time.length; i++) {
    const temp = h.temperature_2m?.[i];
    if (!isNum(temp)) continue;
    out.push({
      t: h.time[i] * 1000, temp,
      feels: h.apparent_temperature?.[i] ?? null,
      pop: h.precipitation_probability?.[i] ?? null,
      precip: h.precipitation?.[i] ?? null,
      code: h.weather_code?.[i] ?? null,
      wind: h.wind_speed_10m?.[i] ?? null,
      gust: h.wind_gusts_10m?.[i] ?? null,
      dir: h.wind_direction_10m?.[i] ?? null,
      cloud: h.cloud_cover?.[i] ?? null,
      rh: h.relative_humidity_2m?.[i] ?? null,
      snow: h.snowfall?.[i] ?? null,
      frz: h.freezing_level_height?.[i] ?? null,
      uv: h.uv_index?.[i] ?? null,
      vis: h.visibility?.[i] ?? null,
      pres: h.pressure_msl?.[i] ?? null,
      dew: h.dew_point_2m?.[i] ?? null,
      isDay: h.is_day ? h.is_day[i] === 1 : null,
      dur: 1,
    });
  }
  return out;
}
function parseOMDaily(d) {
  const out = [];
  if (!d || !d.time) return out;
  for (let i = 0; i < d.time.length; i++) {
    if (!isNum(d.temperature_2m_max?.[i])) continue;
    out.push({
      t: d.time[i] * 1000 + 12 * HOUR,
      hi: d.temperature_2m_max[i], lo: d.temperature_2m_min?.[i] ?? null,
      pop: d.precipitation_probability_max?.[i] ?? null,
      precip: d.precipitation_sum?.[i] ?? null,
      code: d.weather_code?.[i] ?? null,
      wind: d.wind_speed_10m_max?.[i] ?? null,
      snow: d.snowfall_sum?.[i] ?? null,
    });
  }
  return out;
}

async function fetchOM(src, loc) {
  let lastErr;
  for (const model of src.models) {
    const url = `https://api.open-meteo.com/v1/forecast?latitude=${c4(loc.lat)}&longitude=${c4(loc.lon)}&models=${model}` +
      `&hourly=${OM_HOURLY}&daily=${OM_DAILY}&timezone=auto&timeformat=unixtime&forecast_days=11&wind_speed_unit=kmh`;
    try {
      const j = await getJSON(url, { ttl: 10 * 60e3 });
      const hourly = parseOMHourly(j.hourly);
      if (!hourly.length) throw new Error('No data for this location');
      return { hourly, daily: parseOMDaily(j.daily), coverageCheck: true, model };
    } catch (e) { lastErr = e; if (e.status !== 400) break; }
  }
  throw lastErr;
}

async function fetchBase(loc) {
  const cur = 'temperature_2m,apparent_temperature,relative_humidity_2m,dew_point_2m,weather_code,is_day,cloud_cover,pressure_msl,wind_speed_10m,wind_direction_10m,wind_gusts_10m,precipitation';
  const hourly = OM_HOURLY + ',uv_index,visibility,pressure_msl,dew_point_2m,is_day';
  const daily = OM_DAILY + ',sunrise,sunset,daylight_duration,uv_index_max';
  const common = `latitude=${c4(loc.lat)}&longitude=${c4(loc.lon)}&timezone=auto&timeformat=unixtime&wind_speed_unit=kmh&past_days=1&forecast_days=11`;
  let j;
  try {
    j = await getJSON(`https://api.open-meteo.com/v1/forecast?${common}&current=${cur}&hourly=${hourly}&daily=${daily}&minutely_15=precipitation&forecast_minutely_15=12`, { ttl: 10 * 60e3 });
  } catch (e) {
    if (e.status !== 400) throw e;
    j = await getJSON(`https://api.open-meteo.com/v1/forecast?${common}&current=${cur}&hourly=${hourly}&daily=${daily}`, { ttl: 10 * 60e3 });
  }
  const c = j.current || {};
  const m15 = j.minutely_15 && j.minutely_15.time
    ? j.minutely_15.time.map((t, i) => ({ t: t * 1000, p: j.minutely_15.precipitation?.[i] ?? null }))
    : null;
  const d = j.daily || {};
  const sun = (d.time || []).map((t, i) => ({
    date: null, t: t * 1000 + 12 * HOUR,
    rise: d.sunrise?.[i] ? d.sunrise[i] * 1000 : null,
    set: d.sunset?.[i] ? d.sunset[i] * 1000 : null,
    daylight: d.daylight_duration?.[i] ?? null,
    uvMax: d.uv_index_max?.[i] ?? null,
  }));
  return {
    tz: j.timezone, elevation: j.elevation,
    current: {
      t: (c.time || Date.now() / 1000) * 1000, temp: c.temperature_2m, feels: c.apparent_temperature, rh: c.relative_humidity_2m,
      dew: c.dew_point_2m, code: c.weather_code, isDay: c.is_day === 1, cloud: c.cloud_cover, pres: c.pressure_msl,
      wind: c.wind_speed_10m, dir: c.wind_direction_10m, gust: c.wind_gusts_10m, precip: c.precipitation,
    },
    hourly: parseOMHourly(j.hourly),
    daily: parseOMDaily(j.daily),
    sun, m15,
  };
}

async function fetchAQ(loc) {
  const j = await getJSON(`https://air-quality-api.open-meteo.com/v1/air-quality?latitude=${c4(loc.lat)}&longitude=${c4(loc.lon)}&current=us_aqi,european_aqi,pm2_5,pm10,ozone,nitrogen_dioxide&timezone=auto`, { ttl: 30 * 60e3 });
  return j.current || null;
}

async function fetchAlerts(loc) {
  const j = await getJSON(`https://api.weather.gov/alerts/active?point=${c4(loc.lat)},${c4(loc.lon)}`, { ttl: 2 * 60e3 });
  return (j.features || []).map((f) => f.properties).map((p) => ({
    event: p.event, headline: p.headline, severity: p.severity, desc: p.description, instr: p.instruction,
    ends: p.ends || p.expires, sender: p.senderName,
  }));
}

async function fetchAFD(loc) {
  const p = await nwsPoint(loc);
  const office = p.properties?.cwa;
  if (!office) return null;
  const list = await getJSON(`https://api.weather.gov/products/types/AFD/locations/${office}`, { ttl: 15 * 60e3 });
  const first = (list['@graph'] || [])[0];
  if (!first) return null;
  const prod = await getJSON(`https://api.weather.gov/products/${first.id}`, { ttl: 6 * HOUR, sticky: true });
  return { office, issued: Date.parse(prod.issuanceTime || first.issuanceTime), text: prod.productText || '' };
}
function parseAFD(text) {
  // split "  .SECTION..." blocks, drop headers and the warnings block
  const body = text.replace(/\r/g, '');
  const parts = body.split(/\n(?=\.[A-Z][A-Z /\-]+\.{2,3})/);
  const out = [];
  for (const part of parts) {
    const m = part.match(/^\.([A-Z][A-Z /\-]+?)\.{2,3}\s*([\s\S]*)$/);
    if (!m) continue;
    const title = m[1].trim();
    if (/WATCHES|WARNINGS|PRELIMINARY POINT|AVIATION/.test(title)) continue;
    let txt = m[2].replace(/&&[\s\S]*$/, '').replace(/\$\$[\s\S]*$/, '').trim();
    txt = txt.replace(/([^\n])\n(?!\n|\s*[-*•] )/g, '$1 ').replace(/ {2,}/g, ' ').replace(/\n{2,}/g, '\n\n');
    if (txt) out.push({ title: title.charAt(0) + title.slice(1).toLowerCase(), text: txt });
  }
  return out;
}

async function fetchNWS(loc) {
  const p = await nwsPoint(loc);
  const pr = p.properties;
  const [hf, df, gd] = await Promise.all([
    getJSON(pr.forecastHourly, { retries: 2, ttl: 10 * 60e3 }),
    getJSON(pr.forecast, { retries: 2, ttl: 10 * 60e3 }),
    getJSON(pr.forecastGridData, { ttl: 10 * 60e3 }).catch(() => null),
  ]);
  const toC = (v, unit) => (unit === 'F' ? (v - 32) * 5 / 9 : v);
  const mph = (s) => { const n = String(s || '').match(/\d+/g); return n ? +n[n.length - 1] * 1.609344 : null; };
  // Grid data → hourly maps (QPF, sky cover, gusts, apparent temp)
  const grid = {};
  if (gd && gd.properties) {
    const conv = (layer, v) => {
      const u = layer.uom || '';
      if (/degF/.test(u)) return (v - 32) * 5 / 9;
      if (/m_s-1/.test(u)) return v * 3.6;
      if (/in$/.test(u)) return v * 25.4;
      return v;
    };
    for (const [name, rate] of [['quantitativePrecipitation', true], ['snowfallAmount', true], ['snowLevel', false], ['skyCover', false], ['windGust', false], ['apparentTemperature', false]]) {
      const layer = gd.properties[name];
      if (!layer || !layer.values) continue;
      const m = (grid[name] = new Map());
      layer.values.forEach(({ validTime, value }) => {
        if (value == null) return;
        const [start, dur] = validTime.split('/');
        const t0 = Date.parse(start), hrs = Math.max(1, Math.round(isoHours(dur)));
        const v = conv(layer, value);
        for (let k = 0; k < hrs; k++) m.set(Math.round((t0 + k * HOUR) / HOUR), rate ? v / hrs : v);
      });
    }
  }
  const g = (name, t) => grid[name]?.get(Math.round(t / HOUR)) ?? null;
  const hourly = (hf.properties.periods || []).map((x) => {
    const t = Date.parse(x.startTime);
    const temp = toC(x.temperature, x.temperatureUnit);
    const wind = mph(x.windSpeed);
    const rh = x.relativeHumidity?.value ?? null;
    return {
      t, temp, wind, rh,
      feels: g('apparentTemperature', t) ?? apparentTemp(temp, rh, wind),
      pop: x.probabilityOfPrecipitation?.value ?? 0,
      precip: g('quantitativePrecipitation', t),
      snow: isNum(g('snowfallAmount', t)) ? g('snowfallAmount', t) / 10 : null,
      snowLevel: g('snowLevel', t),
      gust: g('windGust', t),
      cloud: g('skyCover', t),
      dir: CARD[x.windDirection] ?? null,
      code: textToWmo(x.shortForecast),
      text: x.shortForecast, dur: 1,
    };
  });
  const periods = (df.properties.periods || []).map((x) => ({
    t: Date.parse(x.startTime), name: x.name, isDay: x.isDaytime, temp: toC(x.temperature, x.temperatureUnit),
    pop: x.probabilityOfPrecipitation?.value ?? null, text: x.shortForecast, detail: x.detailedForecast, code: textToWmo(x.shortForecast),
  }));
  return { hourly, daily: null, periods, office: pr.cwa };
}

async function fetchMETNO(loc) {
  const j = await getJSON(`https://api.met.no/weatherapi/locationforecast/2.0/complete?lat=${c4(loc.lat)}&lon=${c4(loc.lon)}`, { ttl: 10 * 60e3 });
  const ts = j.properties.timeseries;
  const hourly = [];
  for (let i = 0; i < ts.length; i++) {
    const e = ts[i], d = e.data.instant.details;
    const t = Date.parse(e.time);
    const next = ts[i + 1] ? Date.parse(ts[i + 1].time) : t + 6 * HOUR;
    const step = clamp(Math.round((next - t) / HOUR), 1, 6);
    const n1 = e.data.next_1_hours, n6 = e.data.next_6_hours;
    const block = step === 1 && n1 ? n1 : n6 || n1 || e.data.next_12_hours;
    const bh = block === n1 ? 1 : block === n6 ? 6 : 12;
    const amt = block?.details?.precipitation_amount;
    const wind = isNum(d.wind_speed) ? d.wind_speed * 3.6 : null;
    hourly.push({
      t, temp: d.air_temperature, wind, rh: d.relative_humidity ?? null,
      feels: apparentTemp(d.air_temperature, d.relative_humidity, wind),
      gust: isNum(d.wind_speed_of_gust) ? d.wind_speed_of_gust * 3.6 : null,
      dir: d.wind_from_direction ?? null, cloud: d.cloud_area_fraction ?? null,
      pop: block?.details?.probability_of_precipitation ?? null,
      precip: isNum(amt) ? amt / bh : null,
      code: textToWmo(block?.summary?.symbol_code),
      tmax: step > 1 ? n6?.details?.air_temperature_max ?? null : null,
      tmin: step > 1 ? n6?.details?.air_temperature_min ?? null : null,
      dur: step,
    });
  }
  return { hourly, daily: null };
}

async function fetchVC(loc, key) {
  const j = await getJSON(`https://weather.visualcrossing.com/VisualCrossingWebServices/rest/services/timeline/${c4(loc.lat)},${c4(loc.lon)}?unitGroup=metric&include=days,hours&key=${encodeURIComponent(key)}&contentType=json`, { ttl: 15 * 60e3, retry429: false });
  const hourly = [], daily = [];
  (j.days || []).slice(0, 11).forEach((dd) => {
    daily.push({ date: dd.datetime, snow: dd.snow ?? null, hi: dd.tempmax, lo: dd.tempmin, pop: dd.precipprob, precip: dd.precip, code: textToWmo(dd.conditions || dd.icon), wind: dd.windspeed });
    (dd.hours || []).forEach((h) => hourly.push({
      t: h.datetimeEpoch * 1000, temp: h.temp, feels: h.feelslike, pop: h.precipprob, precip: h.precip, snow: h.snow ?? null,
      wind: h.windspeed, gust: h.windgust, dir: h.winddir, cloud: h.cloudcover, rh: h.humidity,
      code: textToWmo(h.conditions || h.icon), dur: 1,
    }));
  });
  return { hourly, daily };
}

async function fetchTIO(loc, key) {
  const j = await getJSON(`https://api.tomorrow.io/v4/weather/forecast?location=${c4(loc.lat)},${c4(loc.lon)}&apikey=${encodeURIComponent(key)}&units=metric&timesteps=1h,1d`, { ttl: 30 * 60e3, retry429: false });
  const tl = j.timelines || {};
  const ms = (v) => (isNum(v) ? v * 3.6 : null);
  const hourly = (tl.hourly || []).map(({ time, values: v }) => ({
    t: Date.parse(time), temp: v.temperature, feels: v.temperatureApparent ?? null, pop: v.precipitationProbability ?? null,
    precip: v.precipitationIntensity ?? sum([v.rainIntensity, v.sleetIntensity, v.freezingRainIntensity, v.snowIntensity].filter(isNum)),
    wind: ms(v.windSpeed), gust: ms(v.windGust), dir: v.windDirection ?? null, cloud: v.cloudCover ?? null, rh: v.humidity ?? null,
    code: TIO_CODES[v.weatherCode] ?? null, dur: 1,
  }));
  const daily = (tl.daily || []).map(({ time, values: v }) => ({
    t: Date.parse(time) + 6 * HOUR, hi: v.temperatureMax, lo: v.temperatureMin,
    pop: v.precipitationProbabilityMax ?? v.precipitationProbabilityAvg ?? null,
    precip: isNum(v.rainAccumulationSum) ? v.rainAccumulationSum + (v.sleetAccumulationLweSum || 0) + (v.snowAccumulationLweSum || 0) : null,
    code: TIO_CODES[v.weatherCodeMax] ?? null, wind: ms(v.windSpeedMax),
  })).filter((d) => isNum(d.hi));
  return { hourly, daily, preferComputed: true };
}

async function fetchWAPI(loc, key) {
  const j = await getJSON(`https://api.weatherapi.com/v1/forecast.json?key=${encodeURIComponent(key)}&q=${c4(loc.lat)},${c4(loc.lon)}&days=10&aqi=no&alerts=no`, { ttl: 15 * 60e3, retry429: false });
  const hourly = [], daily = [];
  (j.forecast?.forecastday || []).forEach((fd) => {
    const d = fd.day;
    daily.push({ date: fd.date, hi: d.maxtemp_c, lo: d.mintemp_c, pop: Math.max(d.daily_chance_of_rain || 0, d.daily_chance_of_snow || 0), precip: d.totalprecip_mm, code: textToWmo(d.condition?.text), wind: d.maxwind_kph });
    (fd.hour || []).forEach((h) => hourly.push({
      t: h.time_epoch * 1000, temp: h.temp_c, feels: h.feelslike_c, pop: Math.max(h.chance_of_rain || 0, h.chance_of_snow || 0),
      precip: h.precip_mm, wind: h.wind_kph, gust: h.gust_kph, dir: h.wind_degree, cloud: h.cloud, rh: h.humidity,
      code: textToWmo(h.condition?.text), dur: 1,
    }));
  });
  return { hourly, daily };
}

async function fetchOWM(loc, key) {
  const j = await getJSON(`https://api.openweathermap.org/data/2.5/forecast?lat=${c4(loc.lat)}&lon=${c4(loc.lon)}&appid=${encodeURIComponent(key)}&units=metric`, { ttl: 15 * 60e3, retry429: false });
  const hourly = (j.list || []).map((x) => ({
    t: x.dt * 1000, temp: x.main.temp, feels: x.main.feels_like, rh: x.main.humidity,
    pop: isNum(x.pop) ? x.pop * 100 : null,
    precip: ((x.rain?.['3h'] || 0) + (x.snow?.['3h'] || 0)) / 3,
    wind: x.wind.speed * 3.6, gust: isNum(x.wind.gust) ? x.wind.gust * 3.6 : null, dir: x.wind.deg,
    cloud: x.clouds?.all ?? null, code: owmToWmo(x.weather?.[0]?.id), dur: 3,
  }));
  return { hourly, daily: null };
}

const ADAPTERS = {
  om: fetchOM, nws: (s, l) => fetchNWS(l), metno: (s, l) => fetchMETNO(l),
  vc: (s, l) => fetchVC(l, settings.keys.vc), tio: (s, l) => fetchTIO(l, settings.keys.tio),
  wapi: (s, l) => fetchWAPI(l, settings.keys.wapi), owm: (s, l) => fetchOWM(l, settings.keys.owm),
};

/* ----------------------------------------------------------------- state */
const state = {
  place: LS.get('wx.place', null),
  places: LS.get('wx.places', []),
  data: null,
  model: null,
  ui: { metric: 'temp', range: 48, focus: null, gridMode: 'val', scrub: 0, daySheet: null, dayMetric: 'temp', openAlerts: {}, glanceOpen: null, openGA: {} },
  loading: false,
};
let loadToken = 0;

function isUS(place) { return place && (place.cc === 'US' || place.cc === 'PR' || place.cc === 'GU' || place.cc === 'VI'); }
function srcBlocked(s) {
  if (s.key && !settings.keys[s.id]) return 'Add a free API key in Settings';
  if ((s.kind === 'nws' || s.usOnly) && state.place && state.place.cc && !isUS(state.place)) return 'US locations only';
  return null;
}

async function load(place, { keepOld = false, manual = false, fresh = false } = {}) {
  if (!place) return;
  const samePlace = state.place && Math.abs(state.place.lat - place.lat) < 1e-4 && Math.abs(state.place.lon - place.lon) < 1e-4;
  if (samePlace && state.loading) return; // a refresh is already running
  const old = state.data;
  if (manual && samePlace && old && old.base && Date.now() - old.ts < 2 * 60e3) {
    // just refreshed: only retry what failed, rather than asking every source again
    if (failedSources(old).length || !old.base) retryFailed(loadToken);
    else toast('Already up to date');
    return;
  }
  if (manual || fresh) cacheFloor = Date.now();
  const token = ++loadToken;
  state.place = place;
  LS.set('wx.place', place);
  TZ = place.tz || deviceTZ;
  state.data = { key: placeKey(place), ts: Date.now(), base: null, aq: null, alerts: null, obs: null, src: {}, status: {} };
  attachExtras(place, state.data);
  if (keepOld && samePlace && old) { // keep previous values on screen while refreshing
    Object.assign(state.data, { base: old.base, aq: old.aq, alerts: old.alerts, afd: old.afd, obs: old.obs, src: { ...old.src }, status: { ...old.status } });
  }
  const D = state.data;
  state.loading = true;
  setSpinning(true);
  renderSoon(0);

  // Order matters: the queue sends these a couple at a time, most important first.
  const baseJob = runBase(place, token, D);
  const jobs = [baseJob];
  loadGlance(manual || fresh);
  for (const s of SOURCES) {
    if (!settings.enabled[s.id]) { D.status[s.id] = { state: 'off' }; delete D.src[s.id]; continue; }
    const blocked = srcBlocked(s);
    if (blocked) { D.status[s.id] = { state: 'blocked', msg: blocked }; delete D.src[s.id]; continue; }
    jobs.push(runSource(s, place, token, D));
  }
  if (!place.cc || isUS(place)) {
    // the place's elevation (from the base forecast) helps pick a comparable station
    jobs.push(baseJob.then(() => fetchObs(place, D.base?.elevation)).then((o) => { if (token === loadToken) { D.obs = o; renderSoon(); } }).catch(() => {}));
    jobs.push(fetchAlerts(place).then((a) => { if (token === loadToken) { D.alerts = a; renderSoon(); } }).catch(() => {}));
    jobs.push(fetchAFD(place).then((a) => { if (token === loadToken) { D.afd = a; renderSoon(); } }).catch(() => {}));
  }
  jobs.push(fetchAQ(place).then((a) => { if (token === loadToken) { D.aq = a; renderSoon(); } }).catch(() => {}));

  await Promise.allSettled(jobs);
  if (token !== loadToken) return;
  state.loading = false;
  setSpinning(false);
  D.ts = Date.now();
  renderSoon(0);
  if (D.base) LS.set('wx.cache', D);
  loadExtras(token);
  // If a server said "too many requests", try those sources once more in a little while.
  if (failedSources(D, true).length || (D.baseBusy && !D.base)) {
    setTimeout(() => { if (token === loadToken && !state.loading) retryFailed(token); }, 25e3);
  }
}

function runBase(place, token, D) {
  D.baseError = null;
  return fetchBase(place).then((b) => {
    if (token !== loadToken) return;
    D.base = b; D.baseBusy = false;
    if (b.tz && b.tz !== TZ) { TZ = b.tz; place.tz = b.tz; LS.set('wx.place', place); }
    renderSoon();
  }).catch((e) => {
    if (token !== loadToken) return;
    if (!D.base) { D.baseError = e.message; D.baseBusy = e.status === 429 && !e.final; }
    renderSoon();
  });
}
function runSource(s, place, token, D) {
  if (!D.src[s.id]) D.status[s.id] = { state: 'loading' };
  const t0 = performance.now();
  return ADAPTERS[s.kind](s, place).then((res) => {
    if (token !== loadToken) return;
    D.src[s.id] = res;
    D.status[s.id] = { state: 'ok', ms: Math.round(performance.now() - t0) };
    renderSoon();
  }).catch((e) => {
    if (token !== loadToken) return;
    // NWS returns 404 outside its coverage: treat as "not available here"
    const msg = (s.kind === 'nws' && e.status === 404) || (s.usOnly && /outside|not available|no data/i.test(e.message || '')) ? 'US locations only' : e.message || 'Failed';
    if (!D.src[s.id]) D.status[s.id] = { state: 'error', msg, busy: e.status === 429 && !e.final };
    renderSoon();
  });
}
function failedSources(D, busyOnly) {
  return SOURCES.filter((s) => { const st = D.status[s.id]; return st && st.state === 'error' && (!busyOnly || st.busy); });
}
async function retryFailed(token) {
  const D = state.data, place = state.place;
  if (!D || !place || token !== loadToken) return;
  const jobs = failedSources(D).map((s) => runSource(s, place, token, D));
  if (!D.base) jobs.unshift(runBase(place, token, D));
  if (!jobs.length) return;
  state.loading = true; setSpinning(true); renderSoon(0);
  await Promise.allSettled(jobs);
  if (token !== loadToken) return;
  state.loading = false; setSpinning(false);
  renderSoon(0);
  if (D.base) LS.set('wx.cache', D);
}

/* ------------------------------------------------------- measured conditions
   Real readings from the nearest National Weather Service station (US only). */
const nwsPoint = (loc) => getJSON(`https://api.weather.gov/points/${c4(loc.lat)},${c4(loc.lon)}`, { ttl: 24 * HOUR, sticky: true });
function haversineKm(a, b) {
  const R = 6371, r = Math.PI / 180;
  const dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(x));
}
const fDist = (km) => (imperial() ? `${Math.max(1, Math.round(km / 1.609344))} mi` : `${Math.max(1, Math.round(km))} km`);

// Stations near a place, best match first. A station at a very different height
// reads very different weather, so 100 m of height counts like 2 km of distance.
async function nearbyStations(loc, elev) {
  const p = await nwsPoint(loc);
  const url = p.properties?.observationStations;
  if (!url) return [];
  const j = await getJSON(url, { ttl: 24 * HOUR, sticky: true });
  return (j.features || []).map((f) => {
    const [lon, lat] = f.geometry?.coordinates || [];
    const st = { id: f.properties?.stationIdentifier, name: f.properties?.name || f.properties?.stationIdentifier, lat, lon, elev: f.properties?.elevation?.value ?? null };
    st.km = isNum(lat) && isNum(lon) ? haversineKm(loc, st) : Infinity;
    st.dz = isNum(elev) && isNum(st.elev) ? st.elev - elev : null;
    return st;
  }).filter((s) => s.id && s.km <= 60).sort((a, b) => (a.km + Math.abs(a.dz ?? 0) / 50) - (b.km + Math.abs(b.dz ?? 0) / 50));
}
// good enough to judge the models by?
const stationFits = (st) => st.km <= 35 && Math.abs(st.dz ?? 0) <= 250;
// NWS quality flags: X = rejected, Q = questioned, B = judged bad
const obsVal = (o) => (o && isNum(o.value) && !/^[XQB]$/.test(o.qualityControl || '') ? o.value : null);
function obsTemp(o) { const v = obsVal(o); return v == null ? null : /degF/.test(o.unitCode || '') ? (v - 32) * 5 / 9 : v; }
function obsWind(o) { const v = obsVal(o); return v == null ? null : /m_s-1/.test(o.unitCode || '') ? v * 3.6 : v; }

async function fetchObs(loc, elev) {
  const stations = await nearbyStations(loc, elev);
  for (const st of stations.slice(0, 4)) {
    let j;
    try { j = await getJSON(`https://api.weather.gov/stations/${encodeURIComponent(st.id)}/observations/latest`, { ttl: 4 * 60e3 }); }
    catch (e) { if (e.status === 429) throw e; continue; }
    const p = j.properties || {}, temp = obsTemp(p.temperature), t = Date.parse(p.timestamp);
    if (temp == null || !isNum(t) || Date.now() - t > 100 * 60e3) continue;
    const wind = obsWind(p.windSpeed), rh = obsVal(p.relativeHumidity);
    return { st, t, temp, wind, rh, gust: obsWind(p.windGust), dir: obsVal(p.windDirection), text: p.textDescription || '' };
  }
  return null;
}
// a source's temperature at an exact time, between its hourly values
function tempAt(hourly, t) {
  let a = null, b = null;
  for (const h of hourly) {
    if (!isNum(h.temp)) continue;
    if (h.t <= t && (!a || h.t > a.t)) a = h;
    if (h.t >= t && (!b || h.t < b.t)) b = h;
  }
  if (a && b) return b.t === a.t ? a.temp : b.t - a.t > 6 * HOUR ? null : a.temp + ((b.temp - a.temp) * (t - a.t)) / (b.t - a.t);
  const c = a || b;
  return c && Math.abs(c.t - t) <= HOUR ? c.temp : null;
}
const obsFresh = (o) => o && Date.now() - o.t < 2 * HOUR;
function obsLineHTML() {
  const o = state.data.obs;
  if (!obsFresh(o)) return '';
  return `<div class="hero__obs"><b>Measured ${fT(o.temp)}</b> at ${esc(clockLabel(o.t))} · ${esc(o.st.name)} (${fDist(o.st.km).replace(' ', '&nbsp;')})</div>`;
}
const fDelta1 = (d) => { const v = Math.abs(U.tdelta(d)); return (v < 9.95 ? v.toFixed(1) : String(Math.round(v))) + '°'; };
function obsHTML(M) {
  const o = state.data.obs;
  if (!obsFresh(o)) return '';
  const bits = [];
  if (o.text) bits.push(o.text);
  if (isNum(o.wind)) bits.push(o.wind < 1 ? 'calm' : `wind ${isNum(o.dir) ? degToCard(o.dir) + ' ' : ''}${fWind(o.wind)} ${U.windU()}${isNum(o.gust) && o.gust > o.wind ? `, gusts ${fWind(o.gust)}` : ''}`);
  if (isNum(o.rh)) bits.push(`humidity ${Math.round(o.rh)}%`);
  let body = '';
  if (stationFits(o.st)) {
    const rows = M.active.map((s) => ({ s, v: tempAt(state.data.src[s.id].hourly, o.t) })).filter((r) => isNum(r.v))
      .map((r) => ({ ...r, d: r.v - o.temp })).sort((a, b) => Math.abs(a.d) - Math.abs(b.d));
    if (rows.length) {
      const max = Math.max(3, ...rows.map((r) => Math.abs(r.d)));
      body = `<div class="miss">${rows.map(({ s, v, d }) => {
        const w = (Math.abs(d) / max) * 50, exact = Math.abs(U.tdelta(d)) < 0.5;
        return `<div class="miss__row"><span class="miss__n">${esc(s.name)}</span><span class="miss__bar"><i style="${d < 0 ? 'right' : 'left'}:50%;width:${Math.max(1, w).toFixed(1)}%;background:${d < 0 ? '#6aaef5' : '#f0878a'}"></i></span><span class="miss__v tnum">${fT(v)}</span><span class="miss__d tnum">${exact ? 'spot on' : `${fDelta1(d)} ${d > 0 ? 'warm' : 'cold'}`}</span></div>`;
      }).join('')}</div><p class="hint" style="margin:8px 0 0">What each source had for ${esc(clockLabel(o.t))}, next to the station’s reading. Closest first.</p>`;
    }
  } else {
    const why = isNum(o.st.dz) && Math.abs(o.st.dz) > 250 ? `${Math.round(U.elev(Math.abs(o.st.dz)) / 100) * 100} ${U.elevU()} ${o.st.dz > 0 ? 'higher' : 'lower'}` : `${fDist(o.st.km)} away`;
    body = `<p class="hint" style="margin:8px 0 0">This station is ${why}, so it isn’t a fair check of the models here.</p>`;
  }
  return `<div class="card"><div class="card__title">${ico('therm')}Measured nearby<span class="spacer">${esc(clockLabel(o.t))}</span></div>
    <div class="obs"><div class="tile__value tnum">${fT(o.temp)}</div><div><div class="obs__st">${esc(o.st.name)}</div><div class="faint small">${fDist(o.st.km)} away${isNum(o.st.elev) ? ` · ${fElev(o.st.elev)} ${U.elevU()}` : ''}</div></div></div>
    ${bits.length ? `<p class="muted small" style="margin-top:6px">${esc(bits.join(' · '))}</p>` : ''}${body}</div>`;
}

/* -------------------------------------------- several models in one request
   Hourly values from Open-Meteo for many models at once. If one model isn't
   available for the request, each model is asked for on its own.
   Returns { sourceId: { time:[ms], vars: { name: [values] } } }               */
function omSources(place) {
  return SOURCES.filter((s) => s.kind === 'om' && settings.enabled[s.id] && !(s.usOnly && place.cc && !isUS(place)));
}
async function fetchMulti(base, vars, srcs, D) {
  const first = (s) => D?.src?.[s.id]?.model || s.models[0];
  const read = (j, pairs) => {
    const h = j.hourly || {}, out = {};
    if (!h.time) return out;
    for (const [s, model] of pairs) {
      const col = {};
      for (const v of vars) col[v] = h[`${v}_${model}`] || (pairs.length === 1 ? h[v] : null) || null;
      if (Object.values(col).some((c) => c && c.some(isNum))) out[s.id] = { time: h.time.map((t) => t * 1000), vars: col };
    }
    return out;
  };
  const url = (models) => `${base}&hourly=${vars.join(',')}&timeformat=unixtime&models=${models.join(',')}`;
  const pairs = srcs.map((s) => [s, first(s)]);
  let out = {}, err = null;
  try { out = read(await getJSON(url(pairs.map((p) => p[1])), { timeout: 25000 }), pairs); }
  catch (e) { if (e.status !== 400) throw e; err = e; }
  if (Object.keys(out).length) return out;
  await Promise.all(srcs.map(async (s) => {
    for (const model of new Set([first(s), ...s.models])) {
      try {
        const r = read(await getJSON(url([model]), { timeout: 25000 }), [[s, model]]);
        if (r[s.id]) { out[s.id] = r[s.id]; return; }
      } catch (e) { err = e; if (e.status !== 400) return; }
    }
  }));
  if (!Object.keys(out).length) throw err || new Error('No data for this location');
  return out;
}
const placeKey = (p) => `${c4(p.lat)},${c4(p.lon)}`;
// small per-place store on this phone, newest few places only
function keepFor(name, key, val, max = 8) {
  const all = LS.get(name, {});
  all[key] = val;
  const keys = Object.keys(all).sort((a, b) => all[b].ts - all[a].ts);
  keys.slice(max).forEach((k) => delete all[k]);
  LS.set(name, all);
}

/* ------------------------------------------------------ what changed
   Compares today's model runs with the runs from about a day earlier.   */
const prevRun = () => Math.floor((Date.now() - 24 * HOUR) / (12 * HOUR)) * 12 * HOUR;
async function fetchPrev(place, D) {
  const run = prevRun();
  const srcs = omSources(place);
  if (!srcs.length) return null;
  const base = `https://single-runs-api.open-meteo.com/v1/forecast?latitude=${c4(place.lat)}&longitude=${c4(place.lon)}&run=${new Date(run).toISOString().slice(0, 16)}&forecast_days=9`;
  const got = await fetchMulti(base, ['temperature_2m', 'precipitation', 'snowfall'], srcs, D);
  const src = {};
  for (const [id, { time, vars }] of Object.entries(got)) {
    const rec = time.map((t, i) => ({ t, temp: vars.temperature_2m?.[i], precip: vars.precipitation?.[i], snow: vars.snowfall?.[i], dur: 1 })).filter((r) => isNum(r.temp));
    const days = {};
    for (const [k, d] of Object.entries(computeDaily(rec, ''))) if (d.cover >= 23) days[k] = { hi: d.hi, lo: d.lo, precip: d.precip, snow: d.snow };
    src[id] = days;
  }
  return { ts: Date.now(), run, src };
}
function changeList(M) {
  const P = state.data.prev;
  if (!P || !P.src) return null;
  const out = [];
  let compared = 0;
  for (const day of M.days.slice(0, 8)) {
    const k = day.date;
    if (k === M.todayKey && localHour(M.now) >= 12) continue; // most of today has already happened
    const both = M.active.filter((s) => P.src[s.id]?.[k] && M.comp[s.id]?.[k]?.cover >= 23);
    if (!both.length || (both.length < 2 && M.active.length > 1)) continue;
    compared++;
    const pair = (key) => {
      const ok = both.filter((s) => isNum(P.src[s.id][k][key]) && isNum(M.comp[s.id][k][key]));
      return ok.length ? { a: median(ok.map((s) => P.src[s.id][k][key])), b: median(ok.map((s) => M.comp[s.id][k][key])), n: ok.length } : null;
    };
    const hi = pair('hi'), lo = pair('lo'), sn = pair('snow'), pr = pair('precip');
    const add = (what, p, score, f, up, down) => out.push({ k, what, from: f(p.a), to: f(p.b), up: p.b > p.a, word: p.b > p.a ? up : down, score, n: p.n });
    let snowy = false;
    if (sn && Math.max(sn.a, sn.b) >= 1.2) {
      snowy = true;
      const d = Math.abs(sn.b - sn.a);
      if (d >= 2 && d / Math.max(sn.a, sn.b) >= 0.25) add('Snow', sn, d / 2.5 + 1, (v) => fSnow(v, true), 'more snow', 'less snow');
    }
    if (!snowy && pr) {
      const d = Math.abs(pr.b - pr.a);
      if (d >= 2.5 && d / Math.max(pr.a, pr.b) >= 0.4) add('Rain', pr, d / 4, (v) => fPrecip(v, true), 'wetter', 'drier');
    }
    if (hi && Math.abs(hi.b - hi.a) >= 2.2) add('High', hi, Math.abs(hi.b - hi.a) / 2.2, fT, 'warmer', 'colder');
    if (lo && Math.abs(lo.b - lo.a) >= 2.8) add('Low', lo, Math.abs(lo.b - lo.a) / 2.8, fT, 'warmer', 'colder');
  }
  if (!compared) return null;
  const top = [...out].sort((a, b) => b.score - a.score).slice(0, 5).sort((a, b) => (a.k < b.k ? -1 : a.k > b.k ? 1 : 0));
  return { list: top, more: out.length - top.length };
}
function changesHTML(M) {
  const D = state.data;
  const wrap = (inner, when) => `<div class="card"><div class="card__title">${ico('trend')}What changed<span class="spacer">${when ? 'since ' + esc(when) : ''}</span></div>${inner}</div>`;
  const c = changeList(M);
  if (!c) return D.prevError ? wrap(`<p class="muted small">Couldn’t get yesterday’s forecast to compare: ${esc(D.prevError)}</p>`) : '';
  const when = whenLabel(D.prev.run);
  if (!c.list.length) return wrap('<p style="font-size:15px">The forecast is holding steady. No big changes in the days ahead.</p>', when);
  return wrap(`${c.list.map((x) => `<div class="chg"><span class="chg__d">${x.k === M.todayKey ? 'Today' : dayShort(x.k)}</span><span class="chg__w">${x.what}</span><span class="chg__v tnum"><span class="faint">${x.from}</span> → <b>${x.to}</b></span><span class="chg__t">${x.word}</span></div>`).join('')}
    <p class="hint" style="margin:8px 0 0">Middle value of the same models, then and now.${c.more > 0 ? ` ${c.more} smaller change${c.more > 1 ? 's' : ''} not shown.` : ''}</p>`, when);
}

/* ------------------------------------------------------ model scorecard
   For the past 7 days: what each model predicted 1 and 3 days ahead,
   checked against hourly readings from the nearest weather station.      */
const SCORE_DAYS = 7, SCORE_MIN = 72;
async function stationHistory(st) {
  const start = Date.now() - SCORE_DAYS * 24 * HOUR;
  const iso = (ms) => new Date(ms).toISOString().slice(0, 19) + 'Z';
  const pts = [];
  let end = Date.now();
  for (let page = 0; page < 5; page++) { // some stations report every 5 minutes
    const j = await getJSON(`https://api.weather.gov/stations/${encodeURIComponent(st.id)}/observations?start=${iso(start)}&end=${iso(end)}&limit=500`, { timeout: 25000 });
    const f = j.features || [];
    let oldest = Infinity;
    for (const x of f) {
      const t = Date.parse(x.properties?.timestamp), v = obsTemp(x.properties?.temperature);
      if (isNum(t)) { oldest = Math.min(oldest, t); if (v != null) pts.push({ t, v }); }
    }
    if (f.length < 500 || oldest <= start + HOUR || oldest >= end) break;
    end = oldest;
  }
  // nearest reading within 20 minutes of each whole hour
  const by = new Map();
  for (const p of pts) {
    const h = Math.round(p.t / HOUR) * HOUR, d = Math.abs(p.t - h);
    if (d <= 20 * 60e3 && (!by.has(h) || d < by.get(h).d)) by.set(h, { d, v: p.v });
  }
  return new Map([...by].map(([h, x]) => [h, x.v]));
}
async function fetchScore(place, D) {
  const srcs = omSources(place);
  const asked = srcs.map((s) => s.id).join(',');
  const none = (why) => ({ ts: Date.now(), asked, none: why });
  if (!srcs.length) return none('Turn on more of the free models in Settings to compare them.');
  const stations = (await nearbyStations(place, D.base?.elevation)).filter(stationFits).slice(0, 3);
  let st = null, truth = null;
  for (const s of stations) {
    let h;
    try { h = await stationHistory(s); } catch (e) { if (!e.status || e.status === 429 || e.status >= 500) throw e; continue; }
    if (h.size >= SCORE_MIN) { st = s; truth = h; break; }
  }
  if (!st) return none('No weather station close enough, at a similar elevation, to check the models here.');
  const base = `https://previous-runs-api.open-meteo.com/v1/forecast?latitude=${c4(st.lat)}&longitude=${c4(st.lon)}${isNum(st.elev) ? `&elevation=${Math.round(st.elev)}` : ''}&past_days=${SCORE_DAYS}&forecast_days=1`;
  const V = { d1: 'temperature_2m_previous_day1', d3: 'temperature_2m_previous_day3' };
  const got = await fetchMulti(base, Object.values(V), srcs, D);
  const res = {};
  for (const [lead, name] of Object.entries(V)) {
    const maps = {};
    for (const [id, { time, vars }] of Object.entries(got)) {
      const m = new Map();
      time.forEach((t, i) => { const v = vars[name]?.[i]; if (isNum(v) && truth.has(t)) m.set(t, v); });
      if (m.size >= Math.max(SCORE_MIN * 0.8, truth.size * 0.6)) maps[id] = m;
    }
    // judge every model on the same hours
    const ids = Object.keys(maps);
    const hours = [...truth.keys()].filter((h) => ids.every((id) => maps[id].has(h)));
    if (hours.length < SCORE_MIN / 2) continue;
    for (const id of ids) {
      const e = hours.map((h) => maps[id].get(h) - truth.get(h));
      (res[id] ||= {})[lead] = { mae: sum(e.map(Math.abs)) / e.length, bias: sum(e) / e.length, n: e.length };
    }
  }
  const rows = Object.entries(res).filter(([, r]) => r.d1).map(([id, r]) => ({ id, ...r, score: r.d3 ? (r.d1.mae + r.d3.mae) / 2 : r.d1.mae }))
    .sort((a, b) => a.score - b.score);
  if (!rows.length) return none('Not enough past forecasts to compare yet.');
  // Closer models count for more: weight = (typical miss ÷ its miss)², kept between 0.4 and 2.5.
  const typical = median(rows.map((r) => r.score));
  rows.forEach((r) => { r.w = clamp((Math.max(typical, 0.3) / Math.max(r.score, 0.3)) ** 2, 0.4, 2.5); });
  return { ts: Date.now(), asked, st, rows, hours: rows[0].d1.n };
}
// weighted middle value; with equal weights this is the ordinary median
function wmedian(items) { // [{ v, w }]
  const a = items.filter((x) => isNum(x.v)).sort((x, y) => x.v - y.v);
  if (a.length < 3) return median(a.map((x) => x.v));
  const W = sum(a.map((x) => x.w));
  let c = 0;
  const pos = a.map((x) => { const p = (c + x.w / 2) / W; c += x.w; return p; });
  const i = pos.findIndex((p) => p >= 0.5);
  if (i <= 0) return a[Math.max(0, i)].v;
  return a[i - 1].v + ((a[i].v - a[i - 1].v) * (0.5 - pos[i - 1])) / (pos[i] - pos[i - 1]);
}
function sourceWeights() {
  const S = state.data?.score;
  if (settings.weighted === false || !S || !S.rows || S.rows.length < 2) return null;
  return Object.fromEntries(S.rows.map((r) => [r.id, r.w]));
}
function scoreHTML(M) {
  const D = state.data, S = D.score;
  const wrap = (inner, side) => `<div class="card"><div class="card__title">${ico('target')}Model scorecard<span class="spacer">${side || ''}</span></div>${inner}</div>`;
  if (!S) return D.scoreError ? wrap(`<p class="muted small">Couldn’t check the models just now: ${esc(D.scoreError)}</p>`) : '';
  if (S.none) return wrap(`<p class="muted small">${esc(S.none)}</p>`);
  const best = S.rows[0], on = settings.weighted !== false;
  const bias = (r) => { const b = r.d1.bias; return Math.abs(b) < 0.4 ? 'about right' : `${fDelta1(b)} ${b > 0 ? 'warm' : 'cold'}`; };
  const extra = M.active.filter((s) => !S.rows.some((r) => r.id === s.id)).map((s) => s.name);
  return wrap(`<p style="font-size:15px;line-height:1.4;margin-bottom:8px"><b>${esc(SRC[best.id].name)}</b> has been closest here: off by ${fDelta1(best.d1.mae)} on average, a day ahead.</p>
    <table class="dtable"><thead><tr><th>Source</th><th>1 day ahead</th><th>3 days</th><th>Tends to run</th></tr></thead><tbody>${S.rows.map((r) => { const s = SRC[r.id]; return `<tr><td><span class="nm"><span class="swatch${s.dash ? ' swatch--dash' : ''}" style="background:${s.color};color:${s.color};width:12px"></span>${esc(s.name)}</span></td><td>${fDelta1(r.d1.mae)}</td><td>${r.d3 ? fDelta1(r.d3.mae) : '—'}</td><td>${bias(r)}</td></tr>`; }).join('')}</tbody></table>
    <div class="set-row" style="padding:10px 0 0;min-height:0;margin-top:8px"><div class="set-row__main"><div class="set-row__title">Trust accurate models more</div><div class="set-row__sub">Temperature medians lean toward the models at the top of this list.</div></div>
      <label class="switch"><input type="checkbox" id="weightToggle" ${on ? 'checked' : ''} aria-label="Trust accurate models more"><span></span></label></div>
    <p class="hint" style="margin:10px 0 0">Average temperature miss over ${S.hours} hours in the past ${SCORE_DAYS} days, against readings at ${esc(S.st.name)} (${fDist(S.st.km)} away). One week is a short test, so expect the order to shift.${extra.length ? ` Not scored, because their past forecasts aren’t available: ${esc(extra.join(', '))}.` : ''}</p>`, 'past 7 days');
}

/* ---------- loading the extras: after the forecast itself, lowest priority */
let extrasBusy = null;
function attachExtras(place, D) { // whatever this phone already has for the place
  const k = placeKey(place);
  const p = LS.get('wx.prev', {})[k], s = LS.get('wx.score', {})[k];
  D.prev = p && Date.now() - p.run < 60 * HOUR ? p : null;
  D.score = s && Date.now() - s.ts < 48 * HOUR ? s : null;
}
const extrasRetry = {}; // key -> don't ask again before this time
async function loadExtras(token) {
  const D = state.data, place = state.place;
  if (!D || !place || extrasBusy === token) return;
  extrasBusy = token;
  const k = placeKey(place), live = () => token === loadToken;
  const run = async (name, fn) => {
    const rk = name + k;
    if ((extrasRetry[rk] || 0) > Date.now()) return;
    try {
      const v = await fn();
      if (v) keepFor('wx.' + name, k, v);
      if (live()) { D[name] = v; D[name + 'Error'] = null; renderSoon(); }
    } catch (e) {
      extrasRetry[rk] = Date.now() + 10 * 60e3;
      // outside NWS coverage there are no stations: leave the card out
      if (live() && !(name === 'score' && e.status === 404)) { D[name + 'Error'] = e.message || 'Failed'; renderSoon(); }
    }
  };
  try {
    if (!D.prev || D.prev.run !== prevRun()) await run('prev', () => fetchPrev(place, D));
    const asked = omSources(place).map((s) => s.id).join(',');
    const S = D.score;
    if (live() && (!place.cc || isUS(place)) && (!S || S.asked !== asked || Date.now() - S.ts > 12 * HOUR)) await run('score', () => fetchScore(place, D));
    if (live() && D.base) LS.set('wx.cache', D);
  } finally { if (extrasBusy === token) extrasBusy = null; }
}

/* ------------------------------------------------------------- the model
   Aligns every source onto one hourly grid and one list of days, and
   computes the median ("consensus") and spread for each slot.            */
function computeDaily(hourly, todayKey) {
  const by = {};
  for (const h of hourly) {
    const k = dateKey(h.t);
    const b = (by[k] ||= { temps: [], pops: [], precip: 0, havePrecip: false, snow: 0, haveSnow: false, codes: [], winds: [], cover: 0 });
    b.temps.push(h.temp);
    if (isNum(h.tmax)) b.temps.push(h.tmax);
    if (isNum(h.tmin)) b.temps.push(h.tmin);
    if (isNum(h.pop)) b.pops.push(h.pop);
    if (isNum(h.precip)) { b.precip += h.precip * (h.dur || 1); b.havePrecip = true; }
    if (isNum(h.snow)) { b.snow += h.snow * (h.dur || 1); b.haveSnow = true; }
    const lh = localHour(h.t);
    b.codes.push({ code: h.code, w: (h.dur || 1) * (lh >= 7 && lh <= 19 ? 1 : 0.4) });
    if (isNum(h.wind)) b.winds.push(h.wind);
    b.cover += h.dur || 1;
  }
  const out = {};
  for (const [k, b] of Object.entries(by)) {
    const temps = b.temps.filter(isNum);
    if (!temps.length) continue;
    out[k] = {
      date: k, hi: Math.max(...temps), lo: Math.min(...temps),
      pop: b.pops.length ? Math.max(...b.pops) : null,
      precip: b.havePrecip ? b.precip : null,
      snow: b.haveSnow ? b.snow : null,
      code: dominantCode(b.codes),
      wind: b.winds.length ? Math.max(...b.winds) : null,
      cover: b.cover, partial: k === todayKey,
    };
  }
  return out;
}

function buildModel() {
  const D = state.data;
  if (!D) return null;
  const now = Date.now();
  const nowHour = Math.floor(now / HOUR) * HOUR;
  // grid: base model hours from the current hour onwards
  let grid = (D.base?.hourly || []).map((h) => h.t).filter((t) => t >= now - HOUR + 1);
  if (!grid.length) { grid = []; for (let i = 0; i < 240; i++) grid.push(nowHour + i * HOUR); }
  const g0 = grid[0];
  const idxOf = (t) => {
    const i = Math.round((t - g0) / HOUR);
    return i >= 0 && i < grid.length && Math.abs(grid[i] - t) <= 31 * 60e3 ? i : -1;
  };
  const todayKey = dateKey(now);

  const active = SOURCES.filter((s) => settings.enabled[s.id] && D.src[s.id]);
  const series = {};
  const daily = {};
  const compAll = {};
  const wt = sourceWeights();
  const mid = (list) => (wt ? wmedian(list.map(({ s, v }) => ({ v, w: wt[s.id] ?? 1 }))) : median(list.map((x) => x.v)));
  for (const s of active) {
    const r = D.src[s.id];
    const arr = new Array(grid.length).fill(null);
    for (const h of r.hourly) { const i = idxOf(h.t); if (i >= 0) arr[i] = h; }
    series[s.id] = arr;

    // daily: API daily where available; otherwise computed from hourly
    const comp = computeDaily(r.hourly, todayKey);
    compAll[s.id] = comp;
    const map = {};
    const ok = (k) => comp[k] && (k === todayKey ? comp[k].cover >= 1 : comp[k].cover >= 18);
    if (r.daily && r.daily.length && !r.preferComputed) {
      for (const d of r.daily) {
        const k = d.date || dateKey(d.t);
        if (r.coverageCheck && k !== todayKey && !(comp[k] && comp[k].cover >= 18)) continue;
        map[k] = { ...d, date: k };
        if (!isNum(map[k].snow) && comp[k] && isNum(comp[k].snow)) map[k].snow = comp[k].snow;
      }
    } else {
      for (const k of Object.keys(comp)) if (ok(k)) map[k] = comp[k];
      if (r.daily) for (const d of r.daily) { const k = d.date || dateKey(d.t); if (!map[k]) map[k] = { ...d, date: k }; }
    }
    if (s.kind === 'nws' && r.periods) { // fill days the hourly feed doesn't reach; attach forecaster text
      const pd = {};
      r.periods.forEach((p, i) => {
        const k = dateKey(p.t);
        const o = (pd[k] ||= { texts: [] });
        o.texts.push({ name: p.name, detail: p.detail });
        if (p.isDay) { o.hi = p.temp; o.pop = p.pop; o.code = p.code; }
        else { const nk = addDays(k, 1); (pd[nk] ||= { texts: [] }).lo = p.temp; }
      });
      for (const [k, o] of Object.entries(pd)) {
        if (!map[k] && isNum(o.hi) && isNum(o.lo)) map[k] = { date: k, hi: o.hi, lo: o.lo, pop: o.pop, precip: null, code: o.code };
        if (map[k]) map[k].texts = o.texts;
        else if (o.texts.length) map[k] = { date: k, hi: o.hi ?? null, lo: o.lo ?? null, pop: o.pop ?? null, code: o.code ?? null, texts: o.texts };
      }
    }
    daily[s.id] = map;
  }

  // per-hour stats
  const statCache = {};
  const stat = (i, key) => {
    const ck = key + i;
    if (ck in statCache) return statCache[ck];
    const list = [];
    for (const s of active) { const r = series[s.id][i]; if (r && isNum(r[key])) list.push({ s, v: r[key] }); }
    const vals = list.map((x) => x.v);
    // only temperature has been checked against readings, so only it is weighted
    const res = vals.length ? { med: key === 'temp' || key === 'feels' ? mid(list) : median(vals), min: Math.min(...vals), max: Math.max(...vals), n: vals.length } : null;
    statCache[ck] = res;
    return res;
  };

  // days
  const baseDaily = {};
  (D.base?.daily || []).forEach((d) => { baseDaily[dateKey(d.t)] = d; });
  const sun = {};
  (D.base?.sun || []).forEach((d) => { sun[dateKey(d.t)] = d; });
  const days = [];
  for (let n = 0; n < 10; n++) {
    const k = addDays(todayKey, n);
    const per = active.map((s) => ({ s, d: daily[s.id][k] })).filter((x) => x.d && (isNum(x.d.hi) || isNum(x.d.lo)));
    const his = per.map((x) => x.d.hi).filter(isNum), los = per.map((x) => x.d.lo).filter(isNum);
    const bd = baseDaily[k];
    if (!his.length && !bd) continue;
    days.push({
      date: k, per,
      hi: his.length ? mid(per.map((x) => ({ s: x.s, v: x.d.hi }))) : bd?.hi, lo: los.length ? mid(per.map((x) => ({ s: x.s, v: x.d.lo }))) : bd?.lo,
      hiMin: his.length ? Math.min(...his) : null, hiMax: his.length ? Math.max(...his) : null,
      loMin: los.length ? Math.min(...los) : null, loMax: los.length ? Math.max(...los) : null,
      pop: median(per.map((x) => x.d.pop)), precip: median(per.map((x) => x.d.precip)),
      snow: median(per.map((x) => x.d.snow)), snowMin: minOf(per.map((x) => x.d.snow)), snowMax: maxOf(per.map((x) => x.d.snow)),
      code: bd?.code ?? dominantCode(per.map((x) => ({ code: x.d.code, w: 1 }))),
      n: his.length, sun: sun[k],
    });
  }

  const isDayAt = (t) => {
    const sd = sun[dateKey(t)];
    if (sd && sd.rise && sd.set) return t >= sd.rise && t < sd.set;
    const h = localHour(t); return h >= 6 && h < 18;
  };
  const baseAt = (i) => {
    const b = D.base?.hourly; if (!b) return null;
    const t = grid[i];
    return b.find((h) => Math.abs(h.t - t) <= 31 * 60e3) || null;
  };
  return { grid, active, series, daily, comp: compAll, weighted: !!wt, days, stat, isDayAt, baseAt, todayKey, sun, now };
}

/* ------------------------------------------------------------- rendering */
let renderTimer = null;
function renderSoon(delay = 120) {
  clearTimeout(renderTimer);
  renderTimer = setTimeout(render, delay);
}
function setSpinning(on) { $('#btnRefresh').classList.toggle('is-spinning', on); }

function skyClass(code, day) {
  if (code == null) return day ? 'clear-day' : 'clear-night';
  if (code >= 95) return 'thunder';
  if ([71, 73, 75, 77, 85, 86].includes(code)) return 'snow';
  if ((SEV[code] ?? 0) >= 5) return 'rain';
  if (code === 45 || code === 48) return 'fog';
  if (code === 3) return day ? 'cloudy-day' : 'cloudy-night';
  return day ? 'clear-day' : 'clear-night';
}

function render() {
  const app = $('#app');
  const D = state.data;
  $('#topPlace').textContent = state.place ? state.place.name : 'Choose a location';
  if (!state.place || !D) { renderWelcome(); return; }

  // remember horizontal scroll positions across re-renders
  const scrolls = {};
  $$('[data-keep-scroll]', app).forEach((el) => { scrolls[el.dataset.keepScroll] = el.scrollLeft; });

  const M = (state.model = buildModel());
  const cur = D.base?.current;
  const sky = $('#sky');
  sky.className = 'sky sky--' + skyClass(cur?.code, cur ? cur.isDay : true);

  if (!D.base && !Object.keys(D.src).length) {
    app.innerHTML = D.baseError ? errorBlock(D.baseError) : skeleton();
    return;
  }

  app.innerHTML = [
    heroHTML(M),
    hourlyHTML(M),
    dailyHTML(M),
    changesHTML(M),
    alertsHTML(),
    mapCardHTML(),
    glance.length ? glanceHTML() : '',
    obsHTML(M),
    snowHTML(M),
    nowcastHTML(M),
    compareHTML(M),
    gridHTML(M),
    scoreHTML(M),
    afdHTML(),
    tilesHTML(M),
    glance.length ? '' : glanceSetupHTML(),
    sourcesHTML(),
    footerHTML(),
  ].join('');

  $('#topTemp').textContent = cur && isNum(cur.temp) ? fT(cur.temp) : '';
  $$('[data-keep-scroll]', app).forEach((el) => { if (scrolls[el.dataset.keepScroll] != null) el.scrollLeft = scrolls[el.dataset.keepScroll]; });
  drawMainChart();
  mountInlineMap();
  if (state.ui.daySheet && !$('#sheetDay').hidden) renderDaySheet(state.ui.daySheet);
}

function renderWelcome() {
  $('#app').innerHTML = `<section class="welcome">
    <div class="welcome__icon">${wxIcon(2, true)}</div>
    <h1>Ensemble Weather</h1>
    <p>One forecast is a guess. Eight weather models side by side show how sure that guess is.</p>
    <button class="btn btn--primary" data-action="open-search">Search for a city</button>
    <div class="quick-chips">${QUICK.slice(0, 10).map((p, i) => `<button class="chip" data-action="quick" data-i="${i}">${esc(p.name)}</button>`).join('')}</div>
  </section>`;
}
function skeleton() {
  return `<div class="hero"><div class="skel" style="height:34px;width:60%;margin:0 auto 12px"></div>
    <div class="skel" style="height:100px;width:46%;margin:0 auto 12px"></div>
    <div class="skel" style="height:22px;width:40%;margin:0 auto"></div></div>
    <div class="card"><div class="skel" style="height:110px"></div></div>
    <div class="card"><div class="skel" style="height:240px"></div></div>
    ${Object.values(lanes).some((L) => L.slowUntil > Date.now()) ? '<p class="hint" style="text-align:center">The weather servers are busy. Retrying in a moment…</p>' : ''}`;
}
function errorBlock(msg) {
  return `<div class="card" style="margin-top:20vh;text-align:center"><p style="font-size:17px;font-weight:600;margin-bottom:6px">Couldn’t load the forecast</p>
    <p class="muted small">${esc(msg)}</p><p style="margin-top:14px"><button class="btn btn--ghost" data-action="refresh">Try again</button></p></div>`;
}

/* ---------- hero */
function heroHTML(M) {
  const D = state.data, P = state.place, cur = D.base?.current;
  const today = M.days[0];
  const i0 = 0;
  const st = M.stat(i0, 'temp');
  let temp = cur?.temp;
  if (!isNum(temp) && st) temp = st.med;
  const day = cur ? cur.isDay : M.isDayAt(Date.now());
  const code = cur?.code ?? today?.code;
  const sub = [P.admin1, P.country].filter(Boolean).join(', ');
  const dots = M.active.map((s) => `<i style="background:${s.color}"></i>`).join('');
  const nowRange = st && st.n > 1 ? `now ${fT(st.min)}–${fT(st.max)}` : '';
  return `<section class="hero">
    <h1 class="hero__place">${esc(P.name)}</h1>
    <div class="hero__sub">${esc(sub)}</div>
    <div class="hero__temp tnum">${fT(temp)}</div>
    <div class="hero__cond">${wxIcon(code, day)}<span>${esc(condLabel(code, day))}</span></div>
    ${today ? `<div class="hero__hl">H:${fT(today.hi)}&nbsp;&nbsp;L:${fT(today.lo)}${isNum(cur?.feels) ? `&nbsp;&nbsp;<span class="muted">Feels ${fT(cur.feels)}</span>` : ''}</div>` : ''}
    ${obsLineHTML()}
    ${M.active.length ? `<div class="hero__models"><span class="dots">${dots}</span><span>${M.active.length} sources${nowRange ? ' · ' + nowRange : ''}</span></div>` : ''}
    <p class="hero__summary">${esc(summary(M))}</p>
  </section>`;
}

function wetAt(M, i) {
  let k = 0, n = 0, codes = [];
  for (const s of M.active) {
    const r = M.series[s.id][i];
    if (!r) continue;
    n++;
    const wet = isNum(r.precip) ? r.precip >= 0.15 || (isNum(r.pop) && r.pop >= 60) : isNum(r.pop) ? r.pop >= 50 : isWetCode(r.code);
    if (wet) { k++; codes.push({ code: r.code, w: 1 }); }
  }
  return { k, n, code: dominantCode(codes) };
}
function summary(M) {
  if (!M.active.length) return 'Loading forecasts…';
  const N = M.active.length;
  let first = null, anyWet = new Set();
  for (let i = 0; i < Math.min(24, M.grid.length); i++) {
    const w = wetAt(M, i);
    for (const s of M.active) {
      const r = M.series[s.id][i];
      if (r && ((isNum(r.precip) && r.precip >= 0.15) || (isNum(r.pop) && r.pop >= 50))) anyWet.add(s.id);
    }
    if (!first && w.n && w.k >= Math.max(2, Math.ceil(w.n / 2))) first = { i, ...w };
  }
  let txt;
  if (first) {
    const noun = precipNoun(first.code ?? M.baseAt(first.i)?.code);
    const t = M.grid[first.i];
    const when = first.i === 0 ? 'now' : `around ${hourLabel(t)}${dateKey(t) !== M.todayKey ? ' tomorrow' : ''}`;
    txt = `${noun} likely ${when} — ${first.k} of ${first.n} sources agree.`;
  } else if (!anyWet.size) {
    txt = `Dry for the next 24 hours — all ${N} source${N > 1 ? 's' : ''} agree.`;
  } else {
    txt = `Mostly dry next 24 hours; ${anyWet.size} of ${N} sources hint at some precipitation.`;
  }
  const snow = snowTotals(M, 48);
  if (snow && snow.med >= 0.5) txt += ` Snow: ${fSnow(snow.min)}–${fSnow(snow.max, true)} over the next 48 hours (median ${fSnow(snow.med, true)}).`;
  const [d0, d1] = M.days;
  if (d0 && d1 && isNum(d0.hi) && isNum(d1.hi)) {
    const diff = d1.hi - d0.hi;
    if (Math.abs(diff) >= 2.8) txt += ` Tomorrow runs about ${Math.round(Math.abs(U.tdelta(diff)))}° ${diff > 0 ? 'warmer' : 'cooler'}.`;
  }
  return txt;
}


/* ---------- snow outlook (shown only when snow is in the forecast) */
function snowTotals(M, hours) {
  const end = Math.min(M.grid.length, hours);
  const per = {};
  for (const s of M.active) {
    const arr = M.series[s.id];
    let tot = 0, any = false, last = -1;
    for (let i = 0; i < end; i++) {
      const r = arr[i];
      if (!r) continue;
      last = i + (r.dur || 1) - 1;
      if (isNum(r.snow)) { tot += r.snow * (r.dur || 1); any = true; }
    }
    if (any && last >= end - 4) per[s.id] = tot;
  }
  const vals = Object.values(per);
  if (!vals.length) return null;
  return { per, med: median(vals), min: Math.min(...vals), max: Math.max(...vals), n: vals.length };
}
function snowHTML(M) {
  const windows = [[24, '24 hrs'], [48, '48 hrs'], [120, '5 days'], [240, '10 days']];
  const T = windows.map(([h]) => snowTotals(M, h));
  const maxAny = Math.max(0, ...T.filter(Boolean).map((t) => t.max));
  if (maxAny < 0.5) return '';
  const srcs = M.active.filter((s) => T.some((t) => t && s.id in t.per));
  const cell = (t, id) => (t && id in t.per ? fSnow(t.per[id]) : '<span class="faint">—</span>');
  const rows = srcs.map((s) => `<tr><td><span class="nm"><span class="swatch${s.dash ? ' swatch--dash' : ''}" style="background:${s.color};color:${s.color};width:12px"></span>${esc(s.name)}</span></td>${T.map((t) => `<td>${cell(t, s.id)}</td>`).join('')}</tr>`).join('');
  // headline for each period: the middle value large, the lowest–highest under it
  const head = T.map((t, i) => `<div class="snow__c"><div class="snow__w">${windows[i][1]}</div><div class="snow__v tnum">${t ? fSnow(t.med, true) : '—'}</div><div class="snow__r tnum">${t && t.n > 1 ? rangeTxt(t.min, t.max, fSnow) : '&nbsp;'}</div></div>`).join('');
  // freezing level now (models) and NWS snow level
  const frz = M.stat(0, 'frz');
  const nwsLvl = M.series.nws ? M.series.nws.slice(0, 24).map((r) => r && r.snowLevel).filter(isNum) : [];
  const notes = [];
  if (frz) notes.push(`Freezing level now ${rangeTxt(frz.min, frz.max, fElev)} ${U.elevU()} across models`);
  if (nwsLvl.length) notes.push(`NWS snow level next 24h ${rangeTxt(Math.min(...nwsLvl), Math.max(...nwsLvl), fElev)} ${U.elevU()}`);
  const elev = state.data.base?.elevation;
  if (isNum(elev)) notes.push(`this location sits at ${fElev(elev)} ${U.elevU()}`);
  return `<div class="card"><div class="card__title">${ico('snow')}Snow outlook<span class="spacer">${imperial() ? 'inches' : 'cm'}</span></div>
    <div class="snow">${head}</div>
    <p class="hint" style="margin:8px 0 12px">Large number: the middle of all sources. Below it: lowest to highest.</p>
    <table class="dtable dtable--snow"><thead><tr><th>Source</th>${['24h', '48h', '5d', '10d'].map((l) => `<th>${l}</th>`).join('')}</tr></thead><tbody>${rows}</tbody></table>
    ${notes.length ? `<p class="insight">${esc(notes.join(' · '))}. Snow falls above roughly 1,000 ft below the freezing level.</p>` : ''}
    <p class="hint" style="margin:6px 0 0">Each source’s own snowfall total. “—” means that source doesn’t forecast snow amounts or doesn’t reach that far. MET Norway gives no snow totals.</p>${T[0] && T[0].med >= 0.5 ? roadsHTML(state.place) : ''}</div>`;
}

/* ---------- NWS forecaster discussion */
const NWS_OFFICES = { OTX: 'Spokane', MSO: 'Missoula', PDT: 'Pendleton', BOI: 'Boise', SEW: 'Seattle', PQR: 'Portland', TFX: 'Great Falls', PIH: 'Pocatello' };
function afdHTML() {
  const a = state.data.afd;
  if (!a || !a.text) return '';
  const secs = parseAFD(a.text);
  if (!secs.length) return '';
  const name = NWS_OFFICES[a.office] || a.office;
  const first = secs[0];
  const rest = secs.slice(1);
  const para = (t) => esc(t).split('\n\n').map((p) => `<p>${p.replace(/\n/g, '<br>')}</p>`).join('');
  return `<div class="card afd"><div class="card__title">${ico('text')}NWS ${esc(name)} discussion<span class="spacer">${isNum(a.issued) ? dtf({ weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(a.issued) : ''}</span></div>
    <div class="afd__sec"><h4>${esc(first.title)}</h4>${para(first.text)}</div>
    ${rest.length ? `<details><summary>Read the full discussion</summary>${rest.map((x) => `<div class="afd__sec"><h4>${esc(x.title)}</h4>${para(x.text)}</div>`).join('')}</details>` : ''}
    <p class="hint" style="margin:8px 0 0">Written by the meteorologists on shift. This is where they explain which models they trust and why.</p></div>`;
}

/* ---------- alerts */
function alertsHTML() {
  const A = state.data.alerts;
  if (!A || !A.length) return '';
  return A.map((a, i) => {
    const sev = (a.severity || '').toLowerCase();
    const cls = sev === 'extreme' || sev === 'severe' ? '' : sev === 'moderate' ? 'alert--moderate' : 'alert--minor';
    const open = state.ui.openAlerts[i] ? ' is-open' : '';
    const ends = a.ends ? `Until ${dtf({ weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(Date.parse(a.ends))}` : '';
    return `<button class="alert ${cls}${open}" data-action="alert" data-i="${i}">
      <div class="alert__head"><svg viewBox="0 0 24 24" width="18" height="18" aria-hidden="true"><path d="M12 3l10 18H2z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M12 10v5M12 18v.5" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>${esc(a.event)}</div>
      <div class="alert__meta">${esc(a.sender || 'National Weather Service')}${ends ? ' · ' + esc(ends) : ''} · tap for details</div>
      <div class="alert__body">${esc(a.desc || '')}${a.instr ? '\n\n' + esc(a.instr) : ''}</div>
    </button>`;
  }).join('');
}

/* ---------- nowcast (15-minute precipitation) */
function nowcastHTML(M) {
  const m = state.data.base?.m15;
  if (!m || !m.length) return '';
  const now = Date.now();
  const pts = m.filter((x) => x.t >= now - 15 * 60e3).slice(0, 12);
  if (pts.length < 4) return '';
  const vals = pts.map((x) => x.p || 0);
  const max = Math.max(...vals);
  if (max < 0.05) {
    return `<div class="card"><div class="card__title">${ico('drop')}Next 3 hours</div><div class="nowcast__text">No precipitation expected in the next 3 hours.</div></div>`;
  }
  const firstWet = pts.findIndex((x) => (x.p || 0) >= 0.05);
  const lastWet = pts.length - 1 - [...pts].reverse().findIndex((x) => (x.p || 0) >= 0.05);
  let text;
  if (firstWet <= 0) text = lastWet < pts.length - 1 ? `Precipitation ending around ${clockLabel(pts[lastWet + 1].t)}.` : 'Precipitation continuing for the next few hours.';
  else text = `Precipitation starting around ${clockLabel(pts[firstWet].t)}.`;
  const top = Math.max(max, 1); // mm per 15 min
  const bars = pts.map((x) => { const v = x.p || 0; return `<i class="${v < 0.05 ? 'zero' : ''}" style="height:${Math.max(4, (v / top) * 100)}%" title="${fPrecip(v, true)}"></i>`; }).join('');
  return `<div class="card"><div class="card__title">${ico('drop')}Next 3 hours<span class="spacer">15-min steps</span></div>
    <div class="nowcast__text">${esc(text)}</div><div class="nowcast__bars">${bars}</div>
    <div class="nowcast__axis"><span>Now</span><span>${clockLabel(pts[Math.floor(pts.length / 2)].t)}</span><span>${clockLabel(pts[pts.length - 1].t)}</span></div></div>`;
}

/* ---------- hourly strip (consensus) */
function hourlyHTML(M) {
  const cells = [];
  const N = Math.min(48, M.grid.length);
  const sunEvents = [];
  Object.values(M.sun).forEach((s) => { if (s.rise) sunEvents.push({ t: s.rise, k: 'Sunrise' }); if (s.set) sunEvents.push({ t: s.set, k: 'Sunset' }); });
  for (let i = 0; i < N; i++) {
    const t = M.grid[i];
    const st = M.stat(i, 'temp');
    const pop = M.stat(i, 'pop');
    const b = M.baseAt(i);
    const code = b?.code ?? dominantCode(M.active.map((s) => ({ code: M.series[s.id][i]?.code, w: 1 })));
    const day = M.isDayAt(t);
    const spread = st && st.n > 1 ? Math.round(U.tdelta(st.max - st.min)) : null;
    cells.push(`<div class="hour${i === 0 ? ' is-now' : ''}">
      <div class="hour__t">${i === 0 ? 'Now' : hourLabel(t)}</div>
      <div class="hour__icon">${wxIcon(code, day)}</div>
      <div class="hour__pop">${pop && pop.med >= 20 ? Math.round(pop.med / 10) * 10 + '%' : ''}</div>
      <div class="hour__temp tnum">${st ? fT(st.med) : fT(b?.temp)}</div>
      <div class="hour__spread tnum">${spread != null ? '±' + Math.round(spread / 2) + '°' : ''}</div>
    </div>`);
    const ev = sunEvents.find((e) => e.t > t && e.t <= t + HOUR);
    if (ev && i < N - 1) {
      cells.push(`<div class="hour sun"><div class="hour__t">${clockLabel(ev.t).replace(' ', '')}</div>
        <div class="hour__icon">${sunEventIcon(ev.k === 'Sunrise')}</div><div class="hour__pop"></div><div class="hour__temp">${ev.k}</div><div class="hour__spread"></div></div>`);
    }
  }
  return `<div class="card"><div class="card__title">${ico('clock')}Next 48 hours<span class="spacer">median · ± spread</span></div>
    <div class="hscroll" data-keep-scroll="hourly">${cells.join('')}</div></div>`;
}
function sunEventIcon(rise) {
  return `<svg class="wx" viewBox="0 0 64 64" aria-hidden="true"><clipPath id="hz${rise ? 'r' : 's'}"><rect x="0" y="0" width="64" height="42"/></clipPath><g clip-path="url(#hz${rise ? 'r' : 's'})">${SUN(32, 42, 11)}</g><line x1="8" y1="44" x2="56" y2="44" stroke="#fff" stroke-width="3" stroke-linecap="round"/><path d="M32 ${rise ? '58 v-8 m-5 4 l5 -5 l5 5' : '50 v8 m-5 -4 l5 5 l5 -5'}" fill="none" stroke="#fff" stroke-width="2.5" stroke-linecap="round" stroke-linejoin="round"/></svg>`;
}

/* ---------- compare chart */
const RANGES = [[24, '24h'], [48, '48h'], [72, '3 days'], [168, '7 days'], [240, '10 days']];
function compareHTML(M) {
  const ui = state.ui;
  const metricSeg = Object.entries(METRICS).map(([k, m]) => `<button class="${ui.metric === k ? 'is-on' : ''}" data-action="metric" data-v="${k}">${m.label}</button>`).join('');
  const rangeSeg = RANGES.map(([h, l]) => `<button class="${ui.range === h ? 'is-on' : ''}" data-action="range" data-v="${h}">${l}</button>`).join('');
  const chips = M.active.map((s) => {
    const cls = ui.focus ? (ui.focus === s.id ? ' is-focus' : ' is-dim') : '';
    return `<button class="chip${cls}" data-action="focus" data-v="${s.id}"><span class="swatch${s.dash ? ' swatch--dash' : ''}" style="background:${s.color};color:${s.color}"></span>${esc(s.name)}</button>`;
  }).join('') + `<span class="chip" style="pointer-events:none"><span class="swatch" style="background:#fff"></span>Median</span>`;
  return `<div class="card" id="compareCard"><div class="card__title">${ico('lines')}Model comparison<span class="spacer">drag to inspect</span></div>
    <div class="controls"><div class="seg" data-keep-scroll="metricSeg">${metricSeg}</div><div class="seg">${rangeSeg}</div></div>
    <div class="chart" id="mainChart"></div>
    <div class="chips">${chips}</div>
    <div class="readout" id="mainReadout"></div>
    <p class="insight" id="mainInsight"></p></div>`;
}

function rangeIdx(M) { return [0, Math.min(M.grid.length - 1, state.ui.range)]; }

function drawMainChart() {
  const M = state.model, el = $('#mainChart');
  if (!M || !el) return;
  const [i0, i1] = rangeIdx(M);
  const metric = METRICS[state.ui.metric];
  state.ui.scrub = clamp(state.ui.scrub, i0, i1);
  drawChart(el, M, {
    i0, i1, metric, focus: state.ui.focus, height: 220, scrub: state.ui.scrub,
    onScrub: (i) => { state.ui.scrub = i; $('#mainReadout').innerHTML = readoutHTML(M, i, metric); },
  });
  $('#mainReadout').innerHTML = readoutHTML(M, state.ui.scrub, metric);
  $('#mainInsight').innerHTML = insight(M, i0, i1, metric);
}

function niceTicks(lo, hi, count = 4) {
  if (!isFinite(lo) || !isFinite(hi)) return { lo: 0, hi: 1, ticks: [0, 1] };
  if (hi - lo < 1e-6) { hi = lo + 1; lo = lo - 1; }
  const raw = (hi - lo) / count;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const step = [1, 2, 2.5, 5, 10].map((m) => m * mag).find((s) => s >= raw) || 10 * mag;
  const a = Math.floor(lo / step) * step, b = Math.ceil(hi / step) * step;
  const ticks = [];
  for (let v = a; v <= b + step / 2; v += step) ticks.push(+v.toFixed(6));
  return { lo: a, hi: b, ticks, step };
}

function drawChart(el, M, o) {
  const W = Math.max(260, el.clientWidth || 320), H = o.height || 220;
  const m = { l: 32, r: 6, t: 20, b: 22 };
  const key = o.metric.key, conv = o.metric.conv;
  const ids = M.active.map((s) => s.id);
  const t0 = M.grid[o.i0], t1 = M.grid[o.i1];
  const span = Math.max(HOUR, t1 - t0);
  const X = (t) => m.l + ((t - t0) / span) * (W - m.l - m.r);

  let lo = Infinity, hi = -Infinity;
  for (const id of ids) for (let i = o.i0; i <= o.i1; i++) {
    const r = M.series[id][i]; if (r && isNum(r[key])) { const v = conv(r[key]); lo = Math.min(lo, v); hi = Math.max(hi, v); }
  }
  if (o.metric.fixed) { lo = o.metric.fixed[0]; hi = o.metric.fixed[1]; }
  if (o.metric.min0) lo = 0;
  if (!isFinite(lo)) { el.innerHTML = `<p class="muted small" style="padding:30px 0;text-align:center">No ${esc(o.metric.label.toLowerCase())} data from the selected sources for this period.</p>`; return; }
  const minSpan = key === 'precip' ? (imperial() ? 0.04 : 1) : key === 'snow' ? (imperial() ? 0.4 : 1) : 5;
  if (o.metric.min0 && hi - lo < minSpan) hi = lo + minSpan;
  const nt = o.metric.fixed ? { lo, hi, ticks: [0, 25, 50, 75, 100] } : niceTicks(lo, hi, 4);
  const Y = (v) => m.t + (1 - (v - nt.lo) / (nt.hi - nt.lo || 1)) * (H - m.t - m.b);

  let svg = '';
  // horizontal grid + y labels
  nt.ticks.forEach((v) => {
    const y = Y(v).toFixed(1);
    svg += `<line x1="${m.l}" x2="${W - m.r}" y1="${y}" y2="${y}" stroke="rgba(255,255,255,0.09)" stroke-width="1"/>`;
    const lab = key === 'precip' && imperial() ? v.toFixed(2).replace(/^0/, '') : key === 'frz' ? (v >= 1000 ? (v / 1000).toFixed(v % 1000 ? 1 : 0) + 'k' : v) : Math.round(v * 10) / 10;
    svg += `<text x="${m.l - 6}" y="${+y + 3.5}" text-anchor="end">${lab}${o.metric.unit() === '°' ? '°' : ''}</text>`;
  });
  // day separators & labels, hour ticks
  const hours = o.i1 - o.i0;
  const tickEvery = hours <= 50 ? 6 : hours <= 80 ? 12 : 0;
  for (let i = o.i0; i <= o.i1; i++) {
    const t = M.grid[i], lh = localHour(t), x = X(t).toFixed(1);
    if (lh === 0 && i > o.i0) {
      svg += `<line x1="${x}" x2="${x}" y1="${m.t - 14}" y2="${H - m.b}" stroke="rgba(255,255,255,0.16)" stroke-width="1"/>`;
      if (X(t) < W - 24 && X(t) > m.l + 36) svg += `<text class="day" x="${+x + 4}" y="${m.t - 6}">${dayShort(dateKey(t))}</text>`;
    } else if (tickEvery && lh % tickEvery === 0 && lh !== 0 && X(t) > m.l + 12 && X(t) < W - 14) {
      svg += `<text x="${x}" y="${H - 6}" text-anchor="middle">${hourLabel(t)}</text>`;
      svg += `<line x1="${x}" x2="${x}" y1="${H - m.b}" y2="${H - m.b + 3}" stroke="rgba(255,255,255,0.3)"/>`;
    }
  }
  svg += `<text class="day" x="${m.l + 2}" y="${m.t - 6}">${o.i0 === 0 ? 'Now' : dayShort(dateKey(t0))}</text>`;
  svg += `<line x1="${m.l}" x2="${W - m.r}" y1="${H - m.b}" y2="${H - m.b}" stroke="rgba(255,255,255,0.28)"/>`;

  // spread band (min–max across sources)
  let topPts = [], botPts = [];
  const flush = () => {
    if (topPts.length > 1) svg += `<path d="M${topPts.join(' L')} L${botPts.reverse().join(' L')} Z" fill="rgba(255,255,255,0.10)"/>`;
    topPts = []; botPts = [];
  };
  for (let i = o.i0; i <= o.i1; i++) {
    const s = M.stat(i, key);
    if (s && s.n >= 2) {
      const x = X(M.grid[i]).toFixed(1);
      topPts.push(`${x},${Y(conv(s.max)).toFixed(1)}`);
      botPts.push(`${x},${Y(conv(s.min)).toFixed(1)}`);
    } else flush();
  }
  flush();

  // series lines
  const pathFor = (id) => {
    let d = '', lastT = null;
    for (let i = o.i0; i <= o.i1; i++) {
      const r = M.series[id][i];
      if (!r || !isNum(r[key])) continue;
      const t = M.grid[i];
      d += `${lastT == null || t - lastT > 6.5 * HOUR ? 'M' : 'L'}${X(t).toFixed(1)},${Y(conv(r[key])).toFixed(1)}`;
      lastT = t;
    }
    return d;
  };
  const order = [...M.active].sort((a, b) => (a.id === o.focus) - (b.id === o.focus));
  for (const s of order) {
    const d = pathFor(s.id);
    if (!d) continue;
    const dim = o.focus && o.focus !== s.id;
    svg += `<path d="${d}" fill="none" stroke="${s.color}" stroke-width="${o.focus === s.id ? 3 : 1.75}" stroke-linejoin="round" stroke-linecap="round" ${s.dash ? 'stroke-dasharray="5 4"' : ''} opacity="${dim ? 0.22 : 0.95}"/>`;
  }
  // median line
  let md = '', lastT = null;
  for (let i = o.i0; i <= o.i1; i++) {
    const s = M.stat(i, key); if (!s) continue;
    const t = M.grid[i];
    md += `${lastT == null || t - lastT > 6.5 * HOUR ? 'M' : 'L'}${X(t).toFixed(1)},${Y(conv(s.med)).toFixed(1)}`;
    lastT = t;
  }
  if (md) svg += `<path d="${md}" fill="none" stroke="rgba(0,0,0,0.35)" stroke-width="5" stroke-linejoin="round"/><path d="${md}" fill="none" stroke="#fff" stroke-width="2.5" stroke-linejoin="round" stroke-linecap="round"/>`;

  el.innerHTML = `<svg viewBox="0 0 ${W} ${H}" height="${H}" role="img" aria-label="${esc(o.metric.label)} from each source over time">${svg}<g class="xh"></g><rect x="${m.l}" y="0" width="${W - m.l - m.r}" height="${H}" fill="transparent"/></svg>`;
  const xh = el.querySelector('.xh');
  const svgEl = el.querySelector('svg');

  const drawXH = (i) => {
    const t = M.grid[i], x = X(t).toFixed(1);
    let g = `<line x1="${x}" x2="${x}" y1="${m.t - 4}" y2="${H - m.b}" stroke="rgba(255,255,255,0.6)" stroke-width="1"/>`;
    for (const s of M.active) {
      const r = M.series[s.id][i];
      if (!r || !isNum(r[key])) continue;
      if (o.focus && o.focus !== s.id) continue;
      g += `<circle cx="${x}" cy="${Y(conv(r[key])).toFixed(1)}" r="4" fill="${s.color}" stroke="rgba(10,18,34,0.9)" stroke-width="2"/>`;
    }
    const st = M.stat(i, key);
    if (st) g += `<circle cx="${x}" cy="${Y(conv(st.med)).toFixed(1)}" r="5" fill="#fff" stroke="rgba(10,18,34,0.9)" stroke-width="2"/>`;
    xh.innerHTML = g;
  };
  const pick = (ev) => {
    const r = svgEl.getBoundingClientRect();
    const px = ((ev.clientX - r.left) / r.width) * W;
    const t = t0 + ((px - m.l) / (W - m.l - m.r)) * span;
    let best = o.i0, bd = Infinity;
    for (let i = o.i0; i <= o.i1; i++) { const d = Math.abs(M.grid[i] - t); if (d < bd) { bd = d; best = i; } }
    return best;
  };
  const move = (ev) => { const i = pick(ev); drawXH(i); o.onScrub && o.onScrub(i); };
  svgEl.addEventListener('pointerdown', move);
  svgEl.addEventListener('pointermove', (ev) => { if (ev.pointerType === 'mouse' || ev.buttons || ev.pressure > 0) move(ev); });
  drawXH(clamp(o.scrub ?? o.i0, o.i0, o.i1));
}

function readoutHTML(M, i, metric) {
  const t = M.grid[i];
  if (t == null) return '';
  const key = metric.key, st = M.stat(i, key);
  const rows = M.active.map((s) => ({ s, v: M.series[s.id][i]?.[key] }))
    .sort((a, b) => (isNum(b.v) ? b.v : -1e9) - (isNum(a.v) ? a.v : -1e9));
  const when = i === 0 ? 'Now' : whenLabel(t);
  const head = st ? `Median <b>${metric.fmt(st.med)}</b>${st.n > 1 ? ` · spread ${metric.d(st.max - st.min)}` : ''}` : 'No data';
  return `<div class="readout__head"><b>${when}</b><span class="muted">${head}</span></div>
    <div class="readout__grid">${rows.map(({ s, v }) => `<div class="readout__row${isNum(v) ? '' : ' is-none'}"><span class="swatch${s.dash ? ' swatch--dash' : ''}" style="background:${s.color};color:${s.color}"></span><span class="n">${esc(s.name)}</span><b>${isNum(v) ? metric.fmt(v) : '—'}</b></div>`).join('')}</div>`;
}

function insight(M, i0, i1, metric) {
  const key = metric.key;
  let best = null;
  for (let i = i0; i <= i1; i++) {
    const st = M.stat(i, key);
    if (st && st.n >= 3 && (!best || st.max - st.min > best.sp)) best = { i, sp: st.max - st.min };
  }
  if (!best || best.sp <= 0) return '';
  let hiS = null, loS = null;
  for (const s of M.active) {
    const v = M.series[s.id][best.i]?.[key];
    if (!isNum(v)) continue;
    if (!hiS || v > hiS.v) hiS = { s, v };
    if (!loS || v < loS.v) loS = { s, v };
  }
  const t = M.grid[best.i];
  // overall agreement: average spread across the range
  let tot = 0, n = 0;
  for (let i = i0; i <= i1; i++) { const st = M.stat(i, key); if (st && st.n >= 3) { tot += st.max - st.min; n++; } }
  const avg = n ? tot / n : 0;
  return `Biggest disagreement: <b>${whenLabel(t)}</b> — ${esc(hiS.s.name)} says ${metric.fmt(hiS.v)}, ${esc(loS.s.name)} says ${metric.fmt(loS.v)}. Typical spread over this period: ${metric.d(avg)}.`;
}

/* ---------- heat grid (source × hour) */
function gridHTML(M) {
  const ui = state.ui, metric = METRICS[ui.metric], key = metric.key;
  const [i0, i1] = rangeIdx(M);
  const step = i1 - i0 <= 72 ? 1 : i1 - i0 <= 168 ? 3 : 6;
  const cols = [];
  for (let i = i0; i <= i1; i += step) cols.push(i);
  const delta = ui.gridMode === 'delta';
  // scale
  let maxAbs = 0, mean = 0, mn = Infinity, mx = -Infinity, cnt = 0;
  for (const i of cols) {
    const st = M.stat(i, key); if (!st) continue;
    mean += st.med; cnt++;
    for (const s of M.active) {
      const v = M.series[s.id][i]?.[key]; if (!isNum(v)) continue;
      maxAbs = Math.max(maxAbs, Math.abs(v - st.med)); mn = Math.min(mn, v); mx = Math.max(mx, v);
    }
  }
  mean = cnt ? mean / cnt : 0;
  const minScale = { temp: 2, feels: 2, pop: 20, precip: 1, snow: 1, frz: 300, wind: 8, gust: 8, cloud: 20, rh: 10 }[key] || 1;
  const devMax = Math.max(Math.max(Math.abs(mx - mean), Math.abs(mn - mean)), minScale);
  maxAbs = Math.max(maxAbs, minScale);
  const blue = '51,140,237', red = '235,98,99';
  const cellColor = (v, med) => {
    if (delta) { const d = v - med; const a = Math.abs(d) < 1e-9 ? 0 : 0.18 + Math.min(1, Math.abs(d) / maxAbs) * 0.72; return `rgba(${d >= 0 ? red : blue},${a.toFixed(2)})`; }
    if (metric.seq) { const a = Math.min(1, (v - (metric.fixed ? 0 : 0)) / Math.max(mx, minScale)) * 0.85; return `rgba(${blue},${Math.max(0.04, a).toFixed(2)})`; }
    const d = v - mean; const a = Math.min(1, Math.abs(d) / devMax) * 0.8; return `rgba(${d >= 0 ? red : blue},${a.toFixed(2)})`;
  };
  const fmtCell = (v, med) => {
    if (key === 'frz') { const x = U.elev(delta ? v - med : v); const t = (Math.abs(x) / 1000).toFixed(1) + 'k'; return delta ? (Math.abs(x) < 50 ? '0' : (x > 0 ? '+' : '−') + t) : t; }
    if (!delta) return metric.fmt(v).replace(/%$/, '');
    const d = v - med;
    const s = metric.d(Math.abs(d)).replace(/[%°]$/, '');
    return (Math.abs(+s.replace(/[^\d.]/g, '')) < 0.5 || s === '0') ? '0' : (d > 0 ? '+' : '−') + s;
  };
  // header rows
  let dayRow = '<th class="src"></th>', hourRow = '<th class="src"></th>';
  let curDay = null, span = 0;
  const dayCells = [];
  cols.forEach((i) => {
    const k = dateKey(M.grid[i]);
    if (k !== curDay) { if (curDay) dayCells.push([curDay, span]); curDay = k; span = 0; }
    span++;
  });
  if (curDay) dayCells.push([curDay, span]);
  dayRow += dayCells.map(([k, n]) => `<th colspan="${n}">${n >= 2 ? (k === M.todayKey ? 'Today' : dayShort(k)) : ''}</th>`).join('');
  hourRow += cols.map((i) => `<th>${i === 0 ? 'Now' : hourLabel(M.grid[i])}</th>`).join('');

  const consRow = `<tr class="cons"><th class="src">Median</th>${cols.map((i) => { const st = M.stat(i, key); return st ? `<td>${key === 'frz' ? (U.elev(st.med) / 1000).toFixed(1) + 'k' : metric.fmt(st.med).replace(/%$/, '')}</td>` : '<td class="na">—</td>'; }).join('')}</tr>`;
  const rows = M.active.map((s) => `<tr><th class="src"><span class="swatch${s.dash ? ' swatch--dash' : ''}" style="background:${s.color};color:${s.color};width:10px;margin-right:6px;vertical-align:middle"></span>${esc(s.name)}</th>${cols.map((i) => {
    const v = M.series[s.id][i]?.[key]; const st = M.stat(i, key);
    if (!isNum(v) || !st) return '<td class="na">·</td>';
    const col = cellColor(v, st.med);
    return `<td style="background-image:linear-gradient(${col},${col})">${fmtCell(v, st.med)}</td>`;
  }).join('')}</tr>`).join('');

  const legend = delta
    ? `<div class="legend-scale"><span>Colder / less</span><span class="bar" style="background:linear-gradient(90deg,rgba(${blue},.85),rgba(255,255,255,.06),rgba(${red},.85))"></span><span>Warmer / more</span></div>`
    : metric.seq
      ? `<div class="legend-scale"><span>0</span><span class="bar" style="background:linear-gradient(90deg,rgba(${blue},.04),rgba(${blue},.85))"></span><span>${metric.fmt(Math.max(mx, minScale))}</span></div>`
      : `<div class="legend-scale"><span>Below avg</span><span class="bar" style="background:linear-gradient(90deg,rgba(${blue},.8),rgba(255,255,255,.06),rgba(${red},.8))"></span><span>Above avg</span></div>`;

  return `<div class="card"><div class="card__title">${ico('grid')}Source by source · ${esc(metric.label)}<span class="spacer">${esc(metric.unit())}</span></div>
    <div class="controls"><div class="seg"><button class="${!delta ? 'is-on' : ''}" data-action="gridmode" data-v="val">Values</button><button class="${delta ? 'is-on' : ''}" data-action="gridmode" data-v="delta">Difference from median</button></div></div>
    <div class="grid-wrap" data-keep-scroll="grid"><table class="heat"><thead><tr class="days">${dayRow}</tr><tr>${hourRow}</tr></thead><tbody>${consRow}${rows}</tbody></table></div>
    ${legend}</div>`;
}

/* ---------- 10-day */
const TSTOPS = [[-20, '#8f7cf7'], [-8, '#5b8def'], [0, '#46b7f0'], [8, '#4fd1b0'], [15, '#a8d86a'], [21, '#f5c542'], [27, '#f39a3d'], [33, '#ef5d4b'], [40, '#c2304b']];
function hexToRgb(h) { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; }
function tempColor(c) {
  if (c <= TSTOPS[0][0]) return TSTOPS[0][1];
  for (let i = 1; i < TSTOPS.length; i++) {
    if (c <= TSTOPS[i][0]) {
      const [a, ca] = TSTOPS[i - 1], [b, cb] = TSTOPS[i];
      const f = (c - a) / (b - a), A = hexToRgb(ca), B = hexToRgb(cb);
      return `rgb(${A.map((v, j) => Math.round(v + (B[j] - v) * f)).join(',')})`;
    }
  }
  return TSTOPS[TSTOPS.length - 1][1];
}
function tempGradient(lo, hi) {
  const stops = [];
  const n = 8;
  for (let k = 0; k <= n; k++) { const c = lo + ((hi - lo) * k) / n; stops.push(`${tempColor(c)} ${(k / n) * 100}%`); }
  return `linear-gradient(90deg, ${stops.join(',')})`;
}
function agreement(d) {
  if (d.n < 2 || !isNum(d.hiMax)) return null;
  const sp = Math.max(d.hiMax - d.hiMin, isNum(d.loMax) ? d.loMax - d.loMin : 0);
  const pm = Math.round(U.tdelta(sp) / 2);
  return { pm, cls: sp <= 2.5 ? 'good' : sp <= 5 ? 'warn' : 'bad' };
}
function dailyHTML(M) {
  if (!M.days.length) return '';
  const all = [];
  M.days.forEach((d) => { [d.lo, d.hi, d.loMin, d.hiMax].forEach((v) => isNum(v) && all.push(v)); });
  const gmin = Math.min(...all), gmax = Math.max(...all);
  const P = (v) => ((v - gmin) / (gmax - gmin || 1)) * 100;
  const grad = tempGradient(gmin, gmax);
  const cur = state.data.base?.current?.temp;
  const rows = M.days.map((d, n) => {
    const ag = agreement(d);
    const L = P(d.lo), R = P(d.hi), w = Math.max(2, R - L);
    const bg = `background-image:${grad};background-size:${(100 / w) * 100}% 100%;background-position:${w >= 100 ? 0 : (L / (100 - w)) * 100}% 0`;
    const spreadL = P(isNum(d.loMin) ? d.loMin : d.lo), spreadR = P(isNum(d.hiMax) ? d.hiMax : d.hi);
    const dot = n === 0 && isNum(cur) && cur >= gmin && cur <= gmax ? `<i class="range__dot" style="left:${P(cur)}%"></i>` : '';
    return `<button class="day" data-action="day" data-v="${d.date}">
      <span><span class="day__name">${n === 0 ? 'Today' : dayShort(d.date)}</span>${ag ? `<span class="agree agree--${ag.cls}">±${ag.pm}° · ${d.n}</span>` : ''}</span>
      <span class="day__icon">${wxIcon(d.code, true)}</span>
      <span class="day__pop">${isNum(d.snow) && d.snow >= 0.5 ? `<span class="day__snow">${fSnow(d.snow, true)}</span>` : isNum(d.pop) && d.pop >= 20 ? Math.round(d.pop / 10) * 10 + '%' : ''}</span>
      <span class="day__lo tnum">${fT(d.lo)}</span>
      <span class="range"><span class="range__track"></span><span class="range__spread" style="left:${spreadL}%;width:${Math.max(1, spreadR - spreadL)}%"></span><span class="range__bar" style="left:${L}%;width:${w}%;${bg}"></span>${dot}</span>
      <span class="day__hi tnum">${fT(d.hi)}</span>
      <span class="day__chev"><svg viewBox="0 0 24 24" width="14" height="14" aria-hidden="true"><path d="M9 6l6 6-6 6" fill="none" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg></span>
    </button>`;
  }).join('');
  return `<div class="card"><div class="card__title">${ico('cal')}${M.days.length}-day forecast<span class="spacer">tap a day</span></div>${rows}
    <p class="hint" style="margin:10px 0 0">Bars show the median low–high${M.weighted ? ' (leaning toward the models that have been most accurate here)' : ''}; the faint band shows the full range across sources. <span class="agree--good">±2°</span> = sources agree, <span class="agree--warn">±4°</span> = some doubt, <span class="agree--bad">±6°</span> = low confidence. Snow amounts (light blue) are the median of sources that forecast snow. The second number is how many sources reach that day.</p></div>`;
}

/* ---------- day sheet */
function renderDaySheet(date) {
  const M = state.model; if (!M) return;
  const d = M.days.find((x) => x.date === date);
  if (!d) return;
  $('#dayTitle').textContent = dayLong(date);
  const rows = M.active.map((s) => ({ s, x: M.daily[s.id][date] })).filter((r) => r.x);
  const his = rows.map((r) => r.x.hi).filter(isNum), los = rows.map((r) => r.x.lo).filter(isNum);
  const hiMax = his.length ? Math.max(...his) : null, loMin = los.length ? Math.min(...los) : null;
  const showSnow = rows.some((r) => isNum(r.x.snow) && r.x.snow >= 0.1);
  const tbl = `<table class="dtable"><thead><tr><th>Source</th><th></th><th>High</th><th>Low</th><th>Chance</th><th>${U.precipU()}</th>${showSnow ? '<th>Snow</th>' : ''}</tr></thead><tbody>
    ${rows.map(({ s, x }) => `<tr><td><span class="nm"><span class="swatch${s.dash ? ' swatch--dash' : ''}" style="background:${s.color};color:${s.color};width:12px"></span>${esc(s.name)}</span></td>
      <td>${x.code != null ? wxIcon(x.code, true) : ''}</td>
      <td class="${his.length > 1 && x.hi === hiMax ? 'hi-max' : ''}">${fT(x.hi)}</td><td class="${los.length > 1 && x.lo === loMin ? 'lo-min' : ''}">${fT(x.lo)}</td>
      <td>${fPct(x.pop)}</td><td>${fPrecip(x.precip)}</td>${showSnow ? `<td>${fSnow(x.snow)}</td>` : ''}</tr>`).join('')}
    <tr class="cons"><td>Median</td><td>${wxIcon(d.code, true)}</td><td>${fT(d.hi)}</td><td>${fT(d.lo)}</td><td>${fPct(d.pop)}</td><td>${fPrecip(d.precip)}</td>${showSnow ? `<td>${fSnow(d.snow)}</td>` : ''}</tr>
    ${his.length > 1 ? `<tr class="spread"><td>Spread</td><td></td><td>${Math.round(U.tdelta(d.hiMax - d.hiMin))}°</td><td>${isNum(d.loMax) ? Math.round(U.tdelta(d.loMax - d.loMin)) + '°' : '—'}</td><td></td><td></td>${showSnow ? '<td></td>' : ''}</tr>` : ''}
    </tbody></table>`;
  const i0 = M.grid.findIndex((t) => dateKey(t) === date);
  let i1 = -1; M.grid.forEach((t, i) => { if (dateKey(t) === date) i1 = i; });
  const mSeg = ['temp', 'pop', 'precip', 'snow', 'frz', 'wind'].map((k) => `<button class="${state.ui.dayMetric === k ? 'is-on' : ''}" data-action="daymetric" data-v="${k}">${METRICS[k].label}</button>`).join('');
  const nws = rows.find((r) => r.s.id === 'nws')?.x?.texts;
  const sun = d.sun;
  const ag = agreement(d);
  const sumLine = `${condLabel(d.code)} · high ${fT(d.hi)}, low ${fT(d.lo)}${isNum(d.pop) ? ` · ${Math.round(d.pop)}% chance of precipitation` : ''}. ${d.n} source${d.n === 1 ? '' : 's'} reach this day${ag ? `; highs vary by ${Math.round(U.tdelta(d.hiMax - d.hiMin))}°` : ''}.`;
  $('#dayBody').innerHTML = `
    <p class="muted" style="font-size:15px;line-height:1.45;margin-bottom:14px">${esc(sumLine)}</p>
    <div class="card">${tbl}</div>
    ${i0 >= 0 && i1 > i0 ? `<div class="card"><div class="card__title">${ico('lines')}Hour by hour</div><div class="controls"><div class="seg">${mSeg}</div></div><div class="chart" id="dayChart"></div><div class="readout" id="dayReadout"></div></div>` : ''}
    ${sun && sun.rise ? `<div class="card"><div class="card__title">${ico('sun')}Sun</div><p style="font-size:15px">Sunrise <b>${clockLabel(sun.rise)}</b> · Sunset <b>${clockLabel(sun.set)}</b>${isNum(sun.daylight) ? ` · ${fmtDur(sun.daylight)} of daylight` : ''}${isNum(sun.uvMax) ? ` · UV max ${Math.round(sun.uvMax)}` : ''}</p></div>` : ''}
    ${nws && nws.length ? `<div class="card"><div class="card__title">${ico('text')}NWS forecaster text</div><div class="nws-text">${nws.map((x) => `<b>${esc(x.name)}</b>${esc(x.detail)}`).join('')}</div></div>` : ''}`;
  if (i0 >= 0 && i1 > i0) {
    const el = $('#dayChart'), metric = METRICS[state.ui.dayMetric];
    const ro = $('#dayReadout');
    const start = date === M.todayKey ? i0 : Math.min(i1, i0 + 14);
    drawChart(el, M, { i0, i1, metric, height: 190, scrub: start, onScrub: (i) => { ro.innerHTML = readoutHTML(M, i, metric); } });
    ro.innerHTML = readoutHTML(M, start, metric);
  }
}
function fmtDur(sec) { const h = Math.floor(sec / 3600), m = Math.round((sec % 3600) / 60); return `${h}h ${m}m`; }

/* ---------- detail tiles */
function tilesHTML(M) {
  const D = state.data, b = D.base, cur = b?.current;
  if (!b || !cur) return '';
  const nowH = M.baseAt(0) || {};
  const out = [];

  // wind
  if (isNum(cur.wind)) {
    const dir = cur.dir ?? 0;
    const ticks = Array.from({ length: 36 }, (_, k) => { const a = (k * 10 * Math.PI) / 180; const r1 = k % 9 === 0 ? 40 : 44; return `<line x1="${55 + Math.sin(a) * r1}" y1="${55 - Math.cos(a) * r1}" x2="${55 + Math.sin(a) * 48}" y2="${55 - Math.cos(a) * 48}" stroke="rgba(255,255,255,${k % 9 === 0 ? 0.7 : 0.25})" stroke-width="${k % 9 === 0 ? 2 : 1}"/>`; }).join('');
    const labels = [['N', 55, 18], ['E', 93, 59], ['S', 55, 99], ['W', 17, 59]].map(([l, x, y]) => `<text x="${x}" y="${y}" text-anchor="middle" font-size="10" font-weight="600" fill="rgba(255,255,255,.6)">${l}</text>`).join('');
    const compass = `<svg class="compass" viewBox="0 0 110 110" aria-hidden="true">${ticks}${labels}
      <g transform="rotate(${dir + 180} 55 55)"><line x1="55" y1="86" x2="55" y2="28" stroke="#fff" stroke-width="2.5" stroke-linecap="round"/><path d="M55 22 l-6 10 h12z" fill="#fff"/><circle cx="55" cy="88" r="3.5" fill="none" stroke="#fff" stroke-width="2"/></g>
      <circle cx="55" cy="55" r="19" fill="rgba(16,26,46,.9)"/><text x="55" y="56" text-anchor="middle" font-size="15" font-weight="600" fill="#fff">${fWind(cur.wind)}</text><text x="55" y="67" text-anchor="middle" font-size="8.5" fill="rgba(255,255,255,.6)">${U.windU()}</text></svg>`;
    out.push(`<div class="card"><div class="card__title">${ico('wind')}Wind</div>${compass}
      <div class="tile__note">From the ${degToCard(dir)}${isNum(cur.gust) ? `, gusts to ${fWind(cur.gust)} ${U.windU()}` : ''}.</div></div>`);
  }
  // feels like
  if (isNum(cur.feels)) {
    const diff = cur.feels - cur.temp;
    const why = Math.abs(diff) < 1 ? 'Similar to the actual temperature.' : diff < 0 ? 'Wind is making it feel colder.' : 'Humidity is making it feel warmer.';
    out.push(`<div class="card"><div class="card__title">${ico('therm')}Feels like</div><div class="tile__value tnum">${fT(cur.feels)}</div>
      <div class="tile__note">${why} ${M.active.length > 1 ? `Sources range ${fT(M.stat(0, 'feels')?.min)}–${fT(M.stat(0, 'feels')?.max)}.` : ''}</div></div>`);
  }
  // humidity
  if (isNum(cur.rh)) {
    out.push(`<div class="card"><div class="card__title">${ico('drop')}Humidity</div><div class="tile__value tnum">${Math.round(cur.rh)}%</div>
      <div class="tile__note">${isNum(cur.dew) ? `The dew point is ${fT(cur.dew)} right now.${cur.dew >= 18 ? ' Muggy.' : cur.dew <= 0 ? ' Dry air.' : ''}` : ''}</div></div>`);
  }
  // pressure
  if (isNum(cur.pres)) {
    const fut = M.baseAt(Math.min(3, M.grid.length - 1))?.pres;
    const tr = isNum(fut) ? fut - cur.pres : 0;
    const trend = tr > 0.8 ? 'Rising' : tr < -0.8 ? 'Falling' : 'Steady';
    const pv = U.pres(cur.pres);
    out.push(`<div class="card"><div class="card__title">${ico('gauge')}Pressure</div><div class="tile__value tnum">${imperial() ? pv.toFixed(2) : Math.round(pv)}<small>${U.presU()}</small></div>
      <div class="tile__label">${trend === 'Rising' ? '↗' : trend === 'Falling' ? '↘' : '→'} ${trend}</div>
      <div class="tile__note">${trend === 'Falling' ? 'Falling pressure often brings unsettled weather.' : trend === 'Rising' ? 'Rising pressure usually means improving weather.' : 'No big change in the next 3 hours.'}</div></div>`);
  }
  // UV
  const uvNow = nowH.uv;
  if (isNum(uvNow)) {
    const cat = uvNow < 3 ? 'Low' : uvNow < 6 ? 'Moderate' : uvNow < 8 ? 'High' : uvNow < 11 ? 'Very High' : 'Extreme';
    const todayHours = (b.hourly || []).filter((h) => dateKey(h.t) === M.todayKey && isNum(h.uv));
    const peak = todayHours.reduce((a, h) => (!a || h.uv > a.uv ? h : a), null);
    out.push(`<div class="card"><div class="card__title">${ico('sun')}UV index</div><div class="tile__value tnum">${Math.round(uvNow)}</div><div class="tile__label">${cat}</div>
      <div class="meter meter--uv"><i style="left:${clamp(uvNow / 11, 0, 1) * 100}%"></i></div>
      <div class="tile__note">${peak && peak.uv >= 1 ? `Peaks at ${Math.round(peak.uv)} around ${hourLabel(peak.t)}.` : 'Low for the rest of the day.'}${peak && peak.uv >= 3 ? ' Use sun protection.' : ''}</div></div>`);
  }
  // visibility
  if (isNum(nowH.vis)) {
    const km = nowH.vis / 1000;
    const v = U.vis(km);
    const note = km >= 16 ? 'Perfectly clear view.' : km >= 8 ? 'Good visibility.' : km >= 2 ? 'Haze is reducing visibility.' : 'Fog — visibility is poor.';
    out.push(`<div class="card"><div class="card__title">${ico('eye')}Visibility</div><div class="tile__value tnum">${v >= 10 ? Math.round(v) : v.toFixed(1)}<small>${U.visU()}</small></div><div class="tile__note">${note}</div></div>`);
  }
  // AQI
  const aq = D.aq;
  if (aq && isNum(aq.us_aqi)) {
    const a = aq.us_aqi;
    const [cat, col] = a <= 50 ? ['Good', 'var(--good)'] : a <= 100 ? ['Moderate', 'var(--warn)'] : a <= 150 ? ['Unhealthy for sensitive groups', 'var(--serious)'] : a <= 200 ? ['Unhealthy', 'var(--critical)'] : a <= 300 ? ['Very unhealthy', 'var(--critical)'] : ['Hazardous', 'var(--critical)'];
    out.push(`<div class="card"><div class="card__title">${ico('leaf')}Air quality</div><div class="tile__value tnum">${Math.round(a)}</div>
      <div class="status" style="font-size:14px"><i style="background:${col}"></i>${cat}</div>
      <div class="meter meter--aqi"><i style="left:${clamp(a / 300, 0, 1) * 100}%"></i></div>
      <div class="tile__note">PM2.5 ${isNum(aq.pm2_5) ? Math.round(aq.pm2_5) : '—'} µg/m³ · Ozone ${isNum(aq.ozone) ? Math.round(aq.ozone) : '—'} µg/m³</div></div>`);
  }
  // moon
  const mi = moonInfo(Date.now());
  out.push(`<div class="card"><div class="card__title">${ico('moon')}Moon</div>
    <div style="display:flex;align-items:center;gap:12px">${moonSVG(mi.p, state.place.lat < 0)}<div><div class="tile__label">${mi.name}</div><div class="muted small">${Math.round(mi.illum * 100)}% illuminated</div></div></div>
    <div class="tile__note">Next full moon ${dtf({ month: 'short', day: 'numeric' }).format(mi.nextFull)}${Math.abs(mi.nextNew - mi.nextFull) > 0 ? ` · new moon ${dtf({ month: 'short', day: 'numeric' }).format(mi.nextNew)}` : ''}</div></div>`);

  // sun (wide)
  const today = M.sun[M.todayKey], yest = M.sun[addDays(M.todayKey, -1)];
  let sunTile = '';
  if (today && today.rise && today.set) {
    const now = Date.now();
    const f = clamp((now - today.rise) / (today.set - today.rise), 0, 1);
    const up = now > today.rise && now < today.set;
    const X = (t) => 20 + 260 * t, Yc = (t) => 74 - 58 * Math.sin(Math.PI * t);
    let path = '', done = '';
    for (let k = 0; k <= 40; k++) { const t = k / 40; path += `${k ? 'L' : 'M'}${X(t).toFixed(1)},${Yc(t).toFixed(1)}`; if (t <= f) done += `${k ? 'L' : 'M'}${X(t).toFixed(1)},${Yc(t).toFixed(1)}`; }
    const delta = yest && isNum(yest.daylight) && isNum(today.daylight) ? today.daylight - yest.daylight : null;
    const dTxt = delta == null ? '' : ` · ${delta >= 0 ? '+' : '−'}${Math.floor(Math.abs(delta) / 60)}m ${Math.round(Math.abs(delta) % 60)}s vs yesterday`;
    sunTile = `<div class="card card--wide"><div class="card__title">${ico('sun')}Sun</div>
      <svg viewBox="0 0 300 92" style="width:100%;display:block" aria-hidden="true">
        <line x1="8" x2="292" y1="74" y2="74" stroke="rgba(255,255,255,.3)"/>
        <path d="${path}" fill="none" stroke="rgba(255,255,255,.25)" stroke-width="2" stroke-dasharray="3 4"/>
        ${done ? `<path d="${done}" fill="none" stroke="#FFC83D" stroke-width="2.5" stroke-linecap="round"/>` : ''}
        <circle cx="${X(f).toFixed(1)}" cy="${Yc(f).toFixed(1)}" r="7" fill="${up ? '#FFC83D' : 'rgba(255,255,255,.35)'}" stroke="rgba(10,18,34,.8)" stroke-width="2"/>
      </svg>
      <div style="display:flex;justify-content:space-between;font-size:15px;margin-top:2px"><span>↑ ${clockLabel(today.rise)}</span><span>↓ ${clockLabel(today.set)}</span></div>
      <div class="tile__note">${isNum(today.daylight) ? fmtDur(today.daylight) + ' of daylight' : ''}${dTxt}</div></div>`;
  }
  // keep pairs even
  if (out.length % 2) out.push(`<div class="card"><div class="card__title">${ico('mountain')}Elevation</div><div class="tile__value tnum">${isNum(b.elevation) ? Math.round(imperial() ? b.elevation * 3.28084 : b.elevation).toLocaleString() : '—'}<small>${imperial() ? 'ft' : 'm'}</small></div><div class="tile__note">${c4(state.place.lat)}, ${c4(state.place.lon)}<br>Time zone ${esc(TZ)}</div></div>`);
  return `<div class="tiles">${out.join('')}${sunTile}</div>`;
}
function moonSVG(p, south) {
  const r = 22, cx = 26, cy = 26, R = r;
  const rx = Math.abs(Math.cos(2 * Math.PI * p)) * R;
  let d;
  if (p < 0.5) d = `M${cx} ${cy - R} A${R} ${R} 0 0 1 ${cx} ${cy + R} A${rx.toFixed(2)} ${R} 0 0 ${p < 0.25 ? 0 : 1} ${cx} ${cy - R}Z`;
  else d = `M${cx} ${cy - R} A${R} ${R} 0 0 0 ${cx} ${cy + R} A${rx.toFixed(2)} ${R} 0 0 ${p < 0.75 ? 0 : 1} ${cx} ${cy - R}Z`;
  return `<svg width="52" height="52" viewBox="0 0 52 52" aria-hidden="true"><g ${south ? 'transform="translate(52 0) scale(-1 1)"' : ''}><circle cx="${cx}" cy="${cy}" r="${R}" fill="#2d3548"/><path d="${d}" fill="#f4f1e4"/></g></svg>`;
}

/* ---------- sources */
function sourcesHTML() {
  const D = state.data;
  const rows = SOURCES.filter((s) => settings.enabled[s.id] || D.status[s.id]?.state === 'blocked').map((s) => {
    const st = D.status[s.id] || {};
    let txt = '', err = false;
    if (st.state === 'ok') {
      const r = D.src[s.id];
      const last = r.hourly.length ? r.hourly[r.hourly.length - 1].t : Date.now();
      const days = Math.max(0, Math.round((last - Date.now()) / 864e5));
      txt = `✓ ${days} days`;
    } else if (st.state === 'loading') txt = 'Loading…';
    else if (st.state === 'blocked') txt = st.msg;
    else if (st.state === 'error') { txt = st.msg + (st.busy ? ' Retrying shortly…' : ''); err = true; }
    else if (st.state === 'off') txt = 'Off';
    return `<div class="src-row"><span class="swatch${s.dash ? ' swatch--dash' : ''}" style="background:${s.color};color:${s.color}"></span>
      <div><div class="src-row__name">${esc(s.full)}</div><div class="src-row__meta">${esc(s.org)} · ${esc(s.note)}</div></div>
      <div class="src-row__status${err ? ' err' : ''}">${esc(txt)}</div></div>`;
  }).join('');
  return `<div class="card"><div class="card__title">${ico('layers')}Sources<span class="spacer"><button class="link-btn" style="font-size:13px;min-height:0" data-action="open-settings">Manage</button></span></div>${rows}</div>`;
}
function footerHTML() {
  const D = state.data;
  return `<div class="footer">Updated ${new Date(D.ts).toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })}${state.loading ? ' · refreshing…' : ''}<br>
    Model data by <a href="https://open-meteo.com/" target="_blank" rel="noopener">Open-Meteo.com</a> (CC BY 4.0) ·
    <a href="https://www.yr.no/" target="_blank" rel="noopener">MET Norway</a> ·
    <a href="https://www.weather.gov/" target="_blank" rel="noopener">NWS</a><br>Forecast times shown in ${esc(TZ.replace(/_/g, ' '))}</div>`;
}

/* ---------- small UI icons */
function ico(n) {
  const p = {
    clock: '<circle cx="12" cy="12" r="8.5"/><path d="M12 7v5l3 2"/>',
    lines: '<path d="M3 17l5-6 4 3 6-8 3 3"/>',
    grid: '<rect x="3.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="3.5" width="7" height="7" rx="1.5"/><rect x="3.5" y="13.5" width="7" height="7" rx="1.5"/><rect x="13.5" y="13.5" width="7" height="7" rx="1.5"/>',
    cal: '<rect x="3.5" y="5" width="17" height="15" rx="2"/><path d="M3.5 10h17M8 3v4M16 3v4"/>',
    drop: '<path d="M12 3.5c3.5 4.5 6 7.6 6 10.5a6 6 0 0 1-12 0c0-2.9 2.5-6 6-10.5z"/>',
    wind: '<path d="M3 9h11a3 3 0 1 0-3-3M3 15h15a3 3 0 1 1-3 3"/>',
    therm: '<path d="M10 4a2 2 0 0 1 4 0v10a4 4 0 1 1-4 0z"/>',
    gauge: '<path d="M4 17a8 8 0 1 1 16 0"/><path d="M12 17l4-5"/>',
    sun: '<circle cx="12" cy="12" r="4"/><path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4"/>',
    eye: '<path d="M2.5 12s3.5-6.5 9.5-6.5S21.5 12 21.5 12 18 18.5 12 18.5 2.5 12 2.5 12z"/><circle cx="12" cy="12" r="3"/>',
    leaf: '<path d="M5 19c0-9 6-14 15-14 0 9-5 15-14 15"/><path d="M5 19l8-8"/>',
    moon: '<path d="M19 14.5A8 8 0 0 1 9.5 5a8 8 0 1 0 9.5 9.5z"/>',
    layers: '<path d="M12 3l9 5-9 5-9-5z"/><path d="M3 13l9 5 9-5"/>',
    text: '<path d="M4 6h16M4 11h16M4 16h10"/>',
    mountain: '<path d="M2.5 19.5l7-12 4 6.5 2.5-3.5 5.5 9z"/>',
    map: '<path d="M9 4L3 6.5v13.5l6-2.5 6 2.5 6-2.5V4l-6 2.5z"/><path d="M9 4v13.5M15 6.5V20"/>',
    trend: '<path d="M4 8h13M13 4l4 4-4 4M20 16H7M11 12l-4 4 4 4"/>',
    target: '<circle cx="12" cy="12" r="8.5"/><circle cx="12" cy="12" r="4"/><circle cx="12" cy="12" r=".6"/>',
    pin: '<path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z"/><circle cx="12" cy="10" r="2.3"/>',
    snow: '<path d="M12 2.5v19M3.8 7.2l16.4 9.6M3.8 16.8l16.4-9.6M9.5 4l2.5 2 2.5-2M9.5 20l2.5-2 2.5 2"/>',
  }[n] || '';
  return `<svg viewBox="0 0 24 24" width="14" height="14" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${p}</svg>`;
}

/* ---------------------------------------------------------------- sheets */
let openSheetEl = null;
function openSheet(id) {
  closeSheet(true);
  const el = $(id), scrim = $('#scrim');
  el.hidden = false; scrim.hidden = false;
  requestAnimationFrame(() => { el.classList.add('is-open'); scrim.classList.add('is-open'); });
  openSheetEl = el;
  document.body.style.overflow = 'hidden';
}
function closeSheet(immediate) {
  const el = openSheetEl; if (!el) return;
  const scrim = $('#scrim');
  el.classList.remove('is-open'); scrim.classList.remove('is-open');
  openSheetEl = null;
  document.body.style.overflow = '';
  const done = () => { el.hidden = true; if (!openSheetEl) scrim.hidden = true; el.style.transform = ''; };
  if (immediate) done(); else setTimeout(done, 300);
  if (el.id === 'sheetDay') state.ui.daySheet = null;
}
// drag-to-dismiss on the grabber/header
$$('.sheet').forEach((sh) => {
  let y0 = null, dy = 0;
  const head = [sh.querySelector('.sheet__grabber'), sh.querySelector('.sheet__head')];
  head.forEach((h) => {
    h.addEventListener('touchstart', (e) => { y0 = e.touches[0].clientY; dy = 0; sh.style.transition = 'none'; }, { passive: true });
    h.addEventListener('touchmove', (e) => { if (y0 == null) return; dy = Math.max(0, e.touches[0].clientY - y0); sh.style.transform = `translateY(${dy}px)`; }, { passive: true });
    h.addEventListener('touchend', () => { sh.style.transition = ''; sh.style.transform = ''; if (dy > 90) closeSheet(); y0 = null; });
  });
});

/* ---------------------------------------------------------------- search */
const US_STATES = { AL: 'Alabama', AK: 'Alaska', AZ: 'Arizona', AR: 'Arkansas', CA: 'California', CO: 'Colorado', CT: 'Connecticut', DE: 'Delaware', FL: 'Florida', GA: 'Georgia', HI: 'Hawaii', ID: 'Idaho', IL: 'Illinois', IN: 'Indiana', IA: 'Iowa', KS: 'Kansas', KY: 'Kentucky', LA: 'Louisiana', ME: 'Maine', MD: 'Maryland', MA: 'Massachusetts', MI: 'Michigan', MN: 'Minnesota', MS: 'Mississippi', MO: 'Missouri', MT: 'Montana', NE: 'Nebraska', NV: 'Nevada', NH: 'New Hampshire', NJ: 'New Jersey', NM: 'New Mexico', NY: 'New York', NC: 'North Carolina', ND: 'North Dakota', OH: 'Ohio', OK: 'Oklahoma', OR: 'Oregon', PA: 'Pennsylvania', RI: 'Rhode Island', SC: 'South Carolina', SD: 'South Dakota', TN: 'Tennessee', TX: 'Texas', UT: 'Utah', VT: 'Vermont', VA: 'Virginia', WA: 'Washington', WV: 'West Virginia', WI: 'Wisconsin', WY: 'Wyoming', DC: 'District of Columbia', PR: 'Puerto Rico' };
const COUNTRY_ALIASES = { usa: 'US', us: 'US', 'united states': 'US', america: 'US', uk: 'GB', 'united kingdom': 'GB', england: 'GB', scotland: 'GB', wales: 'GB', britain: 'GB', 'great britain': 'GB' };
let searchTimer = null, searchSeq = 0, lastResults = [];
const QUICK = [
  { name: 'Spokane', admin1: 'Washington', lat: 47.6588, lon: -117.4260 },
  { name: 'Spokane Valley', admin1: 'Washington', lat: 47.6732, lon: -117.2394 },
  { name: 'Plummer', admin1: 'Idaho', lat: 47.3352, lon: -116.8885 },
  { name: 'St. Maries', admin1: 'Idaho', lat: 47.3144, lon: -116.5627 },
  { name: 'Coeur d’Alene', admin1: 'Idaho', lat: 47.6777, lon: -116.7805 },
  { name: 'Post Falls', admin1: 'Idaho', lat: 47.7180, lon: -116.9516 },
  { name: 'Sandpoint', admin1: 'Idaho', lat: 48.2766, lon: -116.5535 },
  { name: 'Bonners Ferry', admin1: 'Idaho', lat: 48.6913, lon: -116.3163 },
  { name: 'Kellogg', admin1: 'Idaho', lat: 47.5383, lon: -116.1191 },
  { name: 'Moscow', admin1: 'Idaho', lat: 46.7324, lon: -117.0002 },
  { name: 'Pullman', admin1: 'Washington', lat: 46.7313, lon: -117.1796 },
  { name: 'Lewiston', admin1: 'Idaho', lat: 46.4165, lon: -117.0177 },
  { name: 'Colville', admin1: 'Washington', lat: 48.5466, lon: -117.9055 },
  { name: 'Ritzville', admin1: 'Washington', lat: 47.1276, lon: -118.3797 },
  { name: 'Lookout Pass', admin1: 'Idaho–Montana line · I-90', lat: 47.4560, lon: -115.6960 },
  { name: 'Schweitzer Mountain', admin1: 'Idaho', lat: 48.3680, lon: -116.6230 },
  { name: 'Mount Spokane', admin1: 'Washington', lat: 47.9210, lon: -117.1130 },
].map((p) => ({ ...p, country: 'United States', cc: 'US', tz: 'America/Los_Angeles' }));
function renderQuick() {
  $('#quickList').innerHTML = QUICK.map((p, i) => `<button class="list-item" data-action="quick" data-i="${i}">
    <div class="list-item__main"><div class="list-item__name">${esc(p.name)}</div><div class="list-item__sub">${esc(p.admin1)}</div></div></button>`).join('');
}
function qualifierMatches(q, r) {
  const ql = q.toLowerCase().trim();
  if (!ql) return true;
  const st = US_STATES[q.toUpperCase().trim()];
  const fields = [r.admin1, r.admin2, r.admin3, r.country].filter(Boolean).map((x) => x.toLowerCase());
  if (st && r.country_code === 'US' && r.admin1 === st) return true;
  if (COUNTRY_ALIASES[ql] && r.country_code === COUNTRY_ALIASES[ql]) return true;
  if (ql.length === 2 && r.country_code && r.country_code.toLowerCase() === ql) return true;
  return fields.some((f) => f.startsWith(ql) || f === ql);
}
async function doSearch(qRaw) {
  const q = qRaw.trim();
  const box = $('#searchResults');
  if (q.length < 2) { box.innerHTML = ''; return; }
  const coord = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (coord) {
    lastResults = [{ name: `${(+coord[1]).toFixed(3)}, ${(+coord[2]).toFixed(3)}`, latitude: +coord[1], longitude: +coord[2], admin1: 'Coordinates', country: '' }];
    renderResults(); return;
  }
  const parts = q.split(',').map((s) => s.trim()).filter(Boolean);
  const name = parts[0], quals = parts.slice(1);
  const seq = ++searchSeq;
  box.innerHTML = '<div class="empty">Searching…</div>';
  try {
    const j = await getJSON(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(name)}&count=30&language=en&format=json`, { ttl: HOUR, sticky: true });
    if (seq !== searchSeq) return;
    let res = j.results || [];
    if (quals.length) {
      const scored = res.map((r) => ({ r, s: quals.filter((qq) => qualifierMatches(qq, r)).length }));
      const best = Math.max(0, ...scored.map((x) => x.s));
      if (best > 0) res = scored.filter((x) => x.s === best).map((x) => x.r);
    }
    lastResults = res.slice(0, 10);
    renderResults();
  } catch (e) {
    if (seq === searchSeq) box.innerHTML = `<div class="empty">Search failed: ${esc(e.message)}</div>`;
  }
}
function renderResults() {
  const box = $('#searchResults');
  if (!lastResults.length) { box.innerHTML = '<div class="empty">No matches. Try “City, State” or “City, Country”.</div>'; return; }
  box.innerHTML = lastResults.map((r, i) => `<button class="list-item" data-action="pick" data-i="${i}">
    <div class="list-item__main"><div class="list-item__name">${esc(r.name)}</div><div class="list-item__sub">${esc([r.admin2 !== r.name ? r.admin2 : null, r.admin1, r.country].filter(Boolean).join(', '))}</div></div></button>`).join('');
}
function renderSaved() {
  const box = $('#savedList');
  $('#savedLabel').hidden = !state.places.length;
  box.innerHTML = state.places.map((p, i) => `<div class="list-item">
    <button class="list-item__main" style="text-align:left" data-action="saved" data-i="${i}"><div class="list-item__name">${esc(p.name)}</div><div class="list-item__sub">${esc([p.admin1, p.country].filter(Boolean).join(', '))}</div></button>
    <button class="list-item__del" data-action="del-saved" data-i="${i}" aria-label="Remove ${esc(p.name)}"><svg viewBox="0 0 24 24" width="18" height="18"><path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button></div>`).join('');
}
function choosePlace(p) {
  state.places = [p, ...state.places.filter((x) => !(Math.abs(x.lat - p.lat) < 1e-3 && Math.abs(x.lon - p.lon) < 1e-3))].slice(0, 15);
  LS.set('wx.places', state.places);
  showPlace(p);
}
function showPlace(p) {
  closeSheet();
  state.ui.scrub = 0;
  window.scrollTo({ top: 0 });
  load(p);
}
/* -------------------------------------------------------------- settings */
function renderSettings() {
  const body = $('#settingsBody');
  const srcRows = (list) => list.map((s) => `<div class="set-row">
      <span class="swatch${s.dash ? ' swatch--dash' : ''}" style="background:${s.color};color:${s.color};width:16px"></span>
      <div class="set-row__main"><div class="set-row__title">${esc(s.full)}</div><div class="set-row__sub">${esc(s.org)} · ${esc(s.note)}</div>
      ${s.key ? `<input type="password" autocomplete="off" placeholder="API key" data-key="${s.id}" value="${esc(settings.keys[s.id] || '')}"><div class="set-row__sub" style="margin-top:4px"><a href="${s.signup}" target="_blank" rel="noopener">Get a free key ↗</a></div>` : ''}</div>
      <label class="switch"><input type="checkbox" data-src="${s.id}" ${settings.enabled[s.id] ? 'checked' : ''} aria-label="Use ${esc(s.full)}"><span></span></label></div>`).join('');
  const standalone = window.navigator.standalone || matchMedia('(display-mode: standalone)').matches;
  body.innerHTML = `
    <h3 class="sheet__label" style="margin-top:6px">Units</h3>
    <div class="seg" style="margin-bottom:4px"><button class="${imperial() ? 'is-on' : ''}" data-action="units" data-v="imperial">°F · mph · in</button><button class="${!imperial() ? 'is-on' : ''}" data-action="units" data-v="metric">°C · km/h · mm</button></div>
    <h3 class="sheet__label">Free weather models</h3>
    <div class="set-group">${srcRows(SOURCES.filter((s) => !s.key))}</div>
    <p class="hint">The first eight have their own colours. Extra sources reuse a colour with a dashed line — eight at once is about as many as the chart can show clearly.</p>
    <h3 class="sheet__label">Commercial services (optional)</h3>
    <div class="set-group">${srcRows(SOURCES.filter((s) => s.key))}</div>
    <p class="hint">Keys are stored only on this device (in this browser’s local storage) and sent only to that service. Because this app runs entirely in your browser, anyone using your phone could read them — use free-tier keys.</p>
    ${!standalone ? `<h3 class="sheet__label">Install on iPhone</h3><div class="set-group"><div class="set-row"><div class="set-row__main"><div class="set-row__title">Add to Home Screen</div><div class="set-row__sub">In Safari, tap the Share button, then “Add to Home Screen”. Ensemble then opens full-screen like a native app.</div></div></div></div>` : ''}
    <h3 class="sheet__label">About</h3>
    <div class="set-group"><div class="set-row"><div class="set-row__main"><div class="set-row__sub">Ensemble pulls each forecast directly from the source when you open it — nothing goes through a server of ours. “Median” is the middle value of all sources for each hour or day, and the spread shows how much they disagree: a narrow spread means a confident forecast. Model data by Open-Meteo.com (CC BY 4.0), MET Norway, and the US National Weather Service.</div></div></div>
    <div class="set-row"><button class="link-btn" style="font-size:15px" data-action="clear-data">Reset app data</button></div></div>`;
}

/* ----------------------------------------------------------------- toast */
let toastTimer;
function toast(msg) {
  const t = $('#toast');
  t.textContent = msg; t.classList.add('is-on');
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove('is-on'), 3200);
}

/* ---------------------------------------------------------------- events */
document.addEventListener('click', (e) => {
  const el = e.target.closest('[data-action]');
  if (!el) return;
  const a = el.dataset.action, v = el.dataset.v;
  if (a.startsWith('glance-') && glanceAction(a, el)) return;
  if (a.startsWith('map-') && mapAction(a, el)) return;
  switch (a) {
    case 'open-search': openSheet('#sheetSearch'); renderSaved(); renderQuick(); setTimeout(() => $('#searchInput').focus(), 350); break;
    case 'open-settings': renderSettings(); openSheet('#sheetSettings'); break;
    case 'close-sheet': closeSheet(); break;
    case 'refresh': if (state.place) load(state.place, { keepOld: true, manual: true }); break;
    case 'pick': {
      const r = lastResults[+el.dataset.i];
      if (r) choosePlace({ name: r.name, admin1: r.admin1 || '', country: r.country || '', cc: r.country_code || '', lat: r.latitude, lon: r.longitude, tz: r.timezone || null });
      break;
    }
    case 'saved': choosePlace(state.places[+el.dataset.i]); break;
    case 'quick': choosePlace({ ...QUICK[+el.dataset.i] }); break;
    case 'del-saved': state.places.splice(+el.dataset.i, 1); LS.set('wx.places', state.places); renderSaved(); break;
    case 'metric': state.ui.metric = v; render(); break;
    case 'range': state.ui.range = +v; render(); break;
    case 'focus': state.ui.focus = state.ui.focus === v ? null : v; render(); break;
    case 'gridmode': state.ui.gridMode = v; render(); break;
    case 'day': state.ui.daySheet = v; renderDaySheet(v); openSheet('#sheetDay'); $('#dayBody').scrollTop = 0; requestAnimationFrame(() => renderDaySheet(v)); break;
    case 'daymetric': state.ui.dayMetric = v; renderDaySheet(state.ui.daySheet); break;
    case 'alert': state.ui.openAlerts[v ?? el.dataset.i] = !state.ui.openAlerts[el.dataset.i]; el.classList.toggle('is-open'); break;
    case 'units': settings.units = v; saveSettings(); renderSettings(); _dk.clear(); render(); break;
    case 'clear-data':
      if (confirm('Remove saved places, keys and settings?')) { localStorage.clear(); location.reload(); }
      break;
    default: break;
  }
});
$('#btnPlace').addEventListener('click', () => { openSheet('#sheetSearch'); renderSaved(); renderQuick(); setTimeout(() => $('#searchInput').focus(), 350); });
$('#btnSettings').addEventListener('click', () => { renderSettings(); openSheet('#sheetSettings'); });
$('#btnRefresh').addEventListener('click', () => { if (state.place) load(state.place, { keepOld: true, manual: true }); });
$('#scrim').addEventListener('click', () => closeSheet());
$('#searchInput').addEventListener('input', (e) => { clearTimeout(searchTimer); searchTimer = setTimeout(() => doSearch(e.target.value), 280); });
$('#searchInput').addEventListener('keydown', (e) => { if (e.key === 'Enter') { clearTimeout(searchTimer); doSearch(e.target.value).then(() => { if (lastResults.length === 1) $('[data-action="pick"]')?.click(); }); } });

document.addEventListener('change', (e) => {
  if (e.target.id !== 'weightToggle') return;
  settings.weighted = e.target.checked; saveSettings(); render();
});

let settingsDirty = false;
$('#settingsBody').addEventListener('change', (e) => {
  const t = e.target;
  if (t.dataset.src) { settings.enabled[t.dataset.src] = t.checked; settingsDirty = true; }
  if (t.dataset.key) { settings.keys[t.dataset.key] = t.value.trim(); if (t.value.trim()) settings.enabled[t.dataset.key] = true; settingsDirty = true; renderSettings(); }
  saveSettings();
});
// reload data after closing settings if sources changed
new MutationObserver(() => {
  if ($('#sheetSettings').hidden && settingsDirty) { settingsDirty = false; if (state.place) load(state.place, { keepOld: true }); }
}).observe($('#sheetSettings'), { attributes: true, attributeFilter: ['hidden'] });

// sticky header state
const onScroll = () => $('#topbar').classList.toggle('is-scrolled', window.scrollY > 150);
window.addEventListener('scroll', onScroll, { passive: true });

// redraw chart on rotate / resize
let rzT; window.addEventListener('resize', () => { clearTimeout(rzT); rzT = setTimeout(() => { if (state.model) drawMainChart(); }, 150); });

// pull to refresh
(() => {
  const ptr = $('#ptr'); let y0 = null, dy = 0;
  window.addEventListener('touchstart', (e) => { if (window.scrollY <= 0 && !openSheetEl) { y0 = e.touches[0].clientY; dy = 0; } }, { passive: true });
  window.addEventListener('touchmove', (e) => {
    if (y0 == null) return;
    dy = e.touches[0].clientY - y0;
    if (dy > 0) { ptr.style.opacity = Math.min(1, dy / 80); ptr.style.transform = `translate(-50%, ${Math.min(dy, 90) - 60}px) rotate(${dy * 3}deg)`; }
  }, { passive: true });
  window.addEventListener('touchend', () => {
    if (y0 == null) return;
    if (dy > 80 && state.place) {
      ptr.classList.add('is-loading');
      load(state.place, { keepOld: true, manual: true }).finally(() => { ptr.classList.remove('is-loading'); ptr.style.opacity = 0; ptr.style.transform = ''; });
    } else { ptr.style.opacity = 0; ptr.style.transform = ''; }
    y0 = null;
  });
})();

// refresh when coming back to the app after a while
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible' && state.place && state.data && Date.now() - state.data.ts > 15 * 60e3 && !state.loading) load(state.place, { keepOld: true, fresh: true });
});

/* ------------------------------------------------------------ at a glance
   A short list of places you check often. Each one shows the weather for
   the current hour across several models. One request covers every place. */
const GLANCE_MODELS = [['ecmwf', 'ecmwf_ifs025'], ['gfs', 'gfs_seamless'], ['icon', 'icon_seamless'], ['gem', 'gem_seamless'], ['ukmo', 'ukmo_seamless'], ['nbm', 'ncep_nbm_conus']];
const GLANCE_VARS = 'temperature_2m,apparent_temperature,precipitation,snowfall,precipitation_probability,weather_code,wind_gusts_10m,is_day';
const GLANCE_MAX = 8;
// The list is saved only on this device. Stops from the old drive card carry over.
let glance = LS.get('wx.glance', null);
if (!Array.isArray(glance)) { glance = LS.get('wx.route2', null) || []; LS.set('wx.glance', glance); }
let glanceData = LS.get('wx.glanceData', null); // { ts, key, stops: [{ tz, models: { id: [rec] } }], error? }
let glanceLoading = false, glanceDirty = false;
const glanceModels = () => { const w = GLANCE_MODELS.filter(([id]) => settings.enabled[id] !== false); return w.length ? w : GLANCE_MODELS; };
const glanceCoords = () => glance.map((p) => `${c4(p.lat)},${c4(p.lon)}`).join('|');
const glanceKey = () => 'v2|' + glanceCoords() + '#' + glanceModels().map((m) => m[0]).join(',');
const saveGlance = () => { LS.set('wx.glance', glance); glanceDirty = true; };
const LEVEL_COLOR = { good: 'var(--good)', warn: 'var(--warn)', serious: 'var(--serious)', critical: 'var(--critical)' };

function parseGlance(j, ids) {
  const h = j.hourly || {}, out = {};
  if (!h.time) return out;
  for (const [id, model] of ids) {
    const sfx = ids.length > 1 ? '_' + model : '';
    const col = (v) => h[v + sfx];
    const T = col('temperature_2m');
    if (!T || !T.some(isNum)) continue;
    const day = col('is_day') || h.is_day;
    out[id] = h.time.map((t, i) => ({
      t: t * 1000, temp: T[i], feels: col('apparent_temperature')?.[i] ?? null,
      precip: col('precipitation')?.[i] ?? null, snow: col('snowfall')?.[i] ?? null,
      pop: col('precipitation_probability')?.[i] ?? null, code: col('weather_code')?.[i] ?? null,
      gust: col('wind_gusts_10m')?.[i] ?? null, isDay: day ? day[i] === 1 : null,
    }));
  }
  return out;
}
async function fetchGlance(list) {
  const ids = glanceModels();
  // past_days=1 lets us tell whether roads were wet in the hours before now (black ice)
  const base = `https://api.open-meteo.com/v1/forecast?latitude=${list.map((p) => c4(p.lat)).join(',')}&longitude=${list.map((p) => c4(p.lon)).join(',')}` +
    `&hourly=${GLANCE_VARS}&timezone=auto&timeformat=unixtime&past_days=1&forecast_days=2&wind_speed_unit=kmh`;
  const asArr = (j) => (Array.isArray(j) ? j : [j]);
  try {
    const arr = asArr(await getJSON(`${base}&models=${ids.map((x) => x[1]).join(',')}`, { ttl: 10 * 60e3 }));
    return list.map((p, i) => (arr[i] ? { tz: arr[i].timezone, models: parseGlance(arr[i], ids) } : { error: 'No data' }));
  } catch (e) {
    if (e.status !== 400) throw e;
    // one model name was rejected: ask for each model on its own, then merge
    const res = await Promise.allSettled(ids.map((pair) => getJSON(`${base}&models=${pair[1]}`, { ttl: 10 * 60e3 }).then((j) => ({ arr: asArr(j), pair }))));
    const ok = res.filter((r) => r.status === 'fulfilled').map((r) => r.value);
    if (!ok.length) throw e;
    return list.map((p, i) => {
      const stop = { tz: null, models: {} };
      ok.forEach(({ arr, pair }) => { const o = arr[i]; if (!o) return; stop.tz ||= o.timezone; Object.assign(stop.models, parseGlance(o, [pair])); });
      return stop;
    });
  }
}
async function loadGlance(force) {
  if (!glance.length) return;
  loadGlanceAlerts(force);
  if (glanceLoading) return;
  const key = glanceKey();
  const have = glanceData && glanceData.key === key && glanceData.stops;
  if (!force && have && !glanceData.error && Date.now() - glanceData.ts < 10 * 60e3) return;
  glanceLoading = true;
  try {
    const stops = await fetchGlance(glance);
    if (key === glanceKey()) { glanceData = { ts: Date.now(), key, stops }; LS.set('wx.glanceData', glanceData); }
  } catch (e) {
    // keep showing earlier numbers if we have them; the current hour is still in them
    if (key === glanceKey()) glanceData = { ...(have ? glanceData : { ts: Date.now(), key, stops: null }), error: e.message };
  } finally {
    glanceLoading = false;
    renderSoon(0);
  }
}

// one place, at time t (the current hour), across the models
function glanceNow(stop, t) {
  const at = [], wetBefore = [];
  for (const [id, arr] of Object.entries(stop.models || {})) {
    let best = null, bd = Infinity;
    for (const r of arr) {
      if (!isNum(r.temp)) continue;
      const d = t - r.t;
      const score = d >= 0 && d < HOUR ? d : Math.abs(d) + HOUR; // prefer the hour we're in
      if (score < bd) { bd = score; best = r; }
    }
    if (best && Math.abs(best.t - t) <= 90 * 60e3) at.push({ id, r: best });
    wetBefore.push(arr.some((r) => r.t <= t && r.t > t - 12 * HOUR && isNum(r.precip) && r.precip >= 0.2));
  }
  if (!at.length) return null;
  const R = at.map((x) => x.r), n = at.length, half = Math.max(2, Math.ceil(n / 2));
  const temps = R.map((r) => r.temp), med = median(temps);
  const isWet = (r) => (isNum(r.precip) && r.precip >= 0.1) || isWetCode(r.code);
  const wet = R.filter(isWet);
  const snowy = R.filter((r) => isNum(r.snow) && r.snow >= 0.1).length;
  const frz = R.filter((r) => [56, 57, 66, 67].includes(r.code)).length;
  const fog = R.filter((r) => r.code === 45 || r.code === 48).length;
  const snowRate = median(R.map((r) => r.snow));
  const gust = median(R.map((r) => r.gust));
  const code = dominantCode(R.map((r) => ({ code: r.code, w: 1 })));
  const isDay = R.find((r) => r.isDay != null)?.isDay ?? true;
  let level = 'good', flag = '';
  if (frz >= 2) { level = 'critical'; flag = 'Freezing rain'; }
  else if (wet.length >= half && snowy >= wet.length / 2) { level = isNum(snowRate) && snowRate >= 1 ? 'critical' : 'serious'; flag = level === 'critical' ? 'Heavy snow' : 'Snow'; }
  else if (wet.length >= half && med <= 0.5) { level = 'serious'; flag = 'Rain near freezing'; }
  else if (wet.length >= half) { level = 'warn'; flag = precipNoun(dominantCode(wet.map((r) => ({ code: r.code, w: 1 })))); }
  else if (med <= 0 && wetBefore.filter(Boolean).length >= Math.ceil(wetBefore.length / 2)) { level = 'warn'; flag = 'Icy roads possible'; }
  else if (fog >= half) { level = 'warn'; flag = 'Fog'; }
  else if (isNum(gust) && gust >= 50) { level = 'warn'; flag = 'Gusty winds'; }
  return {
    at, n, med, min: Math.min(...temps), max: Math.max(...temps), feels: median(R.map((r) => r.feels)),
    pop: median(R.map((r) => r.pop)), gust, wet: wet.length, code, isDay, level, flag,
  };
}

/* ---------- NWS alerts for the pinned places */
let glanceAlerts = LS.get('wx.glanceAlerts', {}); // "lat,lon" -> { ts, list, failed? }
let glanceAlertsBusy = false;
const glanceUS = (p) => !p.cc || isUS(p);
async function loadGlanceAlerts(force) {
  if (glanceAlertsBusy) return;
  const need = glance.filter((p) => { const a = glanceAlerts[placeKey(p)]; return glanceUS(p) && (force || !a || a.failed || Date.now() - a.ts > 5 * 60e3); });
  if (!need.length) return;
  glanceAlertsBusy = true;
  try {
    await Promise.all(need.map(async (p) => {
      const k = placeKey(p);
      try {
        const list = (await fetchAlerts(p)).map((a) => ({ ...a, desc: String(a.desc || '').slice(0, 2500), instr: String(a.instr || '').slice(0, 1200) }));
        glanceAlerts[k] = { ts: Date.now(), list };
      } catch (e) {
        // outside NWS coverage is not a failure; anything else must not look like "no alerts"
        glanceAlerts[k] = e.status === 404 || e.status === 400 ? { ts: Date.now(), list: [] } : { ...(glanceAlerts[k] || { ts: 0, list: [] }), failed: true };
      }
    }));
    const keep = new Set(glance.map(placeKey));
    Object.keys(glanceAlerts).forEach((k) => { if (!keep.has(k)) delete glanceAlerts[k]; });
    LS.set('wx.glanceAlerts', glanceAlerts);
  } finally { glanceAlertsBusy = false; renderSoon(); }
}
const ALERT_RANK = { extreme: 3, severe: 3, moderate: 2, minor: 1 };
function alertsFor(p) { // still in force, worst first
  const a = glanceAlerts[placeKey(p)];
  if (!a) return [];
  const rank = (x) => ALERT_RANK[(x.severity || '').toLowerCase()] || 1;
  return a.list.filter((x) => { const e = Date.parse(x.ends); return !isNum(e) || e > Date.now(); }).sort((x, y) => rank(y) - rank(x));
}
const alertClass = (x) => { const r = ALERT_RANK[(x.severity || '').toLowerCase()] || 1; return r === 3 ? '' : r === 2 ? 'alert--moderate' : 'alert--minor'; };

/* ---------- official road reports, shown when snow or ice is likely */
const ROADS = {
  ID: ['Idaho 511', 'https://511.idaho.gov/'],
  WA: ['WSDOT road map', 'https://wsdot.com/travel/real-time/map/'],
  MT: ['Montana 511', 'https://www.511mt.net/'],
};
function roadLinks(p) {
  const a = String(p.admin1 || ''), ids = [];
  if (/Washington/.test(a)) ids.push('WA');
  if (/Idaho/.test(a)) ids.push('ID');
  if (/Montana/.test(a)) ids.push('MT');
  if (!ids.length && a === 'Coordinates') { // typed-in coordinates: go by the map
    if (p.lat > 45.6 && p.lat < 49 && p.lon > -124.8 && p.lon < -117.04) ids.push('WA');
    else if (p.lat > 45.6 && p.lat < 49 && p.lon >= -117.04 && p.lon < -115.7) ids.push('ID');
  }
  return ids.map((k) => ROADS[k]);
}
function roadsHTML(p) {
  const L = roadLinks(p);
  return L.length ? `<div class="roads">Road conditions: ${L.map(([n, u]) => `<a href="${u}" target="_blank" rel="noopener">${n} ↗</a>`).join('')}</div>` : '';
}
const WINTRY = /snow|ice|icy|freez|winter|blizzard|sleet|squall/i;

/* ---------- the next 12 hours at one pinned place */
function tzHour(tz, ms) { // label in the pinned place's own time zone
  const o = imperial() ? { hour: 'numeric' } : { hour: '2-digit', hourCycle: 'h23' };
  let f; try { f = new Intl.DateTimeFormat('en-US', { timeZone: tz || TZ, ...o }); } catch { f = new Intl.DateTimeFormat('en-US', o); }
  return f.format(ms).replace(/\s/g, '');
}
function glanceHours(stop, now, n = 12) {
  const h0 = Math.floor(now / HOUR) * HOUR, out = [];
  const byT = Object.values(stop.models || {}).map((arr) => new Map(arr.map((r) => [r.t, r])));
  for (let i = 0; i <= n; i++) {
    const t = h0 + i * HOUR;
    const R = byT.map((m) => m.get(t)).filter((r) => r && isNum(r.temp));
    if (!R.length) continue;
    const mid = (k) => median(R.map((r) => r[k]));
    out.push({ t, temp: mid('temp'), pop: mid('pop'), snow: mid('snow'), precip: mid('precip'), code: dominantCode(R.map((r) => ({ code: r.code, w: 1 }))), isDay: R.find((r) => r.isDay != null)?.isDay ?? true });
  }
  return out;
}
function glanceMoreHTML(p, i, stop, now) {
  const hrs = glanceHours(stop, now);
  const cells = hrs.map((h, k) => `<div class="hour${k === 0 ? ' is-now' : ''}"><div class="hour__t">${k === 0 ? 'Now' : tzHour(stop.tz, h.t)}</div><div class="hour__icon">${wxIcon(h.code, h.isDay)}</div><div class="hour__pop">${isNum(h.pop) && h.pop >= 20 ? Math.round(h.pop / 10) * 10 + '%' : ''}</div><div class="hour__temp tnum">${fT(h.temp)}</div></div>`).join('');
  const ahead = hrs.slice(1);
  const snow = sum(ahead.map((h) => h.snow || 0)), wet = sum(ahead.map((h) => h.precip || 0));
  const line = snow >= 0.25 ? `About ${fSnow(snow, true)} of snow in the next 12 hours.` : wet >= 0.25 ? `About ${fPrecip(wet, true)} of rain in the next 12 hours.` : 'Little or no precipitation in the next 12 hours.';
  const k = placeKey(p);
  const alerts = alertsFor(p).map((a, n) => {
    const id = `${k}|${n}`, open = state.ui.openGA[id];
    const e = Date.parse(a.ends);
    return `<button class="alert ${alertClass(a)}${open ? ' is-open' : ''}" style="margin-bottom:8px" data-action="glance-alert" data-v="${esc(id)}"><div class="alert__head">${esc(a.event)}</div><div class="alert__meta">${isNum(e) ? `Until ${esc(dtf({ weekday: 'short', hour: 'numeric', minute: '2-digit' }).format(e))} · ` : ''}tap for details</div><div class="alert__body">${esc(a.desc || '')}${a.instr ? '\n\n' + esc(a.instr) : ''}</div></button>`;
  }).join('');
  const failed = glanceUS(p) && glanceAlerts[k]?.failed ? '<p class="hint" style="margin:0 0 8px;color:var(--serious)">Couldn’t check for weather alerts here just now.</p>' : '';
  return `<div class="glance__more">${alerts}${failed}${hrs.length > 1 ? `<div class="hscroll" data-keep-scroll="glance">${cells}</div><p class="muted small" style="margin:8px 0 10px">${line}</p>` : ''}
    <button class="btn btn--ghost glance__full" data-action="glance-go" data-i="${i}">Full forecast</button></div>`;
}

function glanceSetupHTML() {
  return `<div class="card"><div class="card__title">${ico('pin')}At a glance</div>
    <p class="muted" style="font-size:14.5px;line-height:1.45;margin-bottom:12px">Pin a few places you check often to see the weather there right now, side by side, without switching locations.</p>
    <button class="btn btn--ghost" style="max-width:none" data-action="glance-edit">Add places</button></div>`;
}
function glanceHTML() {
  if (!glance.length) return '';
  const now = Date.now();
  const head = `<div class="card__title">${ico('pin')}At a glance<span class="spacer" style="display:flex;gap:14px;white-space:nowrap;flex:none"><span>Now · ${esc(clockLabel(now))}</span><button class="link-btn" style="font-size:13px;min-height:0" data-action="glance-edit">Edit</button></span></div>`;
  const ok = glanceData && glanceData.key === glanceKey() && glanceData.stops;
  if (!ok) {
    if (glanceData && glanceData.key === glanceKey() && glanceData.error) {
      return `<div class="card">${head}<p class="muted small" style="margin-bottom:10px">Couldn’t load: ${esc(glanceData.error)}</p><button class="btn btn--ghost" style="max-width:none" data-action="glance-retry">Try again</button></div>`;
    }
    return `<div class="card">${head}<div class="skel" style="height:${glance.length * 66}px"></div></div>`;
  }
  const rows = glance.map((p, i) => {
    const d = glanceData.stops[i];
    const al = alertsFor(p), open = state.ui.glanceOpen === placeKey(p);
    const badge = al.length ? `<span class="badge ${alertClass(al[0])}">${esc(al[0].event)}${al.length > 1 ? ` +${al.length - 1}` : ''}</span>` : '';
    const name = `<div class="glance__name">${esc(p.name)}</div>${badge}`;
    const rep = d && !d.error ? glanceNow(d, now) : null;
    if (!rep) {
      return `<div class="glance-item"><button class="glance" data-action="glance-toggle" data-i="${i}" aria-expanded="${open}"><div>${name}<div class="glance__sub${d && !d.error ? '' : ' err'}">${d && !d.error ? 'No forecast for this hour yet' : esc(d?.error || 'No data')}</div></div></button>${open ? glanceMoreHTML(p, i, d && !d.error ? d : { models: {} }, now) : ''}</div>`;
    }
    const icy = /Snow|snow|Freezing|freezing|Icy/.test(rep.flag) || al.some((a) => WINTRY.test(a.event || ''));
    const label = rep.flag || condLabel(rep.code, rep.isDay);
    const bits = [];
    if (isNum(rep.pop)) bits.push(`${Math.round(rep.pop)}% chance`);
    const extra = [rep.wet ? `${rep.wet} of ${rep.n} wet` : `${rep.n === 1 ? 'dry' : `all ${rep.n} dry`}`];
    if (isNum(rep.feels) && Math.abs(rep.feels - rep.med) >= 1.5) extra.push(`feels ${fT(rep.feels)}`);
    if (isNum(rep.gust) && rep.gust >= 30) extra.push(`gusts ${fWind(rep.gust)} ${U.windU()}`);
    const dots = rep.at.map(({ id, r }) => {
      const s = SRC[id]; const w = (isNum(r.precip) && r.precip >= 0.1) || isWetCode(r.code);
      return `<i title="${esc(s.name)}" style="${w ? `background:${s.color}` : `box-shadow:inset 0 0 0 1.5px ${s.color}`}"></i>`;
    }).join('');
    return `<div class="glance-item"><button class="glance" data-action="glance-toggle" data-i="${i}" aria-expanded="${open}">
      <div class="glance__main">
        ${name}
        <div class="glance__status"><span class="status"><i style="background:${LEVEL_COLOR[rep.level]}"></i>${esc(label)}</span> ${bits.length ? `<span class="faint small">· ${esc(bits.join(' · '))}</span>` : ''}</div>
        <div class="glance__sub"><span class="stop__dots" aria-label="Filled dot = that model shows precipitation">${dots}</span>${esc(extra.join(' · '))}</div>
      </div>
      <div class="glance__wx">${wxIcon(rep.code, rep.isDay)}<div class="glance__temp tnum">${fT(rep.med)}</div><div class="faint small tnum">${rep.n > 1 ? rangeTxt(rep.min, rep.max, fT) : ''}</div></div>
    </button>${icy ? roadsHTML(p) : ''}${open ? glanceMoreHTML(p, i, d, now) : ''}</div>`;
  }).join('');
  const alertGap = glance.some((p) => glanceUS(p) && glanceAlerts[placeKey(p)]?.failed) ? ' Weather alerts couldn’t be checked for every place just now.' : '';
  const stale = glanceData.error ? ` Couldn’t refresh just now (${esc(glanceData.error)}), so these use the forecast from ${esc(clockLabel(glanceData.ts))}.` : '';
  return `<div class="card">${head}${rows}
    <p class="hint" style="margin:8px 0 0">Median of the models for the current hour; the small range is lowest to highest. Dots are the models (filled = precipitation now). Tap a place for its next 12 hours.${alertGap}${stale}</p></div>`;
}

function renderGlanceSheet() {
  const near = (a, b) => Math.abs(a.lat - b.lat) < 1e-3 && Math.abs(a.lon - b.lon) < 1e-3;
  const inList = (p) => glance.some((r) => near(r, p));
  const candidates = [...state.places, ...QUICK].filter((p, i, a) => !inList(p) && a.findIndex((q) => near(q, p)) === i);
  const btn = (act, i, label, svgPath, dis) => `<button class="list-item__del" data-action="${act}" data-i="${i}" aria-label="${label}" ${dis ? 'disabled style="opacity:.25"' : ''}><svg viewBox="0 0 24 24" width="18" height="18"><path d="${svgPath}" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>`;
  $('#glanceList').innerHTML = glance.length
    ? `<div class="list">${glance.map((p, i) => `<div class="list-item"><div class="list-item__main"><div class="list-item__name">${esc(p.name)}</div><div class="list-item__sub">${esc([p.admin1, p.country].filter(Boolean).join(', '))}</div></div>
      ${btn('glance-up', i, 'Move up', 'M6 15l6-6 6 6', i === 0)}${btn('glance-down', i, 'Move down', 'M6 9l6 6 6-6', i === glance.length - 1)}${btn('glance-del', i, 'Remove', 'M6 6l12 12M18 6L6 18', false)}</div>`).join('')}</div>
      <button class="link-btn" style="font-size:15px;margin-top:6px" data-action="glance-clear">Remove all</button>`
    : '<div class="empty">No places yet. Search below or tap a place to add it.</div>';
  const full = glance.length >= GLANCE_MAX;
  $('#glanceAddLabel').textContent = full ? `Add a place (up to ${GLANCE_MAX})` : 'Add a place';
  $('#glanceCands').innerHTML = full ? '' : candidates.map((p) => `<button class="list-item" data-action="glance-add" data-lat="${p.lat}" data-lon="${p.lon}"><div class="list-item__main"><div class="list-item__name">${esc(p.name)}</div><div class="list-item__sub">${esc([p.admin1, p.country].filter(Boolean).join(', '))}</div></div><span class="plus">+</span></button>`).join('');
}
let glanceResults = [], glanceSearchSeq = 0, glanceSearchTimer = null;
async function glanceSearch(qRaw) {
  const q = qRaw.trim(), box = $('#glanceResults');
  if (q.length < 2) { box.innerHTML = ''; glanceResults = []; return; }
  const coord = q.match(/^\s*(-?\d+(?:\.\d+)?)\s*[, ]\s*(-?\d+(?:\.\d+)?)\s*$/);
  if (coord) {
    glanceResults = [{ name: `${(+coord[1]).toFixed(4)}, ${(+coord[2]).toFixed(4)}`, admin1: 'Coordinates', country: '', cc: '', lat: +coord[1], lon: +coord[2], tz: null }];
  } else {
    const parts = q.split(',').map((x) => x.trim()).filter(Boolean);
    const seq = ++glanceSearchSeq;
    box.innerHTML = '<div class="empty">Searching…</div>';
    try {
      const j = await getJSON(`https://geocoding-api.open-meteo.com/v1/search?name=${encodeURIComponent(parts[0])}&count=30&language=en&format=json`, { ttl: HOUR, sticky: true });
      if (seq !== glanceSearchSeq) return;
      let res = j.results || [];
      const quals = parts.slice(1);
      if (quals.length) {
        const scored = res.map((r) => ({ r, s: quals.filter((qq) => qualifierMatches(qq, r)).length }));
        const best = Math.max(0, ...scored.map((x) => x.s));
        if (best > 0) res = scored.filter((x) => x.s === best).map((x) => x.r);
      }
      glanceResults = res.slice(0, 8).map((r) => ({ name: r.name, admin1: r.admin1 || '', country: r.country || '', cc: r.country_code || '', lat: r.latitude, lon: r.longitude, tz: r.timezone || null }));
    } catch (e) {
      if (seq === glanceSearchSeq) box.innerHTML = `<div class="empty">Search failed: ${esc(e.message)}</div>`;
      return;
    }
  }
  box.innerHTML = glanceResults.length
    ? glanceResults.map((p, i) => `<button class="list-item" data-action="glance-add-res" data-i="${i}"><div class="list-item__main"><div class="list-item__name">${esc(p.name)}</div><div class="list-item__sub">${esc([p.admin1, p.country].filter(Boolean).join(', '))}</div></div><span class="plus">+</span></button>`).join('')
    : '<div class="empty">No matches. Try “Town, State”.</div>';
}
function glanceAdd(p) {
  if (glance.length >= GLANCE_MAX) { toast(`Up to ${GLANCE_MAX} places`); return; }
  glance.push({ name: p.name, admin1: p.admin1 || '', country: p.country || '', cc: p.cc || '', lat: p.lat, lon: p.lon, tz: p.tz || null });
  saveGlance(); renderGlanceSheet();
}
function glanceAction(a, el) {
  const i = +el.dataset.i;
  switch (a) {
    case 'glance-edit': $('#glanceSearch').value = ''; $('#glanceResults').innerHTML = ''; renderGlanceSheet(); openSheet('#sheetGlance'); return true;
    case 'glance-toggle': { const k = glance[i] && placeKey(glance[i]); state.ui.glanceOpen = state.ui.glanceOpen === k ? null : k; render(); return true; }
    case 'glance-alert': { const k = el.dataset.v; state.ui.openGA[k] = !state.ui.openGA[k]; el.classList.toggle('is-open'); return true; }
    case 'glance-go': if (glance[i]) showPlace({ ...glance[i] }); return true; // just looking: doesn't join the saved places
    case 'glance-retry': loadGlance(true); renderSoon(0); return true;
    case 'glance-up': if (i > 0) { [glance[i - 1], glance[i]] = [glance[i], glance[i - 1]]; saveGlance(); renderGlanceSheet(); } return true;
    case 'glance-down': if (i < glance.length - 1) { [glance[i + 1], glance[i]] = [glance[i], glance[i + 1]]; saveGlance(); renderGlanceSheet(); } return true;
    case 'glance-del': glance.splice(i, 1); saveGlance(); renderGlanceSheet(); return true;
    case 'glance-clear': if (confirm('Remove all places from this list?')) { glance = []; saveGlance(); renderGlanceSheet(); } return true;
    case 'glance-add-res': {
      const p = glanceResults[i];
      if (p) { glanceAdd(p); $('#glanceSearch').value = ''; $('#glanceResults').innerHTML = ''; glanceResults = []; }
      return true;
    }
    case 'glance-add': {
      const lat = +el.dataset.lat, lon = +el.dataset.lon;
      const p = [...state.places, ...QUICK].find((q) => Math.abs(q.lat - lat) < 1e-6 && Math.abs(q.lon - lon) < 1e-6);
      if (p) glanceAdd(p);
      return true;
    }
    default: return false;
  }
}
$('#glanceSearch').addEventListener('input', (e) => { clearTimeout(glanceSearchTimer); glanceSearchTimer = setTimeout(() => glanceSearch(e.target.value), 280); });
// reload the list after editing
new MutationObserver(() => {
  if (!$('#sheetGlance').hidden || !glanceDirty) return;
  glanceDirty = false;
  loadGlance(true);
  render();
}).observe($('#sheetGlance'), { attributes: true, attributeFilter: ['hidden'] });

/* -------------------------------------------------------------------- map
   A small built-in map (no outside library): USGS topo base, NWS NEXRAD
   radar via Iowa Environmental Mesonet, and each model's forecast
   precipitation drawn from an Open-Meteo grid of points.                  */
const TILE = 256;
const MAP_MODELS = [['gfs', 'gfs_seamless'], ['ecmwf', 'ecmwf_ifs025'], ['icon', 'icon_seamless'], ['gem', 'gem_seamless'], ['nbm', 'ncep_nbm_conus'], ['ukmo', 'ukmo_seamless']];
const RADAR_FRAMES = [50, 40, 30, 20, 10, 0]; // minutes ago
const mapUI = { mode: 'radar', frame: RADAR_FRAMES.length - 1, hour: 0, model: 'gfs', playing: false, base: 'dark', zoom: 8 };
const fcCache = {}; // key -> grid data
let fcLoading = null;

function mproject(lat, lon, z) {
  const s = TILE * 2 ** z, sin = Math.sin((clamp(lat, -85, 85) * Math.PI) / 180);
  return { x: ((lon + 180) / 360) * s, y: (0.5 - Math.log((1 + sin) / (1 - sin)) / (4 * Math.PI)) * s };
}
function munproject(x, y, z) {
  const s = TILE * 2 ** z, n = Math.PI - (2 * Math.PI * y) / s;
  return { lat: (180 / Math.PI) * Math.atan(0.5 * (Math.exp(n) - Math.exp(-n))), lon: (x / s) * 360 - 180 };
}
const radarBucket = () => Math.floor(Date.now() / 300000);
function radarURL(min, z, x, y, alt) {
  const name = alt ? (min ? `nexrad-n0q-900913-m${String(min).padStart(2, '0')}m` : 'nexrad-n0q-900913') : (min ? `nexrad-n0q-m${String(min).padStart(2, '0')}m` : 'nexrad-n0q');
  return `https://mesonet.agron.iastate.edu/cache/tile.py/1.0.0/${name}/${z}/${x}/${y}.png?v=${radarBucket()}`;
}
const baseURL = (z, x, y) => `https://basemap.nationalmap.gov/arcgis/rest/services/USGSTopo/MapServer/tile/${z}/${y}/${x}`;

class MapView {
  constructor(el, { lat, lon, zoom = 8, interactive = false } = {}) {
    this.el = el; this.z = zoom; this.minZ = 4; this.maxZ = 11;
    this.center = { lat, lon }; this.interactive = interactive;
    el.classList.add('map');
    el.innerHTML = `<div class="map__inner"><div class="map__base"></div><div class="map__frames"></div><canvas class="map__fc"></canvas><svg class="map__ov"></svg></div>`;
    this.inner = el.querySelector('.map__inner');
    this.baseEl = el.querySelector('.map__base');
    this.framesEl = el.querySelector('.map__frames');
    this.canvas = el.querySelector('.map__fc');
    this.ov = el.querySelector('.map__ov');
    this.baseTiles = new Map();
    this.frames = RADAR_FRAMES.map((min) => { const d = document.createElement('div'); d.className = 'map__frame'; this.framesEl.appendChild(d); return { min, el: d, tiles: new Map() }; });
    this.fcImage = null; this.fcBox = null;
    this.points = []; this.line = [];
    this.raf = 0;
    if (interactive) this.bind();
    if (window.ResizeObserver) { this.ro = new ResizeObserver(() => this.draw()); this.ro.observe(el); }
  }
  destroy() { this.ro && this.ro.disconnect(); this.el.innerHTML = ''; }
  view() {
    const W = this.el.clientWidth || 320, H = this.el.clientHeight || 240;
    const c = mproject(this.center.lat, this.center.lon, this.z);
    return { W, H, left: c.x - W / 2, top: c.y - H / 2 };
  }
  sync(container, store, urlFn, v, altFn) {
    const n = 2 ** this.z;
    const x0 = Math.floor(v.left / TILE), x1 = Math.floor((v.left + v.W) / TILE);
    const y0 = Math.max(0, Math.floor(v.top / TILE)), y1 = Math.min(n - 1, Math.floor((v.top + v.H) / TILE));
    const keep = new Set();
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) {
      const xx = ((x % n) + n) % n, key = `${this.z}/${x}/${y}`;
      keep.add(key);
      let img = store.get(key);
      if (!img) {
        img = new Image(); img.className = 'tile'; img.alt = ''; img.decoding = 'async'; img.draggable = false;
        img.onerror = () => {
          if (altFn && !img.dataset.alt) { img.dataset.alt = '1'; img.src = altFn(this.z, xx, y); }
          else img.style.visibility = 'hidden';
        };
        img.src = urlFn(this.z, xx, y);
        store.set(key, img); container.appendChild(img);
      }
      img.style.transform = `translate(${Math.round(x * TILE - v.left)}px,${Math.round(y * TILE - v.top)}px)`;
    }
    for (const [k, img] of store) if (!keep.has(k)) { img.remove(); store.delete(k); }
  }
  draw() {
    const v = this.view();
    const mode = this.interactive ? mapUI.mode : this.mode || 'radar';
    const frame = this.interactive ? mapUI.frame : this.frames.length - 1;
    this.el.dataset.base = this.interactive ? mapUI.base : 'dark';
    this.sync(this.baseEl, this.baseTiles, baseURL, v);
    const radar = mode === 'radar';
    this.framesEl.style.display = radar ? '' : 'none';
    if (radar) {
      // the shown frame gets drawn; the others load in the background for smooth playback
      this.frames.forEach((f, i) => {
        const showing = i === frame;
        if (showing || this.interactive || i === this.frames.length - 1) this.sync(f.el, f.tiles, (z, x, y) => radarURL(f.min, z, x, y), v, (z, x, y) => radarURL(f.min, z, x, y, true));
        f.el.style.opacity = showing ? 1 : 0;
      });
    }
    this.drawForecast(v, mode);
    this.drawOverlay(v);
  }
  schedule() { if (!this.raf) this.raf = requestAnimationFrame(() => { this.raf = 0; this.draw(); }); }
  setForecastImage(img, box) { this.fcImage = img; this.fcBox = box; this.schedule(); }
  drawForecast(v, mode) {
    const c = this.canvas, dpr = window.devicePixelRatio || 1;
    if (c.width !== Math.round(v.W * dpr) || c.height !== Math.round(v.H * dpr)) { c.width = Math.round(v.W * dpr); c.height = Math.round(v.H * dpr); c.style.width = v.W + 'px'; c.style.height = v.H + 'px'; }
    const ctx = c.getContext('2d');
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, v.W, v.H);
    if (mode !== 'fc' || !this.fcImage || !this.fcBox) return;
    const a = mproject(this.fcBox.n, this.fcBox.w, this.z), b = mproject(this.fcBox.s, this.fcBox.e, this.z);
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = 'high';
    const x0 = a.x - v.left, y0 = a.y - v.top, w = b.x - a.x, h = b.y - a.y;
    ctx.drawImage(this.fcImage, x0, y0, w, h);
    // soften the edges of the forecast area so it doesn't end in a hard box
    ctx.globalCompositeOperation = 'destination-in';
    const fx = ctx.createLinearGradient(x0, 0, x0 + w, 0);
    fx.addColorStop(0, 'rgba(0,0,0,0)'); fx.addColorStop(0.1, 'rgba(0,0,0,1)'); fx.addColorStop(0.9, 'rgba(0,0,0,1)'); fx.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fx; ctx.fillRect(0, 0, v.W, v.H);
    const fy = ctx.createLinearGradient(0, y0, 0, y0 + h);
    fy.addColorStop(0, 'rgba(0,0,0,0)'); fy.addColorStop(0.1, 'rgba(0,0,0,1)'); fy.addColorStop(0.9, 'rgba(0,0,0,1)'); fy.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = fy; ctx.fillRect(0, 0, v.W, v.H);
    ctx.globalCompositeOperation = 'source-over';
  }
  drawOverlay(v) {
    const P = (p) => { const q = mproject(p.lat, p.lon, this.z); return [q.x - v.left, q.y - v.top]; };
    let s = '';
    if (this.line.length > 1) {
      const pts = this.line.map(P).map(([x, y]) => `${x.toFixed(1)},${y.toFixed(1)}`).join(' ');
      s += `<polyline points="${pts}" fill="none" stroke="rgba(0,0,0,.55)" stroke-width="6" stroke-linejoin="round" stroke-linecap="round"/><polyline points="${pts}" fill="none" stroke="#fff" stroke-width="2.5" stroke-dasharray="7 5" stroke-linejoin="round" stroke-linecap="round"/>`;
    }
    this.points.forEach((p) => {
      const [x, y] = P(p);
      if (x < -40 || y < -40 || x > v.W + 40 || y > v.H + 40) return;
      const big = p.main;
      s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${big ? 7 : 4.5}" fill="${big ? '#fff' : '#ffd43b'}" stroke="rgba(10,18,34,.9)" stroke-width="2.5"/>`;
      if (p.label) s += `<text x="${(x + (big ? 11 : 8)).toFixed(1)}" y="${(y + 4).toFixed(1)}" class="map__label${big ? ' is-main' : ''}">${esc(p.label)}</text>`;
    });
    this.ov.setAttribute('viewBox', `0 0 ${v.W} ${v.H}`);
    this.ov.innerHTML = s;
  }
  setZoom(z) {
    const nz = clamp(Math.round(z), this.minZ, this.maxZ);
    if (nz === this.z) return;
    this.z = nz; mapUI.zoom = nz;
    // drop all tiles for the old zoom level
    this.baseTiles.forEach((i) => i.remove()); this.baseTiles.clear();
    this.frames.forEach((f) => { f.tiles.forEach((i) => i.remove()); f.tiles.clear(); });
    this.draw();
    this.onChange && this.onChange();
  }
  bind() {
    const el = this.el, ptrs = new Map();
    let pinch = null, lastTap = 0;
    el.style.touchAction = 'none';
    el.addEventListener('pointerdown', (e) => {
      el.setPointerCapture(e.pointerId);
      ptrs.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (ptrs.size === 2) {
        const [a, b] = [...ptrs.values()];
        pinch = { d0: Math.hypot(a.x - b.x, a.y - b.y), r: 1 };
      } else if (ptrs.size === 1) {
        const now = Date.now();
        if (now - lastTap < 300) this.setZoom(this.z + 1);
        lastTap = now;
      }
    });
    el.addEventListener('pointermove', (e) => {
      const p = ptrs.get(e.pointerId); if (!p) return;
      if (ptrs.size === 1) {
        const c = mproject(this.center.lat, this.center.lon, this.z);
        this.center = munproject(c.x - (e.clientX - p.x), c.y - (e.clientY - p.y), this.z);
        this.center.lat = clamp(this.center.lat, -80, 80);
        p.x = e.clientX; p.y = e.clientY;
        this.schedule();
        this.onChange && this.onChange();
      } else if (ptrs.size === 2 && pinch) {
        p.x = e.clientX; p.y = e.clientY;
        const [a, b] = [...ptrs.values()];
        pinch.r = Math.hypot(a.x - b.x, a.y - b.y) / (pinch.d0 || 1);
        this.inner.style.transform = `scale(${pinch.r})`;
      }
    });
    const end = (e) => {
      ptrs.delete(e.pointerId);
      if (pinch && ptrs.size < 2) {
        const dz = Math.round(Math.log2(pinch.r));
        this.inner.style.transform = '';
        pinch = null;
        if (dz) this.setZoom(this.z + dz);
      }
    };
    el.addEventListener('pointerup', end);
    el.addEventListener('pointercancel', end);
    el.addEventListener('wheel', (e) => { e.preventDefault(); if (Math.abs(e.deltaY) > 4) this.setZoom(this.z + (e.deltaY < 0 ? 1 : -1)); }, { passive: false });
  }
}

/* ---------- forecast grid (Open-Meteo, many points in one request) */
function fcGridFor(lat, lon) {
  const cols = 11, rows = 13, dLon = 0.32, dLat = 0.22;
  const lat0 = Math.round(lat * 10) / 10, lon0 = Math.round(lon * 10) / 10;
  const lats = [], lons = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) {
    lats.push(+(lat0 + ((rows - 1) / 2 - r) * dLat).toFixed(3));
    lons.push(+(lon0 + (c - (cols - 1) / 2) * dLon).toFixed(3));
  }
  return { cols, rows, dLat, dLon, lat0, lon0, lats, lons, key: `${lat0},${lon0}`,
    box: { n: lat0 + ((rows - 1) / 2 + 0.5) * dLat, s: lat0 - ((rows - 1) / 2 + 0.5) * dLat, w: lon0 - ((cols - 1) / 2 + 0.5) * dLon, e: lon0 + ((cols - 1) / 2 + 0.5) * dLon } };
}
async function loadForecastGrid(grid, modelId) {
  const k = `${modelId}|${grid.key}`;
  if (fcCache[k] && Date.now() - fcCache[k].ts < HOUR) return fcCache[k];
  const model = MAP_MODELS.find((m) => m[0] === modelId)[1];
  const url = `https://api.open-meteo.com/v1/forecast?latitude=${grid.lats.join(',')}&longitude=${grid.lons.join(',')}&models=${model}&hourly=precipitation,snowfall&timezone=auto&timeformat=unixtime&forecast_days=3`;
  const j = await getJSON(url, { timeout: 25000, maxWait: 8000 });
  const arr = Array.isArray(j) ? j : [j];
  const now = Date.now();
  const times = (arr[0].hourly.time || []).map((t) => t * 1000);
  const start = Math.max(0, times.findIndex((t) => t >= now - HOUR + 1));
  const T = times.slice(start, start + 48);
  const P = arr.map((o) => (o.hourly.precipitation || []).slice(start, start + 48));
  const S = arr.map((o) => (o.hourly.snowfall || []).slice(start, start + 48));
  const has = P.some((row) => row.some(isNum));
  return (fcCache[k] = { grid, times: T, P, S, has, ts: Date.now() });
}
function forecastImage(d, h) {
  const { cols, rows } = d.grid;
  const off = document.createElement('canvas'); off.width = cols; off.height = rows;
  const ctx = off.getContext('2d'), img = ctx.createImageData(cols, rows);
  let maxP = 0;
  for (let i = 0; i < cols * rows; i++) {
    const p = d.P[i]?.[h], s = d.S[i]?.[h];
    const o = i * 4;
    if (!isNum(p) || p < 0.05) { img.data[o + 3] = 0; continue; }
    maxP = Math.max(maxP, p);
    const k = clamp(Math.log10(p / 0.05) / Math.log10(8 / 0.05), 0, 1);
    const snow = isNum(s) && s * 1.43 >= p * 0.5;
    const from = snow ? [205, 190, 255] : [110, 185, 255], to = snow ? [150, 90, 235] : [25, 85, 225];
    for (let c = 0; c < 3; c++) img.data[o + c] = Math.round(from[c] + (to[c] - from[c]) * k);
    img.data[o + 3] = Math.round((0.35 + 0.55 * k) * 255);
  }
  ctx.putImageData(img, 0, 0);
  return { canvas: off, maxP };
}

/* ---------- inline card + full-screen sheet */
let mapInline = null, mapFull = null, mapTimer = null, inlineEl = null, inlineKey = '';
const radarOK = () => state.place && (!state.place.cc || isUS(state.place)) && state.place.lat > 20 && state.place.lat < 52 && state.place.lon < -60 && state.place.lon > -130;
function mapCardHTML() {
  if (!state.place) return '';
  const radar = radarOK();
  return `<div class="card map-card"><div class="card__title">${ico('map')}${radar ? 'Radar' : 'Precipitation forecast'}<span class="spacer"><button class="link-btn" style="font-size:13px;min-height:0" data-action="map-open">Full screen ›</button></span></div>
    <div id="mapSlot" class="map map--inline"></div>
    <div class="map-legend">${radar ? radarLegend() : fcLegend()}<span class="faint small" style="margin-left:auto">${radar ? 'Latest NWS radar' : 'GFS, next hour'} · tap to explore</span></div></div>`;
}
function radarLegend() { return '<span class="lg lg--radar"></span><span class="faint small">light → heavy</span>'; }
function fcLegend() { return '<span class="lg lg--rain"></span><span class="faint small">rain</span><span class="lg lg--snow"></span><span class="faint small">snow</span>'; }

function mapPoints(mainPlace) {
  const pts = [];
  const same = (p) => mainPlace && Math.abs(p.lat - mainPlace.lat) < 1e-3 && Math.abs(p.lon - mainPlace.lon) < 1e-3;
  glance.forEach((p) => { if (!same(p)) pts.push({ lat: p.lat, lon: p.lon, label: p.name }); });
  if (mainPlace) pts.push({ lat: mainPlace.lat, lon: mainPlace.lon, label: mainPlace.name, main: true });
  return pts;
}
// The small map keeps one DOM element across page re-renders so it doesn't flicker or reload tiles.
async function mountInlineMap() {
  const slot = $('#mapSlot');
  if (!slot || !state.place) return;
  if (!inlineEl) {
    inlineEl = document.createElement('div');
    inlineEl.className = 'map map--inline';
    inlineEl.dataset.action = 'map-open';
    inlineEl.setAttribute('role', 'button');
    inlineEl.setAttribute('aria-label', 'Open the map full screen');
  }
  slot.replaceWith(inlineEl);
  const radar = radarOK();
  const key = `${c4(state.place.lat)},${c4(state.place.lon)}|${glanceCoords()}|${radar}|${radarBucket()}`;
  if (key === inlineKey && mapInline) { mapInline.draw(); return; }
  inlineKey = key;
  if (mapInline && mapInline.ro) mapInline.ro.disconnect();
  mapInline = new MapView(inlineEl, { lat: state.place.lat, lon: state.place.lon, zoom: 7 });
  mapInline.mode = radar ? 'radar' : 'fc';
  mapInline.points = mapPoints(state.place);
  mapInline.draw();
  if (!radar) {
    try {
      const grid = fcGridFor(state.place.lat, state.place.lon);
      const d = await loadForecastGrid(grid, 'gfs');
      if (inlineKey === key && d.has) mapInline.setForecastImage(forecastImage(d, Math.min(1, d.times.length - 1)).canvas, grid.box);
    } catch { /* base map only */ }
  }
}

function openMap() {
  if (!state.place) return;
  if (!radarOK() && mapUI.mode === 'radar') mapUI.mode = 'fc';
  openSheet('#sheetMap');
  requestAnimationFrame(() => {
    const el = $('#mapFull');
    if (!mapFull) {
      mapFull = new MapView(el, { lat: state.place.lat, lon: state.place.lon, zoom: mapUI.zoom, interactive: true });
      mapFull.onChange = () => maybeOfferReload();
    } else {
      mapFull.center = { lat: state.place.lat, lon: state.place.lon };
    }
    const pk = `${c4(state.place.lat)},${c4(state.place.lon)}`;
    if (mapFull.placeKey !== pk) { fcGrid = null; mapFull.placeKey = pk; $('#mapHere').hidden = true; }
    mapFull.points = mapPoints(state.place);
    mapFull.minZ = mapUI.mode === 'fc' ? 7 : 4;
    if (mapFull.z < mapFull.minZ) mapFull.z = mapFull.minZ;
    renderMapControls();
    mapFull.draw();
    if (mapUI.mode === 'fc') refreshForecastLayer();
    else startPlay();
  });
}

function renderMapControls() {
  const radar = mapUI.mode === 'radar';
  const okRadar = radarOK();
  $('#mapModeSeg').innerHTML = `<button class="${radar ? 'is-on' : ''}" data-action="map-mode" data-v="radar" ${okRadar ? '' : 'disabled style="opacity:.4"'}>Radar</button><button class="${!radar ? 'is-on' : ''}" data-action="map-mode" data-v="fc">Model forecast</button>`;
  $('#mapModels').hidden = radar;
  $('#mapModels').innerHTML = MAP_MODELS.map(([id]) => { const s = SRC[id]; return `<button class="chip${mapUI.model === id ? ' is-focus' : ''}" data-action="map-model" data-v="${id}"><span class="swatch${s.dash ? ' swatch--dash' : ''}" style="background:${s.color};color:${s.color}"></span>${esc(s.name)}</button>`; }).join('');
  const slider = $('#mapSlider');
  if (radar) { slider.max = RADAR_FRAMES.length - 1; slider.value = mapUI.frame; }
  else { slider.max = 47; slider.value = mapUI.hour; }
  $('#mapPlay').innerHTML = mapUI.playing ? '<svg viewBox="0 0 24 24" width="20" height="20"><rect x="6" y="5" width="4" height="14" rx="1" fill="currentColor"/><rect x="14" y="5" width="4" height="14" rx="1" fill="currentColor"/></svg>' : '<svg viewBox="0 0 24 24" width="20" height="20"><path d="M7 5l12 7-12 7z" fill="currentColor"/></svg>';
  $('#mapBase').textContent = mapUI.base === 'dark' ? 'Topo map' : 'Dark map';
  $('#mapLegend').innerHTML = radar
    ? `${radarLegend()}<span class="faint small" style="margin-left:auto">NWS NEXRAD via Iowa Environmental Mesonet</span>`
    : `${fcLegend()}<span class="faint small" style="margin-left:auto">Open-Meteo · ${esc(SRC[mapUI.model].full)}</span>`;
  updateTimeLabel();
}
function updateTimeLabel() {
  const lab = $('#mapTime');
  if (mapUI.mode === 'radar') {
    const m = RADAR_FRAMES[mapUI.frame];
    lab.textContent = m === 0 ? 'Latest' : `${m} min ago`;
  } else {
    const d = currentFC();
    const t = d && d.times[mapUI.hour];
    lab.textContent = t ? `${mapUI.hour === 0 ? 'Now · ' : ''}${dayShort(dateKey(t))} ${hourLabel(t)}` : (fcLoading ? 'Loading…' : '—');
  }
}
let fcGrid = null;
function currentFC() { return fcGrid ? fcCache[`${mapUI.model}|${fcGrid.key}`] : null; }
async function refreshForecastLayer() {
  if (!mapFull) return;
  if (!fcGrid) fcGrid = fcGridFor(mapFull.center.lat, mapFull.center.lon);
  const k = `${mapUI.model}|${fcGrid.key}`;
  let d = fcCache[k];
  if (!d) {
    fcLoading = k; updateTimeLabel();
    $('#mapNote').textContent = 'Loading model forecast…';
    try { d = await loadForecastGrid(fcGrid, mapUI.model); }
    catch (e) { $('#mapNote').textContent = `Couldn’t load: ${e.message}`; fcLoading = null; return; }
    fcLoading = null;
    if (mapUI.mode !== 'fc' || k !== `${mapUI.model}|${fcGrid.key}`) return;
  }
  if (!d.has) { $('#mapNote').textContent = `${SRC[mapUI.model].name} doesn’t cover this area.`; mapFull.setForecastImage(null, null); updateTimeLabel(); return; }
  const h = clamp(mapUI.hour, 0, d.times.length - 1);
  const im = forecastImage(d, h);
  mapFull.setForecastImage(im.canvas, fcGrid.box);
  $('#mapNote').textContent = im.maxP < 0.05 ? 'No precipitation in this model for that hour.' : '';
  updateTimeLabel();
}
function maybeOfferReload() {
  if (mapUI.mode !== 'fc' || !fcGrid || !mapFull) return;
  const far = Math.abs(mapFull.center.lat - fcGrid.lat0) > fcGrid.dLat * 3.5 || Math.abs(mapFull.center.lon - fcGrid.lon0) > fcGrid.dLon * 2.8;
  $('#mapHere').hidden = !far;
}
function stepMap(dir = 1) {
  if (mapUI.mode === 'radar') mapUI.frame = (mapUI.frame + dir + RADAR_FRAMES.length) % RADAR_FRAMES.length;
  else { const d = currentFC(); const n = d ? d.times.length : 48; mapUI.hour = (mapUI.hour + dir + n) % n; }
  $('#mapSlider').value = mapUI.mode === 'radar' ? mapUI.frame : mapUI.hour;
  if (mapUI.mode === 'radar') { mapFull && mapFull.schedule(); updateTimeLabel(); } else refreshForecastLayer();
}
function startPlay() {
  stopPlay();
  mapUI.playing = true; renderMapControls();
  const tick = () => {
    if (!mapUI.playing) return;
    stepMap(1);
    const atEnd = mapUI.mode === 'radar' ? mapUI.frame === RADAR_FRAMES.length - 1 : false;
    mapTimer = setTimeout(tick, atEnd ? 1600 : mapUI.mode === 'radar' ? 650 : 750);
  };
  mapTimer = setTimeout(tick, 700);
}
function stopPlay() { clearTimeout(mapTimer); mapTimer = null; if (mapUI.playing) { mapUI.playing = false; if ($('#mapPlay')) renderMapControls(); } }

function mapAction(a, el) {
  const v = el.dataset.v;
  switch (a) {
    case 'map-open': openMap(); return true;
    case 'map-mode':
      if (v === 'radar' && !radarOK()) return true;
      stopPlay(); mapUI.mode = v; renderMapControls();
      if (mapFull) { mapFull.minZ = v === 'fc' ? 7 : 4; if (mapFull.z < mapFull.minZ) mapFull.setZoom(mapFull.minZ); else mapFull.draw(); }
      if (v === 'fc') refreshForecastLayer(); else $('#mapNote').textContent = '';
      $('#mapHere').hidden = true; maybeOfferReload();
      return true;
    case 'map-model': mapUI.model = v; renderMapControls(); refreshForecastLayer(); return true;
    case 'map-play': if (mapUI.playing) stopPlay(); else startPlay(); return true;
    case 'map-zoom': mapFull && mapFull.setZoom(mapFull.z + (+v)); return true;
    case 'map-center': if (mapFull && state.place) { mapFull.center = { lat: state.place.lat, lon: state.place.lon }; mapFull.draw(); maybeOfferReload(); } return true;
    case 'map-base': mapUI.base = mapUI.base === 'dark' ? 'topo' : 'dark'; renderMapControls(); mapFull && mapFull.draw(); return true;
    case 'map-here': if (mapFull) { fcGrid = fcGridFor(mapFull.center.lat, mapFull.center.lon); $('#mapHere').hidden = true; refreshForecastLayer(); } return true;
    default: return false;
  }
}
$('#mapSlider').addEventListener('input', (e) => {
  stopPlay();
  if (mapUI.mode === 'radar') { mapUI.frame = +e.target.value; mapFull && mapFull.schedule(); updateTimeLabel(); }
  else { mapUI.hour = +e.target.value; refreshForecastLayer(); }
});
// stop animation when the map sheet closes; new place → new forecast grid
new MutationObserver(() => { if ($('#sheetMap').hidden) stopPlay(); })
  .observe($('#sheetMap'), { attributes: true, attributeFilter: ['hidden'] });

/* ------------------------------------------------------------------ boot */
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register('sw.js').catch(() => {});
}
(function boot() {
  if (!state.place) { renderWelcome(); return; }
  loadGlance();
  TZ = state.place.tz || deviceTZ;
  const cache = LS.get('wx.cache', null);
  const key = `${c4(state.place.lat)},${c4(state.place.lon)}`;
  if (cache && cache.key === key && Date.now() - cache.ts < 6 * 3600e3) {
    state.data = cache;
    attachExtras(state.place, state.data);
    render();
    if (Date.now() - cache.ts > 10 * 60e3) load(state.place, { keepOld: true });
    else loadExtras(loadToken);
  } else {
    load(state.place);
  }
})();

})();
