import express from "express";
import mongoose from "mongoose";
import { loadConfig } from "./config.js";
import { callChat, getProviderConfig, LlmError } from "./services/llm.js";
import { buildPrivacyPayload, previewPrivacyPayload } from "./services/privacy.js";
import { UsageGuard } from "./services/usageGuard.js";
import { sendSseStream } from "./events.js";

export function createApp({ config = loadConfig(), usageGuard } = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "1mb" }));

  app.get("/api/health", (_req, res) => {
    res.json({
      ok: true,
      database:
        mongoose.connection.readyState === 1 ? "connected" :
        mongoose.connection.readyState === 2 ? "connecting" : "disconnected"
    });
  });

  app.get("/api/settings/status", (_req, res) => {
    const { active, provider } = getProviderConfig(config);
    res.json({
      provider: active,
      model: provider.model,
      providerConfigured: Boolean(process.env[provider.envKey]),
      githubConfigured: Boolean(process.env.GITHUB_TOKEN),
      mongodbConfigured: Boolean(process.env.MONGODB_URI)
    });
  });

  app.post("/api/privacy/preview", (req, res) => {
    const payload = buildPrivacyPayload(req.body || {});
    res.json({ payload: previewPrivacyPayload(payload) });
  });

  app.get("/api/usage", async (_req, res, next) => {
    try {
      if (!usageGuard) return res.json({ blocked: false, requests: 0, limit: config.llm.monthly_request_limit });
      const { active, provider } = getProviderConfig(config);
      res.json(await usageGuard.status(active, provider.model));
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/llm/test", async (req, res, next) => {
    try {
      const { active, provider } = getProviderConfig(config);
      if (!usageGuard) {
        throw new LlmError("Usage guard is not initialized.", {
          status: 503,
          code: "DATABASE_UNAVAILABLE"
        });
      }

      const reserve = await usageGuard.reserve(active, provider.model);
      if (!reserve.ok) {
        return res.status(429).json({
          error: "Monthly request limit reached. Pip has paused cloud requests.",
          code: "MONTHLY_LIMIT",
          usage: reserve.status
        });
      }

      const payload = buildPrivacyPayload({
        readme: req.body?.readme || "No repository data supplied.",
        fileTree: [],
        languages: {},
        commitMessages: [],
        contributionAnswers: {}
      });
      const result = await callChat({
        config,
        messages: [
          { role: "system", content: "Reply briefly. Do not invent facts." },
          { role: "user", content: "Confirm that this privacy-safe repository data is readable: " + payload.readme }
        ]
      });

      await usageGuard.addTokens(
        active,
        provider.model,
        result.usage?.total_tokens || 0
      );
      res.json({
        provider: result.provider,
        model: result.model,
        content: result.content,
        usage: reserve.status
      });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/events", (req, res) => {
    sendSseStream(req, res);
  });

  app.use((error, _req, res, _next) => {
    if (error instanceof LlmError) {
      return res.status(error.status).json({
        error: error.message,
        code: error.code,
        retryable: error.retryable
      });
    }
    console.error("Unhandled API error:", error instanceof Error ? error.message : "Unknown error");
    res.status(500).json({
      error: "Pip hit an unexpected problem. Check the server log for the suggested fix.",
      code: "INTERNAL_ERROR"
    });
  });

  return app;
}

