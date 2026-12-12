import assert from "node:assert/strict";
import test from "node:test";
import { loadTypeScript } from "./load-typescript.mjs";

const { secureResponse } = await loadTypeScript("../src/lib/response-security.ts");

test("sets document safeguards while preserving existing policy and streamed content", async () => {
  const response = secureResponse(
    new Request("https://studio.example/visualizations"),
    new Response("<h1>Lab</h1>", {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        "Content-Security-Policy": "img-src 'self'",
      },
    }),
  );
  assert.equal(response.headers.get("X-Content-Type-Options"), "nosniff");
  assert.equal(response.headers.get("X-Frame-Options"), "DENY");
  assert.equal(response.headers.get("Strict-Transport-Security"), "max-age=31536000");
  assert.match(response.headers.get("Content-Security-Policy"), /img-src 'self'/);
  assert.match(response.headers.get("Content-Security-Policy"), /frame-ancestors 'none'/);
  assert.equal(await response.text(), "<h1>Lab</h1>");
});

test("retains OAuth redirects, separate cookies, and no-store headers", () => {
  const response = secureResponse(
    new Request("http://localhost/auth/callback"),
    new Response(null, {
      status: 303,
      headers: [
        ["Location", "/workspace"],
        ["Cache-Control", "private, no-store"],
        ["Referrer-Policy", "no-referrer"],
        ["Set-Cookie", "session.0=one; Path=/; HttpOnly"],
        ["Set-Cookie", "session.1=two; Path=/; HttpOnly"],
      ],
    }),
  );
  assert.equal(response.status, 303);
  assert.equal(response.headers.get("Location"), "/workspace");
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.equal(response.headers.get("Referrer-Policy"), "no-referrer");
  assert.equal(response.headers.get("Strict-Transport-Security"), null);
  assert.equal(response.headers.get("Content-Security-Policy"), null);
  assert.equal(response.headers.getSetCookie().length, 2);
});

test("prevents caching session-dependent responses while leaving public metadata cacheable", () => {
  const anonymous = new Request("https://studio.example/");
  const cookie = new Request(anonymous, { headers: { Cookie: "session=example" } });
  const bearer = new Request(anonymous, { headers: { Authorization: "Bearer example" } });
  const publicCache = { "Cache-Control": "public, max-age=3600" };

  for (const [request, headers] of [
    [cookie, { ...publicCache, "Content-Type": "text/html; charset=utf-8" }],
    [bearer, { ...publicCache, "Content-Type": "application/json" }],
    [anonymous, { ...publicCache, "Set-Cookie": "session=new; Path=/; HttpOnly" }],
  ]) {
    const response = secureResponse(request, new Response(null, { headers }));
    assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  }

  const robots = secureResponse(
    new Request("https://studio.example/robots.txt", { headers: cookie.headers }),
    new Response("User-agent: *", { headers: { ...publicCache, "Content-Type": "text/plain" } }),
  );
  assert.equal(robots.headers.get("Cache-Control"), publicCache["Cache-Control"]);
});

test("keeps the crawler and privacy policy on unavailable unlisted sheets", () => {
  const response = secureResponse(
    new Request("https://studio.example/s/example"),
    new Response(null, { status: 404 }),
  );
  assert.equal(response.status, 404);
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.equal(response.headers.get("Referrer-Policy"), "no-referrer");
  assert.equal(response.headers.get("X-Robots-Tag"), "noindex, nofollow, noarchive");
});

test("published card metadata cannot be cached after a profile is withdrawn", () => {
  const response = secureResponse(
    new Request("https://studio.example/profile/card"),
    new Response("profile"),
  );
  assert.equal(response.headers.get("Cache-Control"), "private, no-store");
  assert.equal(response.headers.get("Referrer-Policy"), "no-referrer");
});
