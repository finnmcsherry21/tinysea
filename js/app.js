import { demoFleet } from "./demo.js";
import { drawScene } from "./draw.js";
import { distanceNm, lerpAngle, project, toScreen, toWorld } from "./geo.js";
import { labelOf, matches, metaLine, motion, normalize, shortType } from "./traffic.js";
import { AIRCRAFT_URL, POLL_MS, START_DEMO } from "./config.js";

const canvas = document.querySelector("#field");
const ctx = canvas.getContext("2d");
const search = document.querySelector("#search");
const list = document.querySelector("#flights");
const empty = document.querySelector("#empty");
const detail = document.querySelector("#detail");
const hint = document.querySelector("#hint");
const statusEl = document.querySelector("#status");
const groundEl = document.querySelector("#stat-ground");
const airEl = document.querySelector("#stat-air");
const clockEl = document.querySelector("#stat-clock");
const followBtn = document.querySelector("#follow");
const liveBtn = document.querySelector("#mode-live");
const demoBtn = document.querySelector("#mode-demo");

const cam = { x: 0, y: 0, mpp: 5 };
const tracks = new Map();
let field = null;
let liveAircraft = [];
let mode = START_DEMO ? "demo" : "live";
let liveOk = false;
let fallback = false;
let receivedAt = 0;
let errorText = "";
let selected = null;
let hover = null;
let displayed = [];
let hashHandled = !location.hash;
let follow = false;
let query = "";
let fitted = false;
let width = 1;
let height = 1;
let lastFrame = performance.now();

function resize() {
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  width = window.innerWidth;
  height = window.innerHeight;
  const nextW = Math.round(width * dpr);
  const nextH = Math.round(height * dpr);
  if (canvas.width !== nextW || canvas.height !== nextH) {
    canvas.width = nextW;
    canvas.height = nextH;
  }
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
}

function boundsOf(ring) {
  const lats = ring.map((p) => p[0]);
  const lons = ring.map((p) => p[1]);
  return {
    south: Math.min(...lats),
    north: Math.max(...lats),
    west: Math.min(...lons),
    east: Math.max(...lons),
  };
}

function fit() {
  if (!field?.aerodrome) return;
  const box = boundsOf(field.aerodrome);
  const sw = project(box.south, box.west);
  const ne = project(box.north, box.east);
  const mw = (ne.x - sw.x) * 1.22;
  const mh = (ne.y - sw.y) * 1.28;
  const mobile = width < 760;
  const panelW = mobile ? 0 : Math.min(380, width * 0.42);
  const viewW = Math.max(220, width - panelW - 48);
  const viewH = mobile ? height * 0.52 : height - 48;
  cam.mpp = Math.max(mw / viewW, mh / viewH);
  const worldCx = (sw.x + ne.x) / 2;
  const worldCy = (sw.y + ne.y) / 2;
  if (mobile) {
    const visY = viewH * 0.5 + 6;
    cam.x = worldCx;
    cam.y = worldCy - (height / 2 - visY) * cam.mpp;
  } else {
    const visX = panelW + 24 + viewW / 2;
    cam.x = worldCx - (visX - width / 2) * cam.mpp;
    cam.y = worldCy;
  }
  fitted = true;
}

function zoomAt(sx, sy, factor) {
  const before = toWorld(cam, width, height, sx, sy);
  cam.mpp = Math.min(48, Math.max(0.35, cam.mpp * factor));
  const after = toWorld(cam, width, height, sx, sy);
  cam.x += before.x - after.x;
  cam.y += before.y - after.y;
}

function currentAircraft(nowMs) {
  if (!field) return [];
  if (mode === "demo") return demoFleet(nowMs, field);
  return liveAircraft;
}

