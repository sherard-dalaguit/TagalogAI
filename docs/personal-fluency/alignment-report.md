# Personal Fluency Redesign — Repository Alignment Report

SRS: "TagalogAI Personal Fluency System Redesign" (2026-07). This report maps the SRS to the
real repository per SRS §7 and §26 Step 2. No production behavior changes in this commit.

## 1. Current architecture summary

- **Framework**: Next.js 16 (App Router) + TypeScript, React 19, Tailwind v4 + Radix UI.
- **Auth**: NextAuth v5 beta (Google + GitHub OAuth), `auth.ts`.
- **Persistence**: MongoDB + Mongoose. Models in `database/`:
  `User` (preferences: `correctionIntensity`, `taglishMode`, `preferredTone`, `tutorMode`,
  `tagalogFeedbackStyle`, `wallpaper`), `VoiceSession` (transcript, mode, scenario, duration),
  `FeedbackSummary`, `Account`, `Assessment` (unwired).
- **Voice**: `@vapi-ai/web@2.5.2`, client-side singleton in `lib/vapi.sdk.ts`.
- **Post-session AI review**: OpenAI (`gpt-5`, Zod structured output) in
  `lib/server/runAIReview.ts`, triggered by `POST /api/feedback/[id]`.
- **Tooling**: `npm run lint` (ESLint 9 flat config), `npx tsc --noEmit` for types.
  **No test framework is configured** — one must be added (Vitest chosen; see revised plan).

## 2. Current voice-call lifecycle

All voice logic is client-side in `components/voice-agent/Agent.tsx`:

1. User picks mode on `app/(root)/practice/page.tsx` (Free Conversation | Scenario Roleplay
   with 10 scripted scenarios from `lib/roleplay/scenarios.ts`).
2. `handleCall()` → `POST /api/sessions` creates a `VoiceSession` doc.
3. `vapi.start(NEXT_PUBLIC_VAPI_ASSISTANT_ID, { variableValues })` — a **permanent dashboard
   assistant** referenced by ID, with four template variables injected:
   `taglishMode`, `preferredTone`, `tutorMode`, `roleplayContext`.
4. During the call: `message` events with `type === 'transcript'` are consumed;
   duration is synced to `PATCH /api/sessions/[id]` every 15s; a 1s ticker enforces the
   daily limit client-side and disconnects at 0.
5. On end: transcript snapshot → `TranscriptEditModal` (manual fix-up) →
   `PATCH /api/sessions/[id]` (final transcript + duration) → `POST /api/feedback/[id]`
   (OpenAI review) → redirect to `/sessions/[id]`.

## 3. Current prompt ownership

