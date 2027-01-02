import { handleAffiliateRequest, handleAffiliateTracking } from "./affiliate.js";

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

    if (host === "manga.movie-stream.site") {
      if (url.pathname.startsWith("/api/manga-image")) {
        if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
        const target = url.searchParams.get("url") || "";
        let imageUrl;
        try { imageUrl = new URL(target); } catch { return json({ error: "Invalid image URL" }, 400); }
        const allowedHost = imageUrl.hostname === "uploads.mangadex.org" || imageUrl.hostname.endsWith(".mangadex.network");
        if (imageUrl.protocol !== "https:" || !allowedHost || !/^\/(covers|data|data-saver)\//.test(imageUrl.pathname)) return json({ error: "Image host not allowed" }, 403);
        const image = await fetch(imageUrl.toString(), { headers: { "User-Agent": "MovieStream-Manga/1.0 (+https://manga.movie-stream.site)" } });
        if (!image.ok) return new Response("Image unavailable", { status: image.status });
        const headers = securityHeaders(new Headers({ "Content-Type": image.headers.get("Content-Type") || "image/jpeg", "Cache-Control": "public, max-age=3600, s-maxage=86400" }));
        return new Response(image.body, { status: 200, headers });
      }
      if (url.pathname.startsWith("/api/manga/")) {
        if (request.method !== "GET") return json({ error: "Method not allowed" }, 405);
        const path = url.pathname.slice("/api/manga".length);
        const allowedPath = path === "/manga" || path === "/manga/tag" ||
          /^\/manga\/[0-9a-f-]{36}$/.test(path) ||
          /^\/manga\/[0-9a-f-]{36}\/feed$/.test(path) ||
          /^\/at-home\/server\/[0-9a-f-]{36}$/.test(path);
        if (!allowedPath) return json({ error: "Endpoint not allowed" }, 404);
        const params = new URLSearchParams(url.search);
        if (path === "/manga" || path.endsWith("/feed")) {
          params.delete("contentRating[]");
          params.append("contentRating[]", "safe");
        }
        if (path === "/manga" || path.endsWith("/feed")) {
          const limit = Number(params.get("limit") || 24);
          if (!Number.isInteger(limit) || limit < 1 || limit > 100) return json({ error: "Invalid limit" }, 400);
          const offset = Number(params.get("offset") || 0);
          if (!Number.isInteger(offset) || offset < 0 || offset > 10000) return json({ error: "Invalid offset" }, 400);
        }
        const upstream = await fetch("https://api.mangadex.org" + path + (params.size ? "?" + params.toString() : ""), {
          headers: { "Accept": "application/json", "User-Agent": "MovieStream-Manga/1.0 (+https://manga.movie-stream.site)" }
        });
        const headers = securityHeaders(new Headers({
          "Content-Type": upstream.headers.get("Content-Type") || "application/json",
          "Cache-Control": upstream.ok ? "public, max-age=60, s-maxage=180" : "no-store"
        }));
        return new Response(upstream.body, { status: upstream.status, headers });
      }
      if (!env.ASSETS) return json({ error: "Static assets unavailable" }, 404);
      const assetPath = url.pathname === "/" || url.pathname === "/index.html" ? "/manga/index.html" : (url.pathname.startsWith("/manga/") ? url.pathname : "/manga" + url.pathname);
      const asset = await env.ASSETS.fetch(new Request(new URL(assetPath, request.url), request));
      const headers = securityHeaders(new Headers(asset.headers));
      headers.set("Cache-Control", "no-store, no-cache, must-revalidate, max-age=0");
      headers.set("X-MovieStream-Site", "manga");
      headers.set("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data:; font-src 'self' https://fonts.gstatic.com; connect-src 'self'; base-uri 'self'; frame-ancestors 'none'; form-action 'self'");
      return new Response(asset.body, { status: asset.status, statusText: asset.statusText, headers });
    }

    if (host === "affiliate.movie-stream.site") {
      if (url.pathname.startsWith("/api/affiliate/")) return handleAffiliateRequest(request, env);
      if (url.pathname.startsWith("/api/")) return json({ error: "Not found" }, 404);
      if (!env.ASSETS) return json({ error: "Static assets unavailable" }, 404);
      const assetPath = url.pathname === "/" || url.pathname === "/affiliate/" || url.pathname === "/affiliate" ? "/affiliate/" : (url.pathname.startsWith("/affiliate/") ? url.pathname : "/affiliate" + url.pathname);
      const asset = await env.ASSETS.fetch(new Request(new URL(assetPath, request.url), request));
      const headers = securityHeaders(new Headers(asset.headers), true);
      headers.set("Cache-Control", "private, no-store");
      headers.set("Content-Security-Policy", "default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; connect-src 'self'; img-src 'self' data:; base-uri 'none'; frame-ancestors 'none'; form-action 'self'");
      return new Response(asset.body, { status: asset.status, statusText: asset.statusText, headers });
    }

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
      if (url.pathname.startsWith("/api/affiliate/admin/")) {
        if (request.method !== "GET" && request.method !== "POST") return json({ error: "Method not allowed" }, 405);
        const adminSession = await getAdminSession(request, env);
        return handleAffiliateRequest(request, env, { adminSession });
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

    if (url.pathname === "/api/ai/chat") {
      if (request.method !== "POST") return json({ error: "Method not allowed" }, 405);
      return handleAiChat(request, env, host);
    }
    if (url.pathname === "/api/affiliate/track") return handleAffiliateTracking(request, env, host);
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
    for (const key of ["language", "region", "page", "query", "append_to_response", "with_genres", "with_original_language", "sort_by", "primary_release_year", "first_air_date_year", "vote_count.gte", "watch_region", "with_watch_providers", "with_watch_monetization_types"]) {
      const value = url.searchParams.get(key);
      if (value !== null) params.set(key, value);
    }
    if (path.startsWith("/search/")) params.set("include_adult", "false");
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
  if (event !== "view" && event !== "time") return json({ error: "Invalid event type" }, 400);
  const browser = ["Brave", "Chrome", "Firefox", "Safari", "Edge", "Opera", "Other"].includes(body.browser) ? body.browser : "Other";
  const device = ["Android", "iOS", "Windows", "macOS", "Linux", "Other"].includes(body.device) ? body.device : "Other";
  const countryValue = request.headers.get("cf-ipcountry") || (request.cf && request.cf.country) || "XX";
  const country = /^[A-Z]{2}$/.test(countryValue) ? countryValue : "XX";
  const site = host === "anime.movie-stream.site" ? "anime" : "movies";
  const page = typeof body.page === "string" && /^\/[a-zA-Z0-9/_-]{0,70}$/.test(body.page) ? body.page.slice(0, 72) : "/";
  const seconds = event === "time" && Number.isFinite(body.seconds) ? Math.max(1, Math.min(60, Math.round(body.seconds))) : 0;
  if (event === "time" && !seconds) return json({ error: "Invalid duration" }, 400);
  const day = new Date().toISOString().slice(0, 10);
  try {
    await db.prepare(
      "INSERT INTO analytics_daily (day, event, country, browser, device, site, page, visits, active_seconds) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?) " +
      "ON CONFLICT(day, event, country, browser, device, site, page) DO UPDATE SET " +
      "visits = visits + excluded.visits, active_seconds = active_seconds + excluded.active_seconds"
    ).bind(day, event, country, browser, device, site, page, event === "view" ? 1 : 0, seconds).run();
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
      run("SELECT COALESCE(SUM(visits), 0) AS visits" + base + "AND event = 'view' AND page NOT LIKE '/funnel/%'", modifier),
      run("SELECT COALESCE(SUM(active_seconds), 0) AS seconds" + base + "AND event = 'time'", modifier),
      run("SELECT country, SUM(visits) AS visits" + base + "AND event = 'view' AND page NOT LIKE '/funnel/%' GROUP BY country ORDER BY visits DESC LIMIT 20", modifier),
      run("SELECT browser, SUM(visits) AS visits" + base + "AND event = 'view' AND page NOT LIKE '/funnel/%' GROUP BY browser ORDER BY visits DESC LIMIT 8", modifier),
      run("SELECT device, SUM(visits) AS visits" + base + "AND event = 'view' AND page NOT LIKE '/funnel/%' GROUP BY device ORDER BY visits DESC LIMIT 8", modifier),
      run("SELECT site, SUM(visits) AS visits" + base + "AND event = 'view' AND page NOT LIKE '/funnel/%' GROUP BY site ORDER BY visits DESC LIMIT 4", modifier),
      run("SELECT page, SUM(visits) AS visits" + base + "AND event = 'view' AND page NOT LIKE '/funnel/%' GROUP BY page ORDER BY visits DESC LIMIT 10", modifier),
      run("SELECT page, SUM(visits) AS visits" + base + "AND event = 'view' AND page LIKE '/funnel/%' GROUP BY page", modifier),
      run("SELECT day, SUM(visits) AS visits" + base + "AND event = 'view' AND page NOT LIKE '/funnel/%' GROUP BY day ORDER BY day", modifier)
    ]);
    const visits = Number(results[0][0] && results[0][0].visits || 0);
    const seconds = Number(results[1][0] && results[1][0].seconds || 0);
    return json({
      range,
      summary: { visits, activeSeconds: seconds, averageSeconds: visits ? seconds / visits : 0 },
      countries: results[2], browsers: results[3], devices: results[4], sites: results[5], pages: results[6], funnel: results[7], daily: results[8],
      privacy: { storesIp: false, visitorIds: false, uniqueVisitorsAvailable: false, storage: "aggregated daily totals" }
    });
  } catch (_) { return json({ error: "Analytics query failed. Check that the analytics_daily table exists in D1." }, 503); }
}

