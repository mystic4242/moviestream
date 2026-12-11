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
    assert.doesNotMatch(captured.url,/evil/);
    assert.equal(captured.options.headers.Authorization,"Bearer server-only-secret");
  } finally { globalThis.fetch = originalFetch; }
});
test("worker allows Nigerian movie provider lookup and provider discovery", async () => {
  const originalFetch = globalThis.fetch;
  const calls = [];
  globalThis.fetch = async (url) => { calls.push(String(url)); return new Response('{"results":[]}', {status:200}); };
  try {
    const providers = await worker.fetch(new Request("https://moviestream.example/api/tmdb/watch/providers/movie?watch_region=NG"), {TMDB_READ_ACCESS_TOKEN:"secret"});
    const discover = await worker.fetch(new Request("https://moviestream.example/api/tmdb/discover/movie?with_watch_providers=8&watch_region=NG&with_watch_monetization_types=flatrate%7Cads%7Cfree"), {TMDB_READ_ACCESS_TOKEN:"secret"});
    assert.equal(providers.status,200);
    assert.equal(discover.status,200);
    assert.equal(calls.length,2);
    assert.match(calls[0],/watch_region=NG/);
    assert.match(calls[1],/with_watch_providers=8/);
  } finally { globalThis.fetch = originalFetch; }
});
test("worker rejects malformed provider filters", async () => {
  const response = await worker.fetch(new Request("https://moviestream.example/api/tmdb/discover/movie?with_watch_providers=8%2Faccount"), {TMDB_READ_ACCESS_TOKEN:"secret"});
  assert.equal(response.status,400);
});
