import {vapi} from "@/lib/vapi.sdk";
import {useEffect, useRef, useState} from "react";
import {useRouter} from "next/navigation";
import Image from "next/image";
import {cn} from "@/lib/utils";
import {IUserDoc} from "@/database/user.model";
import {RoleplayScenario, buildRoleplayContext} from "@/lib/roleplay/scenarios";
import {PersonalScenario} from "@/lib/roleplay/scenario-schema";
import {ScenarioManager} from "@/lib/roleplay/scenario-manager";
import {attachTranscriptDiagnostics} from "@/lib/voice/transcript-diagnostics";
import {attachLatencyProbe} from "@/lib/voice/latency-probe-attach";
import {buildAssistantOverrides, isCodePromptEnabled} from "@/lib/voice/vapi-call-config";
import {buildSystemPrompt, logPromptDiagnostics, promptHash} from "@/lib/prompts/prompt-builder";
import {CoachActivity} from "@/lib/prompts/conversation-coach";
import {buildFluencyPromptSummary} from "@/lib/fluency/profile-updater";
import {TranscriptAssembler} from "@/lib/voice/transcript-assembler";
import {cleanTurns, TRANSCRIPT_CLEANUP_VERSION} from "@/lib/voice/transcript-normalizer";
import {computeSessionMetrics} from "@/lib/voice/session-metrics";
import {ConversationTurn} from "@/lib/voice/types";
import {deliverFeedback} from "@/lib/feedback/deliver-feedback";
import TranscriptEditModal from "./TranscriptEditModal";

enum CallStatus {
  INACTIVE = "INACTIVE",
  CONNECTING = "CONNECTING",
  ACTIVE = "ACTIVE",
  FINISHED = "FINISHED"
}

export interface SavedMessage {
  role: 'user' | 'system' | 'assistant';
  content: string;
  ts: number;
}

interface AgentProps {
  user: IUserDoc;
  practiceMode?: "casual" | "coach" | "roleplay" | null;
  scenario?: RoleplayScenario | PersonalScenario | null;
  coachActivity?: CoachActivity | null;
}

function turnsToSavedMessages(turns: ConversationTurn[]): SavedMessage[] {
  return turns.map((t) => ({ role: t.speaker, content: t.text, ts: t.endedAt }));
}