function json(data, status = 200) {
  const headers = securityHeaders(new Headers({ ...corsHeaders, "Content-Type": "application/json", "Cache-Control": "no-store" }));
  return new Response(JSON.stringify(data), { status, headers });
}


const AI_RATE_BUCKETS = new Map();
const AI_ALLOWED_HOSTS = new Set(["movie-stream.site", "www.movie-stream.site", "anime.movie-stream.site"]);
const AI_MODEL = "openai/gpt-oss-20b";

function aiRateLimited(ip) {
  const now = Date.now();
  const current = AI_RATE_BUCKETS.get(ip);
  if (!current || now - current.startedAt > 60000) {
    AI_RATE_BUCKETS.set(ip, { startedAt: now, count: 1 });
    if (AI_RATE_BUCKETS.size > 2000) {
      for (const [key, value] of AI_RATE_BUCKETS) if (now - value.startedAt > 60000) AI_RATE_BUCKETS.delete(key);
    }
    return false;
  }
  current.count++;
  return current.count > 12;
}

function aiTitle(item, mediaType) {
  return {
    id: Number(item.id),
    media_type: mediaType,
    title: String(item.title || item.name || "Untitled").slice(0, 160),
    overview: String(item.overview || "").slice(0, 420),
    poster_path: item.poster_path || null,
    release_date: item.release_date || item.first_air_date || "",
    vote_average: Number(item.vote_average || 0)
  };
}

