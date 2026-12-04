import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import supertest from "supertest";
import { createCvRouter } from "../server/routes/cv.js";

const PROJECT_ID = "0123456789abcdef01234567";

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
  const versionModel = {
    find() {
      return {
        sort() { return this; },
        limit() { return this; },
        async lean() { return versions.slice(0, 1); }
      };
    },
    async create(values) {
      const version = { _id: `version-${versions.length + 1}`, ...values };
      versions.unshift(version);
      return version;
    }
  };
  const app = express();
  app.use(express.json());
  app.use("/api/cv", createCvRouter({ projectModel, proposalModel, versionModel }));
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
