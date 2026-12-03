import test from "node:test";
import assert from "node:assert/strict";
import { buildPrivacyPayload } from "../server/services/privacy.js";

test("privacy payload includes only approved repository information", () => {
  const payload = buildPrivacyPayload({
    readme: "# Scheduler",
    fileTree: ["src/", "src/Main.java"],
    languages: { Java: 100 },
    commitMessages: ["Add MLFQ"],
    contributionAnswers: { role: "Implemented MLFQ" },
    privateSourceCode: "class Secret {}"
  });

  assert.deepEqual(payload, {
    readme: "# Scheduler",
    fileTree: ["src/", "src/Main.java"],
    languages: { Java: 100 },
    commitMessages: ["Add MLFQ"],
    contributionAnswers: { role: "Implemented MLFQ" }
  });
});

test("privacy payload trims oversized README and file tree", () => {
  const payload = buildPrivacyPayload({
    readme: "x".repeat(30_000),
    fileTree: Array.from({ length: 600 }, (_, index) => `file-${index}`)
  });

  assert.equal(payload.readme.length, 20_000);
  assert.equal(payload.fileTree.length, 500);
});