async function tmdbAiRequest(path, env) {
  const response = await fetch(BASE + path, {
    headers: { Authorization: "Bearer " + env.TMDB_READ_ACCESS_TOKEN, Accept: "application/json" }
  });
  if (!response.ok) throw new Error("Catalogue lookup failed");
  return response.json();
}

async function executeAiTool(name, rawArgs, env) {
  let args = {};
  try { args = JSON.parse(rawArgs || "{}"); } catch (_) {}
  const query = String(args.query || "").trim().slice(0, 100);
  if (name === "search_catalogue") {
    if (query.length < 2) return { titles: [] };
    const kind = ["movie", "tv", "multi"].includes(args.media_type) ? args.media_type : "multi";
    const data = await tmdbAiRequest("/search/" + kind + "?query=" + encodeURIComponent(query) + "&include_adult=false&page=1", env);
    return { titles: (data.results || []).filter(x => x.poster_path && ["movie", "tv"].includes(x.media_type || kind)).slice(0, 6).map(x => aiTitle(x, x.media_type || kind)) };
  }
  if (name === "get_similar_titles") {
    const id = Number(args.id);
    const kind = args.media_type === "tv" ? "tv" : "movie";
    if (!Number.isInteger(id) || id < 1 || id > 99999999) return { titles: [] };
    const data = await tmdbAiRequest("/" + kind + "/" + id + "/recommendations?page=1", env);
    return { titles: (data.results || []).filter(x => x.poster_path).slice(0, 6).map(x => aiTitle(x, kind)) };
  }
  return { titles: [] };
}

function cleanAiAnswer(value) {
  return String(value)
    .replace(/\r\n?/g, "\n")
    .replace(/\[([^\]]+)\]\([^)]*\)/g, "$1")
    .replace(/^ {0,3}#{1,6}\s*/gm, "")
    .replace(/\*\*(.*?)\*\*/gs, "$1")
    .replace(/__(.*?)__/gs, "$1")
    .replace(/(?<!\*)\*([^*\n]+)\*(?!\*)/g, "$1")
    .replace(/(?<!_)_([^_\n]+)_(?!_)/g, "$1")
    .replace(/^ {0,3}[-*+]\s+/gm, "")
    .replace(/^\s*\d+[.)]\s+/gm, "")
    .replace(/[\u{1F000}-\u{1FAFF}\u{2600}-\u{27BF}]\uFE0F?/gu, "")
    .replace(/[\t ]{2,}/g, " ")
    .replace(/\n{3,}/g, "\n\n")
    .trim();
}

