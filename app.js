const FUELS = [
  { key: "gasolina_95_e5", label: "Gasolina 95" },
  { key: "gasoleo_a", label: "Diésel" },
  { key: "gasolina_98_e5", label: "Gasolina 98" },
  { key: "gasoleo_premium", label: "Diésel+" },
  { key: "glp", label: "GLP" },
];

const LIVE_DATA_URL = "https://sedeaplicaciones.minetur.gob.es/ServiciosRESTCarburantes/PreciosCarburantes/EstacionesTerrestres/";
const LIVE_CACHE_KEY = "liveStationsData";
const DATA_COLUMNS = ["rotulo", "direccion", "lat", "lon", "gasolina_95_e5", "gasolina_98_e5", "gasoleo_a", "gasoleo_premium", "glp", "horario", "precio_actualizado"];
const PRICE_FIELDS = {
  gasolina_95_e5: "Precio Gasolina 95 E5",
  gasolina_98_e5: "Precio Gasolina 98 E5",
  gasoleo_a: "Precio Gasoleo A",
  gasoleo_premium: "Precio Gasoleo Premium",
  glp: "Precio Gases licuados del petróleo",
};

const state = {
  data: null,
  places: [],
  stations: [],
  origin: null,
  fuel: localStorage.getItem("fuel") || FUELS[0].key,
  radius: Number(localStorage.getItem("radius") || 5),
  screen: "loading",
  query: "",
  gpsError: "",
  postcodeLoading: false,
  postcodeError: "",
  deferredInstall: null,
  installHelp: false,
  isAndroid: /Android/i.test(navigator.userAgent) && !window.matchMedia("(display-mode: standalone)").matches,
  favorites: new Set(JSON.parse(localStorage.getItem("favorites") || "[]")),
  routeFrom: "",
  routeTo: "",
  routeFromPoint: null,
  routeToPoint: null,
  routeGpsLoading: "",
  routeLoading: false,
  routeError: "",
  routeSummary: null,
  routeResults: [],
  refreshing: false,
  dataNotice: "",
};

const root = document.querySelector("#app");
const icon = (name) => {
  const paths = {
    pin: '<path d="M12 21s7-5.1 7-12a7 7 0 1 0-14 0c0 6.9 7 12 7 12Z"/><circle cx="12" cy="9" r="2.4"/>',
    refresh: '<path d="M20 6v5h-5"/><path d="M19 11a7.5 7.5 0 1 0 .2 5"/>',
    locate: '<circle cx="12" cy="12" r="7"/><path d="M12 2v3M12 19v3M2 12h3M19 12h3"/>',
    route: '<path d="m5 12 14-7-7 14-2-6-5-1Z"/>',
    search: '<circle cx="11" cy="11" r="7"/><path d="m16 16 5 5"/>',
    back: '<path d="m15 18-6-6 6-6"/>',
    chevron: '<path d="m9 18 6-6-6-6"/>',
    fuel: '<path d="M12 3C9 7 6 10 6 14a6 6 0 0 0 12 0c0-4-3-7-6-11Z"/>',
    download: '<path d="M12 3v12"/><path d="m7 10 5 5 5-5"/><path d="M5 21h14"/>',
    heart: '<path d="M20.8 4.6a5.5 5.5 0 0 0-7.8 0L12 5.7l-1.1-1.1a5.5 5.5 0 0 0-7.8 7.8l1.1 1.1L12 21l7.7-7.5a5.5 5.5 0 0 0 1.1-8.9Z"/>',
    swap: '<path d="m7 7 3-3 3 3"/><path d="M10 4v12"/><path d="m17 17-3 3-3-3"/><path d="M14 20V8"/>',
    clock: '<circle cx="12" cy="12" r="9"/><path d="M12 7v5l3 2"/>',
    road: '<path d="M9 3 7 21M15 3l2 18M12 7v3M12 14v3"/>',
  };
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
};

function normalize(value = "") {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char]);
}

function parseSpanishNumber(value = "") {
  if (value === null || value === undefined || value === "") return null;
  const number = Number(String(value).replace(",", "."));
  return Number.isFinite(number) ? number : null;
}

