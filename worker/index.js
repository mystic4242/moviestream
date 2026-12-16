const BASE = "https://api.themoviedb.org/3";
const ANALYTICS_DATASET = 'events.analyticsEngine."moviestream_visitors"';
const ALLOWED = [
  /^\/trending\/all\/week$/, /^\/discover\/(movie|tv)$/, /^\/genre\/(movie|tv)\/list$/,
  /^\/movie\/(popular|top_rated|now_playing|upcoming)$/, /^\/tv\/(popular|top_rated|on_the_air|airing_today)$/,
  /^\/watch\/providers\/(movie|tv)$/, /^\/(movie|tv)\/\d+$/, /^\/person\/\d+$/, /^\/(movie|tv)\/\d+\/recommendations$/,
  /^\/tv\/\d+\/season\/\d+$/, /^\/search\/(multi|movie|tv)$/
];
const corsHeaders = { "Access-Control-Allow-Origin": "*", "Access-Control-Allow-Methods": "GET, OPTIONS", "Access-Control-Allow-Headers": "Content-Type" };

function isSensitiveProbePath(pathname) {
  let decoded = String(pathname || "");
  try {
    for (let i = 0; i < 2; i++) {
      const next = decodeURIComponent(decoded);
      if (next === decoded) break;
      decoded = next;
    }
  } catch (_) { return true; }
  if (/[\\\u0000-\u001f\u007f]/.test(decoded)) return true;
  const path = decoded.replace(/\\/g, "/").toLowerCase();
  const segments = path.split("/").filter(Boolean);
  if (segments.some(part => part === "." || part === "..")) return true;
  if (path === "/debug" || path.startsWith("/debug/")) return true;
  if (path === "/wrangler.toml" || path === "/package.json" ||
      path === "/worker" || path.startsWith("/worker/") ||
      path === "/tests" || path.startsWith("/tests/")) return true;
  if (segments.some(part => [".git", ".svn", ".hg", ".aws", ".ssh", ".vscode", ".idea", ".ds_store"].includes(part) || part.startsWith(".env"))) return true;
  if (/(^|\/)(?:wp-admin|wp-includes|wp-content|wp-json|wordpress|phpmyadmin|cgi-bin)(?:\/|$)/i.test(path)) return true;
  if (/(^|\/)(?:wp-login\.php|wp-config\.php|xmlrpc\.php|wlwmanifest\.xml|phpinfo\.php|server-status|\.htaccess|\.htpasswd|config\.php|configuration\.php|database\.(?:yml|yaml|json)|docker-compose\.ya?ml)$/i.test(path)) return true;
  const file = segments[segments.length - 1] || "";
  if (/^(?:id_rsa|id_ed25519|authorized_keys|known_hosts|credentials|secrets?|backup|dump|database|config|configuration)(?:[._-].*)?$/.test(file)) return true;
  if (/\.(?:sql|sqlite|sqlite3|db|dump|bak|backup|old|orig|swp|swo|pem|key|p12|pfx|map)$/i.test(file)) return true;
  return false;
}

function securityHeaders(headers, admin = false) {
  headers.set("X-Content-Type-Options", "nosniff");
  headers.set("Referrer-Policy", admin ? "no-referrer" : "strict-origin-when-cross-origin");
  headers.set("Permissions-Policy", "camera=(), microphone=(), geolocation=()");
  headers.set("Strict-Transport-Security", "max-age=31536000; includeSubDomains");
  headers.set("X-Frame-Options", admin ? "DENY" : "SAMEORIGIN");
  headers.set("Cross-Origin-Opener-Policy", "same-origin");
  return headers;
}

function secureAssetResponse(response, admin = false) {
  const headers = securityHeaders(new Headers(response.headers), admin);
  if (admin) headers.set("Cache-Control", "private, no-store");
  return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
}