function smooth(list, now) {
  const dt = Math.min(0.05, (now - lastFrame) / 1000);
  lastFrame = now;
  const k = 1 - Math.exp(-dt / 0.45);
  const seen = new Set();
  for (const ac of list) {
    const pose = motion(ac, Date.now());
    seen.add(ac.hex);
    let track = tracks.get(ac.hex);
    if (!track) {
      track = { lat: pose.lat, lon: pose.lon, heading: pose.heading, alt: pose.alt };
      tracks.set(ac.hex, track);
    } else {
      track.lat += (pose.lat - track.lat) * k;
      track.lon += (pose.lon - track.lon) * k;
      track.heading = lerpAngle(track.heading, pose.heading, k);
      if (pose.alt == null || track.alt == null) track.alt = pose.alt;
      else track.alt += (pose.alt - track.alt) * k;
    }
    ac.drawLat = track.lat;
    ac.drawLon = track.lon;
    ac.drawHeading = track.heading;
    ac.drawAlt = track.alt;
  }
  for (const hex of tracks.keys()) {
    if (!seen.has(hex)) tracks.delete(hex);
  }
}

function inView(ac) {
  const [x, y] = toScreen(cam, width, height, ac.drawLat ?? ac.lat, ac.drawLon ?? ac.lon);
  return x > -80 && y > -80 && x < width + 80 && y < height + 80;
}

function visibleList(list) {
  const rows = query ? list.filter((ac) => matches(ac, query)) : list.filter(inView);
  rows.sort((a, b) => {
    if (a.onGround !== b.onGround) return a.onGround ? -1 : 1;
    return labelOf(a).localeCompare(labelOf(b));
  });
  return rows;
}

function pick(sx, sy, list) {
  let best = null;
  let bestD = 22;
  for (const ac of list) {
    if (ac.drawLat == null || ac.drawLon == null) continue;
    const [x, y] = toScreen(cam, width, height, ac.drawLat, ac.drawLon);
    const d = Math.hypot(x - sx, y - sy);
    const reach = Math.max(16, Math.min(28, ac.spanM / cam.mpp));
    if (d < reach && d < bestD) {
      best = ac;
      bestD = d;
    }
  }
  return best;
}

function cameraTarget(lat, lon) {
  const p = project(lat, lon);
  if (width < 760) {
    const visY = height * 0.22;
    return { x: p.x, y: p.y - (height / 2 - visY) * cam.mpp };
  }
  const panelW = Math.min(380, width * 0.42);
  return { x: p.x - panelW * 0.32 * cam.mpp, y: p.y };
}

function centerOn(ac) {
  const target = cameraTarget(ac.drawLat ?? ac.lat, ac.drawLon ?? ac.lon);
  cam.x = target.x;
  cam.y = target.y;
}

function select(hex, { pan = false } = {}) {
  selected = hex;
  renderList.detailKey = "";
  const ac = (hex && displayed.find((row) => row.hex === hex)) || (hex && find(hex));
  if (ac) {
    const id = labelOf(ac);
    history.replaceState(null, "", `#${encodeURIComponent(id)}`);
    if (pan) centerOn(ac);
  }
}

function find(hex) {
  return currentAircraft(Date.now()).find((ac) => ac.hex === hex) || null;
}

function findByLabel(id) {
  const needle = decodeURIComponent(id).toLowerCase();
  return currentAircraft(Date.now()).find((ac) => {
    return [ac.flight, ac.reg, ac.hex].some((v) => v && v.toLowerCase() === needle);
  });
}

const renderList = { ids: "", detailKey: "" };

