import test from "node:test";
import assert from "node:assert/strict";
import { findCyberGap, proposeSwap, scoreEntry } from "../server/services/fitScore.js";
import { BASE_CV_PROJECTS } from "../server/data/baseCv.js";

const securityProject = {
  id: "new-1",
  name: "Auth service",
  tags: ["security", "web"],
  languages: ["JavaScript", "SQL"],
  text: "Authentication with JWT, bcrypt password hashing, encryption at rest, and protection against SQL injection and XSS. ".repeat(3),
  contribution: {
    role: "Backend developer",
    details: "I implemented the login flow, token refresh, password storage and the input sanitization layer myself.",
    results: "Blocked all injection attempts in our test suite."
  },
  onCv: false
};

test("current CV has a cybersecurity gap", () => {
  assert.equal(findCyberGap(BASE_CV_PROJECTS), true);
});

test("a security project is proposed as a swap and fills the gap", () => {
  const result = proposeSwap({ candidate: securityProject, entries: BASE_CV_PROJECTS, emphasis: "cyber" });
  assert.equal(result.shouldSwap, true);
  assert.ok(result.candidate.reasons.some((r) => r.key === "gap"));
  assert.ok(result.out);
});

test("a weak project does not trigger a swap", () => {
  const weak = { id: "new-2", name: "Todo app", tags: [], languages: [], text: "A todo list.", onCv: false };
  const result = proposeSwap({ candidate: weak, entries: BASE_CV_PROJECTS, emphasis: "software" });
  assert.equal(result.shouldSwap, false);
});

test("scores explain themselves and stay within 0 to 100", () => {
  const { score, reasons } = scoreEntry(securityProject, "cyber");
  assert.ok(score >= 0 && score <= 100);
  assert.equal(reasons.reduce((sum, r) => sum + r.points, 0), score);
  assert.throws(() => scoreEntry(securityProject, "other"));
});
