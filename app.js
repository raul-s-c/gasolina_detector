const FUELS = [
  { key: "gasolina_95_e5", label: "Gasolina 95" },
  { key: "gasoleo_a", label: "Diésel" },
  { key: "gasolina_98_e5", label: "Gasolina 98" },
  { key: "gasoleo_premium", label: "Diésel+" },
  { key: "glp", label: "GLP" },
];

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
  };
  return `<svg aria-hidden="true" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths[name]}</svg>`;
};

function normalize(value = "") {
  return value.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLowerCase();
}

function escapeHtml(value = "") {
  return String(value).replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#039;" })[char]);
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
function dateLabel(raw) { return new Intl.DateTimeFormat("es-ES", { day: "numeric", month: "short" }).format(new Date(`${raw}T12:00:00`)); }
function mapsUrl(station) { return `https://www.google.com/maps/dir/?api=1&destination=${station.lat},${station.lon}`; }

function selectOrigin(origin) {
  state.origin = origin;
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
    <div class="fresh"><i></i><span>Precios del ${dateLabel(state.data.actualizado)}</span></div>
    <button class="icon-button" data-action="refresh" aria-label="Actualizar">${icon("refresh")}</button>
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
  </div>`;
}

function stationRow(station) {
  return `<a class="station-row" href="${mapsUrl(station)}" target="_blank" rel="noopener">
    <div class="station-copy"><strong>${station.rotulo}</strong><span>${station.direccion}</span><small>${icon("pin")} ${formatDistance(station.distance)} · ${station.horario || "Horario no disponible"}</small></div>
    <div class="row-price"><b>${formatPrice(station[state.fuel])}</b><span>€/L</span></div>${icon("chevron")}
  </a>`;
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
      ${best ? `<section class="best-card">
        <div class="best-label">Mejor precio</div>
        <div class="best-grid"><div class="best-price"><b>${formatPrice(best[state.fuel])}</b><span>€/L</span></div><div class="best-station"><strong>${best.rotulo}</strong><span>${best.direccion}</span><small>${icon("pin")} ${formatDistance(best.distance)}</small></div></div>
        <p class="saving">Ahorras <b>${saving.toFixed(2).replace(".", ",")} €</b> por depósito de 50 L</p>
        <a class="primary route-button" href="${mapsUrl(best)}" target="_blank" rel="noopener">${icon("route")} Cómo llegar</a>
      </section>
      <section class="others"><div class="section-title"><h2>Otras cerca</h2><span>${stations.length} en ${state.radius} km</span></div>${stations.slice(1, 15).map(stationRow).join("")}</section>` : `<div class="empty"><h2>No hay precios en este radio</h2><p>Prueba a ampliar la distancia o cambia el combustible.</p><button class="primary" data-action="expand">Ampliar a 30 km</button></div>`}
    </main>
    <nav class="bottom-nav" aria-label="Navegación"><button class="active">${icon("pin")}<span>Cerca</span></button><button data-action="change">${icon("search")}<span>Buscar</span></button></nav>
  </div>`;
}

function render() {
  if (state.screen === "loading") root.innerHTML = `<div class="loading"><div class="app-mark">${icon("fuel")}</div><strong>Gasolina cerca</strong><span>Cargando precios…</span></div>`;
  else if (state.screen === "error") root.innerHTML = `<div class="loading"><strong>No se pudieron cargar los precios</strong><button class="primary" data-action="refresh">Reintentar</button></div>`;
  else root.innerHTML = state.screen === "picker" ? picker() : results();
}

root.addEventListener("click", (event) => {
  const button = event.target.closest("[data-action], [data-place], [data-fuel], [data-postcode]");
  if (!button) return;
  if (button.dataset.place) selectOrigin(state.places.find((p) => p.name === decodeURIComponent(button.dataset.place)));
  if (button.dataset.fuel) { state.fuel = button.dataset.fuel; localStorage.setItem("fuel", state.fuel); render(); }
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
  if (action === "refresh") location.reload();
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
});

async function init() {
  render();
  try {
    const response = await fetch("./data/stations.json");
    if (!response.ok) throw new Error("data");
    state.data = await response.json();
    flattenData(state.data);
    const saved = JSON.parse(localStorage.getItem("origin") || "null");
    if (saved) { state.origin = saved; state.screen = "results"; } else state.screen = "picker";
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
