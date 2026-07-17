/**
 * Conservative, deterministic transcript cleanup (SRS §15.9–15.10).
 *
 * Cleaned turns are for DISPLAY, session review, and analysis. Raw turns keep
 * the verbatim assembled wording for timing, debugging, and interruption data.
 *
 * Normalization may only add safe formatting:
 * - collapse duplicate whitespace
 * - fix spaces before punctuation ("hello ," → "hello,")
 * - capitalize the first letter of a turn and after sentence-ending punctuation
 * - add a terminal period when a turn clearly ended (not mid-thought)
 *
 * It must NEVER correct grammar, translate, replace vocabulary, remove natural
 * Taglish or fillers, or change meaning.
 */

import { CONTINUATION_MARKERS, ConversationTurn } from "./types";

export const TRANSCRIPT_CLEANUP_VERSION = "2026-07-deterministic-v1";

function endsWithContinuationMarker(text: string): boolean {
  const cleaned = text.trim().toLowerCase().replace(/[.,!?…]+$/, "");
  return CONTINUATION_MARKERS.some(
    (marker) => cleaned === marker || cleaned.endsWith(` ${marker}`)
  );
}

function collapseWhitespace(text: string): string {
  return text.replace(/\s+/g, " ").trim();
}

function fixPunctuationSpacing(text: string): string {
  return text.replace(/\s+([,.!?…])/g, "$1");
}

function capitalizeSentenceStarts(text: string): string {
  // First letter of the turn, and the first letter after . ! ? followed by a space.
  let result = text.replace(/^([a-zà-ÿ])/, (c) => c.toUpperCase());
  result = result.replace(
    /([.!?]\s+)([a-zà-ÿ])/g,
    (_, boundary: string, letter: string) => boundary + letter.toUpperCase()
  );
  return result;
}

function addTerminalPunctuation(text: string): string {
  if (/[.!?…]$/.test(text)) return text;
  // A turn ending in a continuation marker likely trailed off mid-thought;
  // an ellipsis is more faithful than a period, but adding nothing is safest.
  if (endsWithContinuationMarker(text)) return text;
  return `${text}.`;
}

export function cleanTurnText(text: string): string {
  let result = collapseWhitespace(text);
  if (!result) return result;
  result = fixPunctuationSpacing(result);
  result = capitalizeSentenceStarts(result);
  result = addTerminalPunctuation(result);
  return result;
}

/** Produces display/analysis turns from raw assembled turns. Raw input is not mutated. */
export function cleanTurns(rawTurns: ConversationTurn[]): ConversationTurn[] {
  return rawTurns.map((turn) => ({ ...turn, text: cleanTurnText(turn.text) }));
}