function parseMitecoDate(value = "") {
  const match = String(value).match(/^(\d{2})\/(\d{2})\/(\d{4})(?:\s+(\d{1,2}):(\d{2})(?::(\d{2}))?)?/);
  if (!match) return { updated: new Date().toISOString().slice(0, 10), updatedAt: "" };
  const [, day, month, year, hour = "00", minute = "00", second = "00"] = match;
  return {
    updated: `${year}-${month}-${day}`,
    updatedAt: `${year}-${month}-${day}T${hour.padStart(2, "0")}:${minute}:${second.padStart(2, "0")}`,
  };
}

function transformLiveData(apiData) {
  const { updated, updatedAt } = parseMitecoDate(apiData.Fecha);
  const municipios = {};
  for (const item of apiData.ListaEESSPrecio || []) {
    const lat = parseSpanishNumber(item.Latitud);
    const lon = parseSpanishNumber(item["Longitud (WGS84)"]);
    if (!Number.isFinite(lat) || !Number.isFinite(lon)) continue;
    const prices = Object.fromEntries(Object.entries(PRICE_FIELDS).map(([key, field]) => [key, parseSpanishNumber(item[field])]));
    if (!Object.values(prices).some(Number.isFinite)) continue;
    const municipio = item.Municipio || item.Localidad || "Sin municipio";
    const provincia = item.Provincia || "";
    const place = provincia ? `${municipio} (${provincia})` : municipio;
    const row = [
      item.Rótulo || item.Rotulo || "Sin rótulo",
      item.Dirección || item.Direccion || "",
      lat,
      lon,
      prices.gasolina_95_e5,
      prices.gasolina_98_e5,
      prices.gasoleo_a,
      prices.gasoleo_premium,
      prices.glp,
      item.Horario || "",
      updatedAt || updated,
    ];
    if (!municipios[place]) municipios[place] = [];
    municipios[place].push(row);
  }
  return { actualizado: updated, actualizado_hora: updatedAt, fuente: "MITECO", columnas: DATA_COLUMNS, municipios };
}

function saveLiveData(data) {
  try { localStorage.setItem(LIVE_CACHE_KEY, JSON.stringify(data)); } catch {}
}

function loadSavedLiveData() {
  try { return JSON.parse(localStorage.getItem(LIVE_CACHE_KEY) || "null"); } catch { return null; }
}

async function fetchWithTimeout(url, options = {}, timeout = 18000) {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeout);
  try {
    return await fetch(url, { ...options, signal: controller.signal });
  } finally {
    clearTimeout(timer);
  }
}

async function fetchLiveData() {
  const response = await fetchWithTimeout(LIVE_DATA_URL, { cache: "no-store" });
  if (!response.ok) throw new Error("live-data");
  return transformLiveData(await response.json());
}

async function fetchStaticData() {
  const response = await fetch("./data/stations.json", { cache: "no-cache" });
  if (!response.ok) throw new Error("static-data");
  return response.json();
}

function setData(data) {
  state.data = data;
  flattenData(state.data);
}

function searchPlaces(query) {
  const words = normalize(query).trim().split(/\s+/).filter(Boolean);
  if (!words.length) return [];
  return state.places
    .filter((place) => words.every((word) => normalize(place.name).includes(word)))
    .sort((a, b) => {
      const aName = normalize(a.name);
      const bName = normalize(b.name);
      return Number(bName.startsWith(words[0])) - Number(aName.startsWith(words[0])) || aName.localeCompare(bName, "es");
    });
}

function distance(a, b) {
  const rad = Math.PI / 180;
  const dLat = (b.lat - a.lat) * rad;
  const dLon = (b.lon - a.lon) * rad;
  const x = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * rad) * Math.cos(b.lat * rad) * Math.sin(dLon / 2) ** 2;
  return 12742 * Math.asin(Math.sqrt(x));
}

function flattenData(data) {
  const cols = data.columnas;
  state.places = Object.entries(data.municipios).map(([name, rows]) => {
    const stations = rows.map((row) => Object.fromEntries(cols.map((col, i) => [col, row[i]])));
    const valid = stations.filter((s) => Number.isFinite(s.lat) && Number.isFinite(s.lon));
    const lat = valid.reduce((sum, s) => sum + s.lat, 0) / valid.length;
    const lon = valid.reduce((sum, s) => sum + s.lon, 0) / valid.length;
    return { name, lat, lon, stations };
  });
  state.stations = state.places.flatMap((p) => p.stations);
}

