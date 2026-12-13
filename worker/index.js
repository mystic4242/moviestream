const BASE = "https://api.themoviedb.org/3";
const ANALYTICS_DATASET = 'events.analyticsEngine."moviestream_visitors"';
const ALLOWED = [
  /^\/trending\/all\/week$/, /^\/discover\/(movie|tv)$/, /^\/genre\/(movie|tv)\/list$/,
  /^\/movie\/(popular|top_rated|now_playing|upcoming)$/, /^\/tv\/(popular|top_rated|on_the_air|airing_today)$/,
  /^\/watch\/providers\/(movie|tv)$/, /^\/(movie|tv)\/\d+$/, /^\/(movie|tv)\/\d+\/recommendations$/,
  /^\/tv\/\d+\/season\/\d+$/, /^\/search\/(multi|movie|tv)$/
];
const corsHeaders = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };
let accessKeysCache = { expires: 0, keys: null };

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const host = url.hostname.toLowerCase();

    if (host === "admin.movie-stream.site") {
      const auth = await verifyAdmin(request, env);
      if (!auth.ok) return json({ error: auth.status === 503 ? "Admin authentication is not configured" : "Authentication required" }, auth.status);
      if (url.pathname === "/api/analytics/dashboard") {
        if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
        return dashboard(env, url);
      }
      if (url.pathname.startsWith("/api/")) return json({ error: "Not found" }, 404);
      if (!env.ASSETS) return json({ error: "Static assets unavailable" }, 404);
      const assetPath = url.pathname === "/" ? "/admin/index.html" : (url.pathname.startsWith("/admin/") ? url.pathname : "/admin" + url.pathname);
      const response = await env.ASSETS.fetch(new Request(new URL(assetPath, request.url), request));
      const headers = new Headers(response.headers);
      headers.set("Cache-Control", "private, no-store");
      headers.set("X-Content-Type-Options", "nosniff");
      headers.set("Referrer-Policy", "no-referrer");
      headers.set("X-Frame-Options", "DENY");
      return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
    }

    if (url.pathname === "/api/analytics/event") {
      if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
      return recordAnalyticsEvent(request, env, host);
    }
    if (request.method === "OPTIONS") return new Response(null, { headers: corsHeaders });
    if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);

    if (!url.pathname.startsWith("/api/tmdb/")) {
      if (!env.ASSETS) return json({ error: "Static asset binding is unavailable" }, 404);
      const langMatch = url.pathname.match(/^\/(en|es)(?=\/|$)(.*)$/);
      const localizedPath = langMatch ? (langMatch[2] || "/") : url.pathname;
      if (langMatch && host === "anime.movie-stream.site") {
        const assetPath = localizedPath === "/" || localizedPath === "/index.html" ? "/anime/" : localizedPath;
        const response = await env.ASSETS.fetch(new Request(new URL(assetPath, request.url), request));
        const headers = new Headers(response.headers); headers.set("Cache-Control", "no-store"); headers.set("X-MovieStream-Language", langMatch[1]);
        return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
      }
      if (langMatch) {
        const response = await env.ASSETS.fetch(new Request(new URL(localizedPath, request.url), request));
        const headers = new Headers(response.headers); headers.set("Cache-Control", "no-store"); headers.set("X-MovieStream-Language", langMatch[1]);
        return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
      }
      if (host === "anime.movie-stream.site") {
        const assetPath = url.pathname === "/" || url.pathname === "/index.html" ? "/anime/" : url.pathname === "/sitemap.xml" ? "/anime/sitemap.xml" : url.pathname === "/robots.txt" ? "/anime/robots.txt" : url.pathname === "/favicon.svg" ? "/anime/favicon.svg" : url.pathname;
        const assetResponse = await env.ASSETS.fetch(new Request(new URL(assetPath, request.url), request));
        const headers = new Headers(assetResponse.headers);
        headers.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
        headers.set("CDN-Cache-Control", "no-store");
        headers.set("X-MovieStream-Site", "anime");
        return new Response(assetResponse.body, { status: assetResponse.status, statusText: assetResponse.statusText, headers });
      }
      return env.ASSETS.fetch(request);
    }
    if (!env.TMDB_READ_ACCESS_TOKEN) return json({ error: "Catalogue service is not configured" }, 503);
    const path = url.pathname.slice("/api/tmdb".length);
    if (!ALLOWED.some(pattern => pattern.test(path))) return json({ error: "Endpoint not allowed" }, 404);
    const params = new URLSearchParams();
    for (const key of ["language", "region", "page", "query", "include_adult", "append_to_response", "with_genres", "with_original_language", "sort_by", "primary_release_year", "first_air_date_year", "vote_count.gte", "watch_region", "with_watch_providers", "with_watch_monetization_types"]) {
      const value = url.searchParams.get(key);
      if (value !== null) params.set(key, value);
    }
    if (params.has("page")) {
      const page = Number(params.get("page"));
      if (!Number.isInteger(page) || page < 1 || page > 500) return json({ error: "Invalid page" }, 400);
    }
    if (params.has("query") && params.get("query").length > 120) return json({ error: "Search query too long" }, 400);
    const upstream = await fetch(BASE + path + (params.size ? "?" + params : ""), {
      headers: { Authorization: "Bearer " + env.TMDB_READ_ACCESS_TOKEN, Accept: "application/json" }
    });
    const body = await upstream.text();
    return new Response(body, { status: upstream.status, headers: {
      ...corsHeaders, "Content-Type": upstream.headers.get("Content-Type") || "application/json",
      "Cache-Control": upstream.ok ? "public, max-age=120, s-maxage=300" : "no-store", "X-Content-Type-Options": "nosniff"
    } });
  }
};

