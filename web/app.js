"use strict";

// Paletas aptas para daltonismo (Okabe-Ito para niveles; divergente azul-naranja para anomalía).
const RISK_COLORS = { bajo: "#56B4E9", moderado: "#F0E442", alto: "#E69F00", extremo: "#D55E00" };
const ANOM_STOPS = [ // °C -> color
  [-4, "#2c7bb6"], [-1.5, "#8fb8d9"], [0, "#e8e8e8"], [2, "#fdc77a"], [4, "#f08a24"], [7, "#c2410c"], [10, "#7f1d1d"],
];
const REDUCED = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
const METERS_PER_DEGREE = 22000;
const MIN_HEIGHT = 2500;

const hex = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));
const lerp = (a, b, t) => a.map((v, i) => Math.round(v + (b[i] - v) * t));

function anomalyColor(a) {
  const s = ANOM_STOPS;
  if (a <= s[0][0]) return hex(s[0][1]);
  for (let i = 1; i < s.length; i++) {
    if (a <= s[i][0]) return lerp(hex(s[i - 1][1]), hex(s[i][1]), (a - s[i - 1][0]) / (s[i][0] - s[i - 1][0]));
  }
  return hex(s[s.length - 1][1]);
}

const state = { data: null, history: null, frame: null, timer: null, mode: "anomaly", overlay: null, map: null };

const RISK_LEVELS = [[25, "bajo"], [50, "moderado"], [75, "alto"]];
const levelOf = (i) => (RISK_LEVELS.find(([u]) => i < u) || [0, "extremo"])[1];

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

const $ = (id) => document.getElementById(id);
const fmt = (n, d = 1) => (n >= 0 && d ? "+" : "") + n.toFixed(d);
const signed = (n) => (n > 0 ? "+" : n < 0 ? "−" : "") + Math.abs(n).toFixed(1);

function colorOf(p) {
  return state.mode === "risk" ? hex(RISK_COLORS[p.risk_level]) : anomalyColor(p.anomaly);
}

function layers() {
  const pts = currentPoints();
  const make = (id, kind, radius) => new deck.ColumnLayer({
    id,
    data: pts.filter((d) => d.kind === kind),
    diskResolution: 16,
    radius,
    getPosition: (d) => [d.lon, d.lat],
    getFillColor: (d) => [...colorOf(d), 235],
    getElevation: (d) => Math.max(d.anomaly, 0) * METERS_PER_DEGREE + MIN_HEIGHT,
    extruded: true,
    pickable: true,
    material: { ambient: 0.6, diffuse: 0.6, shininess: 20 },
    updateTriggers: { getFillColor: [state.mode, state.frame], getElevation: [state.frame] },
    transitions: REDUCED ? {} : { getElevation: 600, getFillColor: 400 },
  });
  return [make("cities", "city", 18000), make("districts", "district", 3000)];
}

function tooltip({ object: p }) {
  if (!p) return null;
  const lvl = p.risk_level;
  return {
    className: "deck-tooltip-wrap",
    style: { background: "rgba(14,17,22,.95)", color: "#e8ecf2", border: "1px solid #2a3140", borderRadius: "10px", padding: "10px 12px" },
    html: `<div class="tip"><b>${p.name}</b> <small>${p.kind === "district" ? "· distrito de Lima" : "· ciudad"}</small>
      <table>
        <tr><td>${p.hist ? "Temp. media del día" : "Temperatura"}</td><td>${p.temp.toFixed(1)} °C</td></tr>
        <tr><td>${p.hist ? "Normal del día" : "Normal (misma fecha/hora)"}</td><td>${p.clim_mean.toFixed(1)} °C</td></tr>
        <tr><td>Anomalía</td><td><b>${signed(p.anomaly)} °C</b></td></tr>
        <tr><td>${p.hist ? "Sensación máx." : "Sensación térmica"}</td><td>${p.apparent.toFixed(1)} °C</td></tr>
        <tr><td>${p.hist ? "Humedad media" : "Humedad"}</td><td>${p.humidity} %</td></tr>
        <tr><td>${p.hist ? "UV máx." : "Índice UV"}</td><td>${p.uv.toFixed(1)}</td></tr>
        <tr><td>Riesgo por calor</td><td><span class="lvl" style="background:${RISK_COLORS[lvl]}">${p.risk_index.toFixed(0)} · ${lvl}</span></td></tr>
        ${p.hist ? "" : `<tr><td>Máx. mañana</td><td>${p.forecast[1] ? p.forecast[1].tmax.toFixed(1) + " °C" : "—"}</td></tr>`}
      </table></div>`,
  };
}

function renderLegend() {
  if (state.mode === "risk") {
    $("legend").innerHTML = `<div class="chips">${Object.entries(RISK_COLORS)
      .map(([k, c]) => `<span class="chip"><i style="background:${c}"></i>${k[0].toUpperCase() + k.slice(1)}</span>`).join("")}</div>
      <div class="note">Índice 0–100: sensación térmica, UV y humedad.</div>`;
  } else {
    const grad = ANOM_STOPS.map(([a, c]) => `${c} ${((a + 4) / 14 * 100).toFixed(0)}%`).join(",");
    $("legend").innerHTML = `<div class="ramp" style="background:linear-gradient(90deg,${grad})"></div>
      <div class="ramp-labels"><span>−4 °C</span><span>normal</span><span>+10 °C</span></div>`;
  }
}

