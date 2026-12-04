import express from "express";
import { createHash } from "node:crypto";
import { readFile } from "node:fs/promises";
import mongoose from "mongoose";
import PDFDocument from "pdfkit";
import { fileURLToPath } from "node:url";
import Project from "../models/Project.js";
import Proposal from "../models/Proposal.js";
import CvVersion from "../models/CvVersion.js";
import { BASE_CV_PROJECTS } from "../data/baseCv.js";
import { getProviderConfig, LlmError } from "../services/llm.js";
import { buildPrivacyPayload } from "../services/privacy.js";
import { checkClaims } from "../services/factCheck.js";
import { findCyberGap, proposeSwap, scoreEntry } from "../services/fitScore.js";
import { diffLines } from "../services/diff.js";
import { loadConfig } from "../config.js";

class CvApiError extends Error {
  constructor(message, status = 400, code = "CV_ERROR") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const plain = (doc) => (doc?.toObject ? doc.toObject() : doc);
const EMPHASES = ["software", "cyber"];
const CV_PROFILE_PATH = fileURLToPath(new URL("../../data/cv-profile.json", import.meta.url));

async function loadCvProfile(profilePath = CV_PROFILE_PATH) {
  let contents;
  try {
    contents = await readFile(profilePath, "utf8");
  } catch (error) {
    if (error.code === "ENOENT") {
      throw new CvApiError(
        "CV details are missing. Copy server/data/cv-profile.example.json to data/cv-profile.json and fill it in.",
        400,
        "CV_PROFILE_MISSING"
      );
    }
    throw error;
  }

  let profile;
  try {
    profile = JSON.parse(contents);
  } catch {
    throw new CvApiError("data/cv-profile.json must contain valid JSON.", 400, "CV_PROFILE_INVALID");
  }
  if (!profile || typeof profile !== "object" || Array.isArray(profile)) {
    throw new CvApiError("data/cv-profile.json must contain a JSON object.", 400, "CV_PROFILE_INVALID");
  }
  return profile;
}

function buildCvPdf(profile, entries) {
  return new Promise((resolve, reject) => {
    const document = new PDFDocument({ size: "LETTER", margin: 48, compress: false });
    const chunks = [];
    document.on("data", (chunk) => chunks.push(chunk));
    document.on("end", () => resolve(Buffer.concat(chunks)));
    document.on("error", reject);

    document
      .font("Helvetica-Bold")
      .fontSize(23)
      .fillColor("#10243a")
      .text(profile.name || "Curriculum Vitae", { align: "center" });

    const contact = [profile.email, profile.phone, profile.linkedin].filter(Boolean).join("  |  ");
    if (contact) {
      document.font("Helvetica").fontSize(9).fillColor("#526477").text(contact, { align: "center" });
    }
    document.moveDown(0.35);
    document.moveTo(document.page.margins.left, document.y)
      .lineTo(document.page.width - document.page.margins.right, document.y)
      .strokeColor("#0f766e")
      .lineWidth(1.5)
      .stroke();

    const sectionHeading = (title) => {
      document.moveDown(0.65);
      document.font("Helvetica-Bold").fontSize(11).fillColor("#0f766e")
        .text(title.toUpperCase(), { characterSpacing: 0.4 });
      document.moveTo(document.page.margins.left, document.y + 2)
        .lineTo(document.page.width - document.page.margins.right, document.y + 2)
        .strokeColor("#cbd5e1")
        .lineWidth(0.6)
        .stroke();
      document.moveDown(0.35);
    };

    if (profile.summary) {
      sectionHeading("Professional Summary");
      document.font("Helvetica").fontSize(9.5).fillColor("#253449").text(profile.summary, { lineGap: 2 });
    }

    if (Array.isArray(profile.education) && profile.education.length) {
      sectionHeading("Education");
      for (const education of profile.education) {
        document.font("Helvetica-Bold").fontSize(10).fillColor("#10243a")
          .text(education.institution || "");
        const degreeLine = [education.degree, education.expected].filter(Boolean).join("  |  ");
        if (degreeLine) {
          document.font("Helvetica").fontSize(9.5).fillColor("#253449").text(degreeLine);
        }
        if (education.location) {
          document.font("Helvetica-Oblique").fontSize(9).fillColor("#526477").text(education.location);
        }
        if (education.concentrations?.length) {
          document.font("Helvetica").fontSize(9).fillColor("#253449")
            .text(`Concentrations: ${education.concentrations.join(", ")}`);
        }
        if (education.coursework?.length) {
          document.font("Helvetica").fontSize(9).fillColor("#253449")
            .text(`Relevant Coursework: ${education.coursework.join(", ")}`);
        }
        document.moveDown(0.3);
      }
    }

    sectionHeading("Projects");

    if (entries.length === 0) {
      document.font("Helvetica").fontSize(10).fillColor("#1f2937")
        .text("No projects are currently selected for this CV.");
    }

    const pageBreakAfter = entries.length >= 3 ? Math.ceil(entries.length / 2) : -1;
    for (const [index, entry] of entries.entries()) {
      if (index === pageBreakAfter) {
        document.addPage();
        document.font("Helvetica").fontSize(8).fillColor("#526477")
          .text(`${profile.name || "Curriculum Vitae"} | Continued`, { align: "right" });
        sectionHeading("Projects (continued)");
      }
      document.font("Helvetica-Bold").fontSize(10).fillColor("#10243a").text(entry.name || "Project");
      const skills = entry.pdfTechnologies?.length
        ? entry.pdfTechnologies
        : [...new Set([...(entry.languages || []), ...(entry.tags || [])])];
      if (skills.length) {
        document.font("Helvetica-Oblique").fontSize(8.5).fillColor("#526477")
          .text(skills.join(", "));
      }
      if (entry.contribution?.role) {
        document.moveDown(0.15);
        document.font("Helvetica-Bold").fontSize(9).fillColor("#253449")
          .text(`Role: ${entry.contribution.role}`);
      }
      let bullets = Array.isArray(entry.bullets) ? entry.bullets : [];
      if (!bullets.length) {
        bullets = [entry.contribution?.details, entry.contribution?.results].filter(Boolean);
      }
      if (!bullets.length && entry.text) {
        const text = entry.text.trim();
        bullets = [text.length > 650 ? `${text.slice(0, 647).trimEnd()}...` : text];
      }
      for (const bullet of bullets) {
        document.font("Helvetica").fontSize(9).fillColor("#253449")
          .text(`• ${bullet}`, { indent: 10, hanging: 3, lineGap: 1 });
      }
      document.moveDown(0.45);
    }

    const skills = Array.isArray(profile.skills)
      ? profile.skills.filter((skill) => skill.category && skill.items?.length)
      : [];
    if (skills.length) {
      sectionHeading("Technical Skills");
      for (const skill of skills) {
        document.font("Helvetica-Bold").fontSize(9).fillColor("#253449")
          .text(`${skill.category}: `, { continued: true });
        document.font("Helvetica").fontSize(9).fillColor("#253449").text(skill.items.join(", "));
      }
    }

    const languages = Array.isArray(profile.languages)
      ? profile.languages.filter((language) => language.name && language.level)
      : [];
    if (languages.length) {
      sectionHeading("Languages");
      document.font("Helvetica").fontSize(9).fillColor("#253449")
        .text(languages.map((language) => `${language.name} - ${language.level}`).join("  |  "));
    }

    document.end();
  });
}

function contributionAnswers(project) {
  const contribution = plain(project?.contribution) || {};
  return {
    role: contribution.role || "",
    isTeam: contribution.isTeam || "",
    details: contribution.details || "",
    results: contribution.results || ""
  };
}

function rewritePayload(entry, project) {
  const repository = project?.repository || {};
  return buildPrivacyPayload({
    readme: [
      repository.description ? `Repository description:\n${repository.description}` : "",
      repository.readme || "",
      !project && entry.text ? `CV project summary:\n${entry.text}` : ""
    ].filter(Boolean).join("\n\n"),
    fileTree: repository.fileTree || [],
    languages: repository.languages || Object.fromEntries((entry.languages || []).map((name) => [name, 1])),
    commitMessages: repository.commitMessages || [],
    contributionAnswers: contributionAnswers(project),
    include: project?.aiContext
  });
}

function rewriteMessages(entry, payload) {
  return [
    {
      role: "system",
      content: "Rewrite CV project bullets using only supplied project facts and contribution answers. Preserve the user's actual role and ownership; do not infer personal actions from repository features. Never invent outcomes, metrics, technologies, or collaborators. Return only a JSON object with a bullets array of 1 to 8 concise strings, each under 500 characters."
    },
    {
      role: "user",
      content: JSON.stringify({
        project: entry.name,
        existingBullets: entry.bullets || [],
        facts: payload
      })
    }
  ];
}

function promptFingerprint(messages) {
  return createHash("sha256").update(JSON.stringify(messages)).digest("hex");
}

function parseBullets(content) {
  const unwrapped = String(content || "").trim()
    .replace(/^```(?:json)?\s*/i, "")
    .replace(/\s*```$/, "");
  let parsed;
  try {
    parsed = JSON.parse(unwrapped);
  } catch {
    throw new CvApiError("The AI returned an unreadable CV rewrite. Please retry.", 502, "INVALID_AI_RESPONSE");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed) ||
    !Array.isArray(parsed.bullets) || parsed.bullets.length < 1 || parsed.bullets.length > 8 ||
    parsed.bullets.some((bullet) => typeof bullet !== "string" || !bullet.trim() || bullet.length > 500)) {
    throw new CvApiError("The AI returned invalid CV bullets. Please retry.", 502, "INVALID_AI_RESPONSE");
  }
  return parsed.bullets.map((bullet) => bullet.trim());
}