async function verifyAdmin(request, env) {
  const team = String(env.ACCESS_TEAM_DOMAIN || "").replace(/\/+$/, "");
  const audience = String(env.ACCESS_AUD || "");
  const allowedEmails = String(env.ADMIN_EMAILS || "").split(",").map(v => v.trim().toLowerCase()).filter(Boolean);
  if (!team.startsWith("https://") || !audience || !allowedEmails.length) return { ok: false, status: 503 };
  const token = request.headers.get("Cf-Access-Jwt-Assertion");
  if (!token) return { ok: false, status: 401 };
  try {
    const parts = token.split(".");
    if (parts.length !== 3) return { ok: false, status: 401 };
    const decode = value => JSON.parse(atob(value.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((value.length + 3) % 4)));
    const header = decode(parts[0]);
    const claims = decode(parts[1]);
    if (header.alg !== "RS256" || !header.kid || claims.iss !== team) return { ok: false, status: 401 };
    const aud = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
    if (!aud.includes(audience) || !claims.exp || claims.exp <= Date.now() / 1000) return { ok: false, status: 401 };
    if (claims.nbf && claims.nbf > Date.now() / 1000 + 30) return { ok: false, status: 401 };
    const email = String(claims.email || "").toLowerCase();
    if (!email || !allowedEmails.includes(email)) return { ok: false, status: 401 };
    let keys = accessKeysCache.keys;
    if (!keys || accessKeysCache.expires < Date.now()) {
      const response = await fetch(team + "/cdn-cgi/access/certs", { headers: { Accept: "application/json" } });
      if (!response.ok) return { ok: false, status: 503 };
      const body = await response.json();
      keys = body.keys || [];
      accessKeysCache = { keys, expires: Date.now() + 10 * 60 * 1000 };
    }
    const jwk = keys.find(key => key.kid === header.kid && key.kty === "RSA");
    if (!jwk) return { ok: false, status: 401 };
    const key = await crypto.subtle.importKey("jwk", jwk, { name: "RSASSA-PKCS1-v1_5", hash: "SHA-256" }, false, ["verify"]);
    const signature = Uint8Array.from(atob(parts[2].replace(/-/g, "+").replace(/_/g, "/") + "===".slice((parts[2].length + 3) % 4)), c => c.charCodeAt(0));
    const signed = new TextEncoder().encode(parts[0] + "." + parts[1]);
    const valid = await crypto.subtle.verify("RSASSA-PKCS1-v1_5", key, signature, signed);
    return { ok: valid, status: valid ? 200 : 401 };
  } catch (_) {
    return { ok: false, status: 401 };
  }
}

