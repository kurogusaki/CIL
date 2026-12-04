import express from "express";
import fs from "node:fs/promises";
import mongoose from "mongoose";
import path from "node:path";
import YAML from "yaml";
import { loadConfig } from "./config.js";
import { callChat, getProviderConfig, LlmError } from "./services/llm.js";
import { buildPrivacyPayload } from "./services/privacy.js";
import { UsageGuard } from "./services/usageGuard.js";
import Project from "./models/Project.js";
import { GitHubError, readGitHubRepository } from "./services/githubReader.js";
import { createProjectEventHub, sendSseStream } from "./events.js";
import { startProjectPipeline } from "./services/projectPipeline.js";
import { createAdminAuth } from "./services/adminAuth.js";
import { createCvRouter } from "./routes/cv.js";
import { createPostsRouter } from "./routes/posts.js";
import LinkedInDraft from "./models/LinkedInDraft.js";

class ProjectApiError extends Error {
  constructor(message, status = 400, code = "PROJECT_ERROR") {
    super(message);
    this.name = "ProjectApiError";
    this.status = status;
    this.code = code;
  }
}

class SettingsApiError extends Error {
  constructor(message, status = 400) {
    super(message);
    this.name = "SettingsApiError";
    this.status = status;
  }
}

function cleanContribution(value, current = {}) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new ProjectApiError("Contribution details must be an object.");
  }
  const updated = { ...(current?.toObject?.() || current) };
  const fields = ["role", "details", "results"];
  for (const field of fields) {
    if (value[field] === undefined) continue;
    if (typeof value[field] !== "string") {
      throw new ProjectApiError(`Contribution ${field} must be text.`);
    }
    const maximum = field === "details" ? 4000 : field === "results" ? 2000 : 160;
    if (value[field].length > maximum) {
      throw new ProjectApiError(`Contribution ${field} must be ${maximum} characters or fewer.`);
    }
    updated[field] = value[field].trim();
  }
  if (value.isTeam !== undefined) {
    if (!["", "solo", "team"].includes(value.isTeam)) {
      throw new ProjectApiError("Choose whether the project was solo or team-based.");
    }
    updated.isTeam = value.isTeam;
  }
  if (value.media !== undefined) {
    if (!Array.isArray(value.media) || value.media.length > 10) {
      throw new ProjectApiError("Add at most 10 media links or file names.");
    }
    updated.media = value.media.map((item) => {
      if (typeof item !== "string") {
        throw new ProjectApiError("Media checklist entries must be text.");
      }
      if (item.length > 2048) {
        throw new ProjectApiError("Each media entry must be 2048 characters or fewer.");
      }
      return item.trim();
    }).filter(Boolean);
  }
  return updated;
}

function projectAiPayload(project) {
  const contribution = project.contribution?.toObject?.() || project.contribution || {};
  const repository = project.repository || {};
  const readme = [
    repository.description ? `Repository description:\n${repository.description}` : "",
    repository.readme || ""
  ].filter(Boolean).join("\n\n");
  return buildPrivacyPayload({
    readme,
    fileTree: repository.fileTree || [],
    languages: repository.languages || {},
    commitMessages: repository.commitMessages || [],
    contributionAnswers: {
      role: contribution.role || "",
      isTeam: contribution.isTeam || "",
      details: contribution.details || "",
      results: contribution.results || ""
    },
    include: project.aiContext
  });
}

