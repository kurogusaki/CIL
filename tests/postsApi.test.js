import test from "node:test";
import assert from "node:assert/strict";
import express from "express";
import supertest from "supertest";
import { loadConfig } from "../server/config.js";
import { createPostsRouter } from "../server/routes/posts.js";

const PROJECT_ID = "0123456789abcdef01234567";

function createPostsApp({ blocked = false } = {}) {
  const project = {
    _id: PROJECT_ID,
    status: "finalized",
    selectedOutputs: ["linkedin"],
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
      fileTree: [{ path: "src/hidden.js", type: "file" }],
      languages: { JavaScript: 100 },
      commitMessages: ["Private commit"],
      media: { screenshots: ["screens/demo.png"], videos: ["demo.mp4"] }
    },
    contribution: {
      role: "Backend developer",
      details: "Built the API.",
      results: "",
      media: ["https://example.test/demo.png"]
    }
  };
  const drafts = [];
  let chatCalls = 0;
  let reservations = 0;
  let tokenCount = 0;
  const projectModel = {
    async findById(id) { return id === PROJECT_ID ? project : null; },
    find() {
      return {
        select() { return this; },
        sort() { return this; },
        limit() { return this; },
        async lean() { return [project]; }
      };
    }
  };
  const draftModel = {
    find() {
      return {
        sort() { return this; },
        limit() { return this; },
        async lean() { return drafts; }
      };
    },
    async findById(id) { return drafts.find((draft) => draft._id === id) || null; },
    async create(values) {
      const draft = {
        _id: String(drafts.length + 1).padStart(24, "0"),
        ...values,
        async save() {},
        toObject() {
          const { save, toObject, ...document } = this;
          return structuredClone(document);
        }
      };
      drafts.unshift(draft);
      return draft;
    }
  };
  const usageGuard = {
    async reserve() {
      reservations += 1;
      return {
        ok: !blocked,
        status: { month: "2026-12", requests: 1, remaining: blocked ? 0 : 9, limit: 10 }
      };
    },
    async addTokens(_provider, _model, tokens) { tokenCount += tokens; }
  };
  const app = express();
  app.use(express.json());
  app.use("/api/posts", createPostsRouter({
    config: loadConfig(),
    usageGuard,
    projectModel,
    draftModel,
    chat: async ({ messages }) => {
      chatCalls += 1;
      const request = JSON.parse(messages[1].content);
      assert.equal(request.facts.readme, undefined);
      assert.deepEqual(request.facts.languages, { JavaScript: 100 });
      return {
        content: JSON.stringify({ content: `A thoughtful update ${chatCalls}.` }),
        usage: { total_tokens: 17 }
      };
    }
  }));
  return {
    app,
    drafts,
    get chatCalls() { return chatCalls; },
    get reservations() { return reservations; },
    get tokenCount() { return tokenCount; }
  };
}

test("LinkedIn preview honors privacy selections and does not call the provider", async () => {
  const fixture = createPostsApp();
  const preview = await supertest(fixture.app)
    .post("/api/posts/preview")
    .send({ projectId: PROJECT_ID, tone: "clear and warm", feedback: "" });

  assert.equal(preview.status, 200);
  assert.equal(preview.body.projectName, "user/demo");
  assert.equal(preview.body.tone, "clear and warm");
  const input = JSON.parse(preview.body.messages[1].content);
  assert.equal(input.facts.readme, undefined);
  assert.equal(input.facts.fileTree, undefined);
  assert.equal(input.facts.commitMessages, undefined);
  assert.deepEqual(input.facts.languages, { JavaScript: 100 });
  assert.equal(input.facts.contributionAnswers.role, "Backend developer");
  assert.equal(input.maxEmojis, 0);
  assert.equal(fixture.chatCalls, 0);
  assert.equal(fixture.reservations, 0);
});

test("LinkedIn generation requires preview, stores editable drafts, and regenerates into history", async () => {
  const fixture = createPostsApp();

  const unreviewed = await supertest(fixture.app)
    .post("/api/posts")
    .send({ projectId: PROJECT_ID, tone: "natural" });
  assert.equal(unreviewed.status, 400);
  assert.equal(unreviewed.body.code, "PRIVACY_REVIEW_REQUIRED");
  assert.equal(fixture.reservations, 0);

  const firstPreview = await supertest(fixture.app)
    .post("/api/posts/preview")
    .send({ projectId: PROJECT_ID, tone: "natural", feedback: "" });
  const stale = await supertest(fixture.app)
    .post("/api/posts")
    .send({
      projectId: PROJECT_ID,
      tone: "a different tone",
      previewReviewed: true,
      previewFingerprint: firstPreview.body.fingerprint
    });
  assert.equal(stale.status, 409);
  assert.equal(stale.body.code, "STALE_PREVIEW");
  assert.equal(fixture.reservations, 0);

  const generated = await supertest(fixture.app)
    .post("/api/posts")
    .send({
      projectId: PROJECT_ID,
      tone: "natural",
      previewReviewed: true,
      previewFingerprint: firstPreview.body.fingerprint
    });
  assert.equal(generated.status, 201);
  assert.equal(generated.body.draft.content, "A thoughtful update 1.");
  assert.equal(generated.body.draft.mediaChecklist.length, 3);
  assert.equal(generated.body.draft.mediaChecklist[0].type, "image");
  assert.equal(fixture.tokenCount, 17);

  const draftId = generated.body.draft._id;
  const updated = await supertest(fixture.app)
    .put(`/api/posts/${draftId}`)
    .send({
      content: "Edited by the user.",
      tone: "natural",
      feedback: "",
      mediaChecklist: generated.body.draft.mediaChecklist.map((item, index) => ({
        ...item,
        checked: index === 0
      }))
    });
  assert.equal(updated.status, 200);
  assert.equal(updated.body.draft.content, "Edited by the user.");
  assert.equal(updated.body.draft.mediaChecklist[0].checked, true);

  const regenPreview = await supertest(fixture.app)
    .post("/api/posts/preview")
    .send({
      projectId: PROJECT_ID,
      tone: "more concise",
      feedback: "Shorten the opening."
    });
  const regenerated = await supertest(fixture.app)
    .post("/api/posts")
    .send({
      projectId: PROJECT_ID,
      draftId,
      tone: "more concise",
      feedback: "Shorten the opening.",
      previewReviewed: true,
      previewFingerprint: regenPreview.body.fingerprint
    });
  assert.equal(regenerated.status, 201);
  assert.equal(regenerated.body.draft.parentDraftId, draftId);
  assert.equal(regenerated.body.draft.feedback, "Shorten the opening.");
  assert.equal(fixture.drafts.length, 2);
  assert.equal(fixture.chatCalls, 2);

  const history = await supertest(fixture.app).get("/api/posts");
  assert.equal(history.status, 200);
  assert.equal(history.body.projects[0]._id, PROJECT_ID);
  assert.equal(history.body.drafts.length, 2);
  assert.equal(history.body.settings.language, "English");
});

test("LinkedIn generation reports monthly usage blocks without calling the provider", async () => {
  const fixture = createPostsApp({ blocked: true });
  const preview = await supertest(fixture.app)
    .post("/api/posts/preview")
    .send({ projectId: PROJECT_ID, tone: "natural", feedback: "" });
  const response = await supertest(fixture.app)
    .post("/api/posts")
    .send({
      projectId: PROJECT_ID,
      tone: "natural",
      previewReviewed: true,
      previewFingerprint: preview.body.fingerprint
    });

  assert.equal(response.status, 429);
  assert.equal(response.body.code, "MONTHLY_LIMIT");
  assert.equal(fixture.chatCalls, 0);
});
