/**
 * Transcript segmentation types (SRS §15).
 *
 * Conceptual distinction, from smallest to largest:
 * - StreamingTranscriptFragment: one raw Vapi transcript event (partial or final).
 * - Active buffer: the in-progress utterance for the speaker currently talking,
 *   driven by partial fragments. Display-only; never persisted directly.
 * - ConversationTurn: one finalized, coherent contribution by one speaker,
 *   assembled from final fragments. The unit used for storage, review, and metrics.
 */

export type TranscriptSpeaker = "user" | "assistant";

export interface StreamingTranscriptFragment {
  speaker: TranscriptSpeaker;
  text: string;
  isFinal: boolean;
  receivedAt: number;
}

export interface ConversationTurn {
  id: string;
  speaker: TranscriptSpeaker;
  text: string;
  startedAt: number;
  endedAt: number;
  /** Number of final fragments merged into this turn. */
  fragmentCount: number;
  /** True when the other speaker started talking before this turn finished. */
  interrupted?: boolean;
}

export interface ActiveTranscriptBuffer {
  speaker: TranscriptSpeaker;
  text: string;
  startedAt: number;
  lastUpdatedAt: number;
}

export const TRANSCRIPT_SEGMENTATION_CONFIG = {
  /** Gap below which same-speaker final fragments always merge into one turn. */
  maximumMergeGapMs: 2200,
  /** Extended merge gap when the turn so far sounds unfinished (continuation marker). */
  forcedTurnGapMs: 3500,
  /** Window for dropping identical duplicate final events. */
  duplicateWindowMs: 500,
};

/**
 * Words/phrases that usually mean the speaker is mid-thought (SRS §15.8).
 * When a turn ends with one of these, we allow a longer pause before
 * treating the next same-speaker fragment as a new turn.
 */
export const CONTINUATION_MARKERS = [
  "kasi",
  "pero",
  "tapos",
  "parang",
  "ano",
  "actually",
  "so",
  "eh",
  "kaya",
  "i mean",
  "alam mo yun",
  "gets mo",
  "ang problema lang",
  "gusto ko sana",
];
