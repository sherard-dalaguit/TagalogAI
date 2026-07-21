/**
 * Assembles streaming Vapi transcript fragments into coherent conversation turns
 * (SRS §15). Pure and framework-free so it is unit-testable.
 *
 * Design decisions (verifiable against real events with the Commit 2 diagnostics):
 * - PARTIAL fragments only drive the live "active row" display. They are never
 *   persisted directly, so a mis-detected partial cannot corrupt saved turns.
 *   The one exception: assistant partials cut off by a user interruption, and
 *   whatever is still buffered when the call ends, are flushed as turns because
 *   a final may never arrive for them.
 * - FINAL fragments are authoritative utterance text and drive finalized turns.
 * - Same-speaker finals merge into one turn when the gap is short, or a bit
 *   longer when the turn so far ends in a continuation marker ("kasi", "pero"…).
 * - A speaker change always starts a new turn; user speech while assistant text
 *   is still in flight marks the assistant turn as interrupted.
 * - Both cumulative and incremental streams are supported via prefix-comparison,
 *   which also prevents cumulative events from duplicating text.
 */

import {
  ActiveTranscriptBuffer,
  CONTINUATION_MARKERS,
  ConversationTurn,
  StreamingTranscriptFragment,
  TRANSCRIPT_SEGMENTATION_CONFIG,
  TranscriptSpeaker,
} from "./types";

function normalizeForComparison(text: string): string {
  return text.trim().toLowerCase();
}

function endsWithContinuationMarker(text: string): boolean {
  const cleaned = normalizeForComparison(text).replace(/[.,!?…]+$/, "");
  return CONTINUATION_MARKERS.some(
    (marker) => cleaned === marker || cleaned.endsWith(` ${marker}`)
  );
}

function joinFragmentText(existing: string, incoming: string): string {
  return `${existing} ${incoming}`.replace(/\s+/g, " ").trim();
}

/** Word comparison that ignores case and surrounding punctuation ("balita," ≈ "balita"). */
function wordKey(word: string): string {
  return word.toLowerCase().replace(/^[^\p{L}\p{N}]+|[^\p{L}\p{N}]+$/gu, "");
}

/**
 * Joins two texts by stitching at the longest word-level overlap between the
 * tail of `existing` and the head of `incoming`. Handles sliding-window ASR
 * output where consecutive events repeat some words:
 *   "como es ano balita" + "ano balita sa iyo" → "como es ano balita sa iyo".
 * Falls back to a plain append when there is no overlap.
 */
function joinWithOverlap(existing: string, incoming: string): string {
  const prevWords = existing.split(/\s+/);
  const nextWords = incoming.split(/\s+/);
  const maxOverlap = Math.min(prevWords.length, nextWords.length);

  for (let k = maxOverlap; k > 0; k--) {
    const tail = prevWords.slice(-k).map(wordKey).join(" ");
    const head = nextWords.slice(0, k).map(wordKey).join(" ");
    if (tail && tail === head) {
      // Keep the incoming words at the seam — the newer hypothesis usually
      // carries better punctuation ("ako" vs "ako,").
      return [...prevWords.slice(0, prevWords.length - k), ...nextWords].join(" ");
    }
  }
  return joinFragmentText(existing, incoming);
}

/**
 * Combines a turn's text with an incoming fragment without duplicating
 * cumulative content: a superset replaces, a repeated tail is dropped,
 * overlapping windows are stitched, anything else is appended.
 */
function mergeTurnText(existing: string, incoming: string): string {
  const prev = normalizeForComparison(existing);
  const next = normalizeForComparison(incoming);
  if (next.startsWith(prev)) return incoming;
  if (prev.startsWith(next) || prev.endsWith(next)) return existing;
  return joinWithOverlap(existing, incoming);
}

export class TranscriptAssembler {
  private turns: ConversationTurn[] = [];
  private activeBuffer: ActiveTranscriptBuffer | null = null;
  private nextTurnId = 1;
  private lastFinal: { speaker: TranscriptSpeaker; text: string; at: number } | null =
    null;

  private config = TRANSCRIPT_SEGMENTATION_CONFIG;

  reset(): void {
    this.turns = [];
    this.activeBuffer = null;
    this.nextTurnId = 1;
    this.lastFinal = null;
  }

  handleFragment(fragment: StreamingTranscriptFragment): void {
    const text = fragment.text.trim();
    if (!text) return;

    if (fragment.isFinal) {
      this.handleFinal({ ...fragment, text });
    } else {
      this.handlePartial({ ...fragment, text });
    }
  }

  /**
   * Partials update the live active row. Handles both cumulative streams
   * (each event repeats the whole utterance so far) and incremental streams
   * (each event is a new delta) without knowing which the provider uses.
   */
  private handlePartial(fragment: StreamingTranscriptFragment): void {
    if (fragment.speaker === "user") this.preserveInterruptedAssistantSpeech();

    const buffer = this.activeBuffer;

    if (!buffer || buffer.speaker !== fragment.speaker) {
      this.activeBuffer = {
        speaker: fragment.speaker,
        text: fragment.text,
        startedAt: fragment.receivedAt,
        lastUpdatedAt: fragment.receivedAt,
      };
      return;
    }

    buffer.text = mergeTurnText(buffer.text, fragment.text);
    buffer.lastUpdatedAt = fragment.receivedAt;
  }

