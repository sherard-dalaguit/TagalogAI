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
import { CONVERSATION_CONTRACT } from "./conversation-contract";
import {
  BASE_PERSONA_INTRO,
  languageModeSection,
  PreferredTone,
  STYLE_SECTION,
  toneSection,
  TutorMode,
  tutorModeSection,
  VOCABULARY_SCAFFOLDING_SECTION,
} from "./base-persona";
import { TAGALOG_AI_PROMPT_VERSION } from "./version";

export interface PromptBuildOptions {
  taglishMode: boolean;
  preferredTone: PreferredTone;
  tutorMode: TutorMode;
  scenario?: RoleplayScenario | null;
}

export interface BuiltPrompt {
  systemPrompt: string;
  version: string;
  mode: "conversation" | "roleplay";
  /** Names of the composed components, for diagnostics and tests. */
  components: string[];
}

export function buildSystemPrompt(options: PromptBuildOptions): BuiltPrompt {
  const { taglishMode, preferredTone, tutorMode, scenario } = options;

  if (scenario) {
    // Roleplay replaces the base persona: the character IS the prompt.
    const components = ["conversation-contract", `scenario:${scenario.id}`];
    return {
      systemPrompt: [CONVERSATION_CONTRACT, buildRoleplayContext(scenario)].join(
        "\n\n---\n\n"
      ),
      version: TAGALOG_AI_PROMPT_VERSION,
      mode: "roleplay",
      components,
    };
  }

  const components = [
    "conversation-contract",
    "base-persona",
    `language-mode:${taglishMode ? "taglish" : "tagalog"}`,
    `tone:${preferredTone}`,
    `tutor-mode:${tutorMode}`,
    "vocabulary-scaffolding",
    "style",
  ];

  const systemPrompt = [
    CONVERSATION_CONTRACT,
    BASE_PERSONA_INTRO,
    languageModeSection(taglishMode),
    toneSection(preferredTone),
    tutorModeSection(tutorMode),
    VOCABULARY_SCAFFOLDING_SECTION,
    STYLE_SECTION,
  ].join("\n\n---\n\n");

  return {
    systemPrompt,
    version: TAGALOG_AI_PROMPT_VERSION,
    mode: "conversation",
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
