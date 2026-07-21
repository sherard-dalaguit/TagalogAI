# Personal Fluency Redesign — Setup, Verification & Acceptance Status

Implemented across commits `c9bdd4e` → `64ade1e` on `5/system_redesign` (2026-07-17/18).
Companion docs: [alignment-report.md](alignment-report.md), [vapi-dashboard-migration.md](vapi-dashboard-migration.md), [voice-tuning.md](voice-tuning.md).

## Environment variables

Required (unchanged): `MONGODB_URI`, `AUTH_*`, `NEXT_PUBLIC_VAPI_WEB_TOKEN`,
`NEXT_PUBLIC_VAPI_ASSISTANT_ID`, `OPENAI_API_KEY`, `NEXT_PUBLIC_APP_URL`.

Added by the redesign (all optional, shown with defaults):

```
NEXT_PUBLIC_USE_CODE_PROMPT=true    # false = rollback to dashboard prompt
NEXT_PUBLIC_VAPI_MODEL=gpt-4o       # model sent with prompt overrides
NEXT_PUBLIC_TRANSCRIPT_DEBUG=false  # force transcript event diagnostics
DAILY_VOICE_LIMIT_MINUTES=30
USAGE_TIMEZONE=                     # IANA name; SET THIS on UTC hosts (e.g. Vercel)
NEXT_PUBLIC_VAPI_WAIT_SECONDS=0.8
NEXT_PUBLIC_VAPI_BARGE_WORDS=1
NEXT_PUBLIC_VAPI_BACKOFF_SECONDS=1
```

## Full smoke-test checklist

Prereqs: `npm run test` (119 tests), `npx tsc --noEmit`, `npm run build` all pass.
Run `npm run dev`, DevTools console on **Verbose** (diagnostics use console.debug).

1. **Prompt ownership**: start a Casual call → `[prompt-diag]` shows
   `version: 2026-07-personal-fluency-v6`, `overridesSent: true`, components
   including `conversation-contract` and `casual-immersion`. If the AI says the
   session settings did not load, the dashboard fallback fired — overrides are
   not reaching Vapi.
2. **Casual behavior**: say "Pagod ako sa trabaho today." → short friend-like
   reaction, no advice, no correction, not a question every turn.
3. **Coach mode**: pick Rapid-Fire → fast short questions; corrections one at a
   time, "Mas natural: ..." pattern.
4. **Transcript**: speak one long sentence with a mid-thought pause → live row
   grows word-by-word, lands as one turn; interrupt the AI → its turn is marked
   interrupted in `rawTranscript`.
5. **Scenario + director**: run BGC Date Night → beats appear every ~2-4 of your
   turns (rain, the wait...); interview her relentlessly → drier replies; scene
   wraps up by itself after the arc.
6. **Review**: after the call — 1-2 strengths, ≤3 improvements, Phrases Worth
   Stealing, one Next Session Focus, metrics strip with talk share; for the date
   scenario, the Date Debrief section.
7. **Memory**: after two sessions with a similar mistake, `/fluency` shows it as
   confirmed (2×); next casual call's `[prompt-diag]` components include
   `fluency-memory`.
8. **Limit**: time chip starts at remaining-of-30:00; amber under 5 min, red
   pulse under 1 min; hitting 0 ends the call through the editor + review flow.

## Vapi dashboard verification

The dashboard must contain only the fallback wrapper prompt (see
[vapi-dashboard-migration.md](vapi-dashboard-migration.md) for the exact text and
rollback). Voice, transcriber, and first message stay dashboard-owned. The
dashboard model should match `NEXT_PUBLIC_VAPI_MODEL` or be knowingly superseded.
**Repository changes never update the dashboard — any dashboard change is manual.**

## Rollback

- Prompt: `NEXT_PUBLIC_USE_CODE_PROMPT=false` (restore full dashboard prompt from
  `lib/prompts/base-persona.ts` if it was already reduced).
- Pacing: unset the three pacing env vars → defaults; dashboard plans apply only
  if the overrides stop being sent.
- Limit: `DAILY_VOICE_LIMIT_MINUTES=10` reproduces the old allowance.
- Any commit is individually revertable; each was kept working and self-contained.

## Known limitations

- **Talk ratio is word-share, not audio time** — per-speaker audio durations are
  not exposed client-side. Good enough to track the 65% goal directionally.
- **Tagalog ratio is a heuristic** (wordlist + orthography letters); Taglish
  loanwords count as English by design.
- **Emotional state lives in the model** — code seeds the starting state; there
  is no per-turn numeric tracking (single-model-call MVP per SRS §10.2).
- **Beat triggers are pacing-based** — topic/emotional-state triggers fire on the
  turn-count cadence for now, framed by the director note.
- **Comfortable/difficult topics are manual** on `/fluency`; the review does not
  auto-derive them yet.
- **Timezone boundary** samples the offset at query time — within ~1h of a DST
  transition the day boundary can shift (Asia/Manila unaffected).
- **Baseline lint debt**: ~20 pre-existing errors in untouched files, plus one
  pre-existing `set-state-in-effect` in Agent.tsx's call-end snapshot effect.

## SRS §28 acceptance criteria status

| Criterion | Status |
|---|---|
| Talk time regularly >65%, casual replies <30 words | Prompt-enforced + measured per session; verify over real use |
| Casual: no advice / constant questions / mid-conversation corrections | Done (contract + casual mode, v6) |
| Coach: targeted, one correction at a time | Done |
| Scenarios: in character, events + decisions, natural endings | Done (director + 5 scenarios) |
| Dating characters: believable, context-sensitive, can be negative, no stereotypes, not auto-attracted | Done (emotional realism + boundaries) |
| Transcripts: coherent turns, Taglish preserved, interruptions marked | Done (assembler + normalizer, 30+ tests) |
| Prompt code-owned, versioned, no conflicting dashboard prompt | Done in code; **dashboard reduction is manual — verify** |
| 30-minute configurable limit, warnings, graceful save | Done |
| Concise review; future sessions respond to recurring weaknesses | Done (review v2 + fluency memory) |
| Small reviewable commits, no monolith | 18 commits, each type-checked/tested |
| User enjoys it enough to return | Yours to judge |

## Next-phase recommendations

1. Auto-derive topic comfort from reviews (small schema addition).
2. Session-length presets and remaining SRS quick-start presets (§22.2).
3. Mid-call voice commands ("Mas maikli", "Correct me now") via keyword detection
   on user transcripts + director-note injection — the plumbing already exists.
4. Scenario recommendations from fluency memory (recentScenarios is already stored).
5. Deepgram/transcriber language tuning if Tagalog mis-transcription ("Como esta")
   keeps polluting transcripts — dashboard-side today.
6. Burn down baseline lint debt in one dedicated chore commit.
