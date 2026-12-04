import test from "node:test";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { readFile, unlink, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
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
  assert.equal(adminStatus.body.model, config.llm.providers[config.llm.active_provider].model);
  assert.equal(adminStatus.text.includes("do-not-leak"), false);
  assert.equal(adminStatus.text.includes("OPENAI_API_KEY"), false);
});

test("manual MongoDB reconnect is admin-protected and reports connection failures", async () => {
  let shouldFail = false;
  let reconnectCalls = 0;
  const app = createApp({
    config: loadConfig(),
    adminAuth: createAdminAuth({ passwordProvider: () => "test-admin-password-123" }),
    reconnectDatabase: async () => {
      reconnectCalls += 1;
      if (shouldFail) throw new Error("MongoDB reconnection failed (MongooseServerSelectionError).");
    }
  });
  const request = supertest(app);

  const unauthenticated = await request.post("/api/admin/database/reconnect");
  assert.equal(unauthenticated.status, 401);
  assert.equal(reconnectCalls, 0);

  const login = await request.post("/api/admin/login").send({ password: "test-admin-password-123" });
  const cookie = login.headers["set-cookie"][0].split(";")[0];
  const connected = await request.post("/api/admin/database/reconnect").set("Cookie", cookie);
  assert.equal(connected.status, 200);
  assert.equal(connected.body.database, "connected");
  assert.equal(reconnectCalls, 1);

  shouldFail = true;
  const failed = await request.post("/api/admin/database/reconnect").set("Cookie", cookie);
  assert.equal(failed.status, 503);
  assert.match(failed.body.error, /MongooseServerSelectionError/);
});

test("settings can edit valid config YAML without replacing the file on invalid YAML", async () => {
  const configFilePath = path.join(os.tmpdir(), `career-config-${randomUUID()}.yaml`);
  const originalContent = await readFile(path.resolve("config.yaml"), "utf8");
  await writeFile(configFilePath, originalContent, "utf8");
  const config = loadConfig();
  const app = createApp({ config, configFilePath });

  try {
    const loaded = await supertest(app).get("/api/config");
    assert.equal(loaded.status, 200);
    assert.equal(loaded.body.content, originalContent);

    const updatedContent = originalContent.replace(
      /  roles:(\r?\n)/,
      "$&    - Product Engineering$1"
    );
    const saved = await supertest(app)
      .put("/api/config")
      .send({ content: updatedContent });
    assert.equal(saved.status, 200);
    assert.ok(config.targets.roles.includes("Product Engineering"));
    assert.equal(await readFile(configFilePath, "utf8"), updatedContent);

    const invalid = await supertest(app)
      .put("/api/config")
      .send({ content: "llm: [" });
    assert.equal(invalid.status, 400);
    assert.equal(await readFile(configFilePath, "utf8"), updatedContent);
  } finally {
    await unlink(configFilePath);
  }
});
