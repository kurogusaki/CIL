import express from "express";
import mongoose from "mongoose";
import Project from "../models/Project.js";
import Proposal from "../models/Proposal.js";
import CvVersion from "../models/CvVersion.js";
import { BASE_CV_PROJECTS } from "../data/baseCv.js";
import { findCyberGap, proposeSwap, scoreEntry } from "../services/fitScore.js";
import { diffLines } from "../services/diff.js";

class CvApiError extends Error {
  constructor(message, status = 400, code = "CV_ERROR") {
    super(message);
    this.status = status;
    this.code = code;
  }
}

const plain = (doc) => (doc?.toObject ? doc.toObject() : doc);
const EMPHASES = ["software", "cyber"];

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
  versionModel = CvVersion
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
    next(error);
  });

  return router;
}
