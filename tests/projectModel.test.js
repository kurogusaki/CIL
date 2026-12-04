import test from "node:test";
import assert from "node:assert/strict";
import Project from "../server/models/Project.js";

test("project records validate with safe defaults for resumable drafting", () => {
  const project = new Project({
    repoUrl: "https://github.com/user/demo",
    repository: {
      name: "demo",
      fullName: "user/demo",
      htmlUrl: "https://github.com/user/demo"
    }
  });

  assert.equal(project.validateSync(), undefined);
  assert.equal(project.status, "draft");
  assert.equal(project.currentStep, 0);
  assert.deepEqual(project.selectedOutputs, ["cv", "linkedin"]);
  assert.equal(project.aiContext.readme, true);
  assert.equal(project.aiContext.contributionAnswers, true);
});
