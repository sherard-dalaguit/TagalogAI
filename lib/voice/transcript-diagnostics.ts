/**
 * Development-only diagnostics for Vapi transcript events.
 *
 * Goal (SRS Commit 2): observe the REAL event sequence — partial vs final,
 * cumulative vs incremental, duplicates, speech boundaries — before changing
 * transcript assembly logic. Attach during a dev call, run a short real
 * conversation, and read the per-event logs plus the end-of-call summary.
 *
 * Never active in production builds: everything is gated behind
 * `isTranscriptDebugEnabled()`, so no transcript text can leak into
 * production logs.
 */

import type Vapi from "@vapi-ai/web";

export function isTranscriptDebugEnabled(): boolean {
  if (typeof process === "undefined") return false;
  if (process.env.NEXT_PUBLIC_TRANSCRIPT_DEBUG === "true") return true;
  return process.env.NODE_ENV === "development";
}

interface ObservedTranscriptEvent {
  atMs: number;
  role: string;
  transcriptType: string;
  text: string;
}

interface DiagnosticsState {
  callStartedAt: number;
  events: ObservedTranscriptEvent[];
  otherMessageTypes: Record<string, number>;
  speechEvents: { type: "speech-start" | "speech-end"; atMs: number }[];
  duplicateCount: number;
  cumulativeEvidence: number;
  incrementalEvidence: number;
}

function now(state: DiagnosticsState): number {
  return Date.now() - state.callStartedAt;
}

function log(label: string, detail: unknown) {
  console.debug(`[vapi-diag] ${label}`, detail);
}

/**
 * Subscribes to the Vapi emitter and logs transcript-relevant events.
 * Returns a detach function. No-op outside development.
 */
export function attachTranscriptDiagnostics(vapi: Vapi): () => void {
  if (!isTranscriptDebugEnabled()) return () => {};

  const state: DiagnosticsState = {
    callStartedAt: Date.now(),
    events: [],
    otherMessageTypes: {},
    speechEvents: [],
    duplicateCount: 0,
    cumulativeEvidence: 0,
    incrementalEvidence: 0,
  };

  const onCallStart = () => {
    state.callStartedAt = Date.now();
    log("call-start", { at: new Date().toISOString() });
  };

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const onMessage = (message: any) => {
    const atMs = now(state);

    if (message?.type !== "transcript") {
      const type = String(message?.type ?? "unknown");
      state.otherMessageTypes[type] = (state.otherMessageTypes[type] ?? 0) + 1;
      log(`message:${type}`, { atMs });
      return;
    }

    const event: ObservedTranscriptEvent = {
      atMs,
      role: String(message.role ?? "unknown"),
      transcriptType: String(message.transcriptType ?? "unknown"),
      text: String(message.transcript ?? ""),
    };

    // Duplicate detection: identical role+type+text within 500ms of the previous event.
    const prev = state.events[state.events.length - 1];
    if (
      prev &&
      prev.role === event.role &&
      prev.transcriptType === event.transcriptType &&
      prev.text === event.text &&
      atMs - prev.atMs < 500
    ) {
      state.duplicateCount++;
      log("DUPLICATE transcript event", { atMs, role: event.role, text: event.text });
    }

    // Cumulative vs incremental evidence: compare consecutive partials of the same role.
    const prevSameRolePartial = [...state.events]
      .reverse()
      .find((e) => e.role === event.role && e.transcriptType === "partial");
    if (event.transcriptType === "partial" && prevSameRolePartial) {
      if (
        event.text.length > prevSameRolePartial.text.length &&
        event.text.startsWith(prevSameRolePartial.text.slice(0, 20))
      ) {
        state.cumulativeEvidence++;
      } else if (!event.text.includes(prevSameRolePartial.text.trim().split(" ")[0] ?? "")) {
        state.incrementalEvidence++;
      }
    }

    state.events.push(event);
    log(`transcript ${event.role}/${event.transcriptType}`, {
      atMs,
      chars: event.text.length,
      text: event.text,
    });
  };

  const onSpeechStart = () => {
    const atMs = now(state);
    state.speechEvents.push({ type: "speech-start", atMs });
    log("speech-start (assistant)", { atMs });
  };

  const onSpeechEnd = () => {
    const atMs = now(state);
    state.speechEvents.push({ type: "speech-end", atMs });
    log("speech-end (assistant)", { atMs });
  };

  const onCallEnd = () => {
    const finals = state.events.filter((e) => e.transcriptType === "final");
    const partials = state.events.filter((e) => e.transcriptType === "partial");
    const byRole = (role: string) => state.events.filter((e) => e.role === role).length;

    log("call-end SUMMARY", {
      totalTranscriptEvents: state.events.length,
      partials: partials.length,
      finals: finals.length,
      userEvents: byRole("user"),
      assistantEvents: byRole("assistant"),
      otherMessageTypes: state.otherMessageTypes,
      duplicates: state.duplicateCount,
      cumulativeEvidence: state.cumulativeEvidence,
      incrementalEvidence: state.incrementalEvidence,
      likelyPartialBehavior:
        state.cumulativeEvidence > state.incrementalEvidence * 2
          ? "cumulative"
          : state.incrementalEvidence > state.cumulativeEvidence * 2
            ? "incremental"
            : "inconclusive — inspect per-event logs",
      finalTexts: finals.map((f) => `${f.atMs}ms ${f.role}: ${f.text}`),
    });
  };

  vapi.on("call-start", onCallStart);
  vapi.on("message", onMessage);
  vapi.on("speech-start", onSpeechStart);
  vapi.on("speech-end", onSpeechEnd);
  vapi.on("call-end", onCallEnd);

  return () => {
    vapi.off("call-start", onCallStart);
    vapi.off("message", onMessage);
    vapi.off("speech-start", onSpeechStart);
    vapi.off("speech-end", onSpeechEnd);
    vapi.off("call-end", onCallEnd);
  };
}
