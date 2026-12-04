import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import supertest from "supertest";
import { createCvRouter, projectToEntry } from "../server/routes/cv.js";
import { loadConfig } from "../server/config.js";

const PROJECT_ID = "0123456789abcdef01234567";

function extractPdfText(buffer) {
  const contents = buffer.toString("latin1");
  return Array.from(contents.matchAll(/\[((?:.|\r|\n)*?)\]\s*TJ/g))
    .flatMap(([, sequence]) => Array.from(sequence.matchAll(/<([0-9a-f]+)>/gi))
      .map(([, hex]) => Buffer.from(hex, "hex").toString("latin1")))
    .join("");
}

function createTestApp() {
  const project = {
    _id: PROJECT_ID,
    status: "finalized",
    repository: {
      name: "small-demo",
      fullName: "user/small-demo",
      languages: {},
      description: "",
      readme: ""
    },
    contribution: {},
    tags: []
  };
  const versions = [];
  const projectModel = {
    async findById(id) { return id === PROJECT_ID ? project : null; }
  };
  const proposalModel = {};
  const cvProfile = {
    name: "Test Candidate",
    email: "candidate@example.test",
    summary: "A test professional summary.",
    education: [{ institution: "Example University", degree: "BEng", expected: "Expected 2028" }],
    skills: [{ category: "Programming Languages", items: ["JavaScript"] }],
    languages: [{ name: "English", level: "Fluent" }]
  };
  const versionModel = {
    find() {
      return {
        sort() { return this; },
        limit() { return this; },
        async lean() { return versions.slice(0, 1); }
      };
    },
    async findById(id) {
      return versions.find((version) => version._id === id) || null;
    },
    async create(values) {
      const versionId = String(versions.length + 1).padStart(24, "0");
      const version = { _id: versionId, ...values };
      versions.unshift(version);
      return version;
    }
  };
  const app = express();
  app.use(express.json());
  app.use("/api/cv", createCvRouter({
    projectModel,
    proposalModel,
    versionModel,
    cvProfileProvider: async () => cvProfile
  }));
  return app;
}

test("users can add or remove a finalized project from their CV without a fit proposal", async () => {
  const app = createTestApp();
  const added = await supertest(app)
    .put(`/api/cv/projects/${PROJECT_ID}`)
    .send({ included: true });

  assert.equal(added.status, 200);
  assert.equal(added.body.included, true);
  assert.ok(added.body.projects.some((project) => project.id === PROJECT_ID));
  assert.equal(added.body.projects.find((project) => project.id === PROJECT_ID).onCv, true);

  const removed = await supertest(app)
    .put(`/api/cv/projects/${PROJECT_ID}`)
    .send({ included: false });

  assert.equal(removed.status, 200);
  assert.equal(removed.body.included, false);
  assert.equal(removed.body.projects.some((project) => project.id === PROJECT_ID), false);
  const currentCv = await supertest(app).get("/api/cv/base");
  assert.equal(currentCv.body.projects.some((project) => project.id === PROJECT_ID), false);
});

test("users can revert to a prior CV version and download the current CV as a PDF", async () => {
  const app = createTestApp();
  const addProject = await supertest(app)
    .put(`/api/cv/projects/${PROJECT_ID}`)
    .send({ included: true });
  const originalVersionId = addProject.body.version._id;

  await supertest(app)
    .put(`/api/cv/projects/${PROJECT_ID}`)
    .send({ included: false });

  const reverted = await supertest(app)
    .post(`/api/cv/versions/${originalVersionId}/revert`)
    .send({});
  assert.equal(reverted.status, 200);
  assert.ok(reverted.body.projects.some((project) => project.id === PROJECT_ID));

  const currentCv = await supertest(app).get("/api/cv/base");
  assert.ok(currentCv.body.projects.some((project) => project.id === PROJECT_ID));

  const download = await supertest(app).get("/api/cv/download");
  assert.equal(download.status, 200);
  assert.match(download.headers["content-type"], /application\/pdf/);
  assert.match(download.headers["content-disposition"], /career-cv\.pdf/);
  assert.equal(download.body.subarray(0, 5).toString(), "%PDF-");
  const pdfContent = extractPdfText(download.body);
  const pageCount = (download.body.toString("latin1").match(/\/Type\s*\/Page\b/g) || []).length;
  assert.equal(pageCount, 2, "PDF should keep the CV in a readable two-page layout");
  for (const section of [
    "Test Candidate",
    "A test professional summary.",
    "Example University",
    "Operating System Process Scheduler Simulator",
    "Technical Skills",
    "Languages"
  ]) {
    assert.ok(pdfContent.toLowerCase().includes(section.toLowerCase()), `PDF should include ${section}`);
  }
  const preview = await supertest(app).get("/api/cv/preview");
  assert.equal(preview.status, 200);
  assert.match(preview.headers["content-disposition"], /inline/);
  assert.equal(preview.body.subarray(0, 5).toString(), "%PDF-");
});

