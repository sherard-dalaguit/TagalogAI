/**
 * Composes the full system prompt for a voice session from code-owned
 * components (SRS §14, §23). Composition order: shared contract first, then
 * mode-specific instruction blocks that refine it.
 *
 * Faithfulness note: this reproduces the former dashboard prompt's structure,
 * including its rule that an active roleplay scenario replaces the base
 * persona entirely. The dashboard's "Conversation Pacing" section is
 * superseded by the shared conversation contract (its 1–4 sentence guidance
 * conflicted with the contract's shorter limits).
 */

import { RoleplayScenario, buildRoleplayContext } from "@/lib/roleplay/scenarios";
import { PersonalScenario } from "@/lib/roleplay/scenario-schema";
import { buildPersonalScenarioContext } from "./scenario-context";
import { CONVERSATION_CONTRACT } from "./conversation-contract";
import { CASUAL_IMMERSION_SECTION } from "./casual-immersion";
import {
  COACH_CORRECTION_RULES,
  COACH_INTRO,
  CoachActivity,
  coachActivitySection,
  CorrectionIntensity,
  correctionIntensitySection,
} from "./conversation-coach";
import {
  BASE_PERSONA_INTRO,
  languageModeSection,
  PreferredTone,
  STYLE_SECTION,
  toneSection,
  TutorMode,
  VOCABULARY_SCAFFOLDING_SECTION,
} from "./base-persona";
import { TAGALOG_AI_PROMPT_VERSION } from "./version";

export type PracticeMode = "casual" | "coach" | "roleplay";

export interface PromptBuildOptions {
  mode: PracticeMode;
  taglishMode: boolean;
  preferredTone: PreferredTone;
  /**
   * Live-correction preference. Deliberately unused by Casual Immersion
   * (immersion never corrects mid-conversation; SRS §4.5, §8.1) — it applies
   * to coaching-style modes.
   */
  tutorMode: TutorMode;
  /** Required when mode is "roleplay". Legacy staged drills or personal scenarios. */
  scenario?: RoleplayScenario | PersonalScenario | null;
  /** Coach mode only. Defaults to guided conversation. */
  coachActivity?: CoachActivity;
  /** Coach mode only. How often to intervene; defaults to moderate. */
  correctionIntensity?: CorrectionIntensity;
  /**
   * Compact personal fluency memory block (buildFluencyPromptSummary output).
   * Composed into casual and coach modes; roleplay keeps character purity.
   */
  fluencySummary?: string;
}

export interface BuiltPrompt {
  systemPrompt: string;
  version: string;
  mode: PracticeMode;
  /** Names of the composed components, for diagnostics and tests. */
  components: string[];
}

export function buildSystemPrompt(options: PromptBuildOptions): BuiltPrompt {
  const { mode, taglishMode, preferredTone, scenario } = options;

  if (mode === "roleplay") {
    if (!scenario) throw new Error("Roleplay mode requires a scenario");
    // Roleplay replaces the base persona: the character IS the prompt.
    const context =
      "kind" in scenario
        ? buildPersonalScenarioContext(scenario)
        : buildRoleplayContext(scenario);
    return {
      systemPrompt: [CONVERSATION_CONTRACT, context].join("\n\n---\n\n"),
      version: TAGALOG_AI_PROMPT_VERSION,
      mode,
      components: [
        "conversation-contract",
        `scenario:${scenario.id}${"kind" in scenario ? ":personal" : ""}`,
      ],
    };
  }

  const fluencySummary = options.fluencySummary?.trim() || null;

  if (mode === "coach") {
    const activity = options.coachActivity ?? "guided-conversation";
    const intensity = options.correctionIntensity ?? "moderate";

    const components = [
      "conversation-contract",
      "coach-intro",
      "coach-correction-rules",
      `correction-intensity:${intensity}`,
      `coach-activity:${activity}`,
      `language-mode:${taglishMode ? "taglish" : "tagalog"}`,
      "vocabulary-scaffolding",
      ...(fluencySummary ? ["fluency-memory"] : []),
    ];

    const systemPrompt = [
      CONVERSATION_CONTRACT,
      COACH_INTRO,
      COACH_CORRECTION_RULES,
      correctionIntensitySection(intensity),
      coachActivitySection(activity),
      languageModeSection(taglishMode),
      VOCABULARY_SCAFFOLDING_SECTION,
      ...(fluencySummary ? [fluencySummary] : []),
    ].join("\n\n---\n\n");

    return {
      systemPrompt,
      version: TAGALOG_AI_PROMPT_VERSION,
      mode,
      components,
    };
  }

  // Casual Immersion: natural conversation, no live corrections.
  const components = [
    "conversation-contract",
    "base-persona",
    "casual-immersion",
    `language-mode:${taglishMode ? "taglish" : "tagalog"}`,
    `tone:${preferredTone}`,
    "vocabulary-scaffolding",
    "style",
    ...(fluencySummary ? ["fluency-memory"] : []),
  ];

  const systemPrompt = [
    CONVERSATION_CONTRACT,
    BASE_PERSONA_INTRO,
    CASUAL_IMMERSION_SECTION,
    languageModeSection(taglishMode),
    toneSection(preferredTone),
    VOCABULARY_SCAFFOLDING_SECTION,
    STYLE_SECTION,
    ...(fluencySummary ? [fluencySummary] : []),
  ].join("\n\n---\n\n");

  return {
    systemPrompt,
    version: TAGALOG_AI_PROMPT_VERSION,
    mode,
    components,
  };
}

/** Stable non-cryptographic hash so diagnostics can identify a prompt without logging it. */
export function promptHash(text: string): string {
  let hash = 5381;
  for (let i = 0; i < text.length; i++) {
    hash = ((hash << 5) + hash + text.charCodeAt(i)) | 0;
  }
  return (hash >>> 0).toString(16);
}

export interface PromptDiagnostics {
  version: string;
  mode: string;
  components: string[];
  usedDashboardAssistantId: boolean;
  overridesSent: boolean;
  promptHash: string;
}

/**
 * Development-only diagnostics (SRS §14.5): records which prompt was active
 * without leaking the full hidden prompt into production logs.
 */
export function logPromptDiagnostics(diagnostics: PromptDiagnostics): void {
  if (typeof process === "undefined" || process.env.NODE_ENV !== "development") return;
  console.debug("[prompt-diag]", diagnostics);
}
