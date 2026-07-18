/**
 * Speaking metrics (SRS §20), computed from finalized conversation turns —
 * never from raw transcript events. Pure and unit-testable.
 *
 * Talk ratio is word-share, not audio time: per-speaker audio durations are
 * not available client-side, and word counts over merged turns are a stable
 * proxy for who is doing the talking.
 */

import { ConversationTurn } from "./types";

export interface SessionMetrics {
  userTurnCount: number;
  assistantTurnCount: number;
  userWordCount: number;
  assistantWordCount: number;
  /** User share of all spoken words, 0-1. Undefined when nobody spoke. */
  userTalkRatio?: number;
  averageUserTurnWords: number;
  averageAssistantTurnWords: number;
  longestUserTurnWords: number;
  /** Assistant turns exceeding the casual word limit (SRS §4.1). */
  assistantTurnsOverWordLimit: number;
  userQuestionCount: number;
  /** Rough estimate of the Tagalog share of the user's words, 0-1. */
  estimatedTagalogRatio?: number;
  /** Assistant turns cut off by user barge-in. */
  interruptionCount: number;
  /** Gaps between consecutive turns longer than the configured threshold. */
  longPauseCount: number;
}

export const SESSION_METRICS_CONFIG = {
  assistantWordLimit: 35,
  longPauseMs: 4000,
};

/**
 * Words that read as English in a Taglish transcript. Heuristic only: common
 * English function/content words, plus letters absent from native Tagalog
 * orthography (c f j q v x z — loanwords counted as English on purpose).
 */
const COMMON_ENGLISH_WORDS = new Set([
  "the", "and", "but", "i", "you", "he", "she", "it", "we", "they", "is", "are",
  "was", "were", "am", "be", "been", "have", "has", "had", "do", "does", "did",
  "will", "would", "can", "could", "should", "my", "your", "his", "her", "our",
  "their", "me", "him", "them", "this", "that", "these", "those", "what",
  "when", "where", "why", "how", "who", "not", "no", "yes", "so", "because",
  "if", "then", "there", "here", "just", "like", "really", "very", "also",
  "about", "with", "from", "for", "to", "of", "in", "on", "at", "by", "up",
  "down", "out", "over", "again", "more", "most", "some", "any", "all", "both",
  "few", "other", "new", "old", "good", "bad", "work", "time", "day", "today",
  "tomorrow", "yesterday", "now", "going", "want", "know", "think", "get",
  "got", "make", "see", "say", "said", "one", "two", "three", "weekend",
  "plan", "plans", "okay", "ok", "week", "month", "year", "meeting",
  "meetings", "deadline", "deadlines", "boss", "office", "busy", "tired",
  "stress", "stressed", "movie", "movies", "food", "friend", "friends",
  "family", "house", "home", "school", "morning", "night", "late", "early",
  "still", "already", "always", "never", "sometimes", "maybe", "actually",
  "though", "right", "left", "before", "after", "during", "only", "even",
  "people", "thing", "things", "something", "nothing", "everything",
]);

const NON_TAGALOG_LETTERS = /[cfjqvxz]/;

function words(text: string): string[] {
  return text
    .toLowerCase()
    .replace(/[^\p{L}\p{N}'\-\s]/gu, " ")
    .split(/\s+/)
    .filter(Boolean);
}

export function isLikelyEnglishWord(word: string): boolean {
  const cleaned = word.replace(/[^a-zà-ÿ]/g, "");
  if (!cleaned) return false;
  if (COMMON_ENGLISH_WORDS.has(cleaned)) return true;
  return NON_TAGALOG_LETTERS.test(cleaned);
}

export function computeSessionMetrics(
  turns: ConversationTurn[],
  config = SESSION_METRICS_CONFIG
): SessionMetrics {
  const userTurns = turns.filter((t) => t.speaker === "user");
  const assistantTurns = turns.filter((t) => t.speaker === "assistant");

  const userTurnWords = userTurns.map((t) => words(t.text).length);
  const assistantTurnWords = assistantTurns.map((t) => words(t.text).length);
  const userWordCount = userTurnWords.reduce((a, b) => a + b, 0);
  const assistantWordCount = assistantTurnWords.reduce((a, b) => a + b, 0);
  const totalWords = userWordCount + assistantWordCount;

  const allUserWords = userTurns.flatMap((t) => words(t.text));
  const tagalogWords = allUserWords.filter((w) => !isLikelyEnglishWord(w)).length;

  let longPauseCount = 0;
  for (let i = 1; i < turns.length; i++) {
    if (turns[i].startedAt - turns[i - 1].endedAt > config.longPauseMs) {
      longPauseCount++;
    }
  }

  const average = (values: number[]) =>
    values.length === 0
      ? 0
      : Math.round(values.reduce((a, b) => a + b, 0) / values.length);

  return {
    userTurnCount: userTurns.length,
    assistantTurnCount: assistantTurns.length,
    userWordCount,
    assistantWordCount,
    userTalkRatio: totalWords > 0 ? userWordCount / totalWords : undefined,
    averageUserTurnWords: average(userTurnWords),
    averageAssistantTurnWords: average(assistantTurnWords),
    longestUserTurnWords: userTurnWords.length ? Math.max(...userTurnWords) : 0,
    assistantTurnsOverWordLimit: assistantTurnWords.filter(
      (n) => n > config.assistantWordLimit
    ).length,
    userQuestionCount: userTurns.filter((t) => t.text.includes("?")).length,
    estimatedTagalogRatio:
      allUserWords.length > 0 ? tagalogWords / allUserWords.length : undefined,
    interruptionCount: turns.filter((t) => t.interrupted).length,
    longPauseCount,
  };
}