function renderRanking() {
  const top = [...currentPoints()].sort((a, b) => b.anomaly - a.anomaly).slice(0, 10);
  $("ranking").innerHTML = top.map((p, i) => `
    <li tabindex="0" role="button" data-id="${p.id}" aria-label="${p.name}, anomalía ${signed(p.anomaly)} grados">
      <span class="n">${i + 1}</span>
      <span>${p.name}<span class="sub">${p.temp.toFixed(1)} °C · normal ${p.clim_mean.toFixed(1)} °C</span></span>
      <span class="val" style="color:${rgb(anomalyColor(p.anomaly))}">${signed(p.anomaly)}°</span>
    </li>`).join("");
}
const rgb = (c) => `rgb(${c.join(",")})`;

function flyTo(id) {
  const p = state.data.points.find((x) => x.id === id);
  if (!p) return;
  state.map.flyTo({ center: [p.lon, p.lat], zoom: p.kind === "district" ? 11.5 : 8, pitch: 55, duration: REDUCED ? 0 : 1500 });
  if (window.matchMedia("(max-width:700px)").matches) $("panel").classList.add("collapsed");
}

function frameLabel() {
  if (state.frame === null) return "Ahora (en vivo)";
  const d = new Date(state.history.dates[state.frame] + "T12:00:00");
  return d.toLocaleDateString("es-PE", { weekday: "short", day: "numeric", month: "short" }) + " · media del día";
}

function renderTime() {
  const n = state.history ? state.history.dates.length : 0;
  const v = state.frame === null ? n : state.frame;
  $("slider").value = v;
  $("slider").setAttribute("aria-valuetext", frameLabel());
  $("frame-label").textContent = frameLabel();
  $("play").textContent = state.timer ? "⏸" : "▶";
  $("play").setAttribute("aria-label", state.timer ? "Pausar" : "Reproducir");
}

function setFrame(v) {
  const n = state.history.dates.length;
  state.frame = v >= n ? null : v;
  render();
}

function togglePlay() {
  if (state.timer) { clearInterval(state.timer); state.timer = null; renderTime(); return; }
  const n = state.history.dates.length;
  if (state.frame === null) state.frame = 0;
  state.timer = setInterval(() => {
    const next = (state.frame === null ? n : state.frame + 1);
    if (next >= n) { setFrame(n); clearInterval(state.timer); state.timer = null; renderTime(); return; }
    setFrame(next);
  }, 700);
  renderTime();
}

function renderHeader() {
  const d = state.data;
  const upd = new Date(d.updated_at).toLocaleString("es-PE", { dateStyle: "medium", timeStyle: "short" });
  $("subtitle").textContent = `Observado ${d.observed_at_local.replace("T", " ")} (hora de Lima) · actualizado ${upd}`;
  const b = $("banner");
  if (d.stale) {
    b.hidden = false;
    b.textContent = `Dato desactualizado: última actualización válida ${upd}.`;
  } else b.hidden = true;
}

function render() {
  renderHeader();
  renderLegend();
  renderRanking();
  if (state.history) renderTime();
  state.overlay.setProps({ layers: layers() });
}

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

// Refresco silencioso cada 10 min mientras la pestaña esté visible.
function autoRefresh() {
  setInterval(async () => {
    if (document.hidden || state.timer) return;
    try {
      const d = await loadData();
      if (d.updated_at !== state.data.updated_at || d.stale !== state.data.stale) { state.data = d; render(); }
    } catch (e) { /* se conserva lo que ya está en pantalla */ }
  }, 600000);
}

async function main() {
  const map = new maplibregl.Map({
    container: "map",
    style: "https://basemaps.cartocdn.com/gl/dark-matter-gl-style/style.json",
    center: [-76, -9.5], zoom: 5, pitch: 55, bearing: -8, maxPitch: 75,
    attributionControl: { compact: true },
  });
  map.addControl(new maplibregl.NavigationControl({ visualizePitch: true }), "bottom-left");
  state.map = map;
  state.overlay = new deck.MapboxOverlay({ interleaved: false, layers: [], getTooltip: tooltip });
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
  render();
  map.once("idle", () => $("loading").classList.add("done"));
  setTimeout(() => $("loading").classList.add("done"), 4000);
  autoRefresh();
}

function setMode(m) {
  state.mode = m;
  $("mode-anomaly").setAttribute("aria-pressed", m === "anomaly");
  $("mode-risk").setAttribute("aria-pressed", m === "risk");
  if (state.data) render();
}

$("mode-anomaly").onclick = () => setMode("anomaly");
$("mode-risk").onclick = () => setMode("risk");
$("slider").oninput = (e) => {
  if (state.timer) { clearInterval(state.timer); state.timer = null; }
  setFrame(+e.target.value);
};
$("play").onclick = togglePlay;
$("panel-toggle").onclick = () => {
  const c = $("panel").classList.toggle("collapsed");
  $("panel-toggle").setAttribute("aria-expanded", !c);
};
$("ranking").addEventListener("click", (e) => { const li = e.target.closest("li"); if (li) flyTo(li.dataset.id); });
$("ranking").addEventListener("keydown", (e) => {
  if (e.key === "Enter" || e.key === " ") { const li = e.target.closest("li"); if (li) { e.preventDefault(); flyTo(li.dataset.id); } }
});
if (window.matchMedia("(max-width:700px)").matches) $("panel").classList.add("collapsed");

main().catch((e) => {
  console.error(e);
  showError("No se pudo iniciar el mapa 3D (¿WebGL desactivado?). Los datos siguen disponibles en el ranking.", () => location.reload());
});
