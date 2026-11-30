import assert from "node:assert/strict";
import test from "node:test";
import field from "../data/field.json" with { type: "json" };
import { demoFleet } from "../js/demo.js";
import { distanceNm, headingBetween, project } from "../js/geo.js";
import { motion, normalize, shortType } from "../js/traffic.js";

test("normalize keeps airborne and ground aircraft and drops ghosts", () => {
  const rows = normalize({
    ac: [
      {
        hex: "ABC123",
        flight: "DAL944  ",
        r: "N848DN",
        t: "B739",
        desc: "BOEING 737-900",
        ownOp: "DELTA AIR LINES INC",
        alt_baro: 3200,
        gs: 180,
        track: 180,
        baro_rate: -640,
        lat: 47.5,
        lon: -122.31,
        seen: 0.4,
        category: "A3",
      },
      {
        hex: "ground1",
        flight: "ASA100",
        r: "N100AS",
        t: "B39M",
        desc: "BOEING 737 MAX 9",
        alt_baro: "ground",
        gs: 12,
        true_heading: 0,
        lat: 47.45,
        lon: -122.306,
        seen: 1,
        category: "A3",
      },
      { hex: "noloc", flight: "UAL1", lat: null, lon: null, seen: 0 },
      { hex: "stale", flight: "UAL2", lat: 47.45, lon: -122.3, seen: 90, alt_baro: 1000, gs: 200 },
    ],
  }, 1_000_000);

  assert.equal(rows.length, 2);
  assert.equal(rows[0].flight, "DAL944");
  assert.equal(rows[0].onGround, false);
  assert.equal(rows[0].alt, 3200);
  assert.equal(rows[1].onGround, true);
  assert.equal(rows[1].extrapolate, true);
  assert.equal(shortType(rows[0].desc, rows[0].type), "737-900");
});

test("motion moves a northbound aircraft toward higher latitude", () => {
  const ac = {
    lat: 47.45,
    lon: -122.31,
    alt: 2000,
    gs: 180,
    heading: 0,
    vs: 0,
    seen: 0,
    fixMs: 0,
    extrapolate: true,
  };
  const later = motion(ac, 10_000);
  assert.ok(later.lat > ac.lat);
  assert.ok(Math.abs(later.lon - ac.lon) < 0.001);
});

test("a parked aircraft stays put", () => {
  const ac = {
    lat: 47.44,
    lon: -122.3,
    alt: null,
    gs: 0,
    heading: 180,
    vs: 0,
    seen: 2,
    fixMs: 0,
    extrapolate: false,
  };
  const later = motion(ac, 20_000);
  assert.equal(later.lat, ac.lat);
  assert.equal(later.lon, ac.lon);
});

test("field drawing has Sea-Tac's three runways, oriented north-south", () => {
  assert.equal(field.runways.length, 3);
  const ids = field.runways.map((r) => r.id).sort();
  assert.deepEqual(ids, ["16C/34C", "16L/34R", "16R/34L"]);
  for (const runway of field.runways) {
    assert.ok(runway.north[0] > runway.south[0]);
    assert.ok(runway.lengthM > 2000);
    const east = Math.abs(runway.north[1] - runway.south[1]);
    assert.ok(east < 0.002, `${runway.id} should run nearly north-south`);
  }
  const rwy = field.runways.find((r) => r.id === "16L/34R");
  const hdg = headingBetween(rwy.north, rwy.south);
  assert.ok(Math.abs(hdg - 180) < 3 || Math.abs(hdg + 180) < 3);
  const origin = project(47.449, -122.3088);
  assert.ok(Math.abs(origin.x) < 1);
  assert.ok(Math.abs(origin.y) < 1);
  assert.ok(distanceNm(47.449, -122.3088, field.center) < 0.2);
});

test("demo reel stays on the airport and keeps moving", () => {
  const a = demoFleet(0, field);
  const b = demoFleet(30_000, field);
  assert.equal(a.length, 8);
  assert.equal(new Set(a.map((ac) => ac.hex)).size, 8);
  assert.ok(a.some((ac) => ac.onGround));
  assert.ok(a.some((ac) => !ac.onGround));
  const arrivalA = a.find((ac) => ac.flight === "ASA214");
  const arrivalB = b.find((ac) => ac.flight === "ASA214");
  const moved = Math.abs(arrivalA.lat - arrivalB.lat) + Math.abs(arrivalA.lon - arrivalB.lon);
  assert.ok(moved > 0.001);
  for (const ac of a) {
    assert.ok(ac.lat > 47.35 && ac.lat < 47.6);
    assert.ok(ac.lon < -122.15 && ac.lon > -122.45);
  }
});
