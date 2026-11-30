/** A looping cast of simulated Sea-Tac traffic, aligned to the baked runways. */

import { along, headingBetween, offsetMeters } from "./geo.js";
import { shortType } from "./traffic.js";

function phase(now, seconds) {
  const t = (now / 1000) % seconds;
  return t < 0 ? t + seconds : t;
}

function decorate(row) {
  return {
    hex: row.hex,
    flight: row.flight,
    reg: row.reg,
    type: row.type,
    desc: row.desc,
    operator: row.operator,
    year: row.year || "",
    lat: row.lat,
    lon: row.lon,
    alt: row.onGround ? null : row.alt,
    gs: row.gs,
    heading: (row.heading + 360) % 360,
    vs: row.vs || 0,
    onGround: !!row.onGround,
    squawk: row.squawk || "",
    emergency: "",
    category: row.heavy ? "A5" : "A3",
    heavy: !!row.heavy,
    light: !!row.light,
    rotor: false,
    spanM: row.heavy ? 68 : row.light ? 28 : 46,
    seen: 0,
    fixMs: row.now,
    extrapolate: false,
    source: "demo",
    niceType: shortType(row.desc, row.type),
  };
}

function ramp(terminal, eastMeters, northMeters) {
  if (!terminal) return [47.443, -122.306];
  const westLon = Math.min(...terminal.ring.map((p) => p[1]));
  const [lat, lon] = offsetMeters(terminal.at[0], westLon, -Math.abs(eastMeters), northMeters);
  return [lat, lon];
}

export function demoFleet(now, field) {
  const runways = Object.fromEntries(field.runways.map((r) => [r.id, r]));
  const terminals = Object.fromEntries(field.terminals.map((t) => [t.name, t]));
  const southFlow = runways["16L/34R"];
  const center = runways["16C/34C"];
  const west = runways["16R/34L"];
  const rows = [];

  if (southFlow) {
    const hdg = headingBetween(southFlow.north, southFlow.south);
    const u = phase(now, 96) / 96;
    const t = -0.7 + u * 1.5;
    const [lat, lon] = along(southFlow.north, southFlow.south, t);
    const onGround = t > 0.03;
    const alt = onGround ? 0 : Math.max(180, 4200 * ((0.03 - t) / 0.73));
    const gs = onGround ? Math.max(16, 125 - (t - 0.03) * 150) : 168;
    rows.push({
      hex: "demo214",
      flight: "ASA214",
      reg: "SIM214",
      type: "B739",
      desc: "BOEING 737-900",
      operator: "Alaska Airlines",
      year: "2018",
      lat,
      lon,
      alt,
      gs,
      heading: hdg,
      vs: onGround ? 0 : -750,
      onGround,
      squawk: "4214",
      now,
    });
  }

  if (center) {
    const hdg = headingBetween(center.south, center.north);
    const u = phase(now, 70) / 70;
    const t = 0.92 - u * 1.25;
    const [lat, lon] = along(center.north, center.south, t);
    const onGround = t > 0.08;
    const alt = onGround ? 0 : Math.min(6000, (0.08 - t) * 5200);
    const gs = onGround ? 20 + u * 130 : 175 + u * 40;
    rows.push({
      hex: "demo589",
      flight: "UAL589",
      reg: "SIM589",
      type: "B39M",
      desc: "BOEING 737 MAX 9",
      operator: "United Airlines",
      year: "2023",
      lat,
      lon,
      alt,
      gs,
      heading: hdg,
      vs: onGround ? 0 : 1800,
      onGround,
      squawk: "2589",
      now,
    });
  }

  if (west) {
    const hdg = headingBetween(west.north, west.south);
    const u = phase(now + 15000, 80) / 80;
    const t = -0.45 + u * 0.7;
    const [lat, lon] = along(west.north, west.south, t);
    const alt = Math.max(400, 2600 * (1 - u));
    rows.push({
      hex: "demo312",
      flight: "SKW3122",
      reg: "SIM312",
      type: "E75L",
      desc: "EMBRAER E175",
      operator: "SkyWest Airlines",
      year: "2016",
      lat,
      lon,
      alt,
      gs: 145,
      heading: hdg,
      vs: -600,
      onGround: false,
      squawk: "3312",
      light: true,
      now,
    });

    const taxi = phase(now, 50) / 50;
    const spot = along(west.north, west.south, 0.55 + Math.sin(taxi * Math.PI * 2) * 0.08);
    const parked = offsetMeters(spot[0], spot[1], 220, 0);
    rows.push({
      hex: "demo120",
      flight: "FDX120",
      reg: "SIM120",
      type: "B763",
      desc: "BOEING 767-300",
      operator: "FedEx",
      year: "2014",
      lat: parked[0],
      lon: parked[1],
      alt: 0,
      gs: 12,
      heading: headingBetween(west.north, west.south),
      vs: 0,
      onGround: true,
      squawk: "1200",
      heavy: true,
      now,
    });
  }

  const gate = ramp(terminals["Main Terminal"], 110, 280);
  rows.push({
    hex: "demo118",
    flight: "DAL1188",
    reg: "SIM188",
    type: "A321",
    desc: "AIRBUS A321",
    operator: "Delta Air Lines",
    year: "2019",
    lat: gate[0],
    lon: gate[1],
    alt: 0,
    gs: 0,
    heading: 180,
    vs: 0,
    onGround: true,
    squawk: "1188",
    now,
  });

  const southGate = ramp(terminals["South Satellite"], 70, 0);
  rows.push({
    hex: "demo405",
    flight: "SWA405",
    reg: "SIM405",
    type: "B738",
    desc: "BOEING 737-800",
    operator: "Southwest Airlines",
    year: "2017",
    lat: southGate[0],
    lon: southGate[1],
    alt: 0,
    gs: 0,
    heading: 170,
    vs: 0,
    onGround: true,
    squawk: "2405",
    now,
  });

  const northGate = ramp(terminals["North Satellite"], 80, 40);
  const shuttle = phase(now, 64) / 64;
  const nudge = offsetMeters(northGate[0], northGate[1], Math.sin(shuttle * Math.PI * 2) * 40, (shuttle - 0.5) * 220);
  rows.push({
    hex: "demo240",
    flight: "QXE2401",
    reg: "SIM240",
    type: "E75L",
    desc: "EMBRAER E175",
    operator: "Horizon Air",
    year: "2021",
    lat: nudge[0],
    lon: nudge[1],
    alt: 0,
    gs: 14,
    heading: shuttle < 0.5 ? 0 : 180,
    vs: 0,
    onGround: true,
    squawk: "2401",
    light: true,
    now,
  });

  const cross = phase(now, 110) / 110;
  const pass = offsetMeters(47.472, -122.36, cross * 14000, 400);
  rows.push({
    hex: "demo051",
    flight: "HAL51",
    reg: "SIM051",
    type: "A332",
    desc: "AIRBUS A330-200",
    operator: "Hawaiian Airlines",
    year: "2012",
    lat: pass[0],
    lon: pass[1],
    alt: 8400,
    gs: 250,
    heading: 90,
    vs: 200,
    onGround: false,
    squawk: "5051",
    heavy: true,
    now,
  });

  return rows.map(decorate);
}
