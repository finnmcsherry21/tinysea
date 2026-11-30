const query = new URLSearchParams(location.search);

function feedOverride() {
  const feed = query.get("feed");
  if (!feed) return null;
  try {
    const url = new URL(feed);
    const local = url.hostname === "localhost" || url.hostname === "127.0.0.1";
    if (url.protocol === "https:" || (url.protocol === "http:" && local)) return url.toString();
    return null;
  } catch {
    return null;
  }
}

/** Same-origin proxy by default. `?feed=` may point at your own HTTPS proxy. */
export const AIRCRAFT_URL = feedOverride() || "api/aircraft";
export const START_DEMO = query.get("demo") === "1";
export const POLL_MS = 5000;
