/**
 * Wires LatencyRecorder to a live Vapi call. Opt-in only:
 * NEXT_PUBLIC_LATENCY_PROBE=true. Never logs transcript text.
 *
 * Usage: set the flag, restart `npm run dev`, use headphones, run a call,
 * then in the browser console:
 *   __latencyProbe.summary()   // n, median, p90, min, max
 *   __latencyProbe.table()     // per-turn samples
 *   copy(__latencyProbe.json()) // full export incl. config + exclusions
 * See docs/latency-measurement.md for the protocol.
 */

import type Vapi from "@vapi-ai/web";
import {
  LATENCY_PROBE_DEFAULTS,
  LatencyRecorder,
  summarizeLatency,
} from "./latency-probe";

export function isLatencyProbeEnabled(): boolean {
  return (
    typeof process !== "undefined" &&
    process.env.NEXT_PUBLIC_LATENCY_PROBE === "true"
  );
}

interface ProbeHandle {
  summary: () => ReturnType<typeof summarizeLatency>;
  table: () => void;
  json: () => string;
}

declare global {
  interface Window {
    __latencyProbe?: ProbeHandle;
  }
}

export function attachLatencyProbe(vapi: Vapi): () => void {
  if (!isLatencyProbeEnabled() || typeof window === "undefined") return () => {};

  const config = LATENCY_PROBE_DEFAULTS;
  // One recorder for the page's lifetime so several calls accumulate into one run.
  const recorder = new LatencyRecorder(config);
  const now = () => performance.now();
  let detachMic: (() => void) | null = null;

  const onCallStart = async () => {
    const call = vapi.getDailyCallObject();
    if (!call) {
      console.warn("[latency-probe] no Daily call object; mic timing unavailable");
      return;
    }
    const onLevel = (e?: { audioLevel?: number }) => {
      if (typeof e?.audioLevel === "number") recorder.micLevel(now(), e.audioLevel);
    };
    call.on("local-audio-level", onLevel);
    await call.startLocalAudioLevelObserver(config.micSampleIntervalMs);
    detachMic = () => {
      call.off("local-audio-level", onLevel);
      if (call.isLocalAudioLevelObserverRunning()) call.stopLocalAudioLevelObserver();
    };
  };

  const onCallEnd = () => {
    detachMic?.();
    detachMic = null;
    console.info("[latency-probe] call ended", summarizeLatency(latencies()));
  };

  const onSpeechStart = () => {
    const result = recorder.agentAudioStart(now());
    if (result.kind === "sample") {
      console.info(`[latency-probe] turn ${result.sample.turn}: ${result.sample.latencyMs} ms`);
    } else {
      console.info(
        `[latency-probe] turn ${result.exclusion.turn}: excluded (${result.exclusion.reason})`
      );
    }
  };

  const onSpeechEnd = () => recorder.agentAudioEnd(now());

  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const onMessage = (message: any) => {
    if (message?.type === "transcript" && message.role === "user" && message.transcriptType === "final") {
      recorder.userFinalTranscript(now());
    } else if (message?.type === "model-output") {
      recorder.modelOutput(now());
    }
  };

  const latencies = () => recorder.getSamples().map((s) => s.latencyMs);

  window.__latencyProbe = {
    summary: () => summarizeLatency(latencies()),
    table: () => console.table(recorder.getSamples()),
    json: () =>
      JSON.stringify(
        {
          definition:
            "latency = Vapi speech-start (agent audio arriving at browser) − last learner mic sample ≥ threshold",
          capturedAt: new Date().toISOString(),
          config,
          // Model and pacing live on the dashboard assistant, invisible to the client.
          assistantSettings: "record model and pacing from the Vapi dashboard",
          summary: summarizeLatency(latencies()),
          samples: recorder.getSamples(),
          exclusions: recorder.getExclusions(),
        },
        null,
        2
      ),
  };

  vapi.on("call-start", onCallStart);
  vapi.on("call-end", onCallEnd);
  vapi.on("speech-start", onSpeechStart);
  vapi.on("speech-end", onSpeechEnd);
  vapi.on("message", onMessage);
  console.info("[latency-probe] enabled");

  return () => {
    detachMic?.();
    vapi.off("call-start", onCallStart);
    vapi.off("call-end", onCallEnd);
    vapi.off("speech-start", onSpeechStart);
    vapi.off("speech-end", onSpeechEnd);
    vapi.off("message", onMessage);
    delete window.__latencyProbe;
  };
}