function blockedResponse() {
  const headers = securityHeaders(new Headers({ "Content-Type": "text/plain; charset=utf-8", "Cache-Control": "no-store" }));
  return new Response("Not found", { status: 404, headers });
}

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const host = url.hostname.toLowerCase();

    if (isSensitiveProbePath(url.pathname)) return blockedResponse();

    if (host === "admin.movie-stream.site") {
      const authRoutes = new Set(["/api/admin/setup", "/api/admin/login", "/api/admin/session", "/api/admin/logout", "/api/admin/passphrase"]);
      if (authRoutes.has(url.pathname)) {
        if (request.method === "POST" && request.headers.get("Origin") !== "https://admin.movie-stream.site") return json({ error: "Origin not allowed" }, 403);
        if (request.method === "OPTIONS") return new Response(null, { headers: securityHeaders(new Headers(adminCorsHeaders), true) });
        if (url.pathname === "/api/admin/session" && request.method === "GET") {
          const session = await getAdminSession(request, env);
          return json({ authenticated: !!session }, session ? 200 : 401);
        }
        if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
        if (url.pathname === "/api/admin/setup") return setupAdmin(request, env);
        if (url.pathname === "/api/admin/login") return loginAdmin(request, env);
        if (url.pathname === "/api/admin/logout") return logoutAdmin(request, env);
        if (url.pathname === "/api/admin/passphrase") return rotatePassphrase(request, env);
      }
      if (url.pathname === "/api/analytics/dashboard") {
        if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
        const session = await getAdminSession(request, env);
        if (!session) return json({ error: "Authentication required" }, 401);
        return dashboard(env, url);
      }
      if (url.pathname.startsWith("/api/")) return json({ error: "Not found" }, 404);
      if (!env.ASSETS) return json({ error: "Static assets unavailable" }, 404);
      const assetPath = url.pathname === "/" ? "/admin/index.html" : (url.pathname.startsWith("/admin/") ? url.pathname : "/admin" + url.pathname);
      const response = await env.ASSETS.fetch(new Request(new URL(assetPath, request.url), request));
      const secured = secureAssetResponse(response, true);
      const headers = new Headers(secured.headers);
      headers.set("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
      return new Response(secured.body, { status: secured.status, statusText: secured.statusText, headers });
    }

    if (host !== "admin.movie-stream.site" && (url.pathname === "/admin" || url.pathname.startsWith("/admin/"))) return blockedResponse();

    if (url.pathname === "/api/analytics/event") {
      if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
      return recordAnalyticsEvent(request, env, host);
    }
    if (request.method === "OPTIONS") return new Response(null, { headers: securityHeaders(new Headers(corsHeaders)) });
    if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);

    if (url.pathname.startsWith("/api/") && !url.pathname.startsWith("/api/tmdb/")) {
      return json({ error: "Not found" }, 404);
    }

    if (!url.pathname.startsWith("/api/tmdb/")) {
      if (!env.ASSETS) return json({ error: "Static asset binding is unavailable" }, 404);
      const langMatch = url.pathname.match(/^\/(en|es)(?=\/|$)(.*)$/);
      const localizedPath = langMatch ? (langMatch[2] || "/") : url.pathname;
      if (langMatch && host === "anime.movie-stream.site") {
        const assetPath = localizedPath === "/" || localizedPath === "/index.html" ? "/anime/" : localizedPath;
        const response = await env.ASSETS.fetch(new Request(new URL(assetPath, request.url), request));
        const headers = securityHeaders(new Headers(response.headers)); headers.set("Cache-Control", "no-store"); headers.set("X-MovieStream-Language", langMatch[1]);
        return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
      }
      if (langMatch) {
        const response = await env.ASSETS.fetch(new Request(new URL(localizedPath, request.url), request));
        const headers = securityHeaders(new Headers(response.headers)); headers.set("Cache-Control", "no-store"); headers.set("X-MovieStream-Language", langMatch[1]);
        return new Response(response.body, { status: response.status, statusText: response.statusText, headers });
      }
      if (host === "anime.movie-stream.site") {
        const assetPath = url.pathname === "/" || url.pathname === "/index.html" ? "/anime/" : url.pathname === "/sitemap.xml" ? "/anime/sitemap.xml" : url.pathname === "/robots.txt" ? "/anime/robots.txt" : url.pathname === "/favicon.svg" ? "/anime/favicon.svg" : url.pathname;
        const assetResponse = await env.ASSETS.fetch(new Request(new URL(assetPath, request.url), request));
        const headers = securityHeaders(new Headers(assetResponse.headers));
        headers.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
        headers.set("CDN-Cache-Control", "no-store");
        headers.set("X-MovieStream-Site", "anime");
        return new Response(assetResponse.body, { status: assetResponse.status, statusText: assetResponse.statusText, headers });
      }
      const assetResponse = await env.ASSETS.fetch(request);
      const secured = secureAssetResponse(assetResponse);
      const headers = new Headers(secured.headers);
      headers.set("Content-Security-Policy-Report-Only",
        "default-src 'self'; script-src 'self' https: 'unsafe-inline'; style-src 'self' https: 'unsafe-inline'; img-src 'self' data: https:; font-src 'self' data: https:; connect-src 'self' https:; frame-src https:; object-src 'none'; base-uri 'self'; frame-ancestors 'self'; form-action 'self'");
      return new Response(secured.body, { status: secured.status, statusText: secured.statusText, headers });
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
    const responseHeaders = securityHeaders(new Headers({
      ...corsHeaders,
      "Content-Type": upstream.headers.get("Content-Type") || "application/json",
      "Cache-Control": upstream.ok ? "public, max-age=120, s-maxage=300" : "no-store"
    }));
    return new Response(body, { status: upstream.status, headers: responseHeaders });
  }
};


