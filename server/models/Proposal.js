import mongoose from "mongoose";

const proposalSchema = new mongoose.Schema(
  {
    type: { type: String, enum: ["cvSwap"], default: "cvSwap" },
    emphasis: { type: String, enum: ["software", "cyber"], required: true },
    projectInId: { type: String, required: true, index: true },
    projectOutId: { type: String, required: true },
    fitScore: { type: Number, required: true },
    reasons: { type: [mongoose.Schema.Types.Mixed], default: [] },
    summary: { type: String, default: "" },
    candidate: { type: mongoose.Schema.Types.Mixed, required: true },
    status: { type: String, enum: ["pending", "approved", "rejected"], default: "pending", index: true }
  },
  { timestamps: true }
);

export default mongoose.models.Proposal || mongoose.model("Proposal", proposalSchema);
