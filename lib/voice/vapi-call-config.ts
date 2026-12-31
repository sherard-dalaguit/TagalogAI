/**
 * Builds the assistant overrides that keep repository code — not the Vapi
 * dashboard — the source of truth for the live system prompt (SRS §14).
 *
 * The prompt travels as a template variable: the dashboard assistant's system
 * prompt must be exactly `{{systemPrompt}}`. Restricted public keys (Allowed
 * Assistants set, or Transient Assistant off) reject any override other than
 * `variableValues` with a 403 from 2027-01-12, so do NOT add fields such as
 * `model` or `startSpeakingPlan` here. Model and pacing live on the dashboard
 * assistant; see docs/personal-fluency/vapi-dashboard-migration.md.
 *
 * Rollback: set NEXT_PUBLIC_USE_CODE_PROMPT=false and restore the legacy
 * dashboard prompt (it uses its own template variables).
 */

import type { BuiltPrompt } from "@/lib/prompts/prompt-builder";

export function isCodePromptEnabled(): boolean {
  return process.env.NEXT_PUBLIC_USE_CODE_PROMPT !== "false";
}

export function buildAssistantOverrides(built: BuiltPrompt): {
  variableValues: { systemPrompt: string };
} {
  return { variableValues: { systemPrompt: built.systemPrompt } };
}
