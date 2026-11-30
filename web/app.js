"use strict";

// Paletas aptas para daltonismo (Okabe-Ito para niveles; divergente azul-naranja para anomalía).
const RISK_COLORS = { bajo: "#56B4E9", moderado: "#F0E442", alto: "#E69F00", extremo: "#D55E00" };
const ANOM_STOPS = [ // °C -> color
  [-4, "#2c7bb6"], [-1.5, "#8fb8d9"], [0, "#e8e8e8"], [2, "#fdc77a"], [4, "#f08a24"], [7, "#c2410c"], [10, "#7f1d1d"],
];
const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches || new URLSearchParams(location.search).has("nopulse");
const MOBILE = window.matchMedia("(max-width:900px)");
const METERS_PER_DEGREE = 22000;
const MIN_HEIGHT = 2500;
const STYLE_URL = "https://basemaps.cartocdn.com/gl/dark-matter-nolabels-gl-style/style.json";

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lerp = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));
const rgb = (c) => `rgb(${c.join(",")})`;

function anomalyColor(a) {
  const s = ANOM_STOPS;
  if (a <= s[0][0]) return hex(s[0][1]);
  for (let i = 1; i < s.length; i++) {
    if (a <= s[i][0]) return lerp(hex(s[i - 1][1]), hex(s[i][1]), (a - s[i - 1][0]) / (s[i][0] - s[i - 1][0]));
  }
  return hex(s[s.length - 1][1]);
}

const state = {
  data: null, history: null, frame: null, timer: null, mode: "anomaly", overlay: null, map: null,
  pts: [], cities: [], districts: [], zoom: 5, pulse: 0, spark: [],
};

const RISK_LEVELS = [[25, "bajo"], [50, "moderado"], [75, "alto"]];
const levelOf = (i) => (RISK_LEVELS.find(([u]) => i < u) || [0, "extremo"])[1];

const $ = (id) => document.getElementById(id);
const signed = (n) => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(1);
const mean = (xs) => (xs.length ? xs.reduce((a, b) => a + b, 0) / xs.length : null);

// Puntos a mostrar: en vivo (frame = null) o el día `frame` del historial.
function currentPoints() {
  if (state.frame === null) return state.data.points;
  const f = state.frame;
  return state.data.points.map((p) => {
    const h = state.history.points[p.id];
    if (!h || h.anomaly[f] === null) return null;
    return { ...p, hist: true, temp: h.temp[f], clim_mean: h.clim_mean[f], anomaly: h.anomaly[f],
      apparent: h.apparent_max[f], humidity: h.humidity[f], uv: h.uv_max[f],
      risk_index: h.risk_index[f], risk_level: levelOf(h.risk_index[f]), forecast: [] };
  }).filter(Boolean);
}

function colorOf(p) {
  return state.mode === "risk" ? hex(RISK_COLORS[p.risk_level]) : anomalyColor(p.anomaly);
}

/* ---------- Capas deck.gl ---------- */

// Con zoom bajo solo se rotulan los puntos más anómalos y unas ciudades ancla, para no amontonar texto.
const ANCHORS = ["lima", "arequipa", "cusco", "iquitos"];
function labelCities() {
  if (state.zoom >= 6) return state.cities;
  const top = new Set([...state.cities].sort((a, b) => b.anomaly - a.anomaly).slice(0, 6).map((p) => p.id));
  return state.cities.filter((p) => top.has(p.id) || ANCHORS.includes(p.id));
}

