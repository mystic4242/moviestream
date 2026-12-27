import test from "node:test";
import assert from "node:assert/strict";
import worker from "../worker/index.js";

test("affiliate subdomain serves its own portal entry point", async () => {
  let requestedPath = "";
  const response = await worker.fetch(new Request("https://affiliate.movie-stream.site/"), {
    ASSETS: { fetch: async request => { requestedPath = new URL(request.url).pathname; return new Response("affiliate portal"); } }
  });
  assert.equal(response.status, 200);
  assert.equal(requestedPath, "/affiliate/index.html");
  assert.match(response.headers.get("content-security-policy") || "", /frame-ancestors 'none'/);
});

test("affiliate portal assets map into the affiliate directory", async () => {
  let requestedPath = "";
  const response = await worker.fetch(new Request("https://affiliate.movie-stream.site/portal.js"), {
    ASSETS: { fetch: async request => { requestedPath = new URL(request.url).pathname; return new Response("script"); } }
  });
  assert.equal(response.status, 200);
  assert.equal(requestedPath, "/affiliate/portal.js");
});

test("affiliate registration fails closed when D1 is unavailable", async () => {
  const response = await worker.fetch(new Request("https://affiliate.movie-stream.site/api/affiliate/register", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Origin": "https://affiliate.movie-stream.site" },
    body: JSON.stringify({ email: "partner@example.com", password: "long-password-123", acceptTerms: true })
  }), {});
  assert.equal(response.status, 503);
});

test("affiliate admin endpoints require the existing admin session", async () => {
  const response = await worker.fetch(new Request("https://admin.movie-stream.site/api/affiliate/admin/overview"), {});
  assert.equal(response.status, 401);
});

test("referral tracking rejects requests from unrelated origins", async () => {
  const response = await worker.fetch(new Request("https://movie-stream.site/api/affiliate/track", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Origin": "https://attacker.example" },
    body: JSON.stringify({ code: "ABC123", platform: "Android" })
  }), {});
  assert.equal(response.status, 403);
});

test("referral tracking fails closed when D1 is unavailable", async () => {
  const response = await worker.fetch(new Request("https://movie-stream.site/api/affiliate/track", {
    method: "POST",
    headers: { "Content-Type": "application/json", "Origin": "https://movie-stream.site" },
    body: JSON.stringify({ code: "ABC123", platform: "Android" })
  }), {});
  assert.equal(response.status, 503);
});