function syncList(rows) {
  const ids = rows.map((ac) => ac.hex).join(",");
  if (ids !== renderList.ids) {
    const previous = renderList.ids;
    renderList.ids = ids;
    list.replaceChildren();
    for (const ac of rows) {
      const button = document.createElement("button");
      button.type = "button";
      button.dataset.hex = ac.hex;
      button.setAttribute("role", "listitem");
      const title = document.createElement("strong");
      const type = document.createElement("span");
      type.className = "type";
      const meta = document.createElement("span");
      meta.className = "meta";
      const pip = document.createElement("i");
      pip.className = "pip";
      button.append(pip, title, type, meta);
      button.addEventListener("click", () => {
        select(ac.hex, { pan: true });
        follow = true;
      });
      list.append(button);
    }
    if (selected && previous && !previous.split(",").includes(selected)) {
      list.querySelector(`[data-hex="${selected}"]`)?.scrollIntoView({ block: "nearest" });
    }
  }
  rows.forEach((ac, index) => {
    const button = list.children[index];
    if (!button) return;
    button.querySelector("strong").textContent = labelOf(ac);
    button.querySelector(".type").textContent = shortType(ac.desc, ac.type);
    button.querySelector(".meta").textContent = metaLine(ac);
    button.setAttribute("aria-pressed", ac.hex === selected ? "true" : "false");
    button.querySelector(".pip").style.background = ac.onGround ? "#6d7a72" : "#c4622d";
  });
  empty.hidden = rows.length > 0;
  empty.textContent = query
    ? `Nothing matches “${query}”.`
    : "No aircraft in this view. Zoom out, or try the demo reel.";
}

function formatAlt(ac) {
  if (ac.onGround || ac.alt == null) return "On the ground";
  return `${Math.round(ac.alt).toLocaleString("en-US")} ft`;
}

function formatVs(vs) {
  if (!vs || Math.abs(vs) < 80) return "Level";
  const dir = vs > 0 ? "up" : "down";
  return `${Math.abs(Math.round(vs)).toLocaleString("en-US")} ft/min ${dir}`;
}

function syncDetail(listNow) {
  const ac = selected ? listNow.find((row) => row.hex === selected) : null;
  detail.hidden = !ac;
  hint.hidden = !!ac;
  followBtn.disabled = !ac;
  document.querySelector(".panel").classList.toggle("has-detail", !!ac);
  if (!ac) return;
  const bucket = Math.floor(Date.now() / 400);
  const detailKey = `${ac.hex}:${bucket}:${Math.round(ac.gs)}:${ac.onGround}`;
  if (detailKey === renderList.detailKey) return;
  renderList.detailKey = detailKey;
  document.querySelector("#detail-title").textContent = labelOf(ac);
  const bits = [ac.operator, shortType(ac.desc, ac.type)].filter(Boolean);
  document.querySelector("#detail-sub").textContent = bits.join(" · ");
  const rows = [
    ["Altitude", formatAlt(ac)],
    ["Speed", `${Math.round(ac.gs)} kt`],
    ["Heading", `${Math.round(ac.drawHeading ?? ac.heading).toString().padStart(3, "0")}°`],
    ["Vertical", formatVs(ac.vs)],
    ["Registration", ac.reg || "—"],
    ["Type", ac.type || "—"],
    ["Year", ac.year || "—"],
    ["Squawk", ac.squawk || "—"],
    ["From the field", `${distanceNm(ac.drawLat ?? ac.lat, ac.drawLon ?? ac.lon, field.center).toFixed(1)} nm`],
  ];
  if (ac.emergency) rows.push(["Status", ac.emergency]);
  const dl = document.querySelector("#detail-facts");
  dl.replaceChildren();
  for (const [term, value] of rows) {
    const dt = document.createElement("dt");
    dt.textContent = term;
    const dd = document.createElement("dd");
    dd.textContent = value;
    dl.append(dt, dd);
  }
  document.querySelector("#detail-source").textContent =
    ac.source === "demo" ? "Simulated track for the demo reel." : "Position from adsb.fi broadcasts.";
}

function syncChrome(listNow) {
  const view = listNow.filter(inView);
  const pool = query ? listNow.filter((ac) => matches(ac, query)) : view;
  groundEl.textContent = String(pool.filter((ac) => ac.onGround).length);
  airEl.textContent = String(pool.filter((ac) => !ac.onGround).length);
  clockEl.textContent = new Date().toLocaleTimeString("en-US", {
    timeZone: "America/Los_Angeles",
    hour: "numeric",
    minute: "2-digit",
  });
  liveBtn.setAttribute("aria-pressed", mode === "live" ? "true" : "false");
  demoBtn.setAttribute("aria-pressed", mode === "demo" ? "true" : "false");
  statusEl.classList.toggle("demo", mode === "demo");
  statusEl.classList.toggle("bad", mode === "live" && !!errorText);
  if (mode === "demo" && fallback) {
    statusEl.textContent = "Demo reel · live positions need the local server (see README)";
  } else if (mode === "demo") {
    statusEl.textContent = "Demo reel · simulated traffic, not live flights";
  } else if (errorText) {
    statusEl.textContent = `Live feed paused · ${errorText}`;
  } else if (!receivedAt) {
    statusEl.textContent = "Listening for aircraft…";
  } else {
    const age = Math.max(0, Math.round((Date.now() - receivedAt) / 1000));
    statusEl.textContent = `Live · updated ${age}s ago · adsb.fi`;
  }
  followBtn.setAttribute("aria-pressed", follow ? "true" : "false");
}

