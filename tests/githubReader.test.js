import test from "node:test";
import assert from "node:assert/strict";
import {
  createGitHubReader,
  GitHubError,
  parseGitHubRepoUrl
} from "../server/services/githubReader.js";

test("accepts standard GitHub repository URLs only", () => {
  assert.deepEqual(
    parseGitHubRepoUrl("https://github.com/kurogusaki/CIL.git"),
    { owner: "kurogusaki", repo: "CIL" }
  );
  assert.throws(
    () => parseGitHubRepoUrl("https://github.com.evil.example/user/repo"),
    (error) => error instanceof GitHubError && error.code === "INVALID_REPOSITORY_URL"
  );
  assert.throws(
    () => parseGitHubRepoUrl("https://github.com/user/repo/tree/main"),
    (error) => error instanceof GitHubError && error.status === 400
  );
  assert.throws(
    () => parseGitHubRepoUrl("https://user:password@github.com/user/repo"),
    (error) => error instanceof GitHubError && error.status === 400
  );
});

test("reads only repository metadata and selected media paths", async () => {
  const requested = [];
  const mockResponses = new Map([
    ["/repos/user/demo", {
      name: "demo",
      full_name: "user/demo",
      html_url: "https://github.com/user/demo",
      description: "A demo repository",
      private: true,
      default_branch: "main"
    }],
    ["/repos/user/demo/readme", {
      content: Buffer.from("# Demo project").toString("base64")
    }],
    ["/repos/user/demo/languages", { JavaScript: 1000, CSS: 200 }],
    ["/repos/user/demo/git/trees/main?recursive=1", {
      tree: [
        { path: "README.md", type: "blob" },
        { path: "src/", type: "tree" },
        { path: "screens/demo.png", type: "blob" },
        { path: "src/index.js", type: "blob" }
      ],
      truncated: false
    }],
    ["/repos/user/demo/commits?per_page=100", [
      { commit: { message: "Add demo" } }
    ]]
  ]);
  const reader = createGitHubReader({
    token: "mock-token",
    fetchImpl: async (url, options) => {
      const path = new URL(url).pathname + new URL(url).search;
      requested.push({ path, authorization: options.headers.Authorization });
      if (!mockResponses.has(path)) {
        return { ok: false, status: 404, headers: { get: () => null } };
      }
      return {
        ok: true,
        json: async () => mockResponses.get(path)
      };
    }
  });

  const repository = await reader("https://github.com/user/demo");
  assert.equal(repository.fullName, "user/demo");
  assert.equal(repository.readme, "# Demo project");
  assert.deepEqual(repository.media.screenshots, ["screens/demo.png"]);
  assert.deepEqual(repository.commitMessages, ["Add demo"]);
  assert.ok(requested.every((entry) => entry.authorization === "Bearer mock-token"));
  assert.ok(requested.every((entry) => !entry.path.includes("/contents/src")));
});

test("reports missing or inaccessible repositories clearly", async () => {
  const reader = createGitHubReader({
    token: "",
    fetchImpl: async () => ({
      ok: false,
      status: 404,
      headers: { get: () => null }
    })
  });
  await assert.rejects(
    () => reader("https://github.com/user/missing"),
    (error) => error instanceof GitHubError &&
      error.code === "REPOSITORY_NOT_FOUND" &&
      error.status === 404
  );
});

test("reports GitHub timeouts with a retryable user-facing error", async () => {
  const reader = createGitHubReader({
    token: "",
    fetchImpl: async () => {
      const error = new Error("timeout");
      error.name = "TimeoutError";
      throw error;
    }
  });
  await assert.rejects(
    () => reader("https://github.com/user/demo"),
    (error) => error instanceof GitHubError && error.code === "GITHUB_TIMEOUT"
  );
});