function layers() {
  const pulse = REDUCED ? 0 : state.pulse;
  const colorTrig = [state.mode, state.frame];
  const column = (id, data, radius) => new deck.ColumnLayer({
    id, data, diskResolution: 16, radius,
    getPosition: (d) => [d.lon, d.lat],
    getFillColor: (d) => [...colorOf(d), 240],
    getElevation: (d) => Math.max(d.anomaly, 0) * METERS_PER_DEGREE + MIN_HEIGHT,
    extruded: true, pickable: true,
    material: { ambient: 0.6, diffuse: 0.6, shininess: 20 },
    updateTriggers: { getFillColor: colorTrig, getElevation: [state.frame] },
    transitions: REDUCED ? {} : { getElevation: 600, getFillColor: 400 },
  });
  // Halo pulsante en el suelo bajo cada columna.
  const halo = new deck.ScatterplotLayer({
    id: "halo", data: state.pts, radiusUnits: "meters", stroked: true, filled: true,
    radiusScale: 1 + 0.22 * pulse,
    getPosition: (d) => [d.lon, d.lat],
    getRadius: (d) => (d.kind === "district" ? 6000 : 34000),
    getFillColor: (d) => [...colorOf(d), 34 - Math.round(14 * pulse)],
    getLineColor: (d) => [...colorOf(d), 120 - Math.round(60 * pulse)],
    lineWidthMinPixels: 1, pickable: false,
    updateTriggers: { getFillColor: colorTrig.concat(pulse), getLineColor: colorTrig.concat(pulse) },
  });
  const label = (id, data, size, visible) => new deck.TextLayer({
    id, data, visible, pickable: false, characterSet: "auto", fontFamily: "Inter, system-ui, sans-serif",
    getPosition: (d) => [d.lon, d.lat], getText: (d) => d.name, getSize: size,
    getColor: [205, 220, 245, 215], getTextAnchor: "middle", getAlignmentBaseline: "top",
    getPixelOffset: [0, 12], outlineWidth: 3, outlineColor: [4, 8, 18, 235], fontSettings: { sdf: true },
  });
  return [
    halo,
    column("cities", state.cities, 18000),
    column("districts", state.districts, 3000),
    label("labels-cities", labelCities(), 12, true),
    label("labels-districts", state.districts, 11, state.zoom >= 9.5),
  ];
}

function tooltip({ object: p }) {
  if (!p) return null;
  const lvl = p.risk_level;
  return {
    className: "deck-tip",
    style: { background: "rgba(8,14,30,.78)", color: "#e6eefc", border: "1px solid rgba(120,160,255,.25)",
      borderRadius: "16px", padding: "0", backdropFilter: "blur(14px)", boxShadow: "0 12px 40px rgba(0,0,0,.5)" },
    html: `<div class="tip">
      <div class="tip-h"><b>${p.name}</b><span class="tag">${p.kind === "district" ? "Distrito" : "Ciudad"}</span></div>
      <div class="tip-sub">${p.hist ? "Media del día" : "Ahora"} · normal ${p.clim_mean.toFixed(1)} °C</div>
      <div class="tip-big"><span style="color:${rgb(anomalyColor(p.anomaly))}">${signed(p.anomaly)}</span><small>°C vs. normal</small></div>
      <table>
        <tr><td>${p.hist ? "Temp. media" : "Temperatura"}</td><td>${p.temp.toFixed(1)} °C</td></tr>
        <tr><td>${p.hist ? "Sensación máx." : "Sensación térmica"}</td><td>${p.apparent.toFixed(1)} °C</td></tr>
        <tr><td>${p.hist ? "Humedad media" : "Humedad"}</td><td>${p.humidity} %</td></tr>
        <tr><td>${p.hist ? "UV máx." : "Índice UV"}</td><td>${p.uv.toFixed(1)}</td></tr>
        <tr><td>Riesgo por calor</td><td><span class="lvl" style="background:${RISK_COLORS[lvl]}">${p.risk_index.toFixed(0)} · ${lvl}</span></td></tr>
        ${p.hist ? "" : `<tr><td>Máx. mañana</td><td>${p.forecast[1] ? p.forecast[1].tmax.toFixed(1) + " °C" : "—"}</td></tr>`}
      </table></div>`,
  };
}

/* ---------- Mapa base con tinte azul marino ---------- */

function tintBasemap(map) {
  for (const l of map.getStyle().layers) {
    const id = l.id;
    const set = (prop, v) => map.setPaintProperty(id, prop, v);
    try {
      if (l.type === "background") set("background-color", "#0d1527");
      else if (id === "water" || id === "water_shadow") set("fill-color", "#04070f");
      else if (l.type === "fill") set("fill-color", id.startsWith("building") ? "#16233f" : "#0f1a31");
      else if (id.startsWith("boundary")) { set("line-color", "#3a5c9a"); set("line-opacity", 0.6); }
      else if (l.type === "line") { set("line-color", "#182642"); set("line-opacity", 0.8); }
    } catch (e) { /* capa sin esa propiedad: se ignora */ }
  }
}

/* ---------- HUD ---------- */