async function poll() {
  if (mode !== "live") return;
  try {
    const res = await fetch(AIRCRAFT_URL, { cache: "no-store" });
    if (!res.ok) throw new Error(`HTTP ${res.status}`);
    const body = await res.json();
    if (!body || !Array.isArray(body.ac)) throw new Error("unexpected feed");
    liveAircraft = normalize(body, Date.now());
    receivedAt = Date.now();
    liveOk = true;
    errorText = "";
    fallback = false;
  } catch (error) {
    errorText = error.message || "unavailable";
    if (!liveOk) {
      mode = "demo";
      fallback = true;
    }
  }
}

function frame(now) {
  resize();
  if (field && !fitted) fit();
  const listNow = field ? currentAircraft(Date.now()) : [];
  if (follow && selected) {
    const ac = listNow.find((row) => row.hex === selected);
    if (ac) {
      const pose = motion(ac, Date.now());
      const target = cameraTarget(pose.lat, pose.lon);
      cam.x += (target.x - cam.x) * 0.18;
      cam.y += (target.y - cam.y) * 0.18;
    }
  }
  smooth(listNow, now);
  displayed = listNow;
  if (field) {
    drawScene(ctx, { width, height, field, cam, aircraft: listNow, selected, hover });
  }
  const rows = visibleList(listNow);
  syncList(rows);
  syncDetail(listNow);
  syncChrome(listNow);
  if (!hashHandled && listNow.length) {
    const ac = findByLabel(location.hash.slice(1));
    if (ac) {
      hashHandled = true;
      select(ac.hex, { pan: true });
    } else if (mode === "demo" || liveOk) {
      hashHandled = true;
    }
  }
  document.body.dataset.state = field && (mode === "demo" || liveOk || fallback) ? "ready" : "loading";
  requestAnimationFrame(frame);
}

let drag = null;
canvas.addEventListener("pointerdown", (event) => {
  if (event.button != null && event.button !== 0) return;
  drag = { x: event.clientX, y: event.clientY, camx: cam.x, camy: cam.y, moved: false, id: event.pointerId };
  canvas.setPointerCapture(event.pointerId);
  canvas.classList.add("drag");
});
canvas.addEventListener("pointermove", (event) => {
  const rect = canvas.getBoundingClientRect();
  const sx = event.clientX - rect.left;
  const sy = event.clientY - rect.top;
  hover = pick(sx, sy, displayed)?.hex || null;
  canvas.classList.toggle("hot", !!hover);
  if (!drag || drag.id !== event.pointerId) return;
  const dx = event.clientX - drag.x;
  const dy = event.clientY - drag.y;
  if (Math.hypot(dx, dy) > 4) {
    drag.moved = true;
    follow = false;
  }
  cam.x = drag.camx - dx * cam.mpp;
  cam.y = drag.camy + dy * cam.mpp;
});
canvas.addEventListener("pointerup", (event) => {
  if (!drag || drag.id !== event.pointerId) return;
  if (!drag.moved && hover) select(hover);
  drag = null;
  canvas.classList.remove("drag");
});
canvas.addEventListener("pointercancel", () => {
  drag = null;
  canvas.classList.remove("drag");
});
canvas.addEventListener(
  "wheel",
  (event) => {
    event.preventDefault();
    const rect = canvas.getBoundingClientRect();
    zoomAt(event.clientX - rect.left, event.clientY - rect.top, Math.exp(event.deltaY * 0.0014));
  },
  { passive: false },
);
canvas.addEventListener("dblclick", (event) => {
  const rect = canvas.getBoundingClientRect();
  zoomAt(event.clientX - rect.left, event.clientY - rect.top, 0.62);
});

