import test from "node:test";
import assert from "node:assert/strict";
import { UsageGuard, currentMonth } from "../server/services/usageGuard.js";

function memoryModel(initialRequests = 0) {
  let row = initialRequests
    ? { month: currentMonth(), provider: "openai", model: "test-model", requests: initialRequests, tokens: 0 }
    : null;

  return {
    async findOne(query) {
      return row && row.month === query.month &&
        row.provider === query.provider &&
        row.model === query.model
        ? row
        : null;
    },
    async findOneAndUpdate(query, update) {
      if (!row) row = { ...query, requests: 0, tokens: 0 };
      row.requests += update.$inc.requests;
      return row;
    },
    async updateOne(query, update) {
      if (row) {
        if (update.$inc?.requests) row.requests += update.$inc.requests;
        if (update.$inc?.tokens) row.tokens = (row.tokens || 0) + update.$inc.tokens;
      }
    }
  };
}

test("usage guard blocks at monthly limit", async () => {
  const guard = new UsageGuard({ limit: 2, model: memoryModel(2) });
  const result = await guard.reserve("openai", "test-model");
  assert.equal(result.ok, false);
  assert.equal(result.status.blocked, true);
});

test("usage guard permits requests before the limit", async () => {
  const guard = new UsageGuard({ limit: 2, model: memoryModel(0) });
  const first = await guard.reserve("openai", "test-model");
  const second = await guard.reserve("openai", "test-model");
  assert.equal(first.ok, true);
  assert.equal(second.ok, true);
  assert.equal(second.status.remaining, 0);
});
