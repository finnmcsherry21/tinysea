/** Daylight diorama of the field. Distances in the geometry are meters. */

import { toScreen } from "./geo.js";
import { labelOf, tailColor } from "./traffic.js";

const FONT = '"Avenir Next", "Segoe UI", "Gill Sans", sans-serif';
const SERIF = 'Palatino, "Iowan Old Style", Georgia, serif';

function ring(ctx, points, project) {
  ctx.beginPath();
  points.forEach(([lat, lon], i) => {
    const [x, y] = project(lat, lon);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
  ctx.closePath();
}

function line(ctx, points, project) {
  ctx.beginPath();
  points.forEach(([lat, lon], i) => {
    const [x, y] = project(lat, lon);
    if (i === 0) ctx.moveTo(x, y);
    else ctx.lineTo(x, y);
  });
}

function along(rwy, t) {
  return [
    rwy.north[0] + (rwy.south[0] - rwy.north[0]) * t,
    rwy.north[1] + (rwy.south[1] - rwy.north[1]) * t,
  ];
}

function drawRunway(ctx, rwy, project, cam) {
  const [x1, y1] = project(rwy.north[0], rwy.north[1]);
  const [x2, y2] = project(rwy.south[0], rwy.south[1]);
  const angle = Math.atan2(y2 - y1, x2 - x1);
  const length = Math.hypot(x2 - x1, y2 - y1);
  const width = Math.max(3, rwy.widthM / cam.mpp);
  ctx.save();
  ctx.translate(x1, y1);
  ctx.rotate(angle);
  ctx.fillStyle = "#4c555c";
  ctx.beginPath();
  ctx.rect(-width * 0.15, -width / 2, length + width * 0.3, width);
  ctx.fill();
  ctx.strokeStyle = "rgba(255,255,255,0.8)";
  ctx.lineWidth = Math.max(1, width * 0.045);
  ctx.strokeRect(width * 0.35, -width / 2 + width * 0.08, length - width * 0.7, width - width * 0.16);
  ctx.beginPath();
  ctx.setLineDash([Math.max(4, width * 0.55), Math.max(3, width * 0.38)]);
  ctx.moveTo(width, 0);
  ctx.lineTo(length - width, 0);
  ctx.lineWidth = Math.max(1, width * 0.05);
  ctx.strokeStyle = "rgba(255,255,255,0.92)";
  ctx.stroke();
  ctx.setLineDash([]);
  if (cam.mpp < 8) {
    ctx.fillStyle = "rgba(255,255,255,0.9)";
    const keys = 8;
    const keyW = width / (keys * 2 - 1);
    for (const end of [width * 0.7, length - width * 1.5]) {
      for (let i = 0; i < keys; i++) {
        ctx.fillRect(end, -width / 2 + 2 + i * keyW * 2, width * 0.55, keyW * 0.85);
      }
    }
  }
  ctx.restore();

  if (cam.mpp > 7.2) return;
  const size = Math.max(11, Math.min(26, 42 / cam.mpp));
  paintDesignator(ctx, project, along(rwy, 0.045), rwy.northName, size, true);
  paintDesignator(ctx, project, along(rwy, 0.955), rwy.southName, size, false);
}

function paintDesignator(ctx, project, at, text, size, upright) {
  const [x, y] = project(at[0], at[1]);
  ctx.save();
  ctx.translate(x, y);
  ctx.rotate(upright ? 0 : Math.PI);
  ctx.fillStyle = "rgba(255,255,255,0.94)";
  ctx.font = `700 ${size}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(text, 0, 0);
  ctx.restore();
}

function drawBuilding(ctx, terminal, project, cam) {
  const pts = terminal.ring.map(([lat, lon]) => project(lat, lon));
  if (pts.length < 3) return;
  const lift = Math.max(2.5, Math.min(9, 16 / cam.mpp));
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x + lift * 0.55, y + lift) : ctx.moveTo(x + lift * 0.55, y + lift)));
  ctx.closePath();
  ctx.fillStyle = "rgba(92, 70, 48, 0.22)";
  ctx.fill();
  ctx.beginPath();
  pts.forEach(([x, y], i) => (i ? ctx.lineTo(x, y) : ctx.moveTo(x, y)));
  ctx.closePath();
  ctx.fillStyle = "#f6f1e6";
  ctx.fill();
  ctx.lineWidth = 1;
  ctx.strokeStyle = "#c2b09a";
  ctx.stroke();
  if (cam.mpp > 7 || /walkway/i.test(terminal.name)) return;
  const [x, y] = project(terminal.at[0], terminal.at[1]);
  ctx.font = `600 ${Math.max(10, Math.min(13, 18 / cam.mpp))}px ${FONT}`;
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.lineWidth = 3;
  ctx.strokeStyle = "rgba(246,241,230,0.85)";
  ctx.strokeText(terminal.name, x, y);
  ctx.fillStyle = "#5e5146";
  ctx.fillText(terminal.name, x, y);
}

function drawJet(ctx, size, color) {
  const L = size;
  ctx.beginPath();
  ctx.moveTo(0, -L * 0.58);
  ctx.bezierCurveTo(L * 0.11, -L * 0.38, L * 0.12, -L * 0.02, L * 0.09, L * 0.1);
  ctx.lineTo(L * 0.58, L * 0.26);
  ctx.lineTo(L * 0.52, L * 0.36);
  ctx.lineTo(L * 0.09, L * 0.22);
  ctx.lineTo(L * 0.07, L * 0.4);
  ctx.lineTo(L * 0.26, L * 0.54);
  ctx.lineTo(0, L * 0.46);
  ctx.lineTo(-L * 0.26, L * 0.54);
  ctx.lineTo(-L * 0.07, L * 0.4);
  ctx.lineTo(-L * 0.09, L * 0.22);
  ctx.lineTo(-L * 0.52, L * 0.36);
  ctx.lineTo(-L * 0.58, L * 0.26);
  ctx.lineTo(-L * 0.09, L * 0.1);
  ctx.bezierCurveTo(-L * 0.12, -L * 0.02, -L * 0.11, -L * 0.38, 0, -L * 0.58);
  ctx.closePath();
  ctx.fillStyle = "#fbfaf6";
  ctx.fill();
  ctx.lineWidth = Math.max(0.8, L * 0.045);
  ctx.strokeStyle = "#24302c";
  ctx.stroke();
  ctx.beginPath();
  ctx.moveTo(0, L * 0.16);
  ctx.lineTo(L * 0.2, L * 0.5);
  ctx.lineTo(-L * 0.2, L * 0.5);
  ctx.closePath();
  ctx.fillStyle = color;
  ctx.fill();
}

function drawPlane(ctx, ac, project, cam, selected, hovered) {
  const [x, y] = project(ac.drawLat, ac.drawLon);
  const size = Math.max(13, Math.min(44, ac.spanM / cam.mpp));
  const lift = ac.onGround || ac.drawAlt == null ? 0 : Math.min(26, Math.max(0, (ac.drawAlt - 400) / 280));
  ctx.save();
  ctx.translate(x + lift * 0.35, y + lift * 0.65);
  ctx.scale(1, 0.55);
  ctx.fillStyle = "rgba(36, 48, 40, 0.16)";
  ctx.beginPath();
  ctx.ellipse(0, 0, size * 0.42, size * 0.42, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();

  ctx.save();
  ctx.translate(x - lift * 0.25, y - lift * 0.45);
  if (selected || hovered || ac.emergency) {
    ctx.beginPath();
    ctx.arc(0, 0, size * 0.78, 0, Math.PI * 2);
    ctx.strokeStyle = ac.emergency ? "#b42318" : "#c4622d";
    ctx.lineWidth = selected ? 2 : 1.25;
    ctx.stroke();
  }
  ctx.rotate((ac.drawHeading * Math.PI) / 180);
  drawJet(ctx, size, tailColor(ac.flight));
  ctx.restore();

  ac._label = {
    x,
    y: y - lift * 0.45 - size * 0.72 - 4,
    text: labelOf(ac),
    selected,
    hovered,
    show: selected || hovered || cam.mpp < 7,
  };
}

function drawLabels(ctx, aircraft, cam) {
  const placed = [];
  const gapX = cam.mpp < 2.4 ? 34 : 58;
  const gapY = 13;
  const ranked = [...aircraft].sort((a, b) => {
    const score = (ac) => (ac._label?.selected ? 0 : ac._label?.hovered ? 1 : ac.onGround ? 3 : 2);
    return score(a) - score(b);
  });
  for (const ac of ranked) {
    const label = ac._label;
    if (!label?.show) continue;
    const crowded = placed.some((p) => Math.abs(p.x - label.x) < gapX && Math.abs(p.y - label.y) < gapY);
    if (crowded && !label.selected && !label.hovered) continue;
    placed.push(label);
    ctx.font = `${label.selected ? 700 : 600} 12px ${FONT}`;
    ctx.textAlign = "center";
    ctx.textBaseline = "bottom";
    ctx.lineWidth = 3.5;
    ctx.strokeStyle = "rgba(244, 240, 230, 0.92)";
    ctx.strokeText(label.text, label.x, label.y);
    ctx.fillStyle = label.selected ? "#8a3d16" : "#1c2822";
    ctx.fillText(label.text, label.x, label.y);
  }
}

function drawFieldMark(ctx, field, project, cam) {
  const left = field.runways.find((r) => r.id === "16R/34L");
  const mid = field.runways.find((r) => r.id === "16C/34C");
  if (!left || !mid || cam.mpp < 2.2 || cam.mpp > 16) return;
  const [lat, lon] = [
    (left.north[0] + left.south[0] + mid.north[0] + mid.south[0]) / 4,
    (left.north[1] + left.south[1] + mid.north[1] + mid.south[1]) / 4,
  ];
  const [x, y] = project(lat, lon);
  ctx.save();
  ctx.font = `600 ${Math.max(12, Math.min(22, 40 / cam.mpp))}px ${SERIF}`;
  ctx.textAlign = "center";
  ctx.fillStyle = "rgba(48, 72, 56, 0.38)";
  ctx.fillText("KSEA", x, y);
  ctx.restore();
}

export function drawScene(ctx, { width, height, field, cam, aircraft, selected, hover }) {
  const project = (lat, lon) => toScreen(cam, width, height, lat, lon);
  const sky = ctx.createLinearGradient(0, 0, width, 0);
  sky.addColorStop(0, "#b5c9c2");
  sky.addColorStop(0.42, "#c9d6c2");
  sky.addColorStop(1, "#d7e0d0");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, width, height);

  if (field.sound?.length) {
    ring(ctx, field.sound, project);
    const water = ctx.createLinearGradient(0, 0, width * 0.45, height);
    water.addColorStop(0, "#9bb8c4");
    water.addColorStop(1, "#7ea6b4");
    ctx.fillStyle = water;
    ctx.fill();
  }

  if (field.aerodrome?.length) {
    ring(ctx, field.aerodrome, project);
    ctx.fillStyle = "#d7e1d0";
    ctx.fill();
  }

  for (const lake of field.lakes || []) {
    ring(ctx, lake.ring, project);
    ctx.fillStyle = "#8eafbc";
    ctx.fill();
  }

  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.strokeStyle = "rgba(120, 132, 118, 0.55)";
  ctx.lineWidth = Math.max(1.4, 16 / cam.mpp);
  for (const road of field.roads || []) {
    line(ctx, road.line, project);
    ctx.stroke();
  }

  ctx.fillStyle = "#e4dfd4";
  for (const apron of field.aprons || []) {
    ring(ctx, apron, project);
    ctx.fill();
  }

  ctx.strokeStyle = "#cfc8b8";
  ctx.lineWidth = Math.max(1.6, 22 / cam.mpp);
  for (const taxi of field.taxiways || []) {
    line(ctx, taxi, project);
    ctx.stroke();
  }
  if (cam.mpp < 4.5) {
    ctx.strokeStyle = "rgba(190, 154, 78, 0.85)";
    ctx.lineWidth = Math.max(1, 1.6 / Math.sqrt(cam.mpp));
    for (const taxi of field.taxiways) {
      line(ctx, taxi, project);
      ctx.stroke();
    }
  }

  for (const rwy of field.runways || []) drawRunway(ctx, rwy, project, cam);

  ctx.strokeStyle = "#2f6b45";
  ctx.lineWidth = Math.max(1.6, 7 / cam.mpp);
  for (const track of field.rail || []) {
    line(ctx, track, project);
    ctx.stroke();
  }

  for (const terminal of field.terminals || []) drawBuilding(ctx, terminal, project, cam);
  drawFieldMark(ctx, field, project, cam);

  if (cam.mpp < 18) {
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    for (const place of field.places || []) {
      if (place.kind === "rail" && cam.mpp > 8) continue;
      const [x, y] = project(place.at[0], place.at[1]);
      if (x < -40 || y < -20 || x > width + 40 || y > height + 20) continue;
      ctx.font = `${place.kind === "rail" ? 600 : 500} 12px ${SERIF}`;
      ctx.lineWidth = 3;
      ctx.strokeStyle = "rgba(201, 214, 194, 0.8)";
      ctx.strokeText(place.name, x, y);
      ctx.fillStyle = place.kind === "rail" ? "#1f5a38" : "rgba(48, 64, 56, 0.72)";
      ctx.fillText(place.name, x, y);
    }
  }

  const ordered = [...aircraft].sort((a, b) => {
    if (a.hex === selected) return 1;
    if (b.hex === selected) return -1;
    return (a.drawAlt || 0) - (b.drawAlt || 0);
  });
  for (const ac of ordered) {
    drawPlane(ctx, ac, project, cam, ac.hex === selected, ac.hex === hover);
  }
  drawLabels(ctx, ordered, cam);

  drawCompass(ctx, width);
  drawScale(ctx, cam, width, height);
}

function drawCompass(ctx, width) {
  const x = width < 760 ? 28 : width - 36;
  const y = 36;
  ctx.save();
  ctx.translate(x, y);
  ctx.fillStyle = "rgba(246, 242, 234, 0.9)";
  ctx.beginPath();
  ctx.arc(0, 0, 16, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#234237";
  ctx.beginPath();
  ctx.moveTo(0, -9);
  ctx.lineTo(4, 6);
  ctx.lineTo(0, 3);
  ctx.lineTo(-4, 6);
  ctx.closePath();
  ctx.fill();
  ctx.font = `700 9px ${FONT}`;
  ctx.textAlign = "center";
  ctx.fillText("N", 0, -18);
  ctx.restore();
}

function drawScale(ctx, cam, width, height) {
  const target = 120;
  const meters = target * cam.mpp;
  const steps = [100, 200, 500, 1000, 2000, 5000];
  const nice = steps.find((s) => s >= meters * 0.55) || 5000;
  const px = nice / cam.mpp;
  const mobile = width < 760;
  const x = mobile ? 56 : (width - px) / 2;
  const y = mobile ? 30 : height - 22;
  ctx.save();
  ctx.strokeStyle = "#234237";
  ctx.fillStyle = "#234237";
  ctx.lineWidth = 1.5;
  ctx.beginPath();
  ctx.moveTo(x, y);
  ctx.lineTo(x, y - 6);
  ctx.moveTo(x, y);
  ctx.lineTo(x + px, y);
  ctx.moveTo(x + px, y);
  ctx.lineTo(x + px, y - 6);
  ctx.stroke();
  ctx.font = `600 11px ${FONT}`;
  ctx.textAlign = "center";
  ctx.fillText(nice >= 1000 ? `${nice / 1000} km` : `${nice} m`, x + px / 2, y - 10);
  ctx.restore();
}