test("CV rewrites preview privacy-safe input, enforce usage, fact-check, and save only after review", async () => {
  const project = {
    _id: PROJECT_ID,
    status: "finalized",
    aiContext: {
      readme: false,
      fileTree: false,
      languages: true,
      commitMessages: false,
      contributionAnswers: true
    },
    repository: {
      name: "demo",
      fullName: "user/demo",
      description: "Private description",
      readme: "Private README",
      languages: { JavaScript: 100 },
      fileTree: [{ path: "private/source.js", type: "file" }],
      commitMessages: ["Private commit"]
    },
    contribution: { role: "Developer", details: "Built a service.", results: "" },
    tags: []
  };
  const entry = {
    ...projectToEntry(project),
    bullets: ["An existing CV bullet."]
  };
  const versions = [{ _id: "000000000000000000000001", label: "Initial", emphasis: "software", entries: [entry] }];
  let reservations = 0;
  let tokens = 0;
  let providerCalls = 0;
  const projectModel = { async findById(id) { return id === PROJECT_ID ? project : null; } };
  const versionModel = {
    find() {
      return {
        sort() { return this; },
        limit() { return this; },
        async lean() { return versions.slice(0, 1); }
      };
    },
    async create(values) {
      const version = { _id: String(versions.length + 1).padStart(24, "0"), ...values };
      versions.unshift(version);
      return version;
    }
  };
  const app = express();
  app.use(express.json());
  app.use("/api/cv", createCvRouter({
    projectModel,
    proposalModel: {},
    versionModel,
    cvProfileProvider: async () => ({}),
    config: loadConfig(),
    usageGuard: {
      async reserve() {
        reservations += 1;
        return { ok: true, status: { remaining: 9 } };
      },
      async addTokens(_provider, _model, count) { tokens += count; }
    },
    chat: async ({ messages }) => {
      providerCalls += 1;
      const prompt = JSON.parse(messages[1].content);
      assert.equal(prompt.facts.readme, undefined);
      assert.equal(prompt.facts.fileTree, undefined);
      assert.deepEqual(prompt.facts.languages, { JavaScript: 100 });
      return { content: JSON.stringify({ bullets: ["Used JavaScript."] }), usage: { total_tokens: 23 } };
    }
  }));

  const preview = await supertest(app).get(`/api/cv/projects/${PROJECT_ID}/rewrite-preview`);
  assert.equal(preview.status, 200);
  const previewPrompt = JSON.parse(preview.body.messages[1].content);
  assert.equal(previewPrompt.facts.readme, undefined);
  assert.deepEqual(previewPrompt.facts.languages, { JavaScript: 100 });
  assert.deepEqual(preview.body.currentBullets, ["An existing CV bullet."]);
  assert.equal(providerCalls, 0);
  assert.equal(reservations, 0);

  project.repository.languages = { TypeScript: 100 };
  const stalePreview = await supertest(app)
    .post(`/api/cv/projects/${PROJECT_ID}/rewrite`)
    .send({ previewReviewed: true, previewFingerprint: preview.body.fingerprint });
  assert.equal(stalePreview.status, 409);
  assert.equal(stalePreview.body.code, "STALE_PREVIEW");
  assert.equal(reservations, 0);
  project.repository.languages = { JavaScript: 100 };

  const unreviewed = await supertest(app).post(`/api/cv/projects/${PROJECT_ID}/rewrite`).send({});
  assert.equal(unreviewed.status, 400);
  assert.equal(unreviewed.body.code, "PRIVACY_REVIEW_REQUIRED");

  const rewritten = await supertest(app)
    .post(`/api/cv/projects/${PROJECT_ID}/rewrite`)
    .send({ previewReviewed: true, previewFingerprint: preview.body.fingerprint });
  assert.equal(rewritten.status, 200);
  assert.deepEqual(rewritten.body.bullets, ["Used JavaScript."]);
  assert.equal(rewritten.body.factCheck.results[0].status, "supported");
  assert.equal(tokens, 23);

  const rejectedClaims = await supertest(app)
    .post(`/api/cv/projects/${PROJECT_ID}/rewrite/apply`)
    .send({
      reviewed: true,
      expectedBullets: preview.body.currentBullets,
      bullets: ["Used Python."]
    });
  assert.equal(rejectedClaims.status, 409);
  assert.equal(rejectedClaims.body.code, "UNSUPPORTED_CLAIMS");
  assert.equal(versions.length, 1);

  const applied = await supertest(app)
    .post(`/api/cv/projects/${PROJECT_ID}/rewrite/apply`)
    .send({
      reviewed: true,
      expectedBullets: preview.body.currentBullets,
      bullets: ["Used JavaScript."]
    });
  assert.equal(applied.status, 200);
  assert.equal(versions.length, 2);
  assert.deepEqual(versions[0].entries[0].bullets, ["Used JavaScript."]);
  assert.equal(versions[0].diffFromPrevious[0].text, `Updated bullets: ${entry.name}`);
});
