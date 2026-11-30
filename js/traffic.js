/** Turn an adsb.fi aircraft blob into the shape the map draws. */

const WIDE = /^(B74|B77|B78|B76|A33|A34|A35|A38|A3ST|B789|B788|B78X)/;

const TAILS = {
  ASA: "#01426a",
  QXE: "#0b6b5a",
  HAL: "#5b2a86",
  DAL: "#9e1b32",
  UAL: "#0b3a6a",
  SWA: "#c4a035",
  AAL: "#b00d23",
  JBU: "#003876",
  FFT: "#3d6b3a",
  ACA: "#d22630",
  WJA: "#0e4d8b",
  SKW: "#4d5966",
  FDX: "#4d148c",
  UPS: "#6b4a2d",
  NKS: "#f4c400",
  AAY: "#d35400",
  VXP: "#7a1f3d",
  KAL: "#1a4f8b",
  ANA: "#1d4e89",
  JAL: "#c0392b",
  BAW: "#0a2f6b",
  AFR: "#1a3d7c",
  DLH: "#f1c40f",
  UAE: "#b42318",
};

export function tailColor(flight) {
  const prefix = (flight || "").slice(0, 3).toUpperCase();
  return TAILS[prefix] || "#3e4c46";
}

export function shortType(desc, code) {
  if (!desc) return code || "Aircraft";
  return desc
    .replace(/^(BOEING|AIRBUS|BOMBARDIER|MCDONNELL DOUGLAS|DE HAVILLAND)\s+/i, "")
    .replace(/^EMBRAER\s+/i, "E")
    .replace(/\s+/g, " ")
    .trim();
}

function finite(value) {
  if (value == null || value === "") return null;
  const n = typeof value === "number" ? value : Number(value);
  return Number.isFinite(n) ? n : null;
}

export function normalize(payload, now = Date.now()) {
  const rows = Array.isArray(payload?.ac) ? payload.ac : [];
  const out = [];
  for (const raw of rows) {
    const lat = finite(raw.lat);
    const lon = finite(raw.lon);
    if (lat == null || lon == null || !raw.hex) continue;
    const seen = finite(raw.seen) ?? 0;
    if (seen > 45) continue;
    const baro = raw.alt_baro;
    const alt = baro === "ground" ? null : finite(baro);
    const gs = finite(raw.gs) ?? 0;
    const onGround = baro === "ground" || (alt != null && alt < 800 && gs < 30);
    const category = String(raw.category || "");
    const type = String(raw.t || "").toUpperCase();
    const heavy = category === "A5" || WIDE.test(type);
    const rotor = category === "A7";
    const light = !heavy && (category === "A1" || category === "A2" || rotor);
    const heading = finite(raw.true_heading) ?? finite(raw.track) ?? finite(raw.nav_heading) ?? 0;
    out.push({
      hex: String(raw.hex).toLowerCase(),
      flight: String(raw.flight || "").trim(),
      reg: String(raw.r || "").trim(),
      type,
      desc: String(raw.desc || "").trim(),
      operator: String(raw.ownOp || "").trim(),
      year: raw.year ? String(raw.year) : "",
      lat,
      lon,
      alt: onGround ? null : alt,
      gs,
      heading: (heading + 360) % 360,
      vs: finite(raw.baro_rate) ?? 0,
      onGround,
      squawk: raw.squawk ? String(raw.squawk) : "",
      emergency: raw.emergency && raw.emergency !== "none" ? String(raw.emergency) : "",
      category,
      heavy,
      light,
      rotor,
      spanM: rotor ? 16 : light ? 24 : heavy ? 68 : 46,
      seen,
      fixMs: now,
      extrapolate: !(onGround && gs < 3),
      source: "adsb.fi",
    });
  }
  return out;
}

export function motion(ac, nowMs) {
  if (!ac.extrapolate) {
    return { lat: ac.lat, lon: ac.lon, alt: ac.alt, heading: ac.heading };
  }
  const age = Math.min(8, Math.max(0, (nowMs - ac.fixMs) / 1000 + (ac.seen || 0)));
  const meters = (ac.gs || 0) * 0.514444 * age;
  const rad = (ac.heading * Math.PI) / 180;
  const lat = ac.lat + (meters * Math.cos(rad)) / 110540;
  const lon = ac.lon + (meters * Math.sin(rad)) / (111320 * Math.cos((ac.lat * Math.PI) / 180));
  const alt = ac.alt == null ? null : ac.alt + ((ac.vs || 0) * age) / 60;
  return { lat, lon, alt, heading: ac.heading };
}

export function labelOf(ac) {
  return ac.flight || ac.reg || ac.hex.toUpperCase();
}

export function metaLine(ac) {
  if (ac.onGround) {
    if (ac.gs >= 8) return `taxiing · ${Math.round(ac.gs)} kt`;
    return "on the ground";
  }
  const alt = ac.alt == null ? "airborne" : `${Math.round(ac.alt).toLocaleString("en-US")} ft`;
  const arrow = ac.vs > 180 ? " ↑" : ac.vs < -180 ? " ↓" : "";
  return `${alt}${arrow} · ${Math.round(ac.gs)} kt`;
}

export function matches(ac, query) {
  const q = query.trim().toLowerCase();
  if (!q) return true;
  return [ac.flight, ac.reg, ac.type, ac.desc, ac.operator, ac.hex, labelOf(ac)]
    .join(" ")
    .toLowerCase()
    .includes(q);
}
