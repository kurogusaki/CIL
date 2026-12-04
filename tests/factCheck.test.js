import test from "node:test";
import assert from "node:assert/strict";
import { checkBullet, checkClaims } from "../server/services/factCheck.js";
import { diffLines } from "../server/services/diff.js";

const sources = {
  readme: "# Auth\nJWT login with 3 roles.",
  commitMessages: ["Add bcrypt hashing"],
  contribution: { role: "Backend", details: "I wrote the login flow.", results: "" }
};

test("claims backed by the sources are supported with evidence", () => {
  const result = checkBullet("Built JWT login with 3 roles", sources);
  assert.equal(result.status, "supported");
  assert.ok(result.supported.every((item) => item.evidence));
});

test("invented numbers and technologies are flagged", () => {
  const result = checkBullet("Cut latency by 40% using Docker", sources);
  assert.equal(result.status, "unsupported");
  assert.deepEqual(result.unsupported.sort(), ["40", "docker"]);
});

test("bullets with nothing checkable are marked unchecked", () => {
  assert.equal(checkBullet("Wrote the login flow", sources).status, "unchecked");
});

test("a number must not match inside a longer number", () => {
  assert.equal(checkBullet("Served 5 users", { readme: "Served 2025 users" }).status, "unsupported");
});

test("checkClaims is not ok when any bullet is unsupported", () => {
  const result = checkClaims({ bullets: ["Used bcrypt", "Used Docker"], sources });
  assert.equal(result.ok, false);
});

test("diffLines marks additions and removals", () => {
  const out = diffLines(["a", "b", "c"], ["a", "c", "d"]);
  assert.deepEqual(out.map((x) => x.type), ["same", "remove", "same", "add"]);
});
