import test from "node:test";
import assert from "node:assert/strict";
import supertest from "supertest";
import { createApp } from "../server/app.js";
import { loadConfig } from "../server/config.js";
import { createAdminAuth } from "../server/services/adminAuth.js";

test("admin status is protected and never exposes secrets", async () => {
  process.env.TEST_APP_KEY = "do-not-leak";
  const config = loadConfig();
  const app = createApp({
    config,
    adminAuth: createAdminAuth({ passwordProvider: () => "test-admin-password-123" })
  });
  const request = supertest(app);

  const health = await request.get("/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.body.ok, true);
  assert.equal("database" in health.body, false);

  const unauthenticated = await request.get("/api/admin/status");
  assert.equal(unauthenticated.status, 401);
  assert.equal((await request.get("/api/usage")).status, 401);
  assert.equal((await request.get("/api/settings/status")).status, 404);

  const login = await request.post("/api/admin/login").send({ password: "test-admin-password-123" });
  assert.equal(login.status, 200);
  const cookie = login.headers["set-cookie"][0].split(";")[0];
  const adminStatus = await request.get("/api/admin/status").set("Cookie", cookie);
  assert.equal(adminStatus.status, 200);
  assert.equal(adminStatus.body.model, config.llm.providers.openai.model);
  assert.equal(adminStatus.text.includes("do-not-leak"), false);
  assert.equal(adminStatus.text.includes("OPENAI_API_KEY"), false);
});

test("privacy preview route receives only approved fields", async () => {
  const app = createApp({ config: loadConfig() });
  const response = await supertest(app)
    .post("/api/privacy/preview")
    .send({
      readme: "# Test",
      fileTree: ["README.md"],
      privateSourceCode: "secret"
    });

  assert.equal(response.status, 200);
  assert.equal(response.body.payload.readme, "# Test");
  assert.equal("privateSourceCode" in response.body.payload, false);
});
