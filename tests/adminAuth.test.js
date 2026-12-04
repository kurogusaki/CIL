import test from "node:test";
import assert from "node:assert/strict";
import { createAdminAuth } from "../server/services/adminAuth.js";

test("admin password creates an expiring HttpOnly, SameSite session", () => {
  let now = 1_800_000_000_000;
  const auth = createAdminAuth({
    passwordProvider: () => "strong-local-admin-password",
    now: () => now
  });
  const login = auth.login("strong-local-admin-password", "127.0.0.1");

  assert.equal(login.ok, true);
  assert.match(login.cookie, /HttpOnly/);
  assert.match(login.cookie, /SameSite=Strict/);
  assert.match(login.cookie, /Path=\/api\/admin/);
  const cookieHeader = login.cookie.split(";")[0];
  assert.equal(auth.isAuthenticated({ headers: { cookie: cookieHeader } }), true);

  assert.match(auth.logout({ headers: { cookie: cookieHeader } }), /Max-Age=0/);
  assert.equal(auth.isAuthenticated({ headers: { cookie: cookieHeader } }), false);

  const nextLogin = auth.login("strong-local-admin-password", "127.0.0.1");
  const nextCookie = nextLogin.cookie.split(";")[0];
  now += 13 * 60 * 60 * 1000;
  assert.equal(auth.isAuthenticated({ headers: { cookie: nextCookie } }), false);
});

test("admin auth requires a configured password and rate-limits failures", () => {
  const unconfigured = createAdminAuth({ passwordProvider: () => "" });
  assert.equal(unconfigured.login("anything").code, "ADMIN_AUTH_NOT_CONFIGURED");

  const auth = createAdminAuth({
    passwordProvider: () => "strong-local-admin-password"
  });
  for (let attempt = 0; attempt < 5; attempt += 1) {
    assert.equal(auth.login("incorrect", "127.0.0.1").status, 401);
  }
  assert.equal(auth.login("incorrect", "127.0.0.1").status, 429);
});