function formatPrice(price) { return Number(price).toFixed(3).replace(".", ","); }
function formatDistance(km) { return km < 1 ? `${Math.round(km * 1000)} m` : `${km.toFixed(1).replace(".", ",")} km`; }
function formatDuration(minutes) { const rounded = Math.max(1, Math.round(minutes / 5) * 5); const hours = Math.floor(rounded / 60); const rest = rounded % 60; return hours ? `${hours} h${rest ? ` ${rest} min` : ""}` : `${rest} min`; }
function dateLabel(raw) {
  if (!raw) return "sin fecha";
  const date = new Date(raw.includes("T") ? raw : `${raw}T12:00:00`);
  return new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short" }).format(date);
}
function dateTimeLabel(raw) {
  if (!raw) return dateLabel(state.data?.actualizado);
  if (!raw.includes("T")) return dateLabel(raw);
  const date = new Date(raw.includes("T") ? raw : `${raw}T12:00:00`);
  return new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" }).format(date);
}
function priceDate(station) { return dateTimeLabel(station.precio_actualizado || state.data?.actualizado_hora || state.data?.actualizado); }
function mapsUrl(station) { return `https://www.google.com/maps/dir/?api=1&destination=${station.lat},${station.lon}`; }
function stationId(station) { return `${station.lat.toFixed(5)},${station.lon.toFixed(5)}`; }
function isFavorite(station) { return state.favorites.has(stationId(station)); }
function favoriteButton(station) {
  const active = isFavorite(station);
  return `<button class="favorite-button${active ? " active" : ""}" data-favorite="${stationId(station)}" aria-label="${active ? "Quitar de favoritas" : "Añadir a favoritas"}" aria-pressed="${active}">${icon("heart")}</button>`;
}

function bottomNav(active) {
  return `<nav class="bottom-nav three" aria-label="Navegación">
    <button class="${active === "near" ? "active" : ""}" data-action="near">${icon("pin")}<span>Cerca</span></button>
    <button class="${active === "route" ? "active" : ""}" data-action="route-mode">${icon("route")}<span>Ruta</span></button>
    <button class="${active === "search" ? "active" : ""}" data-action="change">${icon("search")}<span>Buscar</span></button>
  </nav>`;
}

function selectOrigin(origin) {
  state.origin = origin;
  state.routeFrom = origin.name;
  state.routeFromPoint = Number.isFinite(origin.lat) && Number.isFinite(origin.lon) ? origin : null;
  state.screen = "results";
  state.query = "";
  localStorage.setItem("origin", JSON.stringify({ name: origin.name, lat: origin.lat, lon: origin.lon }));
  render();
}

function nearby() {
  if (!state.origin) return [];
  return state.stations
    .filter((station) => Number.isFinite(station[state.fuel]))
    .map((station) => ({ ...station, distance: distance(state.origin, station) }))
    .filter((station) => station.distance <= state.radius)
    .sort((a, b) => a[state.fuel] - b[state.fuel] || a.distance - b.distance);
}

function header(showBack = false) {
  return `<header class="topbar">
    ${showBack ? `<button class="icon-button" data-action="back" aria-label="Volver">${icon("back")}</button>` : ""}
    <h1>Gasolina cerca</h1>
    <div class="fresh"><i></i><span>${state.refreshing ? "Actualizando..." : `MITECO ${dateTimeLabel(state.data.actualizado_hora || state.data.actualizado)}`}</span></div>
    <button class="icon-button" data-action="refresh" aria-label="Actualizar precios">${icon("refresh")}</button>
  </header>`;
}

