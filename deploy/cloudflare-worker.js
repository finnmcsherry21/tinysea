/**
 * Optional proxy so a static host (GitHub Pages) can read adsb.fi.
 * Browsers block a direct call because adsb.fi does not send CORS headers.
 *
 * Deploy this on Cloudflare Workers, then open the site with
 *   ?feed=https://YOUR-WORKER.workers.dev/api/aircraft
 *
 * The worker only forwards one fixed Sea-Tac query. It is not an open proxy.
 * adsb.fi asks for at most one request a second; this caches for 5 seconds.
 */

const UPSTREAM = "https://opendata.adsb.fi/api/v3/lat/47.449/lon/-122.3088/dist/18";

export default {
  async fetch(request) {
    const url = new URL(request.url);
    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: cors() });
    }
    if (url.pathname !== "/api/aircraft") {
      return new Response("Not found", { status: 404, headers: cors() });
    }
    const upstream = await fetch(UPSTREAM, {
      headers: { "User-Agent": "tinysea/0.1", Accept: "application/json" },
      cf: { cacheTtl: 5, cacheEverything: true },
    });
    const body = await upstream.text();
    return new Response(body, {
      status: upstream.status,
      headers: {
        ...cors(),
        "content-type": "application/json; charset=utf-8",
        "cache-control": "public, max-age=5",
      },
    });
  },
};

function cors() {
  return {
    "access-control-allow-origin": "*",
    "access-control-allow-methods": "GET, OPTIONS",
  };
}