const adminCorsHeaders = { "Access-Control-Allow-Origin": "https://admin.movie-stream.site", "Access-Control-Allow-Methods": "GET, POST, OPTIONS", "Access-Control-Allow-Headers": "Content-Type", "Vary": "Origin" };
const ADMIN_COOKIE = "__Host-ms_admin";
const SESSION_SECONDS = 30 * 24 * 60 * 60;
const HASH_ITERATIONS = 100000;

function adminDb(env) { return env.MS_ADMIN_DB || null; }
function b64url(bytes) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}
function randomToken(bytes = 32) {
  const data = new Uint8Array(bytes);
  crypto.getRandomValues(data);
  return b64url(data);
}
function hex(bytes) { return Array.from(bytes, b => b.toString(16).padStart(2, "0")).join(""); }
async function sha256(value) { return hex(new Uint8Array(await crypto.subtle.digest("SHA-256", new TextEncoder().encode(value)))); }
async function passwordHash(value, salt) {
  const material = await crypto.subtle.importKey("raw", new TextEncoder().encode(value), "PBKDF2", false, ["deriveBits"]);
  const bits = await crypto.subtle.deriveBits({ name: "PBKDF2", hash: "SHA-256", salt: Uint8Array.from(atob(salt.replace(/-/g, "+").replace(/_/g, "/") + "===".slice((salt.length + 3) % 4)), c => c.charCodeAt(0)), iterations: HASH_ITERATIONS }, material, 256);
  return hex(new Uint8Array(bits));
}
async function newSalt() { return randomToken(16); }
function safeEqual(a, b) {
  const left = new TextEncoder().encode(String(a));
  const right = new TextEncoder().encode(String(b));
  if (left.length !== right.length) return false;
  let diff = 0;
  for (let i = 0; i < left.length; i++) diff |= left[i] ^ right[i];
  return diff === 0;
}
function readCookie(request, name) {
  const cookie = request.headers.get("Cookie") || "";
  for (const part of cookie.split(";")) {
    const index = part.indexOf("=");
    if (index < 0) continue;
    if (part.slice(0, index).trim() === name) return part.slice(index + 1).trim();
  }
  return "";
}
function sessionCookie(token, maxAge = SESSION_SECONDS) {
  return ADMIN_COOKIE + "=" + token + "; Path=/; Max-Age=" + maxAge + "; Secure; HttpOnly; SameSite=Strict";
}
function clearSessionCookie() { return ADMIN_COOKIE + "=; Path=/; Max-Age=0; Secure; HttpOnly; SameSite=Strict"; }
function adminJson(data, status = 200, extraHeaders = {}) {
  const headers = securityHeaders(new Headers({ "Content-Type": "application/json", "Cache-Control": "no-store", ...extraHeaders }), true);
  return new Response(JSON.stringify(data), { status, headers });
}
async function getAdminSession(request, env) {
  const db = adminDb(env), token = readCookie(request, ADMIN_COOKIE);
  if (!db || !token || token.length > 100) return null;
  try {
    const tokenHash = await sha256(token);
    const now = Math.floor(Date.now() / 1000);
    const row = await db.prepare("SELECT token_hash, expires_at FROM admin_sessions WHERE token_hash = ? AND expires_at > ?").bind(tokenHash, now).first();
    if (!row) return null;
    await db.prepare("UPDATE admin_sessions SET last_seen_at = ? WHERE token_hash = ?").bind(now, tokenHash).run();
    return { tokenHash, expiresAt: row.expires_at };
  } catch (_) { return null; }
}
async function setupAdmin(request, env) {
  const db = adminDb(env);
  if (!db || !env.ADMIN_SETUP_TOKEN) return adminJson({ error: "Admin setup is not configured." }, 503);
  let body;
  try { body = await request.json(); } catch (_) { return adminJson({ error: "Invalid request." }, 400); }
  const supplied = String(body.setupToken || "");
  if (!safeEqual(supplied, env.ADMIN_SETUP_TOKEN)) return adminJson({ error: "Setup is unavailable or the setup token is incorrect." }, 403);
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || password.length < 12 || password.length > 128) return adminJson({ error: "Use a valid email and a password between 12 and 128 characters." }, 400);
  try {
    const existing = await db.prepare("SELECT id FROM admin_credentials WHERE id = 1").first();
    if (existing) return adminJson({ error: "Initial setup has already been completed." }, 409);
    const passwordSalt = await newSalt();
    const phrase = randomToken(24);
    const phraseSalt = await newSalt();
    const [passwordDigest, phraseDigest] = await Promise.all([passwordHash(password, passwordSalt), passwordHash(phrase, phraseSalt)]);
    const token = randomToken();
    const tokenHash = await sha256(token);
    const now = Math.floor(Date.now() / 1000);
    const results = await db.batch([
      db.prepare("INSERT INTO admin_credentials (id, email, password_salt, password_hash, phrase_salt, phrase_hash, created_at, updated_at) VALUES (1, ?, ?, ?, ?, ?, ?, ?)")
        .bind(email, passwordSalt, passwordDigest, phraseSalt, phraseDigest, now, now),
      db.prepare("INSERT INTO admin_sessions (token_hash, created_at, expires_at, last_seen_at) VALUES (?, ?, ?, ?)")
        .bind(tokenHash, now, now + SESSION_SECONDS, now)
    ]);
    if (!results[0]?.meta?.changes || !results[1]?.meta?.changes) return adminJson({ error: "Initial setup could not be completed." }, 503);
    return adminJson({ authenticated: true, initialPassphrase: phrase, message: "Save this one-time passphrase now. It will not be shown again." }, 200, { "Set-Cookie": sessionCookie(token) });
  } catch (error) {
    console.error("Admin setup failed:", error?.name || "Error", String(error?.message || error).slice(0, 300));
    return adminJson({ error: "Setup could not be completed. Check the database schema and try again." }, 503);
  }
}
async function rateLimitLogin(db, email) {
  const bucket = await sha256(email);
  const now = Math.floor(Date.now() / 1000);
  await db.prepare("INSERT INTO admin_rate_limits (bucket, attempts, window_started_at, blocked_until) VALUES (?, 1, ?, 0) ON CONFLICT(bucket) DO UPDATE SET attempts = CASE WHEN window_started_at < ? THEN 1 ELSE attempts + 1 END, window_started_at = CASE WHEN window_started_at < ? THEN excluded.window_started_at ELSE window_started_at END, blocked_until = CASE WHEN window_started_at < ? THEN 0 WHEN attempts + 1 >= 8 THEN ? ELSE blocked_until END")
    .bind(bucket, now, now - 900, now - 900, now - 900, now + 900).run();
  const row = await db.prepare("SELECT attempts, blocked_until FROM admin_rate_limits WHERE bucket = ?").bind(bucket).first();
  return !!(row && (row.blocked_until > now || row.attempts > 8));
}
async function loginAdmin(request, env) {
  const db = adminDb(env);
  if (!db) return adminJson({ error: "Admin database is not configured." }, 503);
  let body;
  try { body = await request.json(); } catch (_) { return adminJson({ error: "Invalid request." }, 400); }
  const email = String(body.email || "").trim().toLowerCase();
  const password = String(body.password || "");
  const phrase = String(body.passphrase || "");
  if (email.length > 254 || password.length > 128 || phrase.length > 128) return adminJson({ error: "Invalid credentials." }, 401);
  try {
    if (await rateLimitLogin(db, email)) return adminJson({ error: "Login temporarily unavailable. Try again later." }, 429);
    const row = await db.prepare("SELECT email, password_salt, password_hash, phrase_salt, phrase_hash FROM admin_credentials WHERE id = 1").first();
    if (!row || row.email !== email || !row.phrase_hash) return adminJson({ error: "Email, password or one-time passphrase is incorrect." }, 401);
    const [passwordDigest, phraseDigest] = await Promise.all([passwordHash(password, row.password_salt), passwordHash(phrase, row.phrase_salt)]);
    if (!safeEqual(passwordDigest, row.password_hash) || !safeEqual(phraseDigest, row.phrase_hash)) return adminJson({ error: "Email, password or one-time passphrase is incorrect." }, 401);
    const token = randomToken();
    const tokenHash = await sha256(token);
    const nonce = randomToken(16);
    const nextPassphrase = randomToken(24);
    const nextPhraseSalt = await newSalt();
    const nextPhraseHash = await passwordHash(nextPassphrase, nextPhraseSalt);
    const now = Math.floor(Date.now() / 1000);
    const results = await db.batch([
      db.prepare("UPDATE admin_credentials SET phrase_salt = ?, phrase_hash = ?, last_phrase_nonce = ?, updated_at = ? WHERE id = 1 AND phrase_hash = ?").bind(nextPhraseSalt, nextPhraseHash, nonce, now, row.phrase_hash),
      db.prepare("INSERT INTO admin_sessions (token_hash, created_at, expires_at, last_seen_at) SELECT ?, ?, ?, ? WHERE EXISTS (SELECT 1 FROM admin_credentials WHERE id = 1 AND last_phrase_nonce = ?)").bind(tokenHash, now, now + SESSION_SECONDS, now, nonce),
      db.prepare("DELETE FROM admin_rate_limits WHERE bucket = ?").bind(await sha256(email))
    ]);
    if (!results[0]?.meta?.changes || !results[1]?.meta?.changes) return adminJson({ error: "That passphrase has already been used. Generate a new one from an active session." }, 401);
    return adminJson({ authenticated: true, expiresIn: SESSION_SECONDS, nextPassphrase }, 200, { "Set-Cookie": sessionCookie(token) });
  } catch (_) { return adminJson({ error: "Login service is temporarily unavailable." }, 503); }
}
async function logoutAdmin(request, env) {
  const db = adminDb(env);
  const token = readCookie(request, ADMIN_COOKIE);
  if (db && token) {
    try { await db.prepare("DELETE FROM admin_sessions WHERE token_hash = ?").bind(await sha256(token)).run(); } catch (_) {}
  }
  return adminJson({ authenticated: false }, 200, { "Set-Cookie": clearSessionCookie() });
}
async function rotatePassphrase(request, env) {
  const db = adminDb(env);
  const session = await getAdminSession(request, env);
  if (!db || !session) return adminJson({ error: "Authentication required." }, 401);
  const phrase = randomToken(24);
  const salt = await newSalt();
  const digest = await passwordHash(phrase, salt);
  try {
    await db.prepare("UPDATE admin_credentials SET phrase_salt = ?, phrase_hash = ?, updated_at = ? WHERE id = 1")
      .bind(salt, digest, Math.floor(Date.now() / 1000)).run();
    return adminJson({ passphrase: phrase, message: "This passphrase is displayed once. Save it somewhere secure." });
  } catch (_) { return adminJson({ error: "Could not generate a new passphrase." }, 503); }
}