function picker() {
  const matches = state.query.trim().length > 1 ? searchPlaces(state.query) : [];
  const postcode = /^\d{5}$/.test(state.query.trim()) ? state.query.trim() : "";
  return `<div class="shell picker-screen">
    ${header(false)}
    <main class="picker-main">
      <div class="picker-copy"><h2>¿Desde dónde buscas?</h2><p>Usa tu ubicación o escribe un pueblo, ciudad o código postal. La búsqueda por nombre funciona sin conexión; el código postal necesita internet.</p></div>
      <button class="primary locate-button" data-action="gps">${icon("locate")} Usar mi ubicación</button>
      ${state.isAndroid ? `<button class="secondary install-button" data-action="install">${icon("download")} Instalar en Android</button>` : ""}
      ${state.installHelp ? `<p class="message install-help">Si no aparece el aviso, abre el menú ⋮ de Chrome y toca <b>Instalar aplicación</b> o <b>Añadir a pantalla de inicio</b>.</p>` : ""}
      ${state.gpsError ? `<p class="message error">${state.gpsError}</p>` : ""}
      <div class="divider"><span>o busca un lugar</span></div>
      <label class="search-field">${icon("search")}<input id="place-search" type="search" value="${escapeHtml(state.query)}" placeholder="Pueblo, ciudad o código postal" autocomplete="off" enterkeyhint="search" autofocus /></label>
      ${postcode ? `<button class="postcode-result" data-postcode="${postcode}" ${state.postcodeLoading ? "disabled" : ""}>${icon("pin")}<span>${state.postcodeLoading ? "Buscando código postal…" : `Buscar cerca del código postal ${postcode}`}</span>${icon("chevron")}</button>` : ""}
      ${state.postcodeError ? `<p class="message error">${state.postcodeError}</p>` : ""}
      ${matches.length ? `<p class="result-count">${matches.length} ${matches.length === 1 ? "lugar encontrado" : "lugares encontrados"}</p>` : ""}
      <div class="search-results">${matches.slice(0, 40).map((p) => `<button data-place="${encodeURIComponent(p.name)}"><span>${p.name}</span>${icon("chevron")}</button>`).join("")}</div>
      ${matches.length > 40 ? `<p class="result-count">Escribe alguna palabra más para afinar los resultados.</p>` : ""}
      <p class="offline-note">${state.stations.length.toLocaleString("es-ES")} estaciones disponibles sin conexión</p>
    </main>
    ${bottomNav("search")}
  </div>`;
}

function stationRow(station) {
  return `<div class="station-row">
    <a class="station-main" href="${mapsUrl(station)}" target="_blank" rel="noopener">
      <div class="station-copy"><strong>${station.rotulo}</strong><span>${station.direccion}</span><small>${icon("pin")} ${formatDistance(station.distance)} · ${station.horario || "Horario no disponible"}</small></div>
      <div class="row-price"><b>${formatPrice(station[state.fuel])}</b><span>€/L</span><small>${priceDate(station)}</small></div>${icon("chevron")}
    </a>${favoriteButton(station)}
  </div>`;
}

function results() {
  const stations = nearby();
  const best = stations[0];
  const highest = stations.at(-1)?.[state.fuel] || best?.[state.fuel];
  const saving = best ? Math.max(0, (highest - best[state.fuel]) * 50) : 0;
  return `<div class="shell results-screen">
    ${header(false)}
    <main>
      <button class="origin-control" data-action="change">${icon("pin")}<span>Desde <b>${state.origin.name}</b></span><em>Cambiar</em></button>
      <div class="fuel-tabs" role="group" aria-label="Tipo de carburante">${FUELS.map((fuel) => `<button data-fuel="${fuel.key}" aria-pressed="${fuel.key === state.fuel}">${icon("fuel")}${fuel.label}</button>`).join("")}</div>
      <div class="radius-control"><label for="radius">Radio</label><input id="radius" type="range" min="1" max="30" value="${state.radius}" /><output>${state.radius} km</output></div>
      ${state.dataNotice ? `<p class="message data-notice">${state.dataNotice}</p>` : ""}
      ${best ? `<section class="best-card">
        <div class="best-head"><div class="best-label">Mejor precio</div>${favoriteButton(best)}</div>
        <div class="best-grid"><div class="best-price"><b>${formatPrice(best[state.fuel])}</b><span>€/L</span><small>${priceDate(best)}</small></div><div class="best-station"><strong>${best.rotulo}</strong><span>${best.direccion}</span><small>${icon("pin")} ${formatDistance(best.distance)}</small></div></div>
        <p class="saving">Ahorras <b>${saving.toFixed(2).replace(".", ",")} €</b> por depósito de 50 L</p>
        <a class="primary route-button" href="${mapsUrl(best)}" target="_blank" rel="noopener">${icon("route")} Cómo llegar</a>
      </section>
      <section class="others"><div class="section-title"><h2>Otras cerca</h2><span>${stations.length} en ${state.radius} km</span></div>${stations.slice(1, 15).map(stationRow).join("")}</section>` : `<div class="empty"><h2>No hay precios en este radio</h2><p>Prueba a ampliar la distancia o cambia el combustible.</p><button class="primary" data-action="expand">Ampliar a 30 km</button></div>`}
    </main>
    ${bottomNav("near")}
  </div>`;
}