function factCheckBullets(bullets, payload) {
  return checkClaims({
    bullets,
    sources: {
      readme: payload.readme,
      fileTree: payload.fileTree,
      languages: payload.languages,
      commitMessages: payload.commitMessages,
      contribution: payload.contributionAnswers
    }
  });
}

export function projectToEntry(project) {
  const repo = project.repository || {};
  const contribution = project.contribution || {};
  return {
    id: String(project._id),
    name: repo.name || repo.fullName || "Untitled project",
    tags: project.tags || [],
    languages: Object.keys(repo.languages || {}),
    text: [repo.description, repo.readme].filter(Boolean).join("\n").slice(0, 2000),
    contribution: {
      role: contribution.role || "",
      details: contribution.details || "",
      results: contribution.results || ""
    },
    onCv: false
  };
}

export function createCvRouter({
  projectModel = Project,
  proposalModel = Proposal,
  versionModel = CvVersion,
  cvProfileProvider = () => loadCvProfile(),
  config = loadConfig(),
  usageGuard,
  chat
} = {}) {
  const router = express.Router();
  const usingRealModels = projectModel === Project;

  router.use((_req, res, next) => {
    if (usingRealModels && mongoose.connection.readyState !== 1) {
      return res.status(503).json({
        error: "MongoDB is not connected. Check MONGODB_URI and try again.",
        code: "DATABASE_UNAVAILABLE"
      });
    }
    next();
  });

  const emphasisOf = (value) => {
    const emphasis = value || "software";
    if (!EMPHASES.includes(emphasis)) throw new CvApiError("Emphasis must be software or cyber.");
    return emphasis;
  };

  async function currentVersion() {
    const rows = await versionModel.find({}).sort({ createdAt: -1 }).limit(1).lean();
    return rows[0] || null;
  }

  async function currentEntries() {
    const version = await currentVersion();
    return version ? version.entries : BASE_CV_PROJECTS;
  }

  async function rewriteTarget(id) {
    const entries = await currentEntries();
    const entry = entries.find((candidate) => candidate.id === id);
    if (!entry) throw new CvApiError("This project is not on the current CV.", 404, "CV_PROJECT_NOT_FOUND");
    const project = mongoose.isValidObjectId(id)
      ? plain(await projectModel.findById(id))
      : null;
    return { entries, entry, project, payload: rewritePayload(entry, project) };
  }

  router.get("/base", async (req, res, next) => {
    try {
      const emphasis = emphasisOf(req.query.emphasis);
      const entries = await currentEntries();
      res.json({
        emphasis,
        cyberGap: findCyberGap(entries),
        projects: entries.map((entry) => {
          const { score, reasons } = scoreEntry(entry, emphasis);
          return { id: entry.id, name: entry.name, score, reasons };
        })
      });
    } catch (error) { next(error); }
  });

  router.get("/projects/:id/rewrite-preview", async (req, res, next) => {
    try {
      const { entry, payload } = await rewriteTarget(req.params.id);
      const messages = rewriteMessages(entry, payload);
      res.json({
        projectId: entry.id,
        projectName: entry.name,
        currentBullets: entry.bullets || [],
        messages,
        fingerprint: promptFingerprint(messages)
      });
    } catch (error) { next(error); }
  });

  router.post("/projects/:id/rewrite", async (req, res, next) => {
    try {
      if (req.body?.previewReviewed !== true) {
        throw new CvApiError("Review the exact AI input before rewriting this CV entry.", 400, "PRIVACY_REVIEW_REQUIRED");
      }
      if (!usageGuard) {
        throw new LlmError("Usage guard is not initialized.", { status: 503, code: "DATABASE_UNAVAILABLE" });
      }
      if (!chat) {
        throw new LlmError("The AI provider is not initialized.", { status: 503, code: "LLM_UNAVAILABLE" });
      }
      const { entry, payload } = await rewriteTarget(req.params.id);
      const messages = rewriteMessages(entry, payload);
      if (typeof req.body?.previewFingerprint !== "string" ||
        req.body.previewFingerprint !== promptFingerprint(messages)) {
        throw new CvApiError("The project data changed after preview. Review the updated AI input before rewriting.", 409, "STALE_PREVIEW");
      }
      const { active, provider } = getProviderConfig(config);
      const reservation = await usageGuard.reserve(active, provider.model);
      if (!reservation.ok) {
        return res.status(429).json({
          error: "Monthly request limit reached. CV rewriting is paused until next month.",
          code: "MONTHLY_LIMIT",
          usage: reservation.status
        });
      }
      const result = await chat({
        config,
        temperature: 0.3,
        maxTokens: 1100,
        messages
      });
      await usageGuard.addTokens(active, provider.model, result.usage?.total_tokens || 0);
      const bullets = parseBullets(result.content);
      res.json({
        projectId: entry.id,
        bullets,
        factCheck: factCheckBullets(bullets, payload),
        usage: reservation.status
      });
    } catch (error) { next(error); }
  });

  router.post("/projects/:id/rewrite/check", async (req, res, next) => {
    try {
      const { payload } = await rewriteTarget(req.params.id);
      const bullets = req.body?.bullets;
      if (!Array.isArray(bullets) || bullets.length < 1 || bullets.length > 8 ||
        bullets.some((bullet) => typeof bullet !== "string" || !bullet.trim() || bullet.length > 500)) {
        throw new CvApiError("Provide 1 to 8 non-empty CV bullets, each no longer than 500 characters.");
      }
      res.json({ factCheck: factCheckBullets(bullets.map((bullet) => bullet.trim()), payload) });
    } catch (error) { next(error); }
  });

  router.post("/projects/:id/rewrite/apply", async (req, res, next) => {
    try {
      if (req.body?.reviewed !== true) {
        throw new CvApiError("Review the rewritten bullets before applying them.", 400, "REVIEW_REQUIRED");
      }
      const { entries, entry, payload } = await rewriteTarget(req.params.id);
      if (!Array.isArray(req.body?.expectedBullets) ||
        JSON.stringify(req.body.expectedBullets) !== JSON.stringify(entry.bullets || [])) {
        throw new CvApiError("This CV entry changed after preview. Review the current entry and rewrite again.", 409, "STALE_CV_ENTRY");
      }
      const bullets = req.body?.bullets;
      if (!Array.isArray(bullets) || bullets.length < 1 || bullets.length > 8 ||
        bullets.some((bullet) => typeof bullet !== "string" || !bullet.trim() || bullet.length > 500)) {
        throw new CvApiError("Provide 1 to 8 non-empty CV bullets, each no longer than 500 characters.");
      }
      const normalizedBullets = bullets.map((bullet) => bullet.trim());
      const factCheck = factCheckBullets(normalizedBullets, payload);
      if (!factCheck.ok) {
        return res.status(409).json({
          error: "Resolve unsupported numbers or technologies before saving these CV bullets.",
          code: "UNSUPPORTED_CLAIMS",
          factCheck
        });
      }
      const next = entries.map((candidate) => candidate.id === entry.id
        ? { ...candidate, bullets: normalizedBullets }
        : candidate);
      const previousVersion = await currentVersion();
      const version = await versionModel.create({
        label: `Revised bullets: ${entry.name}`,
        emphasis: emphasisOf(previousVersion?.emphasis),
        entries: next,
        projectIds: next.map((candidate) => candidate.id),
        diffFromPrevious: [
          { type: "add", text: `Updated bullets: ${entry.name}` },
          { type: "remove", text: `Previous bullets: ${entry.name}` }
        ]
      });
      res.json({ version: plain(version), bullets: normalizedBullets, factCheck });
    } catch (error) { next(error); }
  });

  router.get("/proposals", async (_req, res, next) => {
    try {
      const proposals = await proposalModel.find({}).sort({ createdAt: -1 }).limit(50).lean();
      res.json({ proposals });
    } catch (error) { next(error); }
  });

  router.get("/versions", async (_req, res, next) => {
    try {
      const versions = await versionModel.find({}).sort({ createdAt: -1 }).limit(50).lean();
      res.json({ versions });
    } catch (error) { next(error); }
  });

  router.get("/download", async (_req, res, next) => {
    try {
      const entries = await currentEntries();
      const baseEntries = new Map(BASE_CV_PROJECTS.map((entry) => [entry.id, entry]));
      const completeEntries = entries.map((entry) => ({
        ...baseEntries.get(entry.id),
        ...entry,
        bullets: entry.bullets || baseEntries.get(entry.id)?.bullets,
        pdfTechnologies: entry.pdfTechnologies || baseEntries.get(entry.id)?.pdfTechnologies
      }));
      const pdf = await buildCvPdf(await cvProfileProvider(), completeEntries);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", 'attachment; filename="career-cv.pdf"');
      res.send(pdf);
    } catch (error) { next(error); }
  });

  router.get("/preview", async (_req, res, next) => {
    try {
      const entries = await currentEntries();
      const baseEntries = new Map(BASE_CV_PROJECTS.map((entry) => [entry.id, entry]));
      const completeEntries = entries.map((entry) => ({
        ...baseEntries.get(entry.id),
        ...entry,
        bullets: entry.bullets || baseEntries.get(entry.id)?.bullets,
        pdfTechnologies: entry.pdfTechnologies || baseEntries.get(entry.id)?.pdfTechnologies
      }));
      const pdf = await buildCvPdf(await cvProfileProvider(), completeEntries);
      res.setHeader("Content-Type", "application/pdf");
      res.setHeader("Content-Disposition", 'inline; filename="career-cv.pdf"');
      res.send(pdf);
    } catch (error) { next(error); }
  });

  router.post("/versions/:id/revert", async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        throw new CvApiError("CV version not found.", 404, "CV_VERSION_NOT_FOUND");
      }
      const target = await versionModel.findById(req.params.id);
      if (!target) throw new CvApiError("CV version not found.", 404, "CV_VERSION_NOT_FOUND");
      const restored = plain(target);
      if (!Array.isArray(restored.entries)) {
        throw new CvApiError("This CV version cannot be restored.", 400, "INVALID_CV_VERSION");
      }

      const current = await currentVersion();
      if (current && String(current._id) === String(restored._id)) {
        return res.json({ version: plain(current), unchanged: true });
      }
      const previousEntries = await currentEntries();
      const entries = restored.entries.map((entry) => ({ ...entry }));
      const version = await versionModel.create({
        label: `Reverted to ${restored.label}`,
        emphasis: emphasisOf(restored.emphasis),
        entries,
        projectIds: entries.map((entry) => entry.id),
        diffFromPrevious: diffLines(
          previousEntries.map((entry) => entry.name),
          entries.map((entry) => entry.name)
        )
      });
      res.json({ version: plain(version), projects: entries });
    } catch (error) { next(error); }
  });

  router.put("/projects/:id", async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) {
        throw new CvApiError("Project not found.", 404, "PROJECT_NOT_FOUND");
      }
      if (typeof req.body?.included !== "boolean") {
        throw new CvApiError("Choose whether the project should be on your CV.");
      }
      const project = await projectModel.findById(req.params.id);
      if (!project) throw new CvApiError("Project not found.", 404, "PROJECT_NOT_FOUND");
      if (project.status !== "finalized") {
        throw new CvApiError("Finalize the project before adding it to your CV.", 400, "PROJECT_NOT_FINALIZED");
      }

      const entries = await currentEntries();
      const id = String(project._id);
      const isIncluded = entries.some((entry) => entry.id === id);
      if (isIncluded === req.body.included) {
        return res.json({ included: isIncluded, projects: entries });
      }

      const next = req.body.included
        ? [...entries, { ...projectToEntry(plain(project)), onCv: true }]
        : entries.filter((entry) => entry.id !== id);
      const previousVersion = await currentVersion();
      const version = await versionModel.create({
        label: `CV ${new Date().toISOString().slice(0, 10)}`,
        emphasis: emphasisOf(req.body.emphasis || previousVersion?.emphasis),
        entries: next,
        projectIds: next.map((entry) => entry.id),
        diffFromPrevious: diffLines(entries.map((entry) => entry.name), next.map((entry) => entry.name))
      });
      res.json({ included: req.body.included, projects: next, version: plain(version) });
    } catch (error) { next(error); }
  });

  router.post("/proposals", async (req, res, next) => {
    try {
      const emphasis = emphasisOf(req.body?.emphasis);
      const projectId = req.body?.projectId;
      if (!mongoose.isValidObjectId(projectId)) throw new CvApiError("Project not found.", 404, "PROJECT_NOT_FOUND");
      const project = await projectModel.findById(projectId);
      if (!project) throw new CvApiError("Project not found.", 404, "PROJECT_NOT_FOUND");
      if (project.status !== "finalized") {
        throw new CvApiError("Finalize the project before checking its CV fit.", 400, "PROJECT_NOT_FINALIZED");
      }
      const entries = await currentEntries();
      if (entries.some((entry) => entry.id === String(project._id))) {
        throw new CvApiError("This project is already on your CV.", 409, "ALREADY_ON_CV");
      }
      const candidate = projectToEntry(plain(project));
      const evaluation = proposeSwap({ candidate, entries, emphasis });
      let proposal = null;
      if (evaluation.shouldSwap) {
        proposal = plain(await proposalModel.create({
          emphasis,
          projectInId: candidate.id,
          projectOutId: evaluation.out.id,
          fitScore: evaluation.candidate.score,
          reasons: evaluation.candidate.reasons,
          summary: evaluation.summary,
          candidate
        }));
      }
      res.status(201).json({ evaluation, proposal });
    } catch (error) { next(error); }
  });

  router.post("/proposals/:id/decision", async (req, res, next) => {
    try {
      if (!mongoose.isValidObjectId(req.params.id)) throw new CvApiError("Proposal not found.", 404, "PROPOSAL_NOT_FOUND");
      const proposal = await proposalModel.findById(req.params.id);
      if (!proposal) throw new CvApiError("Proposal not found.", 404, "PROPOSAL_NOT_FOUND");
      if (proposal.status !== "pending") throw new CvApiError("This proposal was already decided.", 409, "ALREADY_DECIDED");
      const decision = req.body?.decision;
      if (!["approve", "reject"].includes(decision)) throw new CvApiError("Decision must be approve or reject.");

      if (decision === "reject") {
        proposal.status = "rejected";
        await proposal.save();
        return res.json({ proposal: plain(proposal), version: null });
      }

      const entries = await currentEntries();
      const next = entries.filter((entry) => entry.id !== proposal.projectOutId);
      next.push({ ...proposal.candidate, onCv: true });
      const diff = diffLines(entries.map((e) => e.name), next.map((e) => e.name));
      const version = await versionModel.create({
        label: `CV ${new Date().toISOString().slice(0, 10)}`,
        emphasis: proposal.emphasis,
        entries: next,
        projectIds: next.map((entry) => entry.id),
        diffFromPrevious: diff
      });
      proposal.status = "approved";
      await proposal.save();
      res.json({ proposal: plain(proposal), version: plain(version) });
    } catch (error) { next(error); }
  });

  router.use((error, _req, res, next) => {
    if (error instanceof CvApiError) {
      return res.status(error.status).json({ error: error.message, code: error.code });
    }
    if (error instanceof LlmError) {
      return res.status(error.status).json({
        error: error.message,
        code: error.code,
        retryable: error.retryable
      });
    }
    next(error);
  });

  return router;
}