function validateConfig(config) {
  if (!config || typeof config !== "object" || Array.isArray(config) ||
    !config.app || !config.targets || !config.linkedin || !config.llm) {
    throw new SettingsApiError("Config must define app, targets, linkedin, and llm sections.");
  }
  if (typeof config.app.host !== "string" || !config.app.host.trim() ||
    !Number.isInteger(config.app.port) || config.app.port < 1 || config.app.port > 65535) {
    throw new SettingsApiError("App host and port settings are invalid.");
  }
  if (!Array.isArray(config.targets.roles) || !Array.isArray(config.targets.locations) ||
    [...config.targets.roles, ...config.targets.locations].some(
      (value) => typeof value !== "string" || !value.trim()
    )) {
    throw new SettingsApiError("Target roles and locations must be lists of non-empty text.");
  }
  if (typeof config.linkedin.language !== "string" ||
    typeof config.linkedin.tone !== "string" ||
    !Number.isInteger(config.linkedin.max_emojis) || config.linkedin.max_emojis < 0) {
    throw new SettingsApiError("LinkedIn language, tone, and max_emojis settings are invalid.");
  }
  if (!config.llm.providers || typeof config.llm.providers !== "object" ||
    !config.llm.providers[config.llm.active_provider] ||
    config.llm.providers[config.llm.active_provider].enabled === false ||
    !Number.isInteger(config.llm.monthly_request_limit) || config.llm.monthly_request_limit < 1) {
    throw new SettingsApiError("LLM provider and monthly request limit settings are invalid.");
  }
  for (const [name, provider] of Object.entries(config.llm.providers)) {
    if (!provider || typeof provider.baseUrl !== "string" ||
      typeof provider.model !== "string" || typeof provider.envKey !== "string") {
      throw new SettingsApiError(`LLM provider "${name}" must define baseUrl, model, and envKey.`);
    }
  }
}

function plainDocument(document) {
  return document?.toObject ? document.toObject() : document;
}