function renderBig() {
  const cities = state.pts.filter((p) => p.kind === "city");
  const m = mean(cities.map((p) => p.anomaly));
  $("big-num").textContent = m === null ? "—" : signed(m);
  $("big-num").style.color = m === null ? "" : rgb(anomalyColor(m));
  $("big-cap").textContent = `Anomalía media · ${cities.length} ciudades`;
  const top = [...state.pts].sort((a, b) => b.anomaly - a.anomaly)[0];
  $("big-sub").textContent = top ? `Mayor desvío: ${top.name} ${signed(top.anomaly)} °C` : "";
}

function renderStats() {
  const pts = state.pts;
  const above = pts.filter((p) => p.anomaly > 0).length;
  const risky = pts.filter((p) => p.risk_level === "alto" || p.risk_level === "extremo").length;
  const max = Math.max(...pts.map((p) => p.anomaly));
  const cell = (v, k) => `<div><dd>${v}</dd><dt>${k}</dt></div>`;
  $("stats").innerHTML = cell(pts.length, "Puntos") + cell(above, "Sobre lo normal")
    + cell(risky, "Riesgo alto o extremo") + cell(signed(max) + "°", "Anomalía máxima");
}

function renderSpark() {
  const svg = $("spark");
  const vals = state.spark;
  if (vals.length < 2) { $("spark-wrap").hidden = true; return; }
  $("spark-wrap").hidden = false;
  const W = 300, H = 64, pad = 8;
  const lo = Math.min(...vals), hi = Math.max(...vals), span = hi - lo || 1;
  const xy = vals.map((v, i) => [(i / (vals.length - 1)) * W, H - pad - ((v - lo) / span) * (H - 2 * pad)]);
  const hist = xy.slice(0, -1);
  const d = hist.map(([x, y], i) => {
    if (!i) return `M${x.toFixed(1)},${y.toFixed(1)}`;
    const [px, py] = hist[i - 1], cx = (px + x) / 2;
    return `C${cx.toFixed(1)},${py.toFixed(1)} ${cx.toFixed(1)},${y.toFixed(1)} ${x.toFixed(1)},${y.toFixed(1)}`;
  }).join(" ");
  const last = hist[hist.length - 1], live = xy[xy.length - 1];
  const idx = state.frame === null ? xy.length - 1 : state.frame;
  const [mx, my] = xy[idx];
  svg.innerHTML = `
    <defs><linearGradient id="sg" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#6aa8ff" stop-opacity=".35"/><stop offset="1" stop-color="#6aa8ff" stop-opacity="0"/></linearGradient></defs>
    <path d="${d} L${last[0].toFixed(1)},${H} L0,${H} Z" fill="url(#sg)"/>
    <path d="${d}" fill="none" stroke="#6aa8ff" stroke-width="1.6" vector-effect="non-scaling-stroke"/>
    <path d="M${last[0].toFixed(1)},${last[1].toFixed(1)} L${live[0].toFixed(1)},${live[1].toFixed(1)}" fill="none" stroke="#6aa8ff"
      stroke-width="1.4" stroke-dasharray="3 3" vector-effect="non-scaling-stroke"/>
    <line x1="${mx.toFixed(1)}" x2="${mx.toFixed(1)}" y1="0" y2="${H}" stroke="#6aa8ff" stroke-opacity=".35" vector-effect="non-scaling-stroke"/>`;
  // El marcador va en HTML para que no se deforme con preserveAspectRatio="none".
  let dot = $("spark-dot");
  if (!dot) { dot = document.createElement("i"); dot.id = "spark-dot"; $("spark-wrap").append(dot); }
  dot.style.left = `${(mx / W) * 100}%`;
  dot.style.top = `${(my / H) * 56}px`;
}

function renderLegend() {
  if (state.mode === "risk") {
    $("legend").innerHTML = `<div class="chips">${Object.entries(RISK_COLORS)
      .map(([k, c]) => `<span class="chip"><i style="background:${c};color:${c}"></i>${k[0].toUpperCase() + k.slice(1)}</span>`).join("")}</div>`;
  } else {
    const grad = ANOM_STOPS.map(([a, c]) => `${c} ${((a + 4) / 14 * 100).toFixed(0)}%`).join(",");
    $("legend").innerHTML = `<div class="ramp" style="background:linear-gradient(90deg,${grad})"></div>
      <div class="ramp-labels"><span>−4 °C</span><span>normal</span><span>+10 °C</span></div>`;
  }
}