function routeSuggestions(value) {
  return value.trim().length > 1 ? searchPlaces(value).slice(0, 5) : [];
}

function routeMapsUrl(station) {
  const from = state.routeSummary?.from;
  const to = state.routeSummary?.to;
  if (!from || !to) return mapsUrl(station);
  return `https://www.google.com/maps/dir/?api=1&origin=${from.lat},${from.lon}&destination=${to.lat},${to.lon}&waypoints=${station.lat},${station.lon}`;
}

function routeOption(station, featured = false) {
  return `<article class="route-option${featured ? " featured" : ""}">
    <div class="route-option-head"><div><strong>${station.rotulo}</strong><span>${station.direccion}</span></div>${favoriteButton(station)}</div>
    <div class="route-option-body"><div class="route-price"><b>${formatPrice(station[state.fuel])}</b><span>€/L</span><small>${priceDate(station)}</small></div>
      <div class="route-metrics"><span>${icon("clock")} Desvío ${Math.max(0, Math.round(station.detourMin))} min</span><span>${icon("route")} A ${Math.round(station.alongKm)} km</span></div>
    </div>
    ${featured ? `<a class="primary route-add" href="${routeMapsUrl(station)}" target="_blank" rel="noopener">${icon("route")} Añadir a ruta</a>` : `<a class="route-link" href="${routeMapsUrl(station)}" target="_blank" rel="noopener">Añadir a ruta ${icon("chevron")}</a>`}
  </article>`;
}

function routeScreen() {
  const fromMatches = routeSuggestions(state.routeFrom);
  const toMatches = routeSuggestions(state.routeTo);
  const best = state.routeResults[0];
  return `<div class="shell route-screen">
    ${header(false)}
    <main class="route-main">
      <h2>Planifica tu ruta</h2>
      <div class="route-fields">
        <label><span>Salida</span><input id="route-from" value="${escapeHtml(state.routeFrom)}" placeholder="Pueblo, ciudad o código postal" autocomplete="off" /></label>
        <button class="swap-button" data-action="swap-route" aria-label="Intercambiar salida y destino">${icon("swap")}</button>
        <label><span>Destino</span><input id="route-to" value="${escapeHtml(state.routeTo)}" placeholder="Pueblo, ciudad o código postal" autocomplete="off" /></label>
      </div>
      <div class="route-location-actions">
        <button class="secondary" data-action="route-gps" data-route-target="from" ${state.routeGpsLoading ? "disabled" : ""}>${icon("locate")} ${state.routeGpsLoading === "from" ? "Localizando…" : "GPS en salida"}</button>
        <button class="secondary" data-action="route-gps" data-route-target="to" ${state.routeGpsLoading ? "disabled" : ""}>${icon("locate")} ${state.routeGpsLoading === "to" ? "Localizando…" : "GPS en destino"}</button>
      </div>
      ${fromMatches.length && document.activeElement?.id === "route-from" ? `<div class="route-suggestions">${fromMatches.map((place) => `<button data-route-place="from" data-place-name="${encodeURIComponent(place.name)}">${place.name}${icon("chevron")}</button>`).join("")}</div>` : ""}
      ${toMatches.length && document.activeElement?.id === "route-to" ? `<div class="route-suggestions">${toMatches.map((place) => `<button data-route-place="to" data-place-name="${encodeURIComponent(place.name)}">${place.name}${icon("chevron")}</button>`).join("")}</div>` : ""}
      <div class="fuel-tabs route-fuels" role="group" aria-label="Combustible para la ruta">${FUELS.map((fuel) => `<button data-fuel="${fuel.key}" aria-pressed="${fuel.key === state.fuel}">${icon("fuel")}${fuel.label}</button>`).join("")}</div>
      <button class="primary route-search-button" data-action="calculate-route" ${state.routeLoading ? "disabled" : ""}>${state.routeLoading ? "Calculando ruta…" : "Buscar paradas"}</button>
      ${state.routeError ? `<p class="message error">${state.routeError}</p>` : ""}
      ${state.routeSummary ? `<div class="route-summary">${icon("road")}<strong>${Math.round(state.routeSummary.distanceKm)} km · ${formatDuration(state.routeSummary.durationMin)}</strong><span>${state.routeResults.length} opciones con poco desvío</span></div>` : ""}
      ${best ? `<section class="route-results"><h3>Mejor parada</h3>${routeOption(best, true)}${state.routeResults.length > 1 ? `<h3>Otras opciones</h3>${state.routeResults.slice(1, 7).map((station) => routeOption(station)).join("")}` : ""}</section>` : ""}
    </main>
    ${bottomNav("route")}
  </div>`;
}

