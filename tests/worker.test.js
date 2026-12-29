import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/index.js";

test("worker serves static assets for non-API paths", async () => {
  const request = new Request("https://moviestream.example/");
  const response = await worker.fetch(request, { ASSETS: { fetch: async () => new Response("index") } });
  assert.equal(await response.text(), "index");
});
test("worker rejects non-GET API methods", async () => {
  const response = await worker.fetch(new Request("https://moviestream.example/api/tmdb/movie/popular", {method:"POST"}), {TMDB_READ_ACCESS_TOKEN:"secret"});
  assert.equal(response.status,405);
});
test("worker reports missing server-side token without exposing secrets", async () => {
  const response = await worker.fetch(new Request("https://moviestream.example/api/tmdb/movie/popular"), {});
  assert.equal(response.status,503);
  assert.match(await response.text(),/not configured/i);
});
test("worker blocks paths outside its allowlist", async () => {
  const response = await worker.fetch(new Request("https://moviestream.example/api/tmdb/account"), {TMDB_READ_ACCESS_TOKEN:"secret"});
  assert.equal(response.status,404);
});
test("worker proxies allowlisted paths with bearer token and safe query params", async () => {
  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async (url, options) => {
    captured = {url:String(url), options};
    return new Response('{"results":[]}', {status:200,headers:{"Content-Type":"application/json"}});
  };
  try {
    const response = await worker.fetch(new Request("https://moviestream.example/api/tmdb/search/multi?query=Arrival&page=2&evil=drop"), {TMDB_READ_ACCESS_TOKEN:"server-only-secret"});
    assert.equal(response.status,200);
    assert.match(captured.url,/query=Arrival/);
    assert.match(captured.url,/page=2/);
    assert.match(captured.url,/include_adult=false/);
    assert.doesNotMatch(captured.url,/evil/);
    assert.equal(captured.options.headers.Authorization,"Bearer server-only-secret");
  } finally { globalThis.fetch = originalFetch; }
});

test("worker allows genre catalogue and genre discovery routes", async () => {
  const originalFetch = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async url => { urls.push(String(url)); return new Response('{"genres":[],"results":[]}', {status:200,headers:{"Content-Type":"application/json"}}); };
  try {
    const genres = await worker.fetch(new Request("https://moviestream.example/api/tmdb/genre/movie/list"), {TMDB_READ_ACCESS_TOKEN:"secret"});
    const discover = await worker.fetch(new Request("https://moviestream.example/api/tmdb/discover/movie?with_genres=28&page=2"), {TMDB_READ_ACCESS_TOKEN:"secret"});
    assert.equal(genres.status,200);
    assert.equal(discover.status,200);
    assert.match(urls[1],/with_genres=28/);
    assert.match(urls[1],/page=2/);
  } finally { globalThis.fetch = originalFetch; }
});

test("worker allows TMDB person profile and combined credits routes", async () => {
  const originalFetch = globalThis.fetch;
  let captured;
  globalThis.fetch = async url => { captured = String(url); return new Response('{"id":123,"combined_credits":{"cast":[]}}', {status:200,headers:{"Content-Type":"application/json"}}); };
  try {
    const response = await worker.fetch(new Request("https://moviestream.example/api/tmdb/person/123?append_to_response=combined_credits"), {TMDB_READ_ACCESS_TOKEN:"secret"});
    assert.equal(response.status,200);
    assert.match(captured,/person\/123/);
    assert.match(captured,/append_to_response=combined_credits/);
  } finally { globalThis.fetch = originalFetch; }
});

