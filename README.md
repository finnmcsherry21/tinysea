# Tiny SEA

**Live site:** [finnmcsherry21.github.io/tinysea](https://finnmcsherry21.github.io/tinysea/)

A small daylight diorama of **Seattle-Tacoma International Airport**. Real aircraft show up on the runways, the ramp, and the approaches. Pan around, search for a flight, and follow it.

This is an independent project. It is not affiliated with the Port of Seattle, Sea-Tac, or [Tiny SFO](https://tinysfo.com/). The idea — a browser miniature of one airport, fed by public broadcasts — is inspired by that site. The drawing, interface, and code here are original.

It is a picture for people watching the airport, **not a tool for navigation**.

## Run it locally

You need Python 3. No install step.

```bash
python3 serve.py
```

Then open http://127.0.0.1:8080

That server does two jobs: it serves this folder, and it proxies live aircraft to `/api/aircraft`. The page starts in **Live**. If the feed cannot be reached, it falls back to the **Demo** reel (simulated traffic on the real runway geometry) so the page still works.

Add `?demo=1` to open the demo reel directly.

```bash
python3 serve.py 8000   # other port
npm test                # optional geometry and traffic checks (needs Node)
```

## Data sources

| What | Source | Notes |
| --- | --- | --- |
| Aircraft positions | [adsb.fi open data](https://github.com/adsbfi/opendata) | No API key. `serve.py` requests an 18 nm circle around SEA at most once every 5 seconds. Personal, non-commercial use; credit adsb.fi. |
| Runways, taxiways, terminals, roads, rail, lakes, shoreline | [OpenStreetMap](https://www.openstreetmap.org/copyright) via the Overpass API | Baked into `data/field.json`. © OpenStreetMap contributors, ODbL. |
| Demo reel | Generated in the browser | Illustrative tracks snapped to the Sea-Tac runways. Not live flights. |

`serve.py` exists because adsb.fi does not send CORS headers, so a page on another origin cannot read the feed itself. There is no paid key. Regenerate the field drawing with `python3 scripts/build_field.py` if you want a fresh copy of the map geometry.

## Public site

https://finnmcsherry21.github.io/tinysea/

GitHub Pages is already enabled for this repository, and it only accepts a deployment from `main`. Merging the pull request runs `.github/workflows/pages.yml` and publishes that address. Until that merge, the address is GitHub's "Site not found" page.

The public site has no aircraft proxy, so it shows the demo reel. Live positions stay on `python3 serve.py`, or on a Pages URL opened with `?feed=` pointing at your own proxy.

## Deploy

### Live positions on a static host

Deploy [`deploy/cloudflare-worker.js`](deploy/cloudflare-worker.js) as a Cloudflare Worker. It forwards one fixed Sea-Tac query and adds CORS. Then open:

```text
https://finnmcsherry21.github.io/tinysea/?feed=https://YOUR-WORKER.workers.dev/api/aircraft
```

Keep the worker to a few requests a minute. adsb.fi's public endpoints are limited to about one request per second and are for personal, non-commercial use.

You can also run `python3 serve.py` on any small VPS and point the site at `?feed=https://your-host/api/aircraft`.

## What you can do

- Pan, zoom (scroll, buttons, or pinch), and reset the view.
- Click a plane or pick it from the list. Search by flight, tail, type, or airline.
- Follow a flight. Link to one with a hash, such as `#ASA214` on the demo reel.
- Switch between **Live** and **Demo**.

## Later ideas

These are part of what makes a site like Tiny SFO feel complete, and they are not in this baseline:

- Gate assignments and an arrivals/departures board (the Port of Seattle does not publish a keyless live feed).
- Taxiway names and snapping aircraft to centerlines.
- Live Link light rail, Sounder, and Washington State Ferry boats. The 1 Line is drawn, but trains are not moving.
- ATIS, tower audio, and transcripts.
- Night lighting, weather, and a marine layer.
- Aircraft models and a livery collection.
- A kiosk / TV mode, and drawings of Boeing Field and Renton (their traffic can already appear if you pan north or east).
- Easter eggs.

## Project layout

```text
index.html          page
css/site.css        diorama UI
js/                 map, traffic, demo reel
data/field.json     baked airport geometry
serve.py            local static server and aircraft proxy
.github/workflows/pages.yml
scripts/build_field.py
deploy/cloudflare-worker.js
```
