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

export function isCodePromptEnabled(): boolean {
  return process.env.NEXT_PUBLIC_USE_CODE_PROMPT !== "false";
}

export function buildAssistantOverrides(built: BuiltPrompt): AssistantOverrides {
  const model = (process.env.NEXT_PUBLIC_VAPI_MODEL ??
    DEFAULT_VAPI_MODEL) as OpenAIModel["model"];

  return {
    model: {
      provider: "openai",
      model,
      messages: [{ role: "system", content: built.systemPrompt }],
    },
  };
}