async function handleAiChat(request, env, host) {
  const origin = request.headers.get("Origin") || "";
  let originHost = "";
  try { originHost = new URL(origin).hostname.toLowerCase(); } catch (_) {}
  if (!AI_ALLOWED_HOSTS.has(host) || originHost !== host) return json({ error: "Origin not allowed" }, 403);
  if (!env.GROQ_API_KEY) return json({ error: "MovieStream AI is not configured yet. Add the GROQ_API_KEY secret to the Worker." }, 503);
  if (!env.TMDB_READ_ACCESS_TOKEN) return json({ error: "Movie catalogue is temporarily unavailable." }, 503);
  const ip = request.headers.get("CF-Connecting-IP") || "unknown";
  if (aiRateLimited(ip)) return json({ error: "Too many AI requests. Please wait a minute and try again." }, 429);

  let body;
  try {
    const rawBody = await request.text();
    if (rawBody.length > 12000) return json({ error: "Message is too large." }, 413);
    body = JSON.parse(rawBody);
  } catch (_) { return json({ error: "Invalid message." }, 400); }

  if (!Array.isArray(body.messages) || body.messages.length < 1 || body.messages.length > 10) return json({ error: "Invalid conversation." }, 400);
  const messages = [];
  for (const item of body.messages) {
    if (!item || !["user", "assistant"].includes(item.role) || typeof item.content !== "string" || !item.content.trim() || item.content.length > 1200) {
      return json({ error: "Messages must be plain text and under 1,200 characters." }, 400);
    }
    messages.push({ role: item.role, content: item.content.trim() });
  }
  if (messages[messages.length - 1].role !== "user") return json({ error: "A user message is required." }, 400);

  const tools = [
    { type: "function", function: { name: "search_catalogue", description: "Search the real MovieStream TMDB catalogue for movies or TV shows matching a title, topic, mood, genre, actor, or natural-language description. Use this whenever the user asks to find or recommend titles.", parameters: { type: "object", properties: { query: { type: "string", description: "A concise catalogue search query." }, media_type: { type: "string", enum: ["multi", "movie", "tv"] } }, required: ["query", "media_type"], additionalProperties: false } } },
    { type: "function", function: { name: "get_similar_titles", description: "Get real TMDB recommendations similar to a known movie or TV show. Use only when the user gives a specific title and wants similar titles.", parameters: { type: "object", properties: { id: { type: "integer" }, media_type: { type: "string", enum: ["movie", "tv"] } }, required: ["id", "media_type"], additionalProperties: false } } }
  ];
  const system = {
    role: "system",
    content: "You are MovieStream AI, the movie and TV discovery assistant for MovieStream. Help users discover movies and series, explain genres and stories without spoilers unless asked, and answer platform questions. Reply in the same language as the user's latest message. For recommendations or catalogue searches, call the provided catalogue tools and recommend ONLY titles returned by those tools. Never invent titles, IDs, ratings, release dates, or availability. If the catalogue returns no matches, say so and suggest refining the search. Keep answers concise, natural, and easy to read. Use plain text only: do not use Markdown, headings, bold or italic markers, code fences, decorative separators, emojis, or unusual symbols. Use ordinary punctuation and short paragraphs. Do not claim a title is available to stream on a specific service unless the catalogue data explicitly confirms it. Never ask for passwords, payment details, or sensitive personal information. If a user asks unrelated questions, briefly steer them back to movies and TV."
  };
  const conversation = [system, ...messages.slice(-8)];
  const collected = new Map();
  try {
    let completion = null;
    for (let round = 0; round < 3; round++) {
      const response = await fetch("https://api.groq.com/openai/v1/chat/completions", {
        method: "POST",
        headers: { Authorization: "Bearer " + env.GROQ_API_KEY, "Content-Type": "application/json" },
        body: JSON.stringify({ model: AI_MODEL, messages: conversation, tools, tool_choice: "auto", temperature: 0.35, max_completion_tokens: 650 })
      });
      if (!response.ok) {
        const status = response.status;
        return json({ error: status === 429 ? "MovieStream AI is busy right now. Try again shortly." : "MovieStream AI couldn't respond right now. Please try again." }, status === 429 ? 429 : 502);
      }
      completion = await response.json();
      const message = completion.choices?.[0]?.message;
      if (!message) throw new Error("Empty AI response");
      if (!Array.isArray(message.tool_calls) || !message.tool_calls.length) {
        const answer = cleanAiAnswer(message.content || "").slice(0, 3500);
        if (!answer) throw new Error("Empty AI answer");
        return json({ answer, titles: Array.from(collected.values()).slice(0, 8), model: AI_MODEL });
      }
      conversation.push({ role: "assistant", content: message.content || null, tool_calls: message.tool_calls });
      for (const call of message.tool_calls.slice(0, 3)) {
        const name = call.function?.name || "";
        const result = await executeAiTool(name, call.function?.arguments, env);
        for (const title of result.titles || []) collected.set(title.media_type + ":" + title.id, title);
        conversation.push({ role: "tool", tool_call_id: call.id, content: JSON.stringify(result) });
      }
    }
    return json({ answer: "I found a few titles, but couldn't finish the recommendation. Try asking again.", titles: Array.from(collected.values()).slice(0, 8), model: AI_MODEL });
  } catch (error) {
    console.error("MovieStream AI request failed:", error?.name || "Error");
    return json({ error: "MovieStream AI is temporarily unavailable. Please try again." }, 502);
  }
}