let touches = [];
canvas.addEventListener(
  "touchstart",
  (event) => {
    touches = [...event.touches].map((t) => ({ x: t.clientX, y: t.clientY }));
  },
  { passive: true },
);
canvas.addEventListener(
  "touchmove",
  (event) => {
    if (event.touches.length === 2 && touches.length === 2) {
      event.preventDefault();
      const [a, b] = event.touches;
      const dist = Math.hypot(a.clientX - b.clientX, a.clientY - b.clientY);
      const prev = Math.hypot(touches[0].x - touches[1].x, touches[0].y - touches[1].y) || dist;
      const rect = canvas.getBoundingClientRect();
      const sx = (a.clientX + b.clientX) / 2 - rect.left;
      const sy = (a.clientY + b.clientY) / 2 - rect.top;
      zoomAt(sx, sy, prev / dist);
      follow = false;
    }
    touches = [...event.touches].map((t) => ({ x: t.clientX, y: t.clientY }));
  },
  { passive: false },
);

search.addEventListener("input", () => {
  query = search.value;
  renderList.signature = "";
});
search.addEventListener("keydown", (event) => {
  if (event.key !== "Enter") return;
  const rows = visibleList(currentAircraft(Date.now()));
  if (!rows[0]) return;
  select(rows[0].hex, { pan: true });
  follow = true;
});

followBtn.addEventListener("click", () => {
  follow = !follow;
  if (follow && selected) {
    const ac = find(selected);
    if (ac) centerOn(ac);
  }
});
liveBtn.addEventListener("click", () => {
  mode = "live";
  fallback = false;
  errorText = "";
  poll();
});
demoBtn.addEventListener("click", () => {
  mode = "demo";
  fallback = false;
  errorText = "";
});
document.querySelector("#zoom-in").addEventListener("click", () => zoomAt(width / 2, height / 2, 0.72));
document.querySelector("#zoom-out").addEventListener("click", () => zoomAt(width / 2, height / 2, 1.38));
document.querySelector("#home").addEventListener("click", () => {
  follow = false;
  fit();
});
document.querySelector("#detail-close").addEventListener("click", () => {
  selected = null;
  follow = false;
  renderList.detailKey = "";
  history.replaceState(null, "", location.pathname + location.search);
});

window.addEventListener("keydown", (event) => {
  if (event.target instanceof HTMLInputElement) {
    if (event.key === "Escape") event.target.blur();
    return;
  }
  if (event.key === "/" ) {
    event.preventDefault();
    search.focus();
  } else if (event.key === "Escape") {
    selected = null;
    follow = false;
    renderList.signature = "";
  } else if (event.key === "+" || event.key === "=") zoomAt(width / 2, height / 2, 0.8);
  else if (event.key === "-" || event.key === "_") zoomAt(width / 2, height / 2, 1.25);
  else if (event.key === "0") fit();
  else if (event.key === "f") follow = !follow && !!selected;
  else if (event.key.startsWith("Arrow")) {
    const step = 70 * cam.mpp;
    if (event.key === "ArrowLeft") cam.x -= step;
    if (event.key === "ArrowRight") cam.x += step;
    if (event.key === "ArrowUp") cam.y += step;
    if (event.key === "ArrowDown") cam.y -= step;
    follow = false;
  }
});

async function boot() {
  try {
    const res = await fetch("data/field.json");
    if (!res.ok) throw new Error(`field ${res.status}`);
    field = await res.json();
  } catch (error) {
    statusEl.textContent = "Could not load the airport drawing.";
    console.error(error);
    return;
  }
  requestAnimationFrame(frame);
  await poll();
  setInterval(poll, POLL_MS);
}

boot();