async function recordAnalyticsEvent(request, env, host) {
  const origin = request.headers.get("Origin");
  const allowedOrigins = ["https://movie-stream.site", "https://anime.movie-stream.site"];
  if (!allowedOrigins.includes(origin) || !["movie-stream.site", "anime.movie-stream.site"].includes(host)) return json({ error: "Origin not allowed" }, 403);
  const db = env.MS_ADMIN_DB;
  if (!db) return json({ error: "Analytics database is not configured" }, 503);
  let body;
  try {
    const length = Number(request.headers.get("Content-Length") || 0);
    if (length > 1200) return json({ error: "Payload too large" }, 413);
    body = await request.json();
  } catch (_) { return json({ error: "Invalid event" }, 400); }
  const event = body && body.event;
  if (event !== "view" && event !== "time" && event !== "cast_report") return json({ error: "Invalid event type" }, 400);
  const castReasons = ["cast-option-missing", "tv-not-detected", "connection-failed", "playback-not-visible", "other-cast-issue"];
  if (event === "cast_report" && !castReasons.includes(body.reason)) return json({ error: "Invalid report reason" }, 400);
  const browser = ["Brave", "Chrome", "Firefox", "Safari", "Edge", "Opera", "Other"].includes(body.browser) ? body.browser : "Other";
  const device = ["Android", "iOS", "Windows", "macOS", "Linux", "Other"].includes(body.device) ? body.device : "Other";
  const countryValue = request.headers.get("cf-ipcountry") || (request.cf && request.cf.country) || "XX";
  const country = /^[A-Z]{2}$/.test(countryValue) ? countryValue : "XX";
  const site = host === "anime.movie-stream.site" ? "anime" : "movies";
  const page = event === "cast_report" ? body.reason : (typeof body.page === "string" && /^\/[a-zA-Z0-9/_-]{0,70}$/.test(body.page) ? body.page.slice(0, 72) : "/");
  const seconds = event === "time" && Number.isFinite(body.seconds) ? Math.max(1, Math.min(60, Math.round(body.seconds))) : 0;
  if (event === "time" && !seconds) return json({ error: "Invalid duration" }, 400);
  const day = new Date().toISOString().slice(0, 10);
  try {
    await db.prepare(
      "INSERT INTO analytics_daily (day, event, country, browser, device, site, page, visits, active_seconds) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) " +
      "ON CONFLICT(day, event, country, browser, device, site, page) DO UPDATE SET " +
      "visits = visits + excluded.visits, active_seconds = active_seconds + excluded.active_seconds"
    ).bind(day, event, country, event === "cast_report" ? "Other" : browser, event === "cast_report" ? "Other" : device, site, page, event === "view" || event === "cast_report" ? 1 : 0, seconds).run();
    return new Response(null, { status: 204, headers: securityHeaders(new Headers({ "Cache-Control": "no-store" })) });
  } catch (_) { return json({ error: "Analytics write failed. Check the D1 analytics table." }, 503); }
}

