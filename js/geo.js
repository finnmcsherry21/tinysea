/** Local projection around Sea-Tac. x is east meters, y is north meters. */

const ORIGIN = { lat: 47.449, lon: -122.3088 };

export function project(lat, lon) {
  const x = (lon - ORIGIN.lon) * 111320 * Math.cos((ORIGIN.lat * Math.PI) / 180);
  const y = (lat - ORIGIN.lat) * 110540;
  return { x, y };
}

export function unproject(x, y) {
  const lat = ORIGIN.lat + y / 110540;
  const lon = ORIGIN.lon + x / (111320 * Math.cos((ORIGIN.lat * Math.PI) / 180));
  return { lat, lon };
}

/** Degrees clockwise from north, from point a to point b. Points are [lat, lon]. */
export function headingBetween(a, b) {
  const dy = (b[0] - a[0]) * 110540;
  const dx = (b[1] - a[1]) * 111320 * Math.cos((a[0] * Math.PI) / 180);
  return (Math.atan2(dx, dy) * 180) / Math.PI;
}

export function lerpAngle(from, to, t) {
  const delta = ((((to - from) % 360) + 540) % 360) - 180;
  return (from + delta * t + 360) % 360;
}

export function mix(a, b, t) {
  return [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];
}

/** Continue the runway line. t = 0 at `from`, t = 1 at `to`. */
export function along(from, to, t) {
  return mix(from, to, t);
}

export function offsetMeters(lat, lon, east, north) {
  return [
    lat + north / 110540,
    lon + east / (111320 * Math.cos((lat * Math.PI) / 180)),
  ];
}

export function distanceNm(lat, lon, center) {
  const dy = (lat - center[0]) * 60;
  const dx = (lon - center[1]) * 60 * Math.cos((center[0] * Math.PI) / 180);
  return Math.hypot(dx, dy);
}

export function toScreen(cam, width, height, lat, lon) {
  const p = project(lat, lon);
  return [
    width / 2 + (p.x - cam.x) / cam.mpp,
    height / 2 - (p.y - cam.y) / cam.mpp,
  ];
}

export function toWorld(cam, width, height, sx, sy) {
  return {
    x: cam.x + (sx - width / 2) * cam.mpp,
    y: cam.y - (sy - height / 2) * cam.mpp,
  };
}
