import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import supertest from "supertest";
import { createCvRouter } from "../server/routes/cv.js";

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
});
