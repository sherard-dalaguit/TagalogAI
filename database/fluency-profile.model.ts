import { model, models, Schema, Types, Document } from "mongoose";
import { FluencyProfileData } from "@/lib/fluency/profile-updater";

/** One per user: accumulated fluency memory across sessions (SRS §18). */
export interface IFluencyProfile extends FluencyProfileData {
  userId: Types.ObjectId;
}

export interface IFluencyProfileDoc extends IFluencyProfile, Document {}

const FluencyProfileSchema = new Schema<IFluencyProfile>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true, unique: true },

    weaknesses: {
      type: [
        {
          id: { type: String, required: true },
          pattern: { type: String, required: true },
          category: { type: String, required: true },
          occurrences: { type: Number, required: true },
          firstSeenAt: { type: String, required: true },
          lastSeenAt: { type: String, required: true },
        },
      ],
      default: [],
    },

    learnedPhrases: {
      type: [
        {
          id: { type: String, required: true },
          phrase: { type: String, required: true },
          addedAt: { type: String, required: true },
        },
      ],
      default: [],
    },

    comfortableTopics: { type: [String], default: [] },
    difficultTopics: { type: [String], default: [] },

    recentScenarios: {
      type: [
        {
          scenarioId: { type: String, required: true },
          at: { type: String, required: true },
        },
      ],
      default: [],
    },

    currentFocus: { type: String },
  },
  { timestamps: true }
);

const FluencyProfile =
  models?.FluencyProfile || model<IFluencyProfile>("FluencyProfile", FluencyProfileSchema);

export default FluencyProfile;
