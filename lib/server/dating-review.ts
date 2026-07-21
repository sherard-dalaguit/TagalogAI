/**
 * Dating-scenario debrief for the post-session review (SRS §9.7, §17.4).
 * Pure module (no OpenAI client import) so schema and prompt are unit-testable.
 *
 * Core rule: the debrief explains how THIS simulated character reacted to what
 * actually happened — it must never generalize into universal dating advice or
 * claims about what women want.
 */

import { z } from "zod";

export interface DatingReviewContext {
  characterName: string;
  personality: string[];
  boundaries: string[];
  dislikes: string[];
  initialInterest: string;
}

export const DatingDebriefSchema = z.object({
  /** 1-2 sentences, Taglish: how the date went from the character's perspective. */
  overallVibe: z.string(),
  /** Whether the conversation became interview-like, with cited moments. */
  interviewStyleNotes: z.string(),
  /** Whether the user listened and built on what she actually said. */
  listeningNotes: z.string(),
  /** 2-4 concrete moments where the character warmed, cooled, or reacted. */
  characterMoments: z.array(
    z.object({
      moment: z.string(),
      characterReaction: z.string(),
      whatItSignaled: z.string(),
    })
  ),
  boundaryNotes: z.string(),
  awkwardMomentRecovery: z.string(),
  /** 2-4 concrete suggestions, framed around this character and scenario only. */
  suggestions: z.array(z.string()),
});

export type DatingDebrief = z.infer<typeof DatingDebriefSchema>;

export function buildDatingPromptBlock(ctx: DatingReviewContext): string {
  return `
    # Dating Debrief (datingDebrief field)
    This was a dating roleplay. The AI played "${ctx.characterName}" — an individual character, not a stand-in for women in general.
    Character sheet the AI was playing:
    - Personality: ${ctx.personality.join(", ")}
    - Boundaries: ${ctx.boundaries.length ? ctx.boundaries.join("; ") : "none specified"}
    - Dislikes: ${ctx.dislikes.length ? ctx.dislikes.join("; ") : "none specified"}
    - Initial interest level: ${ctx.initialInterest}

    Fill the datingDebrief object using the FULL conversation:
    - overallVibe: 1-2 Taglish sentences — how the date went from ${ctx.characterName}'s perspective.
    - interviewStyleNotes: did the user converse, or interrogate with stacked questions? Cite a moment either way.
    - listeningNotes: did the user pick up and build on things she said, or steamroll past them? Cite evidence.
    - characterMoments: 2-4 moments where she warmed up, cooled off, got bored, or got uncomfortable. For each: what the user said/did (moment), how she reacted (characterReaction), and what that reaction meant given HER personality and boundaries (whatItSignaled).
    - boundaryNotes: were any of her boundaries approached? How did the user handle them?
    - awkwardMomentRecovery: how did the user handle awkward beats — recover naturally, freeze, or overcorrect?
    - suggestions: 2-4 concrete suggestions for a better conversation WITH THIS CHARACTER, including better Tagalog phrasing for at least one real moment.

    Hard rules for the debrief:
    - Base every claim on the transcript. If there is no evidence for a field, say so briefly instead of inventing.
    - NEVER present universal dating formulas, "what women want" claims, or attraction techniques. Explain this one character's reactions only.
    - Do not shame the user. Be direct and specific, like a friend who watched the date.
    - Write the debrief prose in the same Taglish style as the rest of the feedback.
  `;
}
