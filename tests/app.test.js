import test from "node:test";
import assert from "node:assert/strict";
import supertest from "supertest";
import { createApp } from "../server/app.js";
import { loadConfig } from "../server/config.js";

test("health and settings routes never expose secrets", async () => {
  process.env.TEST_APP_KEY = "do-not-leak";
  const config = loadConfig();
  const app = createApp({ config });
  const request = supertest(app);

  const health = await request.get("/api/health");
  assert.equal(health.status, 200);
  assert.equal(health.body.ok, true);

  const settings = await request.get("/api/settings/status");
  assert.equal(settings.status, 200);
  assert.equal("OPENAI_API_KEY" in settings.body, false);
  assert.equal(settings.text.includes("do-not-leak"), false);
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
