import mongoose from "mongoose";

const contributionSchema = new mongoose.Schema(
  {
    role: { type: String, trim: true, maxlength: 160, default: "" },
    isTeam: { type: String, enum: ["", "solo", "team"], default: "" },
    details: { type: String, trim: true, maxlength: 4000, default: "" },
    results: { type: String, trim: true, maxlength: 2000, default: "" },
    media: {
      type: [{ type: String, trim: true, maxlength: 2048 }],
      default: []
    }
  },
  { _id: false }
);

const repositorySchema = new mongoose.Schema(
  {
    name: { type: String, required: true },
    fullName: { type: String, required: true, index: true },
    htmlUrl: { type: String, required: true },
    description: { type: String, default: "" },
    isPrivate: { type: Boolean, default: false },
    defaultBranch: { type: String, default: "" },
    readme: { type: String, default: "" },
    languages: { type: mongoose.Schema.Types.Mixed, default: {} },
    fileTree: { type: [mongoose.Schema.Types.Mixed], default: [] },
    treeTruncated: { type: Boolean, default: false },
    commitMessages: { type: [String], default: [] },
    media: {
      screenshots: { type: [String], default: [] },
      videos: { type: [String], default: [] }
    },
    fetchedAt: { type: Date, default: Date.now }
  },
  { _id: false }
);

const projectSchema = new mongoose.Schema(
  {
    repoUrl: { type: String, required: true },
    repository: { type: repositorySchema, required: true },
    contribution: { type: contributionSchema, default: () => ({}) },
    tags: { type: [{ type: String, trim: true, maxlength: 40 }], default: [] },
    aiContext: {
      type: mongoose.Schema.Types.Mixed,
      default: () => ({
        readme: true,
        fileTree: true,
        languages: true,
        commitMessages: true,
        contributionAnswers: true
      })
    },
    selectedOutputs: {
      type: [{ type: String, enum: ["cv", "linkedin"] }],
      default: ["cv", "linkedin"]
    },
    status: {
      type: String,
      enum: ["draft", "finalizing", "finalized", "failed"],
      default: "draft",
      index: true
    },
    currentStep: { type: Number, min: 0, max: 4, default: 0 },
    pipeline: {
      phase: { type: String, default: "draft" },
      message: { type: String, default: "Project draft saved." },
      completed: { type: Number, default: 0 },
      total: { type: Number, default: 3 },
      updatedAt: { type: Date, default: Date.now }
    }
  },
  { timestamps: true }
);

export default mongoose.models.Project || mongoose.model("Project", projectSchema);