test("worker allows movie and TV recommendation routes", async () => {
  const originalFetch = globalThis.fetch;
  const urls = [];
  globalThis.fetch = async url => { urls.push(String(url)); return new Response('{"results":[]}', {status:200,headers:{"Content-Type":"application/json"}}); };
  try {
    const movie = await worker.fetch(new Request("https://moviestream.example/api/tmdb/movie/550/recommendations"), {TMDB_READ_ACCESS_TOKEN:"secret"});
    const tv = await worker.fetch(new Request("https://moviestream.example/api/tmdb/tv/1399/recommendations"), {TMDB_READ_ACCESS_TOKEN:"secret"});
    assert.equal(movie.status,200);
    assert.equal(tv.status,200);
    assert.match(urls[0],/movie\/550\/recommendations$/);
    assert.match(urls[1],/tv\/1399\/recommendations$/);
  } finally { globalThis.fetch = originalFetch; }
});
test("analytics event stores daily aggregates in D1 without persisting IP headers", async () => {
  let captured;
  const db = { prepare: sql => ({ bind: (...params) => ({ run: async () => { captured = { sql, params }; return { success: true }; } }) }) };
  const request = new Request("https://movie-stream.site/api/analytics/event", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Origin": "https://movie-stream.site", "CF-IPCountry": "NG", "CF-Connecting-IP": "203.0.113.10" },
    body: JSON.stringify({ event: "view", browser: "Brave", device: "Android", page: "/home" })
  });
  const response = await worker.fetch(request, { MS_ADMIN_DB: db });
  assert.equal(response.status, 204);
  assert.match(captured.sql, /INSERT INTO analytics_daily/);
  assert.deepEqual(captured.params.slice(1, 7), ["view", "NG", "Brave", "Android", "movies", "/home"]);
  assert.equal(JSON.stringify(captured).includes("203.0.113.10"), false);
});

test("analytics event rejects unknown origins", async () => {
  const response = await worker.fetch(new Request("https://movie-stream.site/api/analytics/event", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Origin": "https://attacker.example" },
    body: JSON.stringify({ event: "view" })
  }), {});
  assert.equal(response.status, 403);
});

test("admin login page can load without an authenticated session", async () => {
  const response = await worker.fetch(new Request("https://admin.movie-stream.site/"), {
    ASSETS: { fetch: async () => new Response("admin login") }
  });
  assert.equal(response.status, 200);
  assert.equal(await response.text(), "admin login");
});

test("admin analytics API rejects requests without a valid session", async () => {
  const response = await worker.fetch(new Request("https://admin.movie-stream.site/api/analytics/dashboard"), {
    ANALYTICS_SQL: { query: async () => ({ data: [] }) }
  });
  assert.equal(response.status, 401);
});

test("admin login fails closed when the D1 binding is missing", async () => {
  const response = await worker.fetch(new Request("https://admin.movie-stream.site/api/admin/login", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Origin": "https://admin.movie-stream.site" },
    body: JSON.stringify({ email: "admin@example.com", password: "password", passphrase: "phrase" })
  }), {});
  assert.equal(response.status, 503);
});

test("worker rejects source control and configuration probe paths before asset lookup", async () => {
  let calls = 0;
  const env = { ASSETS: { fetch: async () => { calls++; return new Response("asset"); } } };
  for (const path of ["/.git/config", "/.svn/entries", "/.env", "/%2egit/config", "/sito/wp-includes/wlwmanifest.xml"]) {
    const response = await worker.fetch(new Request("https://movie-stream.site" + path), env);
    assert.equal(response.status, 404, path);
  }
  assert.equal(calls, 0);
});

test("worker keeps admin static files off the public movie hostname", async () => {
  let calls = 0;
  const response = await worker.fetch(new Request("https://movie-stream.site/admin/"), {
    ASSETS: { fetch: async () => { calls++; return new Response("admin"); } }
  });
  assert.equal(response.status, 404);
  assert.equal(calls, 0);
});

test("worker adds baseline security headers to public assets", async () => {
  const response = await worker.fetch(new Request("https://movie-stream.site/lib.js"), {
    ASSETS: { fetch: async () => new Response("library") }
  });
  assert.equal(response.status, 200);
  assert.equal(response.headers.get("x-content-type-options"), "nosniff");
  assert.match(response.headers.get("strict-transport-security") || "", /max-age=31536000/);
});