async function recordAnalyticsEvent(request, env, host) {
  const origin = request.headers.get("Origin");
  const allowedOrigins = ["https://movie-stream.site", "https://anime.movie-stream.site"];
  if (!allowedOrigins.includes(origin) || !["movie-stream.site", "anime.movie-stream.site"].includes(host)) return json({ error: "Origin not allowed" }, 403);
  if (!env.MS_ANALYTICS) return json({ error: "Analytics is not configured" }, 503);
  let body;
  try {
    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > 1200) return json({ error: "Payload too large" }, 413);
    body = await request.json();
  } catch (_) { return json({ error: "Invalid event" }, 400); }
  const event = body && body.event;
  if (event !== "view" && event !== "time") return json({ error: "Invalid event type" }, 400);
  const browser = ["Brave", "Chrome", "Firefox", "Safari", "Edge", "Opera", "Other"].includes(body.browser) ? body.browser : "Other";
  const device = ["Android", "iOS", "Windows", "macOS", "Linux", "Other"].includes(body.device) ? body.device : "Other";
  const countryValue = request.headers.get("cf-ipcountry") || (request.cf && request.cf.country) || "XX";
  const country = /^[A-Z]{2}$/.test(countryValue) ? countryValue : "XX";
  const site = host === "anime.movie-stream.site" ? "anime" : "movies";
  const page = typeof body.page === "string" && /^\/[a-zA-Z0-9/_-]{0,70}$/.test(body.page) ? body.page.slice(0, 72) : "/";
  const seconds = event === "time" && Number.isFinite(body.seconds) ? Math.max(1, Math.min(60, Math.round(body.seconds))) : 0;
  if (event === "time" && !seconds) return json({ error: "Invalid duration" }, 400);
  try {
    env.MS_ANALYTICS.writeDataPoint({
      blobs: [event, country, browser, device, site, page],
      doubles: [event === "view" ? 1 : seconds],
      indexes: [site]
    });
    return new Response(null, { status: 204, headers: { "Cache-Control": "no-store" } });
  } catch (_) { return json({ error: "Analytics write failed" }, 503); }
}

async function dashboard(env, url) {
  if (!env.ANALYTICS_SQL) return json({ error: "Analytics query binding is not configured" }, 503);
  const ranges = { "1d": "1 DAY", "7d": "7 DAY", "30d": "30 DAY", "90d": "90 DAY" };
  const range = ranges[url.searchParams.get("range")] || "7 DAY";
  const base = " FROM " + ANALYTICS_DATASET + " WHERE timestamp > NOW() - INTERVAL '" + range + "' ";
  const run = async query => {
    const result = await env.ANALYTICS_SQL.query({ query });
    return result.data || [];
  };
  try {
    const results = await Promise.all([
      run("SELECT sum(_sample_interval) AS visits" + base + "AND blob1 = 'view'"),
      run("SELECT sum(double1 * _sample_interval) AS seconds" + base + "AND blob1 = 'time'"),
      run("SELECT blob2 AS country, sum(_sample_interval) AS visits" + base + "AND blob1 = 'view' GROUP BY country ORDER BY visits DESC"),
      run("SELECT blob3 AS browser, sum(_sample_interval) AS visits" + base + "AND blob1 = 'view' GROUP BY browser ORDER BY visits DESC LIMIT 8"),
      run("SELECT blob4 AS device, sum(_sample_interval) AS visits" + base + "AND blob1 = 'view' GROUP BY device ORDER BY visits DESC LIMIT 8"),
      run("SELECT blob5 AS site, sum(_sample_interval) AS visits" + base + "AND blob1 = 'view' GROUP BY site ORDER BY visits DESC LIMIT 4"),
      run("SELECT blob6 AS page, sum(_sample_interval) AS visits" + base + "AND blob1 = 'view' GROUP BY page ORDER BY visits DESC LIMIT 10"),
      run("SELECT toDate(timestamp) AS day, sum(_sample_interval) AS visits" + base + "AND blob1 = 'view' GROUP BY day ORDER BY day")
    ]);
    const visits = Number(results[0][0] && results[0][0].visits || 0);
    const seconds = Number(results[1][0] && results[1][0].seconds || 0);
    return json({
      range: url.searchParams.get("range") || "7d",
      summary: { visits, activeSeconds: seconds, averageSeconds: visits ? seconds / visits : 0 },
      countries: results[2], browsers: results[3], devices: results[4], sites: results[5], pages: results[6], daily: results[7],
      privacy: { storesIp: false, visitorIds: false, uniqueVisitorsAvailable: false }
    });
  } catch (_) { return json({ error: "Analytics query failed. Check the Analytics SQL binding and dataset." }, 503); }
}

function json(data, status = 200) {
  return new Response(JSON.stringify(data), { status, headers: { ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" } });
}
