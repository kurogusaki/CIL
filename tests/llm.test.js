import test from "node:test";
import assert from "node:assert/strict";
import { callChat, getProviderConfig, LlmError } from "../server/services/llm.js";

const config = {
  llm: {
    active_provider: "openai",
    providers: {
      openai: {
        baseUrl: "https://example.test/v1",
        model: "test-model",
        envKey: "TEST_OPENAI_KEY"
      }
    }
  }
};

test("provider config is resolved from config", () => {
  const resolved = getProviderConfig(config);
  assert.equal(resolved.active, "openai");
  assert.equal(resolved.provider.model, "test-model");
});

test("missing API key produces a friendly error", async () => {
  delete process.env.TEST_OPENAI_KEY;
  await assert.rejects(
    () => callChat({
      messages: [{ role: "user", content: "Hello" }],
      config,
      fetchImpl: async () => ({ ok: true, json: async () => ({}) })
    }),
    (error) => error instanceof LlmError &&
      error.code === "API_KEY_MISSING"
  );
});

test("successful OpenAI-compatible response is normalized", async () => {
  process.env.TEST_OPENAI_KEY = "test-key";
  const response = await callChat({
    messages: [{ role: "user", content: "Hello" }],
    config,
    fetchImpl: async (_url, options) => {
      assert.equal(options.headers.Authorization, "Bearer test-key");
      assert.equal(JSON.parse(options.body).model, "test-model");
      return {
        ok: true,
        status: 200,
        json: async () => ({
          choices: [{ message: { content: "Hello from the provider." } }],
          usage: { total_tokens: 12 }
        })
      };
    }
  });

  assert.equal(response.content, "Hello from the provider.");
  assert.equal(response.usage.total_tokens, 12);
});

test("OpenAI requests use the current completion token parameter", async () => {
  process.env.TEST_OPENAI_KEY = "test-key";
  await callChat({
    messages: [{ role: "user", content: "Hello" }],
    maxTokens: 100,
    config,
    fetchImpl: async (_url, options) => {
      const body = JSON.parse(options.body);
      assert.equal(body.max_completion_tokens, 100);
      assert.equal("max_tokens" in body, false);
      return {
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content: "Hello" } }] })
      };
    }
  });
});

test("GPT-6.1 Terra uses its default temperature instead of an unsupported override", async () => {
  process.env.TEST_OPENAI_KEY = "test-key";
  const terraConfig = {
    ...config,
    llm: {
      ...config.llm,
      providers: {
        ...config.llm.providers,
        openai: { ...config.llm.providers.openai, model: "gpt-6.1-terra" }
      }
    }
  };
  await callChat({
    messages: [{ role: "user", content: "Hello" }],
    temperature: 0.2,
    config: terraConfig,
    fetchImpl: async (_url, options) => {
      const body = JSON.parse(options.body);
      assert.equal("temperature" in body, false);
      return {
        ok: true,
        status: 200,
        json: async () => ({ choices: [{ message: { content: "Hello" } }] })
      };
    }
  });
});

test("provider validation errors are surfaced without leaking API keys", async () => {
  process.env.TEST_OPENAI_KEY = "test-key";
  await assert.rejects(
    () => callChat({
      messages: [{ role: "user", content: "Hello" }],
      config,
      fetchImpl: async () => ({
        ok: false,
        status: 400,
        json: async () => ({
          error: { message: "Invalid request for key test-key: unsupported parameter" }
        })
      })
    }),
    (error) => error instanceof LlmError &&
      error.message.includes("unsupported parameter") &&
      !error.message.includes("test-key")
  );
});

test("429 response retries and ends with a friendly message", async () => {
  process.env.TEST_OPENAI_KEY = "test-key";
  let attempts = 0;
  await assert.rejects(
    () => callChat({
      messages: [{ role: "user", content: "Hello" }],
      config,
      retries: 2,
      fetchImpl: async () => {
        attempts += 1;
        return {
          ok: false,
          status: 429,
          headers: { get: () => "0" }
        };
      }
    }),
    (error) => error instanceof LlmError &&
      error.code === "RATE_LIMITED"
  );
  assert.equal(attempts, 2);
});