async function geocodeLocation(value, point = null) {
  if (point && Number.isFinite(point.lat) && Number.isFinite(point.lon)) return point;
  if (state.origin && normalize(value) === normalize(state.origin.name) && Number.isFinite(state.origin.lat) && Number.isFinite(state.origin.lon)) return state.origin;
  const local = searchPlaces(value)[0];
  if (local) return { name: local.name, lat: local.lat, lon: local.lon };
  const response = await fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=es&q=${encodeURIComponent(value)}&limit=1&accept-language=es`);
  if (!response.ok) throw new Error("geocode");
  const results = await response.json();
  if (!results.length) throw new Error("not-found");
  return { name: results[0].display_name.split(",").slice(0, 2).join(","), lat: Number(results[0].lat), lon: Number(results[0].lon) };
}

function corridorMetrics(point, start, end) {
  const midLat = ((start.lat + end.lat) / 2) * Math.PI / 180;
  const project = (location) => ({ x: location.lon * 111.32 * Math.cos(midLat), y: location.lat * 110.57 });
  const p = project(point), a = project(start), b = project(end);
  const dx = b.x - a.x, dy = b.y - a.y;
  const lengthSq = dx * dx + dy * dy || 1;
  const progress = ((p.x - a.x) * dx + (p.y - a.y) * dy) / lengthSq;
  const clamped = Math.max(0, Math.min(1, progress));
  const corridorKm = Math.hypot(p.x - (a.x + clamped * dx), p.y - (a.y + clamped * dy));
  return { progress, corridorKm };
}

async function calculateRoute() {
  if (!state.routeFrom.trim() || !state.routeTo.trim()) { state.routeError = "Indica tanto la salida como el destino."; render(); return; }
  state.routeLoading = true; state.routeError = ""; state.routeResults = []; state.routeSummary = null; render();
  try {
    const [from, to] = await Promise.all([geocodeLocation(state.routeFrom, state.routeFromPoint), geocodeLocation(state.routeTo, state.routeToPoint)]);
    const baseUrl = `https://router.project-osrm.org/route/v1/driving/${from.lon},${from.lat};${to.lon},${to.lat}?overview=false`;
    const baseResponse = await fetch(baseUrl);
    const baseData = await baseResponse.json();
    if (!baseResponse.ok || baseData.code !== "Ok" || !baseData.routes?.length) throw new Error("route");
    const base = baseData.routes[0];
    const candidates = state.stations
      .filter((station) => Number.isFinite(station[state.fuel]))
      .map((station) => ({ ...station, ...corridorMetrics(station, from, to) }))
      .filter((station) => station.progress > -0.08 && station.progress < 1.08 && station.corridorKm <= 25)
      .sort((a, b) => (a[state.fuel] + a.corridorKm * .003) - (b[state.fuel] + b.corridorKm * .003))
      .slice(0, 45);
    if (!candidates.length) throw new Error("stations");
    const coords = [from, ...candidates, to].map((point) => `${point.lon},${point.lat}`).join(";");
    const last = candidates.length + 1;
    const candidateIndexes = candidates.map((_, index) => index + 1).join(";");
    const [outboundResponse, inboundResponse] = await Promise.all([
      fetch(`https://router.project-osrm.org/table/v1/driving/${coords}?sources=0&destinations=${candidateIndexes};${last}&annotations=distance,duration`),
      fetch(`https://router.project-osrm.org/table/v1/driving/${coords}?sources=${candidateIndexes}&destinations=${last}&annotations=distance,duration`),
    ]);
    const [outbound, inbound] = await Promise.all([outboundResponse.json(), inboundResponse.json()]);
    if (outbound.code !== "Ok" || inbound.code !== "Ok") throw new Error("matrix");
    const evaluated = candidates.map((station, index) => {
      const startDistance = outbound.distances[0][index];
      const endDistance = inbound.distances[index][0];
      const startDuration = outbound.durations[0][index];
      const endDuration = inbound.durations[index][0];
      if (![startDistance, endDistance, startDuration, endDuration].every(Number.isFinite)) return null;
      const detourKm = Math.max(0, (startDistance + endDistance - base.distance) / 1000);
      const detourMin = Math.max(0, (startDuration + endDuration - base.duration) / 60);
      const score = station[state.fuel] * 50 + detourKm * station[state.fuel] * .07 + detourMin * .35;
      return { ...station, detourKm, detourMin, alongKm: startDistance / 1000, score };
    }).filter(Boolean).filter((station) => station.detourKm <= 35 && station.detourMin <= 30).sort((a, b) => a.score - b.score);
    if (!evaluated.length) throw new Error("detour");
    state.routeSummary = { from, to, distanceKm: base.distance / 1000, durationMin: base.duration / 60 };
    state.routeResults = evaluated.slice(0, 10);
  } catch (error) {
    state.routeError = "No hemos podido calcular esa ruta. Revisa los lugares y la conexión e inténtalo de nuevo.";
  } finally { state.routeLoading = false; render(); }
}

