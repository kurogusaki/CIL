import LlmUsage from "../models/LlmUsage.js";

export function currentMonth(date = new Date()) {
  return date.toISOString().slice(0, 7);
}

export class UsageGuard {
  constructor({ limit, model = LlmUsage }) {
    this.limit = limit;
    this.model = model;
  }

  async status(provider, model) {
    const month = currentMonth();
    if (this.model?.findOne) {
      const row = await this.model.findOne({ month, provider, model });
      const requests = row?.requests || 0;
      return this.toStatus(requests);
    }
    return this.toStatus(0);
  }

  toStatus(requests) {
    return {
      month: currentMonth(),
      requests,
      limit: this.limit,
      remaining: Math.max(0, this.limit - requests),
      blocked: requests >= this.limit
    };
  }

  async reserve(provider, model) {
    const month = currentMonth();
    const row = await this.model.findOneAndUpdate(
      { month, provider, model },
      {
        $setOnInsert: { month, provider, model },
        $inc: { requests: 1 }
      },
      { upsert: true, new: true, setDefaultsOnInsert: true }
    );
    if (row.requests > this.limit) {
      await this.model.updateOne(
        { month, provider, model },
        { $inc: { requests: -1 } }
      );
      return { ok: false, status: this.toStatus(this.limit) };
    }
    return { ok: true, status: this.toStatus(row.requests) };
  }

  async addTokens(provider, model, tokens) {
    const month = currentMonth();
    await this.model.updateOne(
      { month, provider, model },
      { $inc: { tokens: tokens || 0 } },
      { upsert: true }
    );
  }
}

