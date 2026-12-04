import mongoose from "mongoose";

const mediaItemSchema = new mongoose.Schema(
  {
    label: { type: String, required: true, trim: true, maxlength: 500 },
    type: { type: String, enum: ["image", "video", "link", "file"], default: "file" },
    checked: { type: Boolean, default: false }
  },
  { _id: false }
);

const linkedInDraftSchema = new mongoose.Schema(
  {
    projectId: { type: String, required: true, index: true },
    projectName: { type: String, required: true, maxlength: 200 },
    parentDraftId: { type: mongoose.Schema.Types.ObjectId, default: null },
    content: { type: String, required: true, maxlength: 3000 },
    tone: { type: String, required: true, maxlength: 120 },
    feedback: { type: String, default: "", maxlength: 1000 },
    mediaChecklist: { type: [mediaItemSchema], default: [] }
  },
  { timestamps: true }
);

export default mongoose.models.LinkedInDraft ||
  mongoose.model("LinkedInDraft", linkedInDraftSchema);