function renderRanking() {
  const top = [...state.pts].sort((a, b) => b.anomaly - a.anomaly).slice(0, 10);
  $("ranking").innerHTML = top.map((p) => `
    <li tabindex="0" role="button" data-id="${p.id}" aria-label="${p.name}, anomalía ${signed(p.anomaly)} grados">
      <span class="nm">${p.name}</span>
      <span class="val" style="color:${rgb(anomalyColor(p.anomaly))}">${signed(p.anomaly)}°</span>
    </li>`).join("");
}

function frameLabel() {
  if (state.frame === null) return "Ahora (en vivo)";
  const d = new Date(state.history.dates[state.frame] + "T12:00:00");
  return d.toLocaleDateString("es-PE", { weekday: "short", day: "numeric", month: "short" }) + " · media del día";
}

function renderStatus() {
  const d = state.data;
  const upd = new Date(d.updated_at).toLocaleString("es-PE", { dateStyle: "medium", timeStyle: "short" });
  const st = $("status");
  st.classList.toggle("stale", !!d.stale && state.frame === null);
  st.classList.toggle("hist", state.frame !== null);
  st.title = `Actualizado ${upd}`;
  if (state.frame !== null) $("status-text").textContent = `Histórico · ${frameLabel().split(" · ")[0]}`;
  else if (d.stale) $("status-text").textContent = `Desactualizado · ${upd}`;
  else $("status-text").textContent = `En vivo · ${d.observed_at_local.slice(11)} Lima`;
  const b = $("banner");
  if (d.stale) {
    b.hidden = false; b.className = "";
    b.textContent = `Dato desactualizado: última actualización válida ${upd}.`;
  } else if (b.className !== "error") b.hidden = true;
}

function renderTime() {
  const n = state.history ? state.history.dates.length : 0;
  $("slider").value = state.frame === null ? n : state.frame;
  $("slider").setAttribute("aria-valuetext", frameLabel());
  $("frame-label").textContent = frameLabel();
  $("play").textContent = state.timer ? "⏸" : "▶";
  $("play").setAttribute("aria-label", state.timer ? "Pausar" : "Reproducir");
}

function render() {
  state.pts = currentPoints();
  state.cities = state.pts.filter((d) => d.kind === "city");
  state.districts = state.pts.filter((d) => d.kind === "district");
  renderStatus(); renderBig(); renderStats(); renderSpark(); renderLegend(); renderRanking();
  if (state.history) renderTime();
  refreshLayers();
}

function refreshLayers() { state.overlay.setProps({ layers: layers() }); }

/* ---------- Interacción ---------- */

function flyTo(id) {
  const p = state.data.points.find((x) => x.id === id);
  if (!p) return;
  state.map.flyTo({ center: [p.lon, p.lat], zoom: p.kind === "district" ? 11.5 : 8, pitch: 55, duration: REDUCED ? 0 : 1500 });
  if (MOBILE.matches) $("dock").classList.add("collapsed");
}

function setFrame(v) {
  state.frame = v >= state.history.dates.length ? null : v;
  render();
}

function togglePlay() {
  if (state.timer) { clearInterval(state.timer); state.timer = null; renderTime(); return; }
  const n = state.history.dates.length;
  if (state.frame === null) state.frame = 0;
  state.timer = setInterval(() => {
    const next = state.frame === null ? n : state.frame + 1;
    if (next >= n) { setFrame(n); clearInterval(state.timer); state.timer = null; renderTime(); return; }
    setFrame(next);
  }, 700);
  renderTime();
}

function setMode(m) {
  state.mode = m;
  $("mode-anomaly").setAttribute("aria-pressed", m === "anomaly");
  $("mode-risk").setAttribute("aria-pressed", m === "risk");
  if (state.data) render();
}

// Pulso suave de los halos (~24 fps), pausado con la pestaña oculta o movimiento reducido.
function startPulse() {
  if (REDUCED) return;
  let last = 0;
  const tick = (t) => {
    if (!document.hidden && t - last > 42 && state.overlay && state.pts.length) {
      last = t;
      state.pulse = (Math.sin(t / 900) + 1) / 2;
      refreshLayers();
    }
    requestAnimationFrame(tick);
  };
  requestAnimationFrame(tick);
}

/* ---------- Datos ---------- */

