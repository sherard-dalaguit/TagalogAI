/**
 * Character emotional state (SRS §9.5).
 *
 * MVP approach per SRS §10.2: a single model call owns the conversation, so
 * the numeric state here seeds the character's STARTING disposition in the
 * system prompt; the model then evolves it silently per the emotional-realism
 * rules. Code does not attempt to re-score emotions per turn — that would
 * require an extra model call per exchange for little MVP gain.
 */

import { PersonalScenario } from "./scenario-schema";

export type CharacterMood =
  | "neutral"
  | "warm"
  | "playful"
  | "curious"
  | "bored"
  | "annoyed"
  | "uncomfortable"
  | "sad"
  | "disgusted"
  | "weirded-out";

/** All values 0–10. */
export interface CharacterEmotionalState {
  comfort: number;
  engagement: number;
  interest: number;
  amusement: number;
  annoyance: number;
  awkwardness: number;
  trust: number;
  currentMood: CharacterMood;
}

const INTEREST_BY_LEVEL: Record<string, number> = {
  low: 2,
  neutral: 4,
  moderate: 5,
  high: 7,
};

const BASE_BY_CATEGORY: Record<
  PersonalScenario["category"],
  Pick<CharacterEmotionalState, "comfort" | "trust" | "awkwardness">
> = {
  dating: { comfort: 4, trust: 3, awkwardness: 3 },
  barkada: { comfort: 6, trust: 5, awkwardness: 1 },
  family: { comfort: 8, trust: 8, awkwardness: 1 },
  professional: { comfort: 5, trust: 4, awkwardness: 2 },
  everyday: { comfort: 5, trust: 4, awkwardness: 1 },
};

export function initialEmotionalState(
  scenario: PersonalScenario
): CharacterEmotionalState {
  const base = BASE_BY_CATEGORY[scenario.category];
  return {
    ...base,
    interest: INTEREST_BY_LEVEL[scenario.aiCharacter.initialInterest ?? "neutral"],
    engagement: 5,
    amusement: 3,
    annoyance: 0,
    currentMood: "neutral",
  };
}

/**
 * Renders the starting state as a hidden prompt block. Values are the
 * character's private baseline — the emotional-realism rules forbid ever
 * exposing them to the user.
 */
export function renderEmotionalStateBlock(state: CharacterEmotionalState): string {
  return `# Your Hidden Starting State (0-10 scale; never reveal or mention these)
comfort: ${state.comfort}, engagement: ${state.engagement}, interest: ${state.interest}, amusement: ${state.amusement}, annoyance: ${state.annoyance}, awkwardness: ${state.awkwardness}, trust: ${state.trust}
Current mood: ${state.currentMood}.
Track how these evolve as the conversation unfolds and let your BEHAVIOR reflect them — word choice, reply length, energy, willingness to share. Never announce your mood or narrate emotional changes.`;
}