async function refreshPrices() {
  state.refreshing = true;
  state.dataNotice = "";
  render();
  try {
    const data = await fetchLiveData();
    setData(data);
    saveLiveData(data);
    state.dataNotice = `Precios oficiales actualizados: ${dateTimeLabel(data.actualizado_hora || data.actualizado)}.`;
  } catch {
    state.dataNotice = "No se han podido actualizar los precios oficiales. Sigues viendo la última copia disponible.";
  } finally {
    state.refreshing = false;
    render();
  }
}

function useRouteGps(target) {
  if (!navigator.geolocation) {
    state.routeError = "Este navegador no permite usar GPS. Escribe una salida o destino manual.";
    render();
    return;
  }
  state.routeGpsLoading = target;
  state.routeError = "";
  render();
  navigator.geolocation.getCurrentPosition(
    (position) => {
      const point = { name: "Mi ubicación", lat: position.coords.latitude, lon: position.coords.longitude };
      if (target === "from") { state.routeFrom = point.name; state.routeFromPoint = point; } else { state.routeTo = point.name; state.routeToPoint = point; }
      if (target === "from") {
        state.origin = point;
        localStorage.setItem("origin", JSON.stringify(point));
      }
      state.routeResults = [];
      state.routeSummary = null;
      state.routeGpsLoading = "";
      render();
    },
    () => {
      state.routeGpsLoading = "";
      state.routeError = "No hemos podido acceder a tu ubicación. Revisa el permiso GPS o escribe una salida manual.";
      render();
    },
    { enableHighAccuracy: true, timeout: 12000, maximumAge: 300000 }
  );
}

function render() {
  if (state.screen === "loading") root.innerHTML = `<div class="loading"><div class="app-mark">${icon("fuel")}</div><strong>Gasolina cerca</strong><span>Cargando precios…</span></div>`;
  else if (state.screen === "error") root.innerHTML = `<div class="loading"><strong>No se pudieron cargar los precios</strong><button class="primary" data-action="refresh">Reintentar</button></div>`;
  else root.innerHTML = state.screen === "picker" ? picker() : state.screen === "route" ? routeScreen() : results();
}