function showError(msg, retry) {
  const b = $("banner");
  b.hidden = false; b.className = "error"; b.textContent = msg + " ";
  if (retry) {
    const btn = document.createElement("button");
    btn.textContent = "Reintentar"; btn.className = "retry"; btn.onclick = retry;
    b.append(btn);
  }
  $("loading").classList.add("done");
}

async function loadData() {
  const res = await fetch("data/latest.json", { cache: "no-store" });
  if (!res.ok) throw new Error(`HTTP ${res.status}`);
  return res.json();
}

// Serie para el sparkline: anomalía media de las ciudades por día + valor en vivo.
function buildSpark() {
  const h = state.history;
  if (!h) { state.spark = []; return; }
  const cityIds = state.data.points.filter((p) => p.kind === "city").map((p) => p.id);
  const daily = h.dates.map((_, i) => mean(cityIds.map((id) => h.points[id] && h.points[id].anomaly[i]).filter((v) => v !== null && v !== undefined)));
  const live = mean(state.data.points.filter((p) => p.kind === "city").map((p) => p.anomaly));
  state.spark = [...daily, live].filter((v) => v !== null);
}

// Refresco silencioso cada 10 min mientras la pestaña esté visible.
function autoRefresh() {
  setInterval(async () => {
    if (document.hidden || state.timer) return;
    try {
      const d = await loadData();
      if (d.updated_at !== state.data.updated_at || d.stale !== state.data.stale) { state.data = d; buildSpark(); render(); }
    } catch (e) { /* se conserva lo que ya está en pantalla */ }
  }, 600000);
}

async function main() {
  const map = new maplibregl.Map({
    container: "map", style: STYLE_URL,
    center: [-75.3, -10.5], zoom: 4.7, pitch: 52, bearing: -8, maxPitch: 75,
    attributionControl: { compact: true },
  });
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "top-right");
  state.map = map;
  if (!MOBILE.matches) map.setPadding({ left: 300, right: 300, top: 0, bottom: 130 });
  map.on("style.load", () => tintBasemap(map));
  map.on("zoomend", () => {
    const bucket = (z) => (z >= 9.5 ? 2 : z >= 6 ? 1 : 0);
    const before = bucket(state.zoom);
    state.zoom = map.getZoom();
    if (bucket(state.zoom) !== before && state.overlay && state.pts.length) refreshLayers();
  });
  state.overlay = new deck.MapboxOverlay({ interleaved: false, layers: [], getTooltip: tooltip, onError: (e) => console.error("deck.gl:", e) });
  map.addControl(state.overlay);

  try {
    state.data = await loadData();
  } catch (e) {
    showError("No se pudieron cargar los datos.", () => location.reload());
    return;
  }
  try {
    const hr = await fetch("data/history.json", { cache: "no-store" });
    if (hr.ok) {
      state.history = await hr.json();
      const s = $("slider");
      s.max = state.history.dates.length; s.value = s.max;
      $("timebar").hidden = false;
      const q = new URLSearchParams(location.search).get("frame");
      if (q !== null && +q >= 0 && +q < s.max) state.frame = +q;
    }
  } catch (e) { /* el historial es opcional: sin él solo se oculta el deslizador */ }
  buildSpark();
  render();
  map.once("idle", () => $("loading").classList.add("done"));
  setTimeout(() => $("loading").classList.add("done"), 4000);
  autoRefresh();
  startPulse();
}

$("mode-anomaly").onclick = () => setMode("anomaly");
$("mode-risk").onclick = () => setMode("risk");
$("slider").oninput = (e) => {
  if (state.timer) { clearInterval(state.timer); state.timer = null; }
  setFrame(+e.target.value);
};
$("play").onclick = togglePlay;
$("panel-toggle").onclick = () => {
  const c = $("dock").classList.toggle("collapsed");
  $("panel-toggle").setAttribute("aria-expanded", !c);
};
$("ranking").addEventListener("click", (e) => { const li = e.target.closest("li"); if (li) flyTo(li.dataset.id); });
$("ranking").addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") { const li = e.target.closest("li"); if (li) { e.preventDefault(); flyTo(li.dataset.id); } }
});
if (MOBILE.matches) $("dock").classList.add("collapsed");

main().catch((e) => {
  console.error(e);
  showError("No se pudo iniciar el mapa 3D (¿WebGL desactivado?). Los datos siguen disponibles en el ranking.", () => location.reload());
});
