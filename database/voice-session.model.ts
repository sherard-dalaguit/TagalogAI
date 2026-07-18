import { model, models, Schema, Types, Document } from "mongoose";
import { SessionMetrics } from "@/lib/voice/session-metrics";

export interface ITranscriptMessage {
  order?: number;
  speaker: "user" | "ai" | "unknown";
  text: string;
  interrupted?: boolean;
}

export interface IVoiceSession {
  userId: Types.ObjectId;

  title?: string;

  mode?: "casual" | "coach" | "conversation" | "beginner" | "repeat_after_me" | "speak_like_a_local" | "assessment" | "roleplay";
  scenario?: string;

  /** Cleaned turns (display, review, analysis). May be user-edited post-call. */
  transcript: ITranscriptMessage[];
  /** Verbatim assembled turns before normalization and user edits. */
  rawTranscript?: ITranscriptMessage[];
  /** Version of the deterministic cleanup applied to produce `transcript`. */
  cleanupVersion?: string;
  /** Speaking metrics computed from finalized turns (SRS 20). */
  metrics?: SessionMetrics;

  correctionIntensity: "minimal" | "moderate" | "aggressive";
  taglishMode: boolean;
  preferredTone: "casual" | "polite" | "playful" | "coach";
  tagalogFeedbackStyle?: "natural" | "balanced" | "formal";

  feedbackSummaryId?: Types.ObjectId;
  assessmentId?: Types.ObjectId;

  isFavorited?: boolean;

  startedAt?: Date;
  endedAt?: Date;
  durationSeconds?: number;

  createdAt?: Date;
  updatedAt?: Date;
}

const TranscriptMessageSchema = new Schema<ITranscriptMessage>(
  {
    order: { type: Number },
    speaker: { type: String, enum: ["user", "ai", "unknown"], required: true },
    text: { type: String, required: true },
    interrupted: { type: Boolean },
  }
)

export interface IVoiceSessionDoc extends IVoiceSession, Document {}
const VoiceSessionSchema = new Schema<IVoiceSession>(
  {
    userId: { type: Schema.Types.ObjectId, ref: "User", required: true },

    title: { type: String },

    mode: { type: String, enum: ["casual", "coach", "conversation", "beginner", "repeat_after_me", "speak_like_a_local", "assessment", "roleplay"] },
    scenario: { type: String },

    transcript: { type: [TranscriptMessageSchema], required: true },
    rawTranscript: { type: [TranscriptMessageSchema] },
    cleanupVersion: { type: String },
    metrics: {
      type: {
        userTurnCount: { type: Number },
        assistantTurnCount: { type: Number },
        userWordCount: { type: Number },
        assistantWordCount: { type: Number },
        userTalkRatio: { type: Number },
        averageUserTurnWords: { type: Number },
        averageAssistantTurnWords: { type: Number },
        longestUserTurnWords: { type: Number },
        assistantTurnsOverWordLimit: { type: Number },
        userQuestionCount: { type: Number },
        estimatedTagalogRatio: { type: Number },
        interruptionCount: { type: Number },
        longPauseCount: { type: Number },
      },
      required: false,
      default: undefined,
    },

    correctionIntensity: { type: String, enum: ["minimal", "moderate", "aggressive"], default: "moderate", required: true },
    taglishMode: { type: Boolean, default: false, required: true },
    preferredTone: { type: String, enum: ["casual", "polite", "playful", "coach"], default: "casual" },
    tagalogFeedbackStyle: { type: String, enum: ["natural", "balanced", "formal"], default: "natural" },

    feedbackSummaryId: { type: Schema.Types.ObjectId, ref: "FeedbackSummary" },
    assessmentId: { type: Types.ObjectId, ref: "Assessment" },

    isFavorited: { type: Boolean, default: false },

    startedAt: { type: Date, default: Date.now },
    endedAt: { type: Date },
    durationSeconds: { type: Number, default: 0 },
  },
  { timestamps: true }
)

const VoiceSession = models?.VoiceSession || model<IVoiceSession>("VoiceSession", VoiceSessionSchema)

export default VoiceSession