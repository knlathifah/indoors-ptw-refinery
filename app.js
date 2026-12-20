/* Permit to Work & Gas Safety — ArcGIS Indoors-style O&G use case (fictional demo data). */
require([
  "esri/Map", "esri/views/MapView", "esri/layers/GraphicsLayer", "esri/Graphic", "esri/geometry/Polygon",
  "esri/geometry/Point", "esri/geometry/Circle", "esri/Basemap", "esri/layers/VectorTileLayer"
], (Map, MapView, GraphicsLayer, Graphic, Polygon, Point, Circle, Basemap, VectorTileLayer) => {
  const $ = (id) => document.getElementById(id);
  const esc = (t) => String(t ?? "").replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/"/g, "&quot;");
  const TYPE_COLOR = {
    "Hot Work": [255, 90, 60], "Confined Space Entry": [179, 107, 255], "Cold Work": [63, 169, 245],
    "Cold Work – Line Breaking": [54, 197, 214], "Electrical Isolation (LOTO)": [245, 196, 0], "Work at Height": [60, 196, 138]
  };
  const STATUS_COLOR = { Running: [60, 196, 138], Standby: [90, 162, 255], Isolated: [245, 196, 0], Maintenance: [242, 163, 58] };
  const USE_FILL = {
    "Process Area": [44, 52, 62], Corridor: [30, 33, 38], Stairs: [40, 70, 110], Utility: [48, 52, 58], Workshop: [54, 58, 50],
    Storage: [52, 50, 44], "Confined Space": [70, 50, 80], "Pipe Rack": [40, 46, 54], "Technical Room": [40, 56, 66],
    "Control Room": [36, 66, 60], Electrical: [70, 64, 36], Office: [46, 50, 58]
  };
  const CLASS_STYLE = { Compressor: "square", Pump: "circle", Vessel: "circle", Exchanger: "diamond", Valve: "triangle",
    "Relief valve": "triangle", Package: "square", Electrical: "square", "Control system": "square", Analyzer: "diamond" };
  const SCEN = {
    K: { name: "Methane leak · K-301A seal", gas: "LEL", level: "TRU300.EL0", x: 14, y: 12, cmax: 92, s0: 4, ds: 0.075, smax: 15 },
    H: { name: "H₂S release · V-302", gas: "H2S", level: "TRU300.EL0", x: 74, y: 26, cmax: 70, s0: 3.5, ds: 0.06, smax: 12 }
  };
  const state = { level: "TRU300.EL0", permits: [], equip: [], dets: [], zones: [], units: [], sel: null, gas: null, gasT: 0, draw: null, draft: null, seq: 421 };
  let M, toLL, toLocal;

  // ---------- geometry ----------
  function initTransform(m) {
    const r = m.rotation_deg * Math.PI / 180, [lon0, lat0] = m.origin, [mx, my] = m.m_per_deg;
    toLL = (x, y) => [lon0 + (x * Math.cos(r) - y * Math.sin(r)) / mx, lat0 + (x * Math.sin(r) + y * Math.cos(r)) / my];
    toLocal = (lon, lat) => { const dx = (lon - lon0) * mx, dy = (lat - lat0) * my; return [dx * Math.cos(r) + dy * Math.sin(r), -dx * Math.sin(r) + dy * Math.cos(r)]; };
  }
  const P = (x, y) => { const [lon, lat] = toLL(x, y); return new Point({ longitude: lon, latitude: lat }); };
  const ring = (b) => new Polygon({ rings: [[[b[0], b[1]], [b[2], b[1]], [b[2], b[3]], [b[0], b[3]], [b[0], b[1]]].map(([x, y]) => toLL(x, y))], spatialReference: { wkid: 4326 } });
  const overlap = (a, b) => a[0] < b[2] && b[0] < a[2] && a[1] < b[3] && b[1] < a[3];
  const boxDist = (a, b) => Math.hypot(Math.max(0, b[0] - a[2], a[0] - b[2]), Math.max(0, b[1] - a[3], a[1] - b[3]));
  const inBox = (b, x, y) => x >= b[0] && x <= b[2] && y >= b[1] && y <= b[3];
  const order = (lid) => M.levels.find(l => l.id === lid).order;
  const short = (lid) => M.levels.find(l => l.id === lid).short;
  const isHot = (p) => p.PERMIT_TYPE === "Hot Work";
  const live = (p) => p.STATUS === "Active" || p.STATUS === "Pending approval" || p.STATUS === "Draft";

  // ---------- gas model ----------
  function conc(level, x, y) {
    if (!state.gas) return 0;
    const s = SCEN[state.gas], t = state.gasT;
    const lv = Math.abs(order(level) - order(s.level));
    if (lv > 1) return 0;
    const sig = Math.min(s.smax, s.s0 + s.ds * t), ramp = Math.min(1, t / 30);
    const d2 = (x - s.x) ** 2 + (y - s.y) ** 2;
    return s.cmax * ramp * Math.exp(-d2 / (2 * sig * sig)) * (lv ? 0.35 : 1);
  }
  function reading(d) {
    const base = d.GAS === "LEL" ? (d._n ??= Math.random() * 2) : (d._n ??= Math.random() * 0.6);
    const s = state.gas && SCEN[state.gas];
    return base + (s && s.gas === d.GAS ? conc(d.LEVEL_ID, d.X_LOCAL, d.Y_LOCAL) : 0);
  }
  const alarmOf = (d, v) => v >= d.ALARM_HIGH ? "high" : v >= d.ALARM_LOW ? "low" : null;
  function gasAlarms() { return state.dets.map(d => ({ d, v: reading(d) })).filter(r => alarmOf(r.d, r.v)); }

  // ---------- SIMOPS / permit checks ----------
  function checks(p) {
    const out = [], b = p.BOX, hot = isHot(p);
    state.zones.filter(z => z.LEVEL_ID === p.LEVEL_ID && overlap(z.BOX, b)).forEach(z => {
      if (hot && z.ZONE === "Zone 1") out.push(["block", "Hot work inside a Zone 1 hazardous area. Not allowed unless the area is gas-freed and certified."]);
      else if (hot && z.ZONE === "Zone 2") out.push(["warn", "Hot work in a Zone 2 area: continuous gas monitoring and a fire watch are required."]);
    });
    const dedup = new Set();
    for (let i = out.length - 1; i >= 0; i--) { if (dedup.has(out[i][1])) out.splice(i, 1); else dedup.add(out[i][1]); }
    const iso = (p.ISOLATIONS || "").split(",").map(s => s.trim()).filter(Boolean);
    const running = state.equip.filter(e => e.LEVEL_ID === p.LEVEL_ID && inBox(b, e.X_LOCAL, e.Y_LOCAL) && e.STATUS === "Running" && !iso.includes(e.TAG));
    if (running.length) out.push([hot && running.some(e => /Hydrocarbon|Crude|Condensate/.test(e.SERVICE)) ? "block" : "warn",
      `Running equipment inside the work area: ${running.map(e => e.TAG).join(", ")}. Isolate it, or confirm a safe distance with the area authority.`]);
    iso.forEach(t => { const e = state.equip.find(q => q.TAG === t); if (e && !["Isolated", "Maintenance"].includes(e.STATUS)) out.push(["warn", `Isolation of ${t} is not confirmed (equipment status: ${e.STATUS}).`]); });
    if (p.PERMIT_TYPE === "Confined Space Entry") out.push(["info", "Confined space entry: gas test before entry, a standby person at the hole, and a rescue plan."]);
    state.permits.filter(o => o !== p && live(o) && o.STATUS !== "Draft").forEach(o => {
      if (o.LEVEL_ID === p.LEVEL_ID) {
        const d = boxDist(o.BOX, b);
        const sens = (x) => x.PERMIT_TYPE === "Confined Space Entry" || x.PERMIT_TYPE === "Cold Work – Line Breaking";
        if (d <= 15 && ((hot && sens(o)) || (isHot(o) && sens(p))))
          out.push(["block", `SIMOPS conflict with ${o.PERMIT_ID} (${o.PERMIT_TYPE}), ${d.toFixed(0)} m away. Hot work must stay at least 15 m from open lines and confined-space entries.`]);
        else if (overlap(o.BOX, b)) out.push(["warn", `Work area overlaps ${o.PERMIT_ID} (${o.PERMIT_TYPE}). Coordinate the SIMOPS with both performers.`]);
      } else if (Math.abs(order(o.LEVEL_ID) - order(p.LEVEL_ID)) === 1 && boxDist(o.BOX, b) <= 8) {
        const above = order(p.LEVEL_ID) > order(o.LEVEL_ID);
        if (hot && above) out.push(["warn", `Hot work directly above ${o.PERMIT_ID} (${o.PERMIT_TYPE}) on ${short(o.LEVEL_ID)}. Use spark containment and barricade the area below.`]);
        if (isHot(o) && !above) out.push(["warn", `${o.PERMIT_ID} hot work is directly above this area on ${short(o.LEVEL_ID)}. Watch for falling sparks.`]);
      }
    });
    if (state.gas) {
      const c = conc(p.LEVEL_ID, (b[0] + b[2]) / 2, (b[1] + b[3]) / 2), s = SCEN[state.gas];
      if (c >= 8) out.push(["block", `Gas in the work area (~${c.toFixed(0)} ${s.gas === "LEL" ? "%LEL" : "ppm H₂S"}). Stop work and go to the muster point.`]);
      else if (hot && gasAlarms().some(r => alarmOf(r.d, r.v) === "high")) out.push(["block", "Gas high alarm in the unit: all hot work must stop."]);
    }
    return out;
  }
  const worst = (iss) => iss.some(i => i[0] === "block") ? "block" : iss.some(i => i[0] === "warn") ? "warn" : "ok";

  // ---------- map ----------
  const map = new Map({ basemap: new Basemap({ baseLayers: [new VectorTileLayer({ portalItem: { id: "5e9b3685f4c24d8781073dd928ebda50" } })] }) });
  const view = new MapView({ container: "viewDiv", map, zoom: 19, rotation: -15, popupEnabled: false,
    constraints: { maxZoom: 23, snapToZoom: false }, ui: { components: ["zoom", "compass", "attribution"] } });
  view.ui.move(["zoom", "compass"], "top-right");
  const L = { foot: new GraphicsLayer(), units: new GraphicsLayer(), zones: new GraphicsLayer(), labels: new GraphicsLayer(), gas: new GraphicsLayer(),
    permits: new GraphicsLayer(), equip: new GraphicsLayer(), dets: new GraphicsLayer(), draw: new GraphicsLayer(), sel: new GraphicsLayer(), out: new GraphicsLayer() };
  map.addMany([L.out, L.foot, L.units, L.zones, L.labels, L.gas, L.permits, L.equip, L.dets, L.draw, L.sel]);

  const F = ["meta.json", "units.geojson", "hazard_zones.geojson", "equipment.geojson", "gas_detectors.geojson", "permits.geojson"];
  Promise.all(F.map(f => fetch("data/" + f).then(r => r.json()))).then(([meta, units, zones, equip, dets, permits]) => {
    M = meta; initTransform(M);
    state.units = units.features.map(f => f.properties);
    state.zones = zones.features.map(f => f.properties);
    state.equip = equip.features.map(f => f.properties);
    state.dets = dets.features.map(f => f.properties);
    state.permits = permits.features.map(f => f.properties);
    buildStatic(); buildUI(); setLevel(state.level);
    view.center = toLL(50, 25); view.zoom = 19;
    view.when(() => view.goTo(ring([-2, -4, 102, 74]).extent).catch(() => {}));
    setInterval(tick, 1000);
  });

  function buildStatic() {
    M.levels.forEach(l => L.foot.add(new Graphic({ geometry: ring([0, 0, 100, 50]), attributes: { level: l.id },
      symbol: { type: "simple-fill", color: [16, 18, 20, 0.96], outline: { color: [160, 168, 178, 1], width: 2 } } })));
    state.units.forEach(u => {
      const c = USE_FILL[u.USE_TYPE] || [44, 48, 54], b = u.BOX;
      L.units.add(new Graphic({ geometry: ring(b), attributes: { level: u.LEVEL_ID },
        symbol: { type: "simple-fill", color: [...c, 0.96], outline: { color: [110, 118, 130, 0.8], width: 0.8 } } }));
      if (u.USE_TYPE !== "Corridor") L.labels.add(new Graphic({ geometry: P((b[0] + b[2]) / 2, b[3] - 2.2), attributes: { level: u.LEVEL_ID },
        symbol: { type: "text", text: u.NAME.replace(" (confined space)", ""), color: [200, 206, 214, 0.9], haloColor: [16, 18, 20, 0.9], haloSize: 1, font: { size: 8.5, weight: "bold" } } }));
    });
    state.zones.forEach(z => L.zones.add(new Graphic({ geometry: ring(z.BOX), attributes: { level: z.LEVEL_ID },
      symbol: z.ZONE === "Zone 1"
        ? { type: "simple-fill", style: "forward-diagonal", color: [255, 90, 90, 0.75], outline: { color: [255, 90, 90, 0.9], width: 1.2, style: "dash" } }
        : { type: "simple-fill", style: "backward-diagonal", color: [242, 163, 58, 0.35], outline: { color: [242, 163, 58, 0.7], width: 1, style: "dash" } } })));
    state.equip.forEach(e => {
      e.g = new Graphic({ geometry: P(e.X_LOCAL, e.Y_LOCAL), attributes: { kind: "equip", id: e.TAG, level: e.LEVEL_ID } });
      e.lbl = new Graphic({ geometry: P(e.X_LOCAL, e.Y_LOCAL), attributes: { level: e.LEVEL_ID },
        symbol: { type: "text", text: e.TAG, color: [235, 238, 242, 1], haloColor: [16, 18, 20, 1], haloSize: 1.2, yoffset: -14, font: { size: 8.5, weight: "bold" } } });
      L.equip.addMany([e.g, e.lbl]);
    });
    state.dets.forEach(d => { d.g = new Graphic({ geometry: P(d.X_LOCAL, d.Y_LOCAL), attributes: { kind: "det", id: d.DET_ID, level: d.LEVEL_ID } }); L.dets.add(d.g); });
    const [mx, my] = [M.muster.x, M.muster.y];
    L.out.addMany([
      new Graphic({ geometry: P(mx, my), symbol: { type: "simple-marker", size: 40, color: [60, 196, 138, 0.18], outline: { color: [60, 196, 138, 1], width: 2, style: "dash" } } }),
      new Graphic({ geometry: P(mx, my), symbol: { type: "text", text: "MUSTER M-3", color: "#3cc48a", haloColor: "#0f1113", haloSize: 1.5, yoffset: -30, font: { size: 10, weight: "bold" } } })
    ]);
    view.on("click", onClick);
    view.on("pointer-move", (e) => {
      if (state.draw) { drawPreview(e); return; }
      view.hitTest(e, { include: [L.permits, L.equip, L.dets] }).then(r => view.container.style.cursor = r.results.some(h => h.graphic.attributes?.kind) ? "pointer" : "");
    });
    styleAll();
  }

  function styleAll() {
    state.equip.forEach(e => {
      e.g.symbol = { type: "simple-marker", style: CLASS_STYLE[e.EQUIP_CLASS] || "circle", size: e.EQUIP_CLASS === "Compressor" ? 15 : 11,
        color: STATUS_COLOR[e.STATUS], outline: { color: e.CRITICALITY === "A" ? [255, 255, 255, 1] : [16, 18, 20, 1], width: e.CRITICALITY === "A" ? 1.6 : 1.2 } };
    });
    L.permits.removeAll();
    state.permits.filter(p => p.STATUS !== "Closed").concat(state.draft ? [state.draft] : []).forEach(p => {
      const c = TYPE_COLOR[p.PERMIT_TYPE] || [200, 200, 200], susp = p.STATUS === "Suspended", w = worst(checks(p));
      L.permits.add(new Graphic({ geometry: ring(p.BOX), attributes: { kind: "permit", id: p.PERMIT_ID, level: p.LEVEL_ID },
        symbol: { type: "simple-fill", color: susp ? [120, 120, 120, 0.15] : [...c, p.STATUS === "Active" ? 0.28 : 0.12],
          outline: { color: susp ? [140, 140, 140, 1] : w === "block" ? [255, 90, 90, 1] : [...c, 1], width: w === "block" ? 3 : 2,
            style: p.STATUS === "Active" ? "solid" : "dash" } } }));
      L.permits.add(new Graphic({ geometry: P((p.BOX[0] + p.BOX[2]) / 2, (p.BOX[1] + p.BOX[3]) / 2), attributes: { kind: "permit", id: p.PERMIT_ID, level: p.LEVEL_ID },
        symbol: { type: "text", text: `${w === "block" ? "⛔ " : w === "warn" ? "⚠ " : ""}${p.PERMIT_ID.slice(-4)}`, color: susp ? "#9aa0a8" : `rgb(${c.join(",")})`,
          haloColor: "#101214", haloSize: 1.5, font: { size: 10, weight: "bold" } } }));
    });
    applyLevel();
  }

  function applyLevel() {
    Object.entries(L).forEach(([k, layer]) => { if (k === "out" || k === "gas" || k === "draw") return;
      layer.graphics.forEach(g => { const lv = g.attributes?.level; g.visible = !lv || lv === state.level; }); });
    L.zones.visible = $("tZones").checked; L.permits.visible = $("tPermits").checked; L.equip.visible = $("tEquip").checked;
  }
  function setLevel(id) {
    state.level = id;
    document.querySelectorAll(".floors button").forEach(b => b.classList.toggle("on", b.dataset.id === id));
    applyLevel(); drawGas(); drawSel(); renderDets();
  }

  // ---------- interaction ----------
  function mapToLocal(mp) { return toLocal(mp.longitude, mp.latitude).map(v => Math.round(v * 2) / 2); }
  function onClick(e) {
    if (state.draw) {
      const [x, y] = mapToLocal(e.mapPoint).map((v, i) => Math.max(0, Math.min(i ? 50 : 100, v)));
      if (!state.draw.p1) { state.draw.p1 = [x, y]; banner("Now click the opposite corner of the work area"); return; }
      const [x0, y0] = state.draw.p1, b = [Math.min(x0, x), Math.min(y0, y), Math.max(x0, x), Math.max(y0, y)];
      state.draw = null; L.draw.removeAll(); hideBanner();
      if (b[2] - b[0] < 2 || b[3] - b[1] < 2) { banner("Work area too small. Try again.", 1800); return; }
      state.draft = { PERMIT_ID: `PTW-2612-0${state.seq}`, PERMIT_TYPE: "Hot Work", STATUS: "Draft", LEVEL_ID: state.level, BOX: b,
        WORK_DESC: "", PERFORMER: "", ISOLATIONS: "", PERSONNEL: 2, VALID_FROM: "2026-12-21 10:00", VALID_TO: "2026-12-21 16:00", ISSUER: "Area Authority – Unit 300" };
      state.sel = { kind: "draft" }; styleAll(); renderAll();
      return;
    }
    view.hitTest(e, { include: [L.dets, L.equip, L.permits] }).then(r => {
      const h = r.results.find(x => x.graphic.attributes?.kind);
      if (!h) return;
      const a = h.graphic.attributes;
      select(a.kind, a.id);
    });
  }
  function drawPreview(e) {
    view.container.style.cursor = "crosshair";
    L.draw.removeAll();
    if (!state.draw.p1) return;
    const mp = view.toMap(e); if (!mp) return;
    const [x, y] = mapToLocal(mp), [x0, y0] = state.draw.p1;
    L.draw.add(new Graphic({ geometry: ring([Math.min(x0, x), Math.min(y0, y), Math.max(x0, x), Math.max(y0, y)]),
      symbol: { type: "simple-fill", color: [245, 196, 0, 0.18], outline: { color: [245, 196, 0, 1], width: 2, style: "dash" } } }));
  }
  function select(kind, id) {
    state.sel = { kind, id };
    const lv = kind === "permit" ? state.permits.find(p => p.PERMIT_ID === id).LEVEL_ID : kind === "equip" ? state.equip.find(e => e.TAG === id).LEVEL_ID : state.dets.find(d => d.DET_ID === id).LEVEL_ID;
    if (lv !== state.level) setLevel(lv);
    renderAll(); drawSel();
  }
  function drawSel() {
    L.sel.removeAll();
    const s = state.sel; if (!s) return;
    if (s.kind === "permit") { const p = state.permits.find(q => q.PERMIT_ID === s.id); if (p && p.LEVEL_ID === state.level) L.sel.add(new Graphic({ geometry: ring([p.BOX[0] - 0.8, p.BOX[1] - 0.8, p.BOX[2] + 0.8, p.BOX[3] + 0.8]), symbol: { type: "simple-fill", color: [0, 0, 0, 0], outline: { color: [255, 255, 255, 0.9], width: 1.5, style: "short-dot" } } })); }
    const pt = s.kind === "equip" ? state.equip.find(e => e.TAG === s.id) : s.kind === "det" ? state.dets.find(d => d.DET_ID === s.id) : null;
    if (pt && pt.LEVEL_ID === state.level) L.sel.add(new Graphic({ geometry: P(pt.X_LOCAL, pt.Y_LOCAL), symbol: { type: "simple-marker", size: 28, color: [0, 0, 0, 0], outline: { color: [255, 255, 255, 0.95], width: 2 } } }));
  }

  // ---------- gas ----------
  function drawGas() {
    L.gas.removeAll();
    if (!state.gas) return;
    const s = SCEN[state.gas], lv = Math.abs(order(state.level) - order(s.level));
    if (lv > 1) return;
    const sig = Math.min(s.smax, s.s0 + s.ds * state.gasT), ramp = Math.min(1, state.gasT / 30), k = lv ? 0.35 : 1;
    const col = s.gas === "LEL" ? [255, 120, 60] : [190, 120, 255];
    [2.4, 1.6, 0.9].forEach((m, i) => {
      if (ramp * k < 0.05) return;
      L.gas.add(new Graphic({ geometry: new Circle({ center: P(s.x, s.y), radius: sig * m, radiusUnit: "meters", geodesic: false }),
        symbol: { type: "simple-fill", color: [...col, (0.12 + i * 0.12) * ramp * k], outline: { color: [...col, 0.5 * ramp * k], width: 1, style: "dot" } } }));
    });
  }
  function tick() {
    if (state.gas) { state.gasT = Math.min(state.gasT + 3, 240); drawGas(); }
    renderDets(); renderKpis(); styleAll(); renderList(); drawSel();
    if (state.sel?.kind === "det" || (state.gas && state.sel && state.sel.kind !== "draft")) renderDetail();
    const alarms = gasAlarms(), high = alarms.filter(r => alarmOf(r.d, r.v) === "high");
    if (high.length) {
      const top = high.sort((a, b) => b.v / b.d.ALARM_HIGH - a.v / a.d.ALARM_HIGH)[0];
      const affected = state.permits.filter(p => p.STATUS === "Active" && checks(p).some(i => i[0] === "block" && /^Gas/.test(i[1])));
      $("suspendBtn").hidden = !affected.length;
      $("suspendBtn").onclick = () => { affected.forEach(p => p.STATUS = "Suspended"); styleAll(); renderAll(); $("suspendBtn").hidden = true; };
      banner(`GAS HIGH ALARM · ${top.d.DET_ID} ${top.v.toFixed(0)} ${top.d.UNIT} on ${short(top.d.LEVEL_ID)} · Muster at M-3 · ${affected.length} active permit(s) to suspend`, 0, true);
    } else { $("suspendBtn").hidden = true; if ($("banner").classList.contains("alarm")) hideBanner(); }
    const n = {}; alarms.forEach(r => n[r.d.LEVEL_ID] = (n[r.d.LEVEL_ID] || 0) + 1);
    document.querySelectorAll(".floors button").forEach(b => { b.querySelector(".bdg")?.remove(); if (n[b.dataset.id]) { const s = document.createElement("span"); s.className = "bdg"; s.textContent = n[b.dataset.id]; b.appendChild(s); } });
  }

  // ---------- panels ----------
  function buildUI() {
    [...M.levels].sort((a, b) => b.order - a.order).forEach(l => {
      const b = document.createElement("button"); b.dataset.id = l.id; b.textContent = "EL " + l.short; b.title = l.name;
      b.onclick = () => setLevel(l.id); $("floors").appendChild(b);
    });
    $("legend").innerHTML =
      Object.entries(TYPE_COLOR).map(([t, c]) => `<span><i style="background:rgb(${c})"></i>${t.replace(" (LOTO)", "")}</span>`).join("") +
      `<span><i style="background:repeating-linear-gradient(45deg,#ff5a5a 0 2px,transparent 2px 5px)"></i>Zone 1</span>` +
      `<span><i style="background:repeating-linear-gradient(-45deg,#f2a33a 0 2px,transparent 2px 5px)"></i>Zone 2</span>` +
      Object.entries(STATUS_COLOR).map(([t, c]) => `<span><i style="background:rgb(${c});border-radius:50%"></i>${t}</span>`).join("");
    ["tZones", "tPermits", "tEquip"].forEach(id => $(id).onchange = applyLevel);
    $("newBtn").onclick = () => { state.draw = {}; state.draft = null; banner(`Click the first corner of the work area on ${short(state.level)}`); };
    document.querySelectorAll(".scen button").forEach(b => b.onclick = () => {
      const g = b.dataset.g;
      state.gas = g === "0" ? null : g; state.gasT = 0;
      document.querySelectorAll(".scen button").forEach(x => x.classList.toggle("on", x.dataset.g === g && g !== "0"));
      if (state.gas) setLevel(SCEN[g].level); else { hideBanner(); drawGas(); }
      tick();
    });
    $("aboutBtn").onclick = () => $("about").showModal();
    if (window.AGOL_MAP_URL) { $("agolLink").href = window.AGOL_MAP_URL; $("agolLink").hidden = false; }
    renderAll();
  }
  function renderAll() { renderKpis(); renderList(); renderDetail(); renderDets(); }

  function renderKpis() {
    const act = state.permits.filter(p => p.STATUS === "Active").length, pend = state.permits.filter(p => p.STATUS === "Pending approval").length;
    const conf = state.permits.filter(p => live(p) && worst(checks(p)) === "block").length, al = gasAlarms().length;
    $("kpis").innerHTML = [["Active", act, ""], ["Pending", pend, ""], ["Conflicts", conf, conf ? "bad" : ""], ["Gas alarms", al, al ? "bad" : ""]]
      .map(([l, n, c]) => `<div class="kpi"><b style="${c ? "color:var(--bad)" : ""}">${n}</b><span>${l}</span></div>`).join("");
  }
  function badgeFor(p) {
    if (p.STATUS === "Suspended") return `<span class="badge b-mute">suspended</span>`;
    const w = worst(checks(p));
    return w === "block" ? `<span class="badge b-block">conflict</span>` : w === "warn" ? `<span class="badge b-warn">check</span>` : `<span class="badge b-ok">clear</span>`;
  }
  function renderList() {
    const rank = { "Pending approval": 0, Active: 1, Suspended: 2 };
    $("permitList").innerHTML = [...state.permits].sort((a, b) => rank[a.STATUS] - rank[b.STATUS] || a.PERMIT_ID.localeCompare(b.PERMIT_ID)).map(p => `
      <li data-id="${p.PERMIT_ID}" class="${state.sel?.kind === "permit" && state.sel.id === p.PERMIT_ID ? "sel" : ""}" tabindex="0">
        <span class="sw" style="background:rgb(${TYPE_COLOR[p.PERMIT_TYPE]})"></span>
        <span>${p.PERMIT_ID.slice(-4)} · ${p.PERMIT_TYPE}<small>${esc(p.WORK_DESC)}</small><small>EL ${short(p.LEVEL_ID)} · ${p.STATUS}</small></span>
        ${badgeFor(p)}</li>`).join("");
    $("permitList").querySelectorAll("li").forEach(li => { li.onclick = () => select("permit", li.dataset.id); li.onkeydown = (e) => { if (e.key === "Enter") select("permit", li.dataset.id); }; });
  }
  function issuesHtml(iss) {
    if (!iss.length) return `<ul class="issues"><li class="ok">No conflicts found by the SIMOPS checks.</li></ul>`;
    const o = { block: 0, warn: 1, info: 2 };
    return `<ul class="issues">${iss.sort((a, b) => o[a[0]] - o[b[0]]).map(([s, t]) => `<li class="${s}">${s === "block" ? "⛔ " : s === "warn" ? "⚠ " : "ℹ "}${t}</li>`).join("")}</ul>`;
  }
  function renderDetail() {
    const el = $("detail"), s = state.sel;
    if (!s) { el.innerHTML = `<h2>Details</h2><p class="muted" style="font-size:13px">Select a permit, a piece of equipment or a gas detector, or draw a new permit with <b>＋ New permit</b>.</p>`; return; }
    if (s.kind === "draft") {
      const p = state.draft; if (!p) { state.sel = null; return renderDetail(); }
      el.innerHTML = `<div class="dh"><div><h3>New permit</h3><div class="id">${p.PERMIT_ID} · EL ${short(p.LEVEL_ID)} · ${(p.BOX[2] - p.BOX[0]).toFixed(1)} × ${(p.BOX[3] - p.BOX[1]).toFixed(1)} m</div></div><span class="badge b-mute">draft</span></div>
        <div class="form">
          <label>Permit type<select id="fType">${Object.keys(TYPE_COLOR).map(t => `<option ${t === p.PERMIT_TYPE ? "selected" : ""}>${t}</option>`).join("")}</select></label>
          <label>Work description<input id="fDesc" value="${esc(p.WORK_DESC)}" placeholder="e.g. Weld bracket on line 6&quot;-P-3012" /></label>
          <label>Performing team<input id="fWho" value="${esc(p.PERFORMER)}" placeholder="Crew or contractor" /></label>
          <label>Isolations (tags, comma separated)<input id="fIso" value="${esc(p.ISOLATIONS)}" placeholder="e.g. P-301A" /></label>
        </div>
        <h2 style="margin-top:14px">Checks</h2>${issuesHtml(checks(p))}
        <div class="actions"><button class="primary" id="fSubmit">Submit for approval</button><button id="fCancel">Cancel</button></div>`;
      const upd = () => { p.PERMIT_TYPE = $("fType").value; p.WORK_DESC = $("fDesc").value; p.PERFORMER = $("fWho").value; p.ISOLATIONS = $("fIso").value; };
      $("fType").onchange = () => { upd(); styleAll(); renderDetail(); };
      $("fIso").onchange = () => { upd(); renderDetail(); };
      $("fDesc").oninput = upd; $("fWho").oninput = upd;
      $("fSubmit").onclick = () => { upd(); if (!p.WORK_DESC) p.WORK_DESC = "(no description)"; p.STATUS = "Pending approval"; state.permits.push(p); state.draft = null; state.seq++; styleAll(); select("permit", p.PERMIT_ID); };
      $("fCancel").onclick = () => { state.draft = null; state.sel = null; styleAll(); renderAll(); };
      return;
    }
    if (s.kind === "permit") {
      const p = state.permits.find(q => q.PERMIT_ID === s.id), iss = checks(p), w = worst(iss), c = TYPE_COLOR[p.PERMIT_TYPE];
      const eqIn = state.equip.filter(e => e.LEVEL_ID === p.LEVEL_ID && inBox(p.BOX, e.X_LOCAL, e.Y_LOCAL)).map(e => e.TAG);
      el.innerHTML = `<div class="dh"><div><h3 style="color:rgb(${c})">${p.PERMIT_TYPE}</h3><div class="id">${p.PERMIT_ID} · EL ${short(p.LEVEL_ID)}</div></div>${badgeFor(p)}</div>
        <dl class="props"><dt>Work</dt><dd>${esc(p.WORK_DESC)}</dd><dt>Status</dt><dd>${p.STATUS}</dd><dt>Performer</dt><dd>${esc(p.PERFORMER) || "–"}</dd>
          <dt>Valid</dt><dd>${p.VALID_FROM.slice(11)}–${p.VALID_TO.slice(11)} WITA</dd><dt>Crew</dt><dd>${p.PERSONNEL} people</dd>
          <dt>Isolations</dt><dd>${esc(p.ISOLATIONS) || "none"}</dd><dt>Equipment in area</dt><dd>${eqIn.join(", ") || "none"}</dd><dt>Issued by</dt><dd>${p.ISSUER}</dd></dl>
        <h2>SIMOPS checks</h2>${issuesHtml(iss)}
        <div class="actions">
          ${p.STATUS === "Pending approval" ? `<button class="primary" id="aApprove" ${w === "block" ? "disabled title='Resolve the conflicts first'" : ""}>Approve</button><button class="danger" id="aReject">Reject</button>` : ""}
          ${p.STATUS === "Active" ? `<button class="danger" id="aSuspend">Suspend</button><button id="aClose">Close out</button>` : ""}
          ${p.STATUS === "Suspended" ? `<button class="primary" id="aReinstate" ${w === "block" ? "disabled title='Resolve the conflicts first'" : ""}>Reinstate</button>` : ""}
          <button id="aZoom">Zoom to</button></div>`;
      const set = (st) => { p.STATUS = st; if (st === "Closed" || st === "Rejected") { state.permits = state.permits.filter(q => q !== p); state.sel = null; } styleAll(); renderAll(); drawSel(); };
      $("aApprove") && ($("aApprove").onclick = () => set("Active"));
      $("aReject") && ($("aReject").onclick = () => set("Rejected"));
      $("aSuspend") && ($("aSuspend").onclick = () => set("Suspended"));
      $("aClose") && ($("aClose").onclick = () => set("Closed"));
      $("aReinstate") && ($("aReinstate").onclick = () => set("Active"));
      $("aZoom").onclick = () => { setLevel(p.LEVEL_ID); view.goTo(ring(p.BOX).extent.expand(2.5)); };
      return;
    }
    if (s.kind === "equip") {
      const e = state.equip.find(q => q.TAG === s.id), c = STATUS_COLOR[e.STATUS];
      const rel = state.permits.filter(p => (p.ISOLATIONS || "").includes(e.TAG) || (p.LEVEL_ID === e.LEVEL_ID && inBox(p.BOX, e.X_LOCAL, e.Y_LOCAL)));
      el.innerHTML = `<div class="dh"><div><h3>${e.TAG}</h3><div class="id">${e.NAME}</div></div><span class="badge" style="border:1px solid rgb(${c});color:rgb(${c})">${e.STATUS}</span></div>
        <dl class="props"><dt>Class</dt><dd>${e.EQUIP_CLASS}</dd><dt>Service</dt><dd>${e.SERVICE}</dd><dt>Criticality</dt><dd>${e.CRITICALITY}${e.CRITICALITY === "A" ? " (safety / production critical)" : ""}</dd>
          <dt>Level</dt><dd>${M.levels.find(l => l.id === e.LEVEL_ID).name}</dd>${e.RUN_HOURS ? `<dt>Run hours</dt><dd>${e.RUN_HOURS.toLocaleString("en")}</dd>` : ""}
          <dt>Last inspection</dt><dd>${e.LAST_INSPECTION}</dd><dt>Next PM</dt><dd>${e.NEXT_PM}</dd></dl>
        <h2>Related permits</h2><ul class="list">${rel.map(p => `<li data-id="${p.PERMIT_ID}"><span class="sw" style="background:rgb(${TYPE_COLOR[p.PERMIT_TYPE]})"></span><span>${p.PERMIT_ID.slice(-4)} · ${p.PERMIT_TYPE}<small>${p.STATUS}</small></span>${badgeFor(p)}</li>`).join("") || '<li class="muted">None</li>'}</ul>`;
      el.querySelectorAll("li[data-id]").forEach(li => li.onclick = () => select("permit", li.dataset.id));
      return;
    }
    const d = state.dets.find(q => q.DET_ID === s.id), v = reading(d), a = alarmOf(d, v);
    el.innerHTML = `<div class="dh"><div><h3>${d.DET_ID}</h3><div class="id">${d.GAS === "LEL" ? "Flammable gas (catalytic / IR)" : "H₂S (electrochemical)"} · EL ${short(d.LEVEL_ID)}</div></div>
      <span class="badge ${a === "high" ? "b-block" : a ? "b-warn" : "b-ok"}">${a ? a + " alarm" : "normal"}</span></div>
      <p style="font-size:34px;font-weight:700;margin:12px 0 0;font-variant-numeric:tabular-nums">${v.toFixed(1)} <span style="font-size:15px" class="muted">${d.UNIT}</span></p>
      <dl class="props"><dt>Low alarm</dt><dd>${d.ALARM_LOW} ${d.UNIT}</dd><dt>High alarm</dt><dd>${d.ALARM_HIGH} ${d.UNIT}</dd><dt>Last bump test</dt><dd>${d.LAST_BUMP_TEST}</dd></dl>`;
  }
  function renderDets() {
    const rows = state.dets.map(d => ({ d, v: reading(d) })).sort((a, b) => b.v / b.d.ALARM_HIGH - a.v / a.d.ALARM_HIGH);
    $("dets").innerHTML = rows.map(({ d, v }) => {
      const a = alarmOf(d, v), pct = Math.min(100, v / d.ALARM_HIGH * 100), col = a === "high" ? "var(--bad)" : a ? "var(--warn)" : "var(--ok)";
      return `<li data-id="${d.DET_ID}" class="${state.sel?.kind === "det" && state.sel.id === d.DET_ID ? "sel" : ""}"><span>${d.DET_ID}<small>${d.GAS === "LEL" ? "LEL" : "H₂S"} · EL ${short(d.LEVEL_ID)}</small></span>
        <span class="meter"><i style="width:${pct}%;background:${col}"></i></span><span class="read" style="color:${a ? col : "inherit"}">${v.toFixed(d.GAS === "LEL" ? 0 : 1)}<small>${d.UNIT}</small></span></li>`;
    }).join("");
    $("dets").querySelectorAll("li").forEach(li => li.onclick = () => select("det", li.dataset.id));
    state.dets.forEach(d => {
      const v = reading(d), a = alarmOf(d, v);
      d.g.symbol = { type: "simple-marker", style: "circle", size: a ? 13 : 9,
        color: a === "high" ? [255, 90, 90, 1] : a ? [242, 163, 58, 1] : d.GAS === "LEL" ? [140, 220, 255, 1] : [200, 160, 255, 1],
        outline: { color: [16, 18, 20, 1], width: 1.5 } };
    });
  }

  let bt;
  function banner(msg, ms, alarm) { const b = $("banner"); b.textContent = msg; b.className = "banner" + (alarm ? " alarm" : ""); b.hidden = false; clearTimeout(bt); if (ms) bt = setTimeout(hideBanner, ms); }
  function hideBanner() { $("banner").hidden = true; $("banner").className = "banner"; }
});
