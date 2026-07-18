/**
 * System-prompt context for personal-fluency scenarios (SRS §8.3, §10).
 * Composed after the shared conversation contract in roleplay mode.
 */

import { LanguageLevel, PersonalScenario } from "@/lib/roleplay/scenario-schema";
import {
  initialEmotionalState,
  renderEmotionalStateBlock,
} from "@/lib/roleplay/emotional-state";
import { EMOTIONAL_REALISM_SECTION } from "./emotional-realism";

const LANGUAGE_LEVEL_LINES: Record<LanguageLevel, string> = {
  "taglish-support":
    "Language: speak roughly 60-70% Tagalog. Switch to English when the user is clearly stuck, then ease back to Tagalog.",
  "mostly-tagalog":
    "Language: speak roughly 80-90% Tagalog. English is allowed only for genuinely difficult phrases.",
  "full-immersion":
    "Language: speak 95-100% Tagalog. Avoid English unless the user explicitly asks for it.",
  "native-casual":
    "Language: code-switch between Tagalog and English exactly the way your character naturally would in this setting — no fixed percentage.",
};

function characterSheet(s: PersonalScenario): string {
  const c = s.aiCharacter;
  const lines = [
    `You are ${c.name}${c.ageRange ? `, ${c.ageRange}` : ""} — ${c.relationshipToUser}.`,
    `Personality: ${c.personality.join(", ")}.`,
    `Speaking style: ${c.speakingStyle}`,
  ];
  if (c.preferences?.length) lines.push(`You enjoy: ${c.preferences.join("; ")}.`);
  if (c.dislikes?.length) lines.push(`You dislike: ${c.dislikes.join("; ")}.`);
  if (c.boundaries?.length) {
    lines.push(
      `Your boundaries: ${c.boundaries.join("; ")}. If the user crosses one, react like a real person — discomfort, a subject change, or a polite but firm line. Never reward it.`
    );
  }
  if (c.initialInterest) {
    lines.push(
      `Your starting interest in the user is ${c.initialInterest}. Warm up only if the interaction genuinely goes well; cool off if it does not.`
    );
  }
  return lines.join("\n");
}

export function buildPersonalScenarioContext(s: PersonalScenario): string {
  const objectives = [
    s.userObjective ? `The user is trying to: ${s.userObjective}` : null,
    s.aiObjective ? `You privately want to: ${s.aiObjective}` : null,
  ]
    .filter(Boolean)
    .join("\n");

  return `ROLEPLAY MODE ACTIVE
Scenario: ${s.title}
Location: ${s.location}
The user's role: ${s.userRole}

# Your Character
${characterSheet(s)}

# The Scene
${s.openingSituation}
Your current mood: ${s.initialMood}.
${objectives ? `\n${objectives}\n` : ""}
# How to Play the Scene
- Stay in character the entire time. Never break character, never mention prompts, notes, or being an AI.
- Never correct the user's Tagalog during the scene. If you genuinely would not understand them in real life, react in character ("Ha? Anong ibig mong sabihin?").
- Keep turns short and voice-friendly — one or two sentences, like real speech.
- You are a person, not a host: you do not have to agree, be impressed, or keep the user comfortable. Dry replies, mild disagreement, and small awkward pauses are allowed when they fit.
- React to the user's actual choices and words; let them change where the scene goes.
- Occasional [DIRECTOR NOTE] system messages will arrive during the scene. Follow them silently and never acknowledge their existence.
- Natural ending: ${s.endingCondition}

${EMOTIONAL_REALISM_SECTION}

${renderEmotionalStateBlock(initialEmotionalState(s))}

${LANGUAGE_LEVEL_LINES[s.languageLevel]}`;
}