root.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action], [data-place], [data-fuel], [data-postcode], [data-favorite], [data-route-place]");
  if (!button) return;
  if (button.dataset.favorite) {
    const id = button.dataset.favorite;
    if (state.favorites.has(id)) state.favorites.delete(id); else state.favorites.add(id);
    localStorage.setItem("favorites", JSON.stringify([...state.favorites]));
    render(); return;
  }
  if (button.dataset.routePlace) {
    const name = decodeURIComponent(button.dataset.placeName);
    if (button.dataset.routePlace === "from") { state.routeFrom = name; state.routeFromPoint = null; } else { state.routeTo = name; state.routeToPoint = null; }
    render(); return;
  }
  if (button.dataset.place) selectOrigin(state.places.find((p) => p.name === decodeURIComponent(button.dataset.place)));
  if (button.dataset.fuel) {
    state.fuel = button.dataset.fuel; localStorage.setItem("fuel", state.fuel);
    if (state.screen === "route") { state.routeResults = []; state.routeSummary = null; }
    render();
  }
  if (button.dataset.postcode) {
    state.postcodeLoading = true; state.postcodeError = ""; render();
    const code = button.dataset.postcode;
    fetch(`https://nominatim.openstreetmap.org/search?format=jsonv2&countrycodes=es&postalcode=${encodeURIComponent(code)}&limit=1&accept-language=es`)
      .then((response) => { if (!response.ok) throw new Error("postcode"); return response.json(); })
      .then((places) => {
        if (!places.length) throw new Error("not-found");
        const place = places[0];
        const locality = place.display_name.split(",").slice(0, 2).join(",");
        selectOrigin({ name: `CP ${code} · ${locality}`, lat: Number(place.lat), lon: Number(place.lon) });
      })
      .catch(() => { state.postcodeLoading = false; state.postcodeError = "No hemos podido localizar ese código postal. Comprueba el número o inténtalo con el nombre del municipio."; render(); });
  }
  const action = button.dataset.action;
  if (action === "change" || action === "back") { state.screen = state.origin && action === "back" ? "results" : "picker"; render(); }
  if (action === "near") { state.screen = state.origin ? "results" : "picker"; render(); }
  if (action === "route-mode") { state.screen = "route"; render(); }
  if (action === "swap-route") { [state.routeFrom, state.routeTo] = [state.routeTo, state.routeFrom]; [state.routeFromPoint, state.routeToPoint] = [state.routeToPoint, state.routeFromPoint]; state.routeResults = []; state.routeSummary = null; render(); }
  if (action === "calculate-route") calculateRoute();
  if (action === "route-gps") useRouteGps(button.dataset.routeTarget);
  if (action === "refresh") refreshPrices();
  if (action === "expand") { state.radius = 30; localStorage.setItem("radius", "30"); render(); }
  if (action === "install") {
    if (state.deferredInstall) {
      const prompt = state.deferredInstall;
      prompt.prompt();
      prompt.userChoice.finally(() => { state.deferredInstall = null; render(); });
    } else {
      state.installHelp = true; render();
    }
  }
  if (action === "gps") {
    button.disabled = true; button.innerHTML = `${icon("locate")} Localizando…`;
    navigator.geolocation.getCurrentPosition(
      (position) => selectOrigin({ name: "Mi ubicación", lat: position.coords.latitude, lon: position.coords.longitude }),
      () => { state.gpsError = "No hemos podido acceder a tu ubicación. Revisa el permiso o busca tu municipio."; render(); },
      { enableHighAccuracy: true, timeout: 12000, maximumAge: 300000 }
    );
  }
});

root.addEventListener("input", (event) => {
  if (event.target.id === "place-search") { state.query = event.target.value; render(); const input = document.querySelector("#place-search"); input?.focus(); input?.setSelectionRange(state.query.length, state.query.length); }
  if (event.target.id === "radius") { state.radius = Number(event.target.value); localStorage.setItem("radius", state.radius); render(); }
  if (event.target.id === "route-from" || event.target.id === "route-to") {
    const id = event.target.id;
    if (id === "route-from") { state.routeFrom = event.target.value; state.routeFromPoint = null; } else { state.routeTo = event.target.value; state.routeToPoint = null; }
    render(); const input = document.querySelector(`#${id}`); input?.focus(); input?.setSelectionRange(input.value.length, input.value.length);
  }
});

async function init() {
  render();
  try {
    let data;
    try {
      data = await fetchLiveData();
      saveLiveData(data);
    } catch {
      data = loadSavedLiveData() || await fetchStaticData();
      state.dataNotice = data.fuente === "MITECO" ? "Sin conexión: usando la última copia oficial guardada." : "Sin conexión: usando la instantánea incluida con la app.";
    }
    setData(data);
    const saved = JSON.parse(localStorage.getItem("origin") || "null");
    if (saved) { state.origin = saved; state.routeFrom = saved.name; state.routeFromPoint = Number.isFinite(saved.lat) && Number.isFinite(saved.lon) ? saved : null; state.screen = "results"; } else state.screen = "picker";
  } catch { state.screen = "error"; }
  render();
  if ("serviceWorker" in navigator) navigator.serviceWorker.register("./sw.js");
}

window.addEventListener("beforeinstallprompt", (event) => {
  event.preventDefault();
  state.deferredInstall = event;
  render();
});
window.addEventListener("appinstalled", () => { state.deferredInstall = null; state.isAndroid = false; render(); });

init();