export function createApp({
  config = loadConfig(),
  configFilePath = path.resolve(process.cwd(), "config.yaml"),
  usageGuard,
  projectModel = Project,
  draftModel = LinkedInDraft,
  githubReader = readGitHubRepository,
  chat = callChat,
  projectEvents = createProjectEventHub(),
  adminAuth = createAdminAuth(),
  reconnectDatabase
} = {}) {
  const app = express();
  app.disable("x-powered-by");
  app.use(express.json({ limit: "1mb" }));

  const requireDatabase = (res) => {
    if (projectModel !== Project || mongoose.connection.readyState === 1) return false;
    res.status(503).json({
      error: "MongoDB is not connected. Check MONGODB_URI and Atlas network access.",
      code: "DATABASE_UNAVAILABLE"
    });
    return true;
  };

  app.get("/api/health", (_req, res) => {
    res.json({ ok: true });
  });

  app.post("/api/admin/login", (req, res) => {
    const result = adminAuth.login(req.body?.password, req.ip || "local");
    if (!result.ok) {
      return res.status(result.status).json({
        error: result.error,
        code: result.code
      });
    }
    res.setHeader("Set-Cookie", result.cookie);
    res.json({ authenticated: true });
  });

  app.post("/api/admin/logout", (req, res) => {
    res.setHeader("Set-Cookie", adminAuth.logout(req));
    res.status(204).end();
  });

  app.get("/api/admin/status", async (req, res, next) => {
    if (!adminAuth.isAuthenticated(req)) {
      return res.status(401).json({
        error: "Sign in to view the admin status page.",
        code: "ADMIN_AUTH_REQUIRED"
      });
    }
    try {
      const { active, provider } = getProviderConfig(config);
      const database =
        mongoose.connection.readyState === 1 ? "connected" :
        mongoose.connection.readyState === 2 ? "connecting" : "disconnected";
      const usage = !usageGuard
        ? { requests: 0, limit: config.llm.monthly_request_limit, unavailable: true }
        : projectModel === Project && database !== "connected"
          ? {
              requests: 0,
              limit: config.llm.monthly_request_limit,
              unavailable: true
            }
          : await usageGuard.status(active, provider.model);
      res.json({
        api: "running",
        database,
        provider: active,
        model: provider.model,
        providerConfigured: Boolean(process.env[provider.envKey]),
        githubConfigured: Boolean(process.env.GITHUB_TOKEN),
        mongodbConfigured: Boolean(process.env.MONGODB_URI),
        usage
      });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/admin/database/reconnect", async (req, res) => {
    if (!adminAuth.isAuthenticated(req)) {
      return res.status(401).json({
        error: "Sign in to reconnect MongoDB.",
        code: "ADMIN_AUTH_REQUIRED"
      });
    }
    if (!reconnectDatabase) {
      return res.status(503).json({
        error: "Manual MongoDB reconnection is unavailable.",
        code: "DATABASE_RECONNECT_UNAVAILABLE"
      });
    }
    try {
      await reconnectDatabase();
      res.json({ database: "connected" });
    } catch (error) {
      res.status(503).json({
        error: error.message || "MongoDB reconnection failed.",
        code: "DATABASE_RECONNECT_FAILED"
      });
    }
  });

  app.get("/api/settings/status", (_req, res) => {
    res.status(404).json({
      error: "This status route has moved to the password-protected admin page.",
      code: "ADMIN_ROUTE_REQUIRED"
    });
  });

  app.get("/api/config", async (_req, res, next) => {
    try {
      res.json({ content: await fs.readFile(configFilePath, "utf8") });
    } catch (error) {
      next(error);
    }
  });

  app.put("/api/config", async (req, res, next) => {
    try {
      const content = req.body?.content;
      if (typeof content !== "string" || content.length > 65_536) {
        throw new SettingsApiError("Config must be text no larger than 64 KB.");
      }
      let updatedConfig;
      try {
        updatedConfig = YAML.parse(content);
      } catch (error) {
        throw new SettingsApiError(`Config YAML is invalid: ${error.message}`);
      }
      validateConfig(updatedConfig);
      await fs.writeFile(configFilePath, content, "utf8");
      for (const key of Object.keys(config)) delete config[key];
      Object.assign(config, updatedConfig);
      if (usageGuard) usageGuard.limit = updatedConfig.llm.monthly_request_limit;
      res.json({ saved: true });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/projects", async (_req, res, next) => {
    if (requireDatabase(res)) return;
    try {
      const projects = await projectModel.find({})
        .select("repoUrl repository.name repository.fullName repository.description repository.isPrivate status currentStep updatedAt pipeline.phase pipeline.message")
        .sort({ updatedAt: -1 })
        .limit(100)
        .lean();
      res.json({ projects });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/projects", async (req, res, next) => {
    if (requireDatabase(res)) return;
    try {
      const repoUrl = req.body?.repoUrl;
      if (typeof repoUrl !== "string" || !repoUrl.trim()) {
        throw new ProjectApiError("Paste a GitHub repository URL to get started.");
      }
      const repository = await githubReader(repoUrl.trim());
      const project = await projectModel.create({
        repoUrl: repository.htmlUrl,
        repository,
        contribution: {},
        status: "draft",
        currentStep: 1,
        pipeline: {
          phase: "review",
          message: "Repository information loaded. Review the project details.",
          completed: 0,
          total: 3
        }
      });
      res.status(201).json({ project: plainDocument(project) });
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/projects/:id/generate-contribution", async (req, res, next) => {
    if (requireDatabase(res)) return;
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        throw new ProjectApiError("Project not found.", 404, "PROJECT_NOT_FOUND");
      }
      const project = await projectModel.findById(req.params.id);
      if (!project) {
        throw new ProjectApiError("Project not found.", 404, "PROJECT_NOT_FOUND");
      }
      if (!["draft", "failed"].includes(project.status)) {
        throw new ProjectApiError("Only draft projects can receive contribution suggestions.", 409, "PROJECT_LOCKED");
      }
      if (!usageGuard) {
        throw new LlmError("Usage guard is not initialized.", {
          status: 503,
          code: "DATABASE_UNAVAILABLE"
        });
      }

      const { active, provider } = getProviderConfig(config);
      const reservation = await usageGuard.reserve(active, provider.model);
      if (!reservation.ok) {
        return res.status(429).json({
          error: "Monthly request limit reached. Contribution suggestions are paused until next month.",
          code: "MONTHLY_LIMIT",
          usage: reservation.status
        });
      }

      const payload = projectAiPayload(plainDocument(project));
      const result = await chat({
        config,
        temperature: 0.2,
        maxTokens: 1000,
        messages: [
          {
            role: "system",
            content: "Draft editable contribution suggestions for a CV using only supplied repository facts. Suggest a broad role based on the evidenced stack; prefix any inferred role with 'Suggested: '. For details, summarize evidenced project features as a starting point, and prefix wording about personal ownership with 'Draft to verify: ' unless the contribution answers establish it. Never invent features, metrics, results, or personal actions. Leave results empty unless the contribution answers state them. Return only a JSON object with string fields role, details, and results. The user will review and edit every suggestion."
          },
          {
            role: "user",
            content: `Project: ${project.repository?.fullName || project.repository?.name || "Untitled project"}\nRepository context:\n${JSON.stringify(payload)}`
          }
        ]
      });
      await usageGuard.addTokens(active, provider.model, result.usage?.total_tokens || 0);

      let suggestion;
      try {
        const content = result.content.trim()
          .replace(/^```(?:json)?\s*/i, "")
          .replace(/\s*```$/, "");
        suggestion = JSON.parse(content);
      } catch {
        throw new ProjectApiError("The AI returned an unreadable contribution draft. Please retry.", 502, "INVALID_AI_RESPONSE");
      }
      const fields = { role: 160, details: 4000, results: 2000 };
      if (!suggestion || typeof suggestion !== "object" || Array.isArray(suggestion) ||
        Object.entries(fields).some(([field, maximum]) =>
          typeof suggestion[field] !== "string" || suggestion[field].length > maximum
        )) {
        throw new ProjectApiError("The AI returned an invalid contribution draft. Please retry.", 502, "INVALID_AI_RESPONSE");
      }
      res.json({
        contribution: Object.fromEntries(
          Object.keys(fields).map((field) => [field, suggestion[field].trim()])
        )
      });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/projects/:id/events", async (req, res, next) => {
    if (requireDatabase(res)) return;
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        throw new ProjectApiError("Project not found.", 404, "PROJECT_NOT_FOUND");
      }
      const project = await projectModel.findById(req.params.id);
      if (!project) {
        throw new ProjectApiError("Project not found.", 404, "PROJECT_NOT_FOUND");
      }
      const pipeline = project.pipeline?.toObject?.() || project.pipeline || {};
      projectEvents.subscribe(
        String(project._id),
        req,
        res,
        {
          projectId: String(project._id),
          status: project.status,
          ...pipeline
        }
      );
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/projects/:id", async (req, res, next) => {
    if (requireDatabase(res)) return;
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        throw new ProjectApiError("Project not found.", 404, "PROJECT_NOT_FOUND");
      }
      const project = await projectModel.findById(req.params.id);
      if (!project) {
        throw new ProjectApiError("Project not found.", 404, "PROJECT_NOT_FOUND");
      }
      res.json({ project: plainDocument(project) });
    } catch (error) {
      next(error);
    }
  });

  app.put("/api/projects/:id", async (req, res, next) => {
    if (requireDatabase(res)) return;
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        throw new ProjectApiError("Project not found.", 404, "PROJECT_NOT_FOUND");
      }
      const project = await projectModel.findById(req.params.id);
      if (!project) {
        throw new ProjectApiError("Project not found.", 404, "PROJECT_NOT_FOUND");
      }
      if (["finalizing", "finalized"].includes(project.status)) {
        throw new ProjectApiError(
          "This project is already finalized and cannot be edited.",
          409,
          "PROJECT_LOCKED"
        );
      }

      const body = req.body || {};
      if (body.contribution !== undefined) {
        project.contribution = cleanContribution(body.contribution, project.contribution);
      }
      if (body.tags !== undefined) {
        if (!Array.isArray(body.tags) || body.tags.length > 12 ||
          body.tags.some((tag) => typeof tag !== "string" || tag.length > 40)) {
          throw new ProjectApiError("Add up to 12 text tags.");
        }
        project.tags = [...new Set(body.tags.map((tag) => tag.trim()).filter(Boolean))];
      }
      if (body.selectedOutputs !== undefined) {
        if (!Array.isArray(body.selectedOutputs) ||
          body.selectedOutputs.some((item) => !["cv", "linkedin"].includes(item))) {
          throw new ProjectApiError("Choose CV, LinkedIn, or both as project outputs.");
        }
        project.selectedOutputs = [...new Set(body.selectedOutputs)];
      }
      if (body.aiContext !== undefined) {
        const fields = [
          "readme",
          "fileTree",
          "languages",
          "commitMessages",
          "contributionAnswers"
        ];
        if (!body.aiContext || typeof body.aiContext !== "object" || Array.isArray(body.aiContext) ||
          Object.keys(body.aiContext).some((key) => !fields.includes(key)) ||
          Object.values(body.aiContext).some((value) => typeof value !== "boolean")) {
          throw new ProjectApiError("AI preview choices must be on/off for the listed data types.");
        }
        project.aiContext = { ...project.aiContext, ...body.aiContext };
      }
      if (body.currentStep !== undefined) {
        if (!Number.isInteger(body.currentStep) || body.currentStep < 0 || body.currentStep > 4) {
          throw new ProjectApiError("Project step is invalid.");
        }
        project.currentStep = body.currentStep;
      }
      await project.save();
      res.json({ project: plainDocument(project) });
    } catch (error) {
      next(error);
    }
  });

  app.delete("/api/projects/:id", async (req, res, next) => {
    if (requireDatabase(res)) return;
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        throw new ProjectApiError("Project not found.", 404, "PROJECT_NOT_FOUND");
      }
      const project = await projectModel.findById(req.params.id);
      if (!project) {
        throw new ProjectApiError("Project not found.", 404, "PROJECT_NOT_FOUND");
      }
      if (project.status === "finalizing") {
        throw new ProjectApiError("Wait for finalization to finish before deleting this project.", 409, "PROJECT_LOCKED");
      }
      await project.deleteOne();
      res.status(204).end();
    } catch (error) {
      next(error);
    }
  });

  app.post("/api/projects/:id/finalize", async (req, res, next) => {
    if (requireDatabase(res)) return;
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        throw new ProjectApiError("Project not found.", 404, "PROJECT_NOT_FOUND");
      }
      const project = await projectModel.findById(req.params.id);
      if (!project) {
        throw new ProjectApiError("Project not found.", 404, "PROJECT_NOT_FOUND");
      }
      if (["finalizing", "finalized"].includes(project.status)) {
        throw new ProjectApiError("This project has already been finalized.", 409, "ALREADY_FINALIZED");
      }
      if (!project.contribution?.role || !project.contribution?.details ||
        !["solo", "team"].includes(project.contribution?.isTeam)) {
        throw new ProjectApiError(
          "Add your role, personal contribution, and team/solo status before finalizing.",
          400,
          "CONTRIBUTION_INCOMPLETE"
        );
      }
      if (!Array.isArray(project.selectedOutputs) || project.selectedOutputs.length === 0) {
        throw new ProjectApiError("Choose at least one output before finalizing.");
      }

      project.status = "finalizing";
      project.currentStep = 4;
      project.pipeline = {
        phase: "starting",
        message: "Starting project finalization checks.",
        completed: 0,
        total: 3,
        updatedAt: new Date()
      };
      await project.save();
      projectEvents.publish(String(project._id), {
        projectId: String(project._id),
        status: project.status,
        ...(plainDocument(project.pipeline) || {})
      });
      startProjectPipeline(String(project._id), {
        ProjectModel: projectModel,
        eventHub: projectEvents
      });
      res.status(202).json({ project: plainDocument(project) });
    } catch (error) {
      next(error);
    }
  });

  app.get("/api/usage", async (_req, res, next) => {
    if (!adminAuth.isAuthenticated(_req)) {
      return res.status(401).json({
        error: "Sign in to view usage details.",
        code: "ADMIN_AUTH_REQUIRED"
      });
    }
    try {
      if (!usageGuard) return res.json({ blocked: false, requests: 0, limit: config.llm.monthly_request_limit });
      if (projectModel === Project && mongoose.connection.readyState !== 1) {
        return res.json({
          blocked: false,
          unavailable: true,
          requests: 0,
          limit: config.llm.monthly_request_limit
        });
      }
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
      if (projectModel === Project && mongoose.connection.readyState !== 1) {
        throw new LlmError("MongoDB is not connected. Cloud requests are paused until it reconnects.", {
          status: 503,
          code: "DATABASE_UNAVAILABLE"
        });
      }

      const reserve = await usageGuard.reserve(active, provider.model);
      if (!reserve.ok) {
        return res.status(429).json({
          error: "Monthly request limit reached. Cloud requests are paused until next month.",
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
  app.use("/api/cv", createCvRouter({ projectModel, config, usageGuard, chat }));
  app.use("/api/posts", createPostsRouter({
    config,
    usageGuard,
    chat,
    projectModel,
    draftModel
  }));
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
    if (error instanceof ProjectApiError || error instanceof GitHubError) {
      return res.status(error.status).json({
        error: error.message,
        code: error.code
      });
    }
    if (error instanceof SettingsApiError) {
      return res.status(error.status).json({
        error: error.message,
        code: "INVALID_CONFIG"
      });
    }
    console.error("Unhandled API error:", error instanceof Error ? error.message : "Unknown error");
    res.status(500).json({
      error: "An unexpected problem occurred. Check the server log for details.",
      code: "INTERNAL_ERROR"
    });
  });

  return app;
}

