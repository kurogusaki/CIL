import test from "node:test";
import assert from "node:assert/strict";
import supertest from "supertest";
import { createApp } from "../server/app.js";
import { loadConfig } from "../server/config.js";

const ID = "0123456789abcdef01234567";

function fakeProjectModel() {
  const records = new Map();
  return {
    async create(values) {
      const project = {
        _id: ID,
        status: "draft",
        currentStep: 0,
        tags: [],
        selectedOutputs: ["cv", "linkedin"],
        aiContext: {
          readme: true,
          fileTree: true,
          languages: true,
          commitMessages: true,
          contributionAnswers: true
        },
        contribution: { role: "", isTeam: "", details: "", results: "", media: [] },
        pipeline: {},
        ...values,
        async save() {
          records.set(ID, this);
        },
        async deleteOne() {
          records.delete(ID);
        },
        toObject() {
          const { save, deleteOne, toObject, ...document } = this;
          return structuredClone(document);
        }
      };
      records.set(ID, project);
      return project;
    },
    async findById(id) {
      return records.get(id) || null;
    },
    find() {
      return {
        select() { return this; },
        sort() { return this; },
        limit() { return this; },
        async lean() { return [...records.values()]; }
      };
    }
  };
}

function repository() {
  return {
    name: "demo",
    fullName: "user/demo",
    htmlUrl: "https://github.com/user/demo",
    description: "Demo",
    isPrivate: true,
    defaultBranch: "main",
    readme: "# Demo",
    languages: { JavaScript: 100 },
    fileTree: [{ path: "src/index.js", type: "file" }],
    treeTruncated: false,
    commitMessages: ["Add demo"],
    media: { screenshots: ["screens/demo.png"], videos: [] },
    fetchedAt: new Date()
  };
}

test("project draft, contribution, AI preview, and finalization API flow", async () => {
  const projectModel = fakeProjectModel();
  const app = createApp({
    config: loadConfig(),
    projectModel,
    githubReader: async (url) => {
      assert.equal(url, "https://github.com/user/demo");
      return repository();
    }
  });

  const created = await supertest(app)
    .post("/api/projects")
    .send({ repoUrl: "https://github.com/user/demo" });
  assert.equal(created.status, 201);
  assert.equal(created.body.project.status, "draft");
  assert.equal(created.body.project.repository.readme, "# Demo");

  const updated = await supertest(app)
    .put(`/api/projects/${ID}`)
    .send({
      contribution: {
        role: "Backend developer",
        isTeam: "team",
        details: "Implemented the API."
      },
      tags: ["web", "security"],
      selectedOutputs: ["cv"],
      aiContext: { readme: false }
    });
  assert.equal(updated.status, 200);

  const preview = await supertest(app).get(`/api/projects/${ID}/ai-preview`);
  assert.equal(preview.status, 200);
  assert.deepEqual(Object.keys(preview.body.payload).sort(), [
    "commitMessages",
    "contributionAnswers",
    "fileTree",
    "languages"
  ]);
  assert.equal(preview.body.payload.readme, undefined);

  const finalized = await supertest(app).post(`/api/projects/${ID}/finalize`);
  assert.equal(finalized.status, 202);
  assert.equal(finalized.body.project.status, "finalizing");
  await new Promise((resolve) => setTimeout(resolve, 450));
  const completed = await projectModel.findById(ID);
  assert.equal(completed.status, "finalized");
  assert.equal(completed.pipeline.phase, "ready");
});

test("project API rejects invalid repository URL and incomplete finalization", async () => {
  const projectModel = fakeProjectModel();
  const app = createApp({
    config: loadConfig(),
    projectModel,
    githubReader: async () => repository()
  });
  const invalidRepo = await supertest(app)
    .post("/api/projects")
    .send({ repoUrl: "" });
  assert.equal(invalidRepo.status, 400);

  await projectModel.create({
    repoUrl: repository().htmlUrl,
    repository: repository()
  });
  const result = await supertest(app).post(`/api/projects/${ID}/finalize`);
  assert.equal(result.status, 400);
  assert.equal(result.body.code, "CONTRIBUTION_INCOMPLETE");
});

test("AI contribution suggestions use approved context and can be edited before save", async () => {
  const projectModel = fakeProjectModel();
  await projectModel.create({
    repoUrl: repository().htmlUrl,
    repository: repository()
  });
  let prompt = "";
  let tokenCount = 0;
  const app = createApp({
    config: loadConfig(),
    projectModel,
    usageGuard: {
      async reserve() { return { ok: true, status: { remaining: 9 } }; },
      async addTokens(_provider, _model, tokens) { tokenCount = tokens; }
    },
    chat: async ({ messages }) => {
      prompt = messages.map((message) => message.content).join("\n");
      return {
        content: JSON.stringify({
          role: "Backend developer",
          details: "Built the API using JavaScript.",
          results: ""
        }),
        usage: { total_tokens: 32 }
      };
    }
  });

  const generated = await supertest(app).post(`/api/projects/${ID}/generate-contribution`);
  assert.equal(generated.status, 200);
  assert.equal(generated.body.contribution.details, "Built the API using JavaScript.");
  assert.match(prompt, /"readme":"Repository description/);
  assert.equal(tokenCount, 32);

  const edited = await supertest(app)
    .put(`/api/projects/${ID}`)
    .send({ contribution: { ...generated.body.contribution, details: "Edited by the user." } });
  assert.equal(edited.status, 200);
  assert.equal(edited.body.project.contribution.details, "Edited by the user.");
});

test("projects can be deleted, but not while finalization is running", async () => {
  const projectModel = fakeProjectModel();
  const app = createApp({ config: loadConfig(), projectModel });
  await projectModel.create({
    repoUrl: repository().htmlUrl,
    repository: repository(),
    status: "finalizing"
  });

  const blocked = await supertest(app).delete(`/api/projects/${ID}`);
  assert.equal(blocked.status, 409);

  const project = await projectModel.findById(ID);
  project.status = "draft";
  const deleted = await supertest(app).delete(`/api/projects/${ID}`);
  assert.equal(deleted.status, 204);
  assert.equal(await projectModel.findById(ID), null);
});