const Agent = ({ user, practiceMode, scenario, coachActivity }: AgentProps) => {
  const router = useRouter();
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [callStatus, setCallStatus] = useState<CallStatus>(CallStatus.INACTIVE);
  const [messages, setMessages] = useState<SavedMessage[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);

  const [isGeneratingFeedback, setIsGeneratingFeedback] = useState(false);
  // Set when feedback fails; holds what "Try again" needs to resume.
  const [failedFeedback, setFailedFeedback] = useState<{
    messages: SavedMessage[];
    duration: number;
    transcriptSaved: boolean;
  } | null>(null);
  const [dailyTimeUsed, setDailyTimeUsed] = useState<number>(0);
  const [dailyLimit, setDailyLimit] = useState<number>(1800); // Default 30 minutes; server value overrides on load
  const [callStartTime, setCallStartTime] = useState<number | null>(null);
  const [currentCallDuration, setCurrentCallDuration] = useState<number>(0);

  const [showTranscriptEditor, setShowTranscriptEditor] = useState(false);
  const [transcriptSnapshot, setTranscriptSnapshot] = useState<SavedMessage[]>([]);
  const [rawTurnsSnapshot, setRawTurnsSnapshot] = useState<ConversationTurn[]>([]);
  const [frozenCallDuration, setFrozenCallDuration] = useState<number>(0);

  const assemblerRef = useRef<TranscriptAssembler | null>(null);
  if (assemblerRef.current === null) assemblerRef.current = new TranscriptAssembler();
  const [activePartial, setActivePartial] = useState<string | null>(null);

  // Scenario director: paces story beats for personal scenarios (null otherwise).
  const scenarioManagerRef = useRef<ScenarioManager | null>(null);
  const directedUserTurnsRef = useRef(0);

  // Personal fluency memory summary, composed into casual/coach prompts.
  const [fluencySummary, setFluencySummary] = useState<string>("");

  useEffect(() => {
    const fetchFluencyProfile = async () => {
      try {
        const res = await fetch("/api/fluency-profile");
        const data = await res.json();
        if (data.success && data.data) {
          setFluencySummary(buildFluencyPromptSummary(data.data));
        }
      } catch (err) {
        console.error("Error fetching fluency profile:", err);
      }
    };
    fetchFluencyProfile();
  }, []);

  useEffect(() => {
    const fetchUsage = async () => {
      try {
        const res = await fetch("/api/user/daily-usage");
        const data = await res.json();
        if (data.success) {
          setDailyTimeUsed(data.data.totalSeconds);
          setDailyLimit(data.data.dailyLimitSeconds);
        }
      } catch (err) {
        console.error("Error fetching daily usage:", err);
      }
    };
    fetchUsage();
  }, []);

  async function handleDisconnect() {
    if (callStatus === CallStatus.FINISHED) return;
    setCallStatus(CallStatus.FINISHED);
    await vapi.stop();
  }

  useEffect(() => {
    let interval: NodeJS.Timeout;
    let syncInterval: NodeJS.Timeout;

    if (callStatus === CallStatus.ACTIVE && callStartTime && sessionId) {
      interval = setInterval(() => {
        const elapsed = Math.floor((Date.now() - callStartTime) / 1000);
        setCurrentCallDuration(elapsed);

        if (dailyTimeUsed + elapsed >= dailyLimit) {
          handleDisconnect();
        }
      }, 1000);

      // Periodic sync to server every 15 seconds
      syncInterval = setInterval(async () => {
        const elapsed = Math.floor((Date.now() - callStartTime) / 1000);
        try {
          await fetch(`/api/sessions/${sessionId}`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
              durationSeconds: elapsed,
            }),
          });
        } catch (err) {
          console.error("Error syncing duration:", err);
        }
      }, 15000);
    }
    return () => {
      clearInterval(interval);
      clearInterval(syncInterval);
    };
  }, [callStatus, callStartTime, dailyTimeUsed, dailyLimit, sessionId]);

  // Dev-only: log raw Vapi transcript events to verify real event behavior (no-op in prod).
  useEffect(() => attachTranscriptDiagnostics(vapi), []);

  // Opt-in response-latency measurement (NEXT_PUBLIC_LATENCY_PROBE=true; see docs/latency-measurement.md).
  useEffect(() => attachLatencyProbe(vapi), []);

  useEffect(() => {
    const onCallStart = () => {
      setCallStatus(CallStatus.ACTIVE);
      setCallStartTime(Date.now());
    };
    const syncFromAssembler = () => {
      const assembler = assemblerRef.current!;
      setMessages(turnsToSavedMessages(assembler.getTurns()));
      // Preview = last open turn + active partial, so the live row grows
      // smoothly even when the provider finalizes mid-sentence chunks.
      setActivePartial(assembler.getActiveTurnPreview()?.text ?? null);
    };

    const onCallEnd = () => {
      // Flush any in-flight partial: a final may never arrive once the call ends.
      assemblerRef.current!.endCall();
      syncFromAssembler();
      setCallStatus(prevStatus =>
        prevStatus === CallStatus.FINISHED ? prevStatus : CallStatus.FINISHED
      );
      setCallStartTime(null);
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const onMessage = (message: any) => {
      if (message.type !== 'transcript') return;

      const role = message.role;
      if (role !== 'user' && role !== 'assistant') return;

      const text = (message.transcript ?? '').trim();
      if (!text) return;

      assemblerRef.current!.handleFragment({
        speaker: role,
        text,
        isFinal: message.transcriptType === 'final',
        receivedAt: Date.now(),
      });
      syncFromAssembler();

      // Scenario director: on each new finalized user turn, maybe inject a
      // hidden story-beat note the character will act on (SRS 10.2).
      const manager = scenarioManagerRef.current;
      if (manager && message.transcriptType === 'final' && role === 'user') {
        const userTurns = assemblerRef.current!
          .getTurns()
          .filter((t) => t.speaker === 'user').length;
        if (userTurns > directedUserTurnsRef.current) {
          directedUserTurnsRef.current = userTurns;
          const directive = manager.recordUserTurn();
          if (directive) {
            vapi.send({
              type: 'add-message',
              message: { role: 'system', content: directive.directorNote },
              triggerResponseEnabled: false,
            });
          }
        }
      }
    };

    const onSpeechStart = () => setIsSpeaking(true);
    const onSpeechEnd = () => setIsSpeaking(false);

    const onError = (error: Error) => console.log('Error', error);

    vapi.on('call-start', onCallStart);
    vapi.on('call-end', onCallEnd);
    vapi.on('message', onMessage);
    vapi.on('speech-start', onSpeechStart);
    vapi.on('speech-end', onSpeechEnd);
    vapi.on('error', onError);

    return () => {
      vapi.off('call-start', onCallStart);
      vapi.off('call-end', onCallEnd);
      vapi.off('message', onMessage);
      vapi.off('speech-start', onSpeechStart);
      vapi.off('speech-end', onSpeechEnd);
      vapi.off('error', onError);
    }
  }, [])

  const handleGenerateFeedback = async (
    messages: SavedMessage[],
    durationOverride?: number,
    previous?: { transcriptSaved: boolean },
  ) => {
    setFailedFeedback(null);
    const effectiveDuration = durationOverride ?? currentCallDuration;
    if (messages.length === 0 && effectiveDuration === 0) {
      console.log('No messages or duration to generate feedback for.');
      router.push('/practice');
      return;
    }

    setIsGeneratingFeedback(true);
    console.log('Generating feedback for', messages.length, 'messages');

    // Turns arrive already merged by the TranscriptAssembler.
    const merged = messages;

    const result = await deliverFeedback({
      sessionId: sessionId!,
      previous,
      sessionPatch: {
        transcript: merged.map((m, i) => ({
          order: i,
          speaker: m.role === 'assistant' ? 'ai' : 'user',
          text: m.content
        })),
        rawTranscript: rawTurnsSnapshot.map((t, i) => ({
          order: i,
          speaker: t.speaker === 'assistant' ? 'ai' : 'user',
          text: t.text,
          interrupted: t.interrupted,
        })),
        cleanupVersion: TRANSCRIPT_CLEANUP_VERSION,
        metrics: computeSessionMetrics(cleanTurns(rawTurnsSnapshot)),
        endedAt: new Date(),
        durationSeconds: effectiveDuration,
      },
      feedbackRequest: {
        userId: user._id,
        transcript: merged.map((m, i) => ({
          order: i,
          speaker: m.role === 'assistant' ? 'ai' : 'user',
          text: m.content
        })),
        correctionIntensity: user.preferences.correctionIntensity,
        taglishMode: user.preferences.taglishMode,
        preferredTone: user.preferences.preferredTone,
        tagalogFeedbackStyle: user.preferences.tagalogFeedbackStyle ?? "natural",
        scenarioId: scenario?.id ?? undefined,
        scenarioTitle: scenario?.title ?? undefined,
        aiRole: scenario
          ? "kind" in scenario
            ? scenario.aiCharacter.relationshipToUser
            : scenario.aiRole
          : undefined,
        scenarioStages: scenario && "stages" in scenario ? scenario.stages : undefined,
        datingContext:
          scenario && "kind" in scenario && scenario.category === "dating"
            ? {
                characterName: scenario.aiCharacter.name,
                personality: scenario.aiCharacter.personality,
                boundaries: scenario.aiCharacter.boundaries ?? [],
                dislikes: scenario.aiCharacter.dislikes ?? [],
                initialInterest: scenario.aiCharacter.initialInterest ?? "neutral",
              }
            : undefined,
      },
    });

    if (result.ok) {
      router.push(`/sessions/${sessionId}`);
    } else {
      setIsGeneratingFeedback(false);
      setFailedFeedback({
        messages,
        duration: effectiveDuration,
        transcriptSaved: result.transcriptSaved,
      });
    }
  }

  useEffect(() => {
    if (callStatus !== CallStatus.FINISHED) return;

    const rawTurns = assemblerRef.current!.getTurns();
    const cleanedTurns = cleanTurns(rawTurns);
    const snapshotDuration = currentCallDuration;

    if (snapshotDuration > 0) {
      setDailyTimeUsed(prev => prev + snapshotDuration);
      setCurrentCallDuration(0);
    }

    setRawTurnsSnapshot(rawTurns);
    setTranscriptSnapshot(turnsToSavedMessages(cleanedTurns));
    setFrozenCallDuration(snapshotDuration);
    setShowTranscriptEditor(true);
  }, [callStatus]) // Only trigger on status change

  const handleCall = async () => {
    setCallStatus(CallStatus.CONNECTING);
    assemblerRef.current!.reset();
    setMessages([]);
    setActivePartial(null);

    // Fresh director per call — retrying a scenario restarts its beats.
    scenarioManagerRef.current =
      scenario && "kind" in scenario ? new ScenarioManager(scenario) : null;
    directedUserTurnsRef.current = 0;

    try {
      const sessionRes = await fetch("/api/sessions", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          userId: user._id,
          transcript: [],
          correctionIntensity: user.preferences.correctionIntensity,
          taglishMode: user.preferences.taglishMode,
          preferredTone: user.preferences.preferredTone,
          tagalogFeedbackStyle: user.preferences.tagalogFeedbackStyle ?? "natural",
          mode: practiceMode ?? "casual",
          scenario: scenario?.id ?? undefined,
        }),
      });
      const sessionData = await sessionRes.json();
      if (sessionData.success) {
        setSessionId(sessionData.data._id);

        const assistantId = process.env.NEXT_PUBLIC_VAPI_ASSISTANT_ID!;

        if (isCodePromptEnabled()) {
          // Code-owned prompt: fills {{systemPrompt}} in the dashboard assistant.
          const built = buildSystemPrompt({
            mode: practiceMode ?? (scenario ? "roleplay" : "casual"),
            taglishMode: user.preferences.taglishMode,
            preferredTone: user.preferences.preferredTone ?? "casual",
            tutorMode: user.preferences.tutorMode ?? "none",
            scenario,
            coachActivity: coachActivity ?? undefined,
            correctionIntensity: user.preferences.correctionIntensity ?? "moderate",
            fluencySummary,
          });
          logPromptDiagnostics({
            version: built.version,
            mode: built.mode,
            components: built.components,
            usedDashboardAssistantId: true,
            overridesSent: true,
            promptHash: promptHash(built.systemPrompt),
          });
          await vapi.start(assistantId, buildAssistantOverrides(built));
        } else {
          // Legacy rollback path: dashboard prompt + template variables.
          await vapi.start(assistantId, {
            variableValues: {
              taglishMode: user.preferences.taglishMode ? "enabled" : "disabled",
              preferredTone: user.preferences.preferredTone ?? "casual",
              tutorMode: user.preferences.tutorMode ?? "none",
              // Legacy dashboard path only supports the staged scenarios.
              roleplayContext: scenario && !("kind" in scenario)
                ? buildRoleplayContext(scenario)
                : "BASE PERSONA MODE ACTIVE. Apply the instructions below and continue with a general Tagalog conversation practice.",
            },
          });
        }
      } else {
        console.error("Failed to create session");
        setCallStatus(CallStatus.INACTIVE);
      }
    } catch (err) {
      console.error("Error starting call:", err);
      setCallStatus(CallStatus.INACTIVE);
    }
  }

  const handleTranscriptConfirm = (edited: SavedMessage[]) => {
    setShowTranscriptEditor(false);
    handleGenerateFeedback(edited, frozenCallDuration);
  };

  const handleTranscriptSkip = () => {
    setShowTranscriptEditor(false);
    handleGenerateFeedback(transcriptSnapshot, frozenCallDuration);
  };

  const remainingSeconds = Math.max(0, dailyLimit - dailyTimeUsed - currentCallDuration);
  const formatTime = (seconds: number) => {
    const mins = Math.floor(seconds / 60);
    const secs = seconds % 60;
    return `${mins}:${secs.toString().padStart(2, '0')}`;
  };

  // Prefer the live in-progress utterance; fall back to the last finalized turn.
  const latestMessage = activePartial ?? messages[messages.length - 1]?.content;
  const isCallInactiveOrFinished = callStatus === CallStatus.INACTIVE || callStatus === CallStatus.FINISHED;

  return (
    <>
      {isGeneratingFeedback && (
        <div className="fixed inset-0 z-50 flex flex-col items-center justify-center gap-5 bg-black/80 backdrop-blur-sm">
          <div className="h-12 w-12 animate-spin rounded-full border-4 border-white/20 border-t-white" />
          <p className="text-sm font-medium text-white/70">Generating your feedback…</p>
          <p className="text-sm font-medium text-white/70">Pls be patient, AI is expensive so I chose the cheaper model and this might take a while...</p>
        </div>
      )}
      {failedFeedback && (
        <div
          role="alertdialog"
          aria-modal="true"
          aria-labelledby="feedback-error-title"
          aria-describedby="feedback-error-message"
          className="fixed inset-0 z-50 flex items-center justify-center bg-black/80 p-4 backdrop-blur-sm"
        >
          <div className="flex w-full max-w-md flex-col gap-5 rounded-2xl border border-white/10 bg-zinc-900 p-6 text-center">
            <div className="flex flex-col gap-2">
              <h2 id="feedback-error-title" className="text-lg font-semibold text-white">
                {failedFeedback.transcriptSaved
                  ? "We couldn't generate your feedback"
                  : "We couldn't save your session"}
              </h2>
              <p id="feedback-error-message" className="text-sm text-zinc-300">
                {failedFeedback.transcriptSaved
                  ? "Your transcript is saved. Try again to get your feedback."
                  : "Your transcript isn't saved yet. Check your connection and try again. If you leave now, you'll lose it."}
              </p>
            </div>
            <div className="flex flex-col gap-2">
              <button
                autoFocus
                className="rounded-full bg-[#10b981] px-7 py-3 text-sm font-bold text-white transition-colors hover:bg-[#059669] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white cursor-pointer"
                onClick={() => handleGenerateFeedback(failedFeedback.messages, failedFeedback.duration, failedFeedback)}
              >
                Try again
              </button>
              <button
                className="rounded-full px-7 py-3 text-sm font-medium text-zinc-300 transition-colors hover:text-white focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white cursor-pointer"
                onClick={() => router.push('/dashboard')}
              >
                Go to dashboard
              </button>
            </div>
          </div>
        </div>
      )}
      {showTranscriptEditor && (
        <TranscriptEditModal
          messages={transcriptSnapshot}
          onConfirm={handleTranscriptConfirm}
          onSkip={handleTranscriptSkip}
        />
      )}
      <div className="w-full flex justify-center mb-6">
        <div className="bg-zinc-900/50 border border-white/10 rounded-full px-4 py-1.5 flex items-center gap-2">
          <div className={cn(
            "size-2 rounded-full",
            remainingSeconds < 60 ? "bg-red-500 animate-pulse" : remainingSeconds < 300 ? "bg-amber-400" : "bg-emerald-500"
          )} />
          <span className="text-xs font-medium text-zinc-400 uppercase tracking-wider">Time Remaining:</span>
          <span className={cn(
            "text-sm font-bold tabular-nums",
            remainingSeconds < 60 ? "text-red-400" : remainingSeconds < 300 ? "text-amber-300" : "text-white"
          )}>
            {formatTime(remainingSeconds)}
          </span>
          {remainingSeconds < 300 && remainingSeconds >= 60 && (
            <span className="text-xs text-amber-300/80">wrapping up soon</span>
          )}
          {remainingSeconds < 60 && remainingSeconds > 0 && (
            <span className="text-xs text-red-400/80">session ends at 0:00 — transcript will be saved</span>
          )}
        </div>
      </div>

      {scenario && !isCallInactiveOrFinished && (
        <div className="w-full flex justify-center mb-4">
          <span className="text-xs text-indigo-300 bg-indigo-500/10 border border-indigo-500/20 px-3 py-1 rounded-full">
            {scenario.title} — You: {scenario.userRole} · AI: {"kind" in scenario ? scenario.aiCharacter.name : scenario.aiRole}
          </span>
        </div>
      )}

      <div className="flex sm:flex-row flex-col gap-10 items-center justify-between w-full">
        <div className="flex items-center justify-center flex-col gap-2 p-7 h-100 bg-linear-to-b from-[#171532] to-[#08090D] rounded-lg border-2 border-[#A39DFF]/50 flex-1 sm:basis-1/2 w-full">
          <div className="z-10 flex items-center justify-center bg-linear-to-l from-[#FFFFFF] to-[#CAC5FE] rounded-full size-30 relative">
            <Image
              src="/ai-avatar.png"
              alt="vapi"
              width={65}
              height={54}
              className="object-cover"
            />

            {isSpeaking && <span className="absolute inline-flex size-5/6 animate-ping rounded-full bg-[#A39DFF] opacity-75" />}
          </div>

          <h3 className="text-center text-[#CAC5FE] mt-5">AI Speaker</h3>
        </div>

        <div className="bg-linear-to-b from-[#4B4D4F] to-[#4B4D4F33] p-0.5 rounded-2xl flex-1 sm:basis-1/2 w-full h-100">
          <div className="flex flex-col gap-2 justify-center items-center p-7 bg-linear-to-b from-[#1A1C20] to-[#08090D] rounded-2xl min-h-full">
            {user.image ? (
              <Image
                src={user.image}
                alt="user avatar"
                width={540}
                height={540}
                className="rounded-full object-cover size-30"
              />
            ) : (
              <div className="flex items-center justify-center bg-zinc-800 rounded-full size-30">
                <span className="text-4xl text-zinc-400">{user.name?.charAt(0) || "U"}</span>
              </div>
            )}

            <h3 className="text-center text-[#CAC5FE] mt-5">{user.name}</h3>
          </div>
        </div>
      </div>

      {(messages.length > 0 || activePartial) && (
        <div className="bg-linear-to-b from-[#4B4D4F] to-[#4B4D4F33] p-0.5 rounded-2xl w-full mt-10">
          <div className="bg-linear-to-b from-[#1A1C20] to-[#08090D] rounded-2xl min-h-12 px-5 py-3 flex items-center justify-center">
            <p key={latestMessage} className={cn('text-lg text-center text-white transition-opacity duration-500 opacity-0', 'animate-fadeIn opacity-100')}>
              {latestMessage}
            </p>
          </div>
        </div>
      )}

      <div className="w-full flex justify-center mt-10">
        {callStatus !== 'ACTIVE' ? (
          <button 
            disabled={remainingSeconds <= 0}
            className={cn(
              "relative inline-block px-7 py-3 font-bold text-sm leading-5 text-white transition-colors duration-150 border border-transparent rounded-full shadow-sm focus:outline-none focus:shadow-2xl min-w-28 cursor-pointer items-center justify-center overflow-visible",
              remainingSeconds <= 0 ? "bg-zinc-700 cursor-not-allowed" : "bg-[#10b981] active:bg-[#059669] hover:bg-[#059669]"
            )}
            onClick={handleCall}
          >
            <span className={cn('absolute bg-[#10b981] h-[85%] w-[65%] animate-ping rounded-full opacity-75', callStatus !== 'CONNECTING' && 'hidden')} />

            {remainingSeconds <= 0 ? 'Limit Reached' : isCallInactiveOrFinished ? 'Call' : '. . .'}
          </button>
        ) : (
          <button className="inline-block px-7 py-3 text-sm font-bold leading-5 text-white transition-colors duration-150 bg-[#ef4444] border border-transparent rounded-full shadow-sm focus:outline-none focus:shadow-2xl active:bg-[#dc2626] hover:bg-[#dc2626] min-w-28" onClick={handleDisconnect}>
            End
          </button>
        )}
      </div>
    </>
  )
}

export default Agent;