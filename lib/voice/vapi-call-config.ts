/**
 * Builds the assistant overrides that make repository code — not the Vapi
 * dashboard — the source of truth for the live system prompt (SRS §14,
 * Option B). The dashboard assistant is still referenced by ID so its voice,
 * transcriber, and first-message settings continue to apply; only the model
 * block (and with it the system prompt) is overridden from code.
 *
 * IMPORTANT: overriding `model` replaces the assistant's ENTIRE model config
 * for the call, so the provider/model here must match (or deliberately
 * replace) what the dashboard uses. Configure via NEXT_PUBLIC_VAPI_MODEL.
 *
 * Rollback: set NEXT_PUBLIC_USE_CODE_PROMPT=false to fall back to the legacy
 * dashboard-prompt path with template variables.
 */

import type { AssistantOverrides, OpenAIModel } from "@vapi-ai/web/dist/api";
import type { BuiltPrompt } from "@/lib/prompts/prompt-builder";

export const DEFAULT_VAPI_MODEL: OpenAIModel["model"] = "gpt-4o";

/**
 * Conversational pacing defaults (SRS §21), all env-tunable:
 * - waitSeconds: silence after the user stops before the assistant replies.
 *   Higher tolerates thinking pauses and Filipino fillers mid-thought;
 *   lower feels snappier. 0.8s is the compromise default.
 * - bargeInWords: user words that cancel assistant speech. 1 = fastest
 *   interruption, at the cost of occasional false barge-ins from backchannels
 *   ("mm", "oo") — acceptable for a practice tool that prioritizes the user.
 * - backoffSeconds: how long the assistant stays quiet after being
 *   interrupted, so the user can actually take the floor.
 */
export const VOICE_PACING_DEFAULTS = {
  waitSeconds: 0.8,
  bargeInWords: 1,
  backoffSeconds: 1,
};

function envNumber(name: string, fallback: number, min: number, max: number): number {
  const raw = process.env[name];
  if (!raw) return fallback;
  const value = Number(raw);
  if (!Number.isFinite(value)) return fallback;
  return Math.min(max, Math.max(min, value));
}

export function getVoicePacing() {
  return {
    waitSeconds: envNumber("NEXT_PUBLIC_VAPI_WAIT_SECONDS", VOICE_PACING_DEFAULTS.waitSeconds, 0, 5),
    bargeInWords: envNumber("NEXT_PUBLIC_VAPI_BARGE_WORDS", VOICE_PACING_DEFAULTS.bargeInWords, 0, 10),
    backoffSeconds: envNumber("NEXT_PUBLIC_VAPI_BACKOFF_SECONDS", VOICE_PACING_DEFAULTS.backoffSeconds, 0, 10),
  };
}

export function isCodePromptEnabled(): boolean {
  return process.env.NEXT_PUBLIC_USE_CODE_PROMPT !== "false";
}

export function buildAssistantOverrides(built: BuiltPrompt): AssistantOverrides {
  const model = (process.env.NEXT_PUBLIC_VAPI_MODEL ??
    DEFAULT_VAPI_MODEL) as OpenAIModel["model"];
  const pacing = getVoicePacing();

  return {
    model: {
      provider: "openai",
      model,
      messages: [{ role: "system", content: built.systemPrompt }],
    },
    startSpeakingPlan: {
      waitSeconds: pacing.waitSeconds,
    },
    stopSpeakingPlan: {
      numWords: pacing.bargeInWords,
      backoffSeconds: pacing.backoffSeconds,
    },
  };
}
