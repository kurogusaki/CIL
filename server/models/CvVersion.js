import mongoose from "mongoose";

const cvVersionSchema = new mongoose.Schema(
  {
    label: { type: String, required: true },
    emphasis: { type: String, enum: ["software", "cyber"], required: true },
    entries: { type: [mongoose.Schema.Types.Mixed], default: [] },
    projectIds: { type: [String], default: [] },
    diffFromPrevious: { type: [mongoose.Schema.Types.Mixed], default: [] },
    sourcePath: { type: String, default: "" },
    pdfPath: { type: String, default: "" }
  },
  { timestamps: true }
);

export default mongoose.models.CvVersion || mongoose.model("CvVersion", cvVersionSchema);