- The **entire system prompt lives in the Vapi dashboard** (base persona: "friendly young
  woman from Manila", language mode, tone, tutor mode, vocabulary scaffolding, pacing, style),
  parameterized by the four `variableValues` above. The user has provided the full dashboard
  prompt text; it is reproduced in code in Commit 5.
- `lib/roleplay/scenarios.ts#buildRoleplayContext()` builds the `{{roleplayContext}}` block in
  code — the only prompt fragment currently version-controlled.
- The dashboard prompt has a guard: if `roleplayContext` starts with "ROLEPLAY MODE ACTIVE",
  the base persona below it is skipped.
- **Model, voice, and transcriber settings are dashboard-only and unknown to the repo.**

## 4. Current transcript event flow

- `Agent.tsx#onMessage` ignores everything except `type === 'transcript'` &&
  `transcriptType === 'final'`. **Partial transcripts are discarded** — there is no live
  partial row (SRS §22.5 gap).
- Final fragments from the same speaker are merged only if they arrive within an **1800ms
  wall-clock window** of the previous one; otherwise a new row is created. This is the
  fragmentation source: pauses > 1.8s split one thought into multiple rows.
- At feedback time, `mergeMessages()` re-merges with a **different 1200ms window** — two
  divergent merge passes over the same data.
- No raw fragments are retained; `SavedMessage { role, content, ts }` is the only shape.
- Whether Vapi final events are cumulative or incremental, and how interruptions surface,
  has **not been verified against real events** — Commit 2 adds diagnostics for this.
  `types/vapi.d.ts` declares partial/final transcript types but is unused by `Agent.tsx`
  (it uses `any`).

## 5. Current storage model

- `VoiceSession.transcript: [{ order?, speaker: 'user'|'ai'|'unknown', text }]` — merged,
  post-edit turns only. No raw/cleaned distinction, no timing, no interruption flags.
- Duration: `durationSeconds` PATCHed every 15s and at end (last-write-wins; a crashed tab
  loses ≤15s, acceptable).

## 6. Current usage limits

- `lib/server/usage.ts`: `DAILY_LIMIT_SECONDS = 600` **hardcoded**; summed from today's
  `VoiceSession.durationSeconds`; "today" = **server-timezone midnight**
  (`new Date().setHours(0,0,0,0)`). Client hardcodes a 600s default too (`Agent.tsx:55`).
- Warning UX exists partially (red pulse under 60s remaining); no 5-minute warning.

## 7. Reusable features (keep, don't rewrite)

- Session create/PATCH API routes and `VoiceSession` model (extend, not replace).
- `TranscriptEditModal` post-call editor — feeds cleaned turns nicely.
- Daily-usage endpoint + client display.
- `runAIReview` structured-output pipeline (session review in Commit 14 builds on it).
- Scenario selection UI in `practice/page.tsx` (extended in Commits 10–11).
- `buildRoleplayContext` pattern — replaced by the prompt builder but proves the
  variable-injection path works.

## 8. SRS conflicts and resolutions

| SRS assumption | Repository reality | Resolution |
|---|---|---|
| Conceptual `conversation/prompts/...` tree (§23) | No such tree; prompts in dashboard + `lib/roleplay/` | Use `lib/prompts/` + `lib/voice/`, matching existing `lib/` convention |
| Three modes (§8) | Two modes: `conversation`, `roleplay`; `VoiceSession.mode` enum has legacy values | Add `coach` (Commit 8); keep legacy enum values for old docs |
| Correction settings None/EOS/Light/Normal/Intensive (§12.3) | `correctionIntensity: minimal\|moderate\|aggressive` + `tutorMode: none\|implicit\|inline` | Map existing fields first; only migrate the User schema when modes land (Commit 7+), not during prompt migration |
| Talk-time from audio durations (§20.3) | Only `speech-start/end` events for the **assistant** exist client-side | Timestamped turns from the assembler are the realistic MVP source; note accuracy limit |
| Tests exist (§24) | No test runner | Add Vitest in Commit 3 (`npm run test`), config `vitest.config.ts` |
| Server-side scenario/emotional state (§10) | 100% client-driven calls; no server in the loop during a call | MVP: single system prompt with scenario state baked in at call start (SRS §10.2 already prefers this); mid-call state injection is limited — documented risk |
| Reset "at user timezone midnight" (§16.4) | Server-timezone midnight | Commit 9: env-configurable `USAGE_TIMEZONE`, default documented |

## 9. Exact files expected to change (Commits 2–6)

- **Commit 2** (diagnostics): new `lib/voice/transcript-diagnostics.ts`; wire into
  `components/voice-agent/Agent.tsx` (dev-only, env-gated).
- **Commit 3** (assembly): new `lib/voice/transcript-assembler.ts`, `lib/voice/types.ts`;
  tests in `lib/voice/__tests__/transcript-assembler.test.ts`; Vitest devDependency +
  `vitest.config.ts` + `test` script; `Agent.tsx` swaps inline merging for the assembler and
  gains a live partial row.
- **Commit 4** (raw/cleaned): new `lib/voice/transcript-normalizer.ts` + tests;
  `database/voice-session.model.ts` gains optional `rawTranscript` + `cleanupVersion`;
  `app/api/sessions/[id]/route.ts` PATCH accepts them; `Agent.tsx` sends both.
- **Commit 5** (prompt in code): new `lib/prompts/version.ts`,
  `lib/prompts/conversation-contract.ts`, `lib/prompts/base-persona.ts`,
  `lib/prompts/prompt-builder.ts`, `lib/prompts/__tests__/prompt-builder.test.ts`.
  No runtime wiring yet.
- **Commit 6** (activation): `Agent.tsx` passes assistant overrides
  (`model.messages` from the builder) to `vapi.start()`; env flag
  `NEXT_PUBLIC_USE_CODE_PROMPT` for rollback; new
  `docs/personal-fluency/vapi-dashboard-migration.md`; `CLAUDE.md` env-var docs updated.

Verified SDK surface (`@vapi-ai/web@2.5.2` `dist/vapi.d.ts` / `api.d.ts`):
`start(assistant?: CreateAssistantDTO | string, assistantOverrides?: AssistantOverrides, ...)`;
`AssistantOverrides.model` accepts an `OpenAIModel { provider: "openai", model, messages }`;
`AssistantOverrides.variableValues` also exists. **Option B (assistant overrides) is chosen**:
keep the dashboard assistant for voice/transcriber config, override the model + system prompt
from code. The dashboard's model/voice settings are unknown to the repo, so the override model
is env-configurable and must be matched to the dashboard by the user (see migration doc).

## 10. Potential regressions to watch

1. **Transcript UI behavior changes** (Commit 3): live view gains a partial row; merge
   timing changes may alter how turns are grouped in the edit modal.
2. **Prompt behavior shift** (Commit 6): overriding `model.messages` replaces the dashboard
   prompt wholesale; if the env-configured model/provider differs from the dashboard's, voice
   latency or quality may change. Rollback flag provided.
3. **Feedback pipeline input shape**: `runAIReview` consumes `transcript` turns; raw/cleaned
   split must keep the existing `transcript` field semantics (cleaned) to avoid breaking it.
4. **Daily-limit disconnect path** unchanged until Commit 9 — still 10 minutes.

## 11. Revised commit sequence (this phase)

1. `docs: map personal fluency redesign to existing architecture` (this commit)
2. `chore: add development diagnostics for Vapi transcript events`
3. `fix: assemble streaming transcript fragments into coherent turns`
4. `feat: add raw and cleaned transcript representations`
5. `refactor: move voice-agent prompt composition into code`
6. `feat: configure Vapi sessions with code-owned prompts`

Later phases follow SRS §25 (Commits 7–18) and will be re-planned against the repo state
after this phase ships.

## 12. User verification reminder (SRS §7)

**Please verify** that this plan matches your expectations of the real folder structure —
in particular: new code under `lib/voice/` and `lib/prompts/`, Vitest as the test runner,
and Option B (assistant overrides, dashboard assistant retained for voice/transcriber
settings). After Commit 6, the Vapi dashboard prompt still exists and must be manually
reduced — modifying repository code does not update the dashboard. The migration doc will
give exact steps.
