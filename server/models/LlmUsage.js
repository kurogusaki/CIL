import mongoose from "mongoose";

const llmUsageSchema = new mongoose.Schema(
  {
    month: { type: String, required: true, index: true },
    provider: { type: String, required: true },
    model: { type: String, required: true },
    requests: { type: Number, required: true, default: 0 },
    tokens: { type: Number, required: true, default: 0 }
  },
  { timestamps: true }
);

llmUsageSchema.index({ month: 1, provider: 1, model: 1 }, { unique: true });

export default mongoose.models.LlmUsage ||
  mongoose.model("LlmUsage", llmUsageSchema);