  private handleFinal(fragment: StreamingTranscriptFragment): void {
    if (fragment.speaker === "user") this.preserveInterruptedAssistantSpeech();

    // Drop exact duplicate final events delivered twice in quick succession.
    if (
      this.lastFinal &&
      this.lastFinal.speaker === fragment.speaker &&
      normalizeForComparison(this.lastFinal.text) ===
        normalizeForComparison(fragment.text) &&
      fragment.receivedAt - this.lastFinal.at < this.config.duplicateWindowMs
    ) {
      return;
    }
    this.lastFinal = {
      speaker: fragment.speaker,
      text: fragment.text,
      at: fragment.receivedAt,
    };

    // The final supersedes whatever partial content was buffered for this speaker.
    if (this.activeBuffer?.speaker === fragment.speaker) {
      this.activeBuffer = null;
    }

    const lastTurn = this.turns[this.turns.length - 1];
    if (lastTurn && this.shouldMergeIntoTurn(lastTurn, fragment)) {
      lastTurn.text = mergeTurnText(lastTurn.text, fragment.text);
      lastTurn.endedAt = fragment.receivedAt;
      lastTurn.fragmentCount++;
      return;
    }

    this.turns.push({
      id: `turn-${this.nextTurnId++}`,
      speaker: fragment.speaker,
      text: fragment.text,
      startedAt: fragment.receivedAt,
      endedAt: fragment.receivedAt,
      fragmentCount: 1,
    });
  }

  private shouldMergeIntoTurn(
    turn: ConversationTurn,
    fragment: StreamingTranscriptFragment
  ): boolean {
    if (turn.speaker !== fragment.speaker) return false;

    const gap = fragment.receivedAt - turn.endedAt;

    if (turn.interrupted) {
      // Only accept the authoritative final for the same speech we flushed
      // from a partial (its text is a superset or repeat of the turn text).
      const prev = normalizeForComparison(turn.text);
      const next = normalizeForComparison(fragment.text);
      return (
        gap < this.config.maximumMergeGapMs &&
        (next.startsWith(prev) || prev.startsWith(next) || prev.endsWith(next))
      );
    }

    if (gap < this.config.maximumMergeGapMs) return true;

    // The thought sounded unfinished — tolerate a longer thinking pause.
    if (gap < this.config.forcedTurnGapMs && endsWithContinuationMarker(turn.text)) {
      return true;
    }
    return false;
  }

  /**
   * The user started talking while assistant speech was still in flight:
   * mark the assistant turn interrupted and preserve any buffered partial
   * text, since a final for it may never arrive.
   */
  private preserveInterruptedAssistantSpeech(): void {
    const buffer = this.activeBuffer;
    if (buffer?.speaker !== "assistant") return;
    this.activeBuffer = null;

    const lastTurn = this.turns[this.turns.length - 1];
    if (lastTurn?.speaker === "assistant") {
      lastTurn.interrupted = true;
      lastTurn.text = mergeTurnText(lastTurn.text, buffer.text);
      lastTurn.endedAt = buffer.lastUpdatedAt;
    } else {
      this.turns.push({
        id: `turn-${this.nextTurnId++}`,
        speaker: "assistant",
        text: buffer.text,
        startedAt: buffer.startedAt,
        endedAt: buffer.lastUpdatedAt,
        fragmentCount: 1,
        interrupted: true,
      });
    }
  }

  /** Explicit signal from the caller (e.g. barge-in detected via speech events). */
  markAssistantInterrupted(): void {
    const lastTurn = this.turns[this.turns.length - 1];
    if (lastTurn?.speaker === "assistant") {
      lastTurn.interrupted = true;
    }
  }

  /**
   * Flushes any in-flight partial as a turn (a final may never arrive when the
   * call ends mid-speech) and returns the completed transcript.
   */
  endCall(endedAt: number = Date.now()): ConversationTurn[] {
    const buffer = this.activeBuffer;
    if (buffer) {
      this.activeBuffer = null;
      this.handleFinal({
        speaker: buffer.speaker,
        text: buffer.text,
        isFinal: true,
        receivedAt: endedAt,
      });
    }
    return this.getTurns();
  }

  getTurns(): ConversationTurn[] {
    return this.turns.map((t) => ({ ...t }));
  }

  getActivePartial(): ActiveTranscriptBuffer | null {
    return this.activeBuffer ? { ...this.activeBuffer } : null;
  }

  /**
   * Live-display text for the utterance in progress: the active partial joined
   * onto the last turn when that partial would merge into it once finalized.
   * Without this, providers that finalize mid-sentence chunks make the live row
   * "stutter" — showing only the newest audio window instead of the growing
   * sentence.
   */
  getActiveTurnPreview(): { speaker: TranscriptSpeaker; text: string } | null {
    const buffer = this.activeBuffer;
    if (!buffer) return null;

    const lastTurn = this.turns[this.turns.length - 1];
    const wouldMerge =
      lastTurn &&
      this.shouldMergeIntoTurn(lastTurn, {
        speaker: buffer.speaker,
        text: buffer.text,
        isFinal: true,
        receivedAt: buffer.startedAt,
      });

    if (wouldMerge) {
      return {
        speaker: buffer.speaker,
        text: mergeTurnText(lastTurn.text, buffer.text),
      };
    }
    return { speaker: buffer.speaker, text: buffer.text };
  }
}