async function dashboard(env, url) {
  const db = env.MS_ADMIN_DB;
  if (!db) return json({ error: "Analytics database is not configured" }, 503);
  const ranges = { "1d": "-1 day", "7d": "-7 days", "30d": "-30 days", "90d": "-90 days" };
  const range = url.searchParams.get("range") || "7d";
  const modifier = ranges[range] || ranges["7d"];
  const base = " FROM analytics_daily WHERE day >= date('now', ?) ";
  const run = async (sql, ...params) => {
    const result = await db.prepare(sql).bind(...params).all();
    return result.results || [];
  };
  try {
    const results = await Promise.all([
      run("SELECT COALESCE(SUM(visits), 0) AS visits" + base + "AND event = 'view'", modifier),
      run("SELECT COALESCE(SUM(active_seconds), 0) AS seconds" + base + "AND event = 'time'", modifier),
      run("SELECT country, SUM(visits) AS visits" + base + "AND event = 'view' GROUP BY country ORDER BY visits DESC LIMIT 20", modifier),
      run("SELECT browser, SUM(visits) AS visits" + base + "AND event = 'view' GROUP BY browser ORDER BY visits DESC LIMIT 8", modifier),
      run("SELECT device, SUM(visits) AS visits" + base + "AND event = 'view' GROUP BY device ORDER BY visits DESC LIMIT 8", modifier),
      run("SELECT site, SUM(visits) AS visits" + base + "AND event = 'view' GROUP BY site ORDER BY visits DESC LIMIT 4", modifier),
      run("SELECT page, SUM(visits) AS visits" + base + "AND event = 'view' GROUP BY page ORDER BY visits DESC LIMIT 10", modifier),
      run("SELECT day, SUM(visits) AS visits" + base + "AND event = 'view' GROUP BY day ORDER BY day", modifier),
      run("SELECT page AS reason, SUM(visits) AS reports FROM analytics_daily WHERE day >= date('now', ?) AND event = 'cast_report' GROUP BY page ORDER BY reports DESC", modifier)
    ]);
    const visits = Number(results[0][0] && results[0][0].visits || 0);
    const seconds = Number(results[1][0] && results[1][0].seconds || 0);
    return json({
      range,
      summary: { visits, activeSeconds: seconds, averageSeconds: visits ? seconds / visits : 0 },
      countries: results[2], browsers: results[3], devices: results[4], sites: results[5], pages: results[6], daily: results[7], castReports: results[8], castReportTotal: results[8].reduce((sum, row) => sum + Number(row.reports || 0), 0),
      privacy: { storesIp: false, visitorIds: false, uniqueVisitorsAvailable: false, storage: "aggregated daily totals" }
    });
  } catch (_) { return json({ error: "Analytics query failed. Check that the analytics_daily table exists in D1." }, 503); }
}

function json(data, status = 200) {
  const headers = securityHeaders(new Headers({ ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" }));
  return new Response(JSON.stringify(data), { status, headers });
}
