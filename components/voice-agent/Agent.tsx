import {vapi} from "@/lib/vapi.sdk";
import {useEffect, useState} from "react";
import {useRouter} from "next/navigation";
import Image from "next/image";
import {cn} from "@/lib/utils";
import {IUserDoc} from "@/database/user.model";
import {RoleplayScenario, buildRoleplayContext} from "@/lib/roleplay/scenarios";
import {attachTranscriptDiagnostics} from "@/lib/voice/transcript-diagnostics";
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
  practiceMode?: "conversation" | "roleplay" | null;
  scenario?: RoleplayScenario | null;
}

function mergeMessages(msgs: SavedMessage[]) {
  const out: SavedMessage[] = [];
  const MERGE_WINDOW_MS = 1200;

  for (const m of msgs) {
    const last = out[out.length - 1];
    if (last && last.role === m.role && (m.ts - last.ts) < MERGE_WINDOW_MS) {
      last.ts = m.ts;
      last.content = `${last.content} ${m.content}`.replace(/\s+/g, ' ').trim();
    } else {
      out.push({ ...m });
    }
  }
  return out;
}


const Agent = ({ user, practiceMode, scenario }: AgentProps) => {
  const router = useRouter();
  const [isSpeaking, setIsSpeaking] = useState(false);
  const [callStatus, setCallStatus] = useState<CallStatus>(CallStatus.INACTIVE);
  const [messages, setMessages] = useState<SavedMessage[]>([]);
  const [sessionId, setSessionId] = useState<string | null>(null);

  const [isGeneratingFeedback, setIsGeneratingFeedback] = useState(false);
  const [dailyTimeUsed, setDailyTimeUsed] = useState<number>(0);
  const [dailyLimit, setDailyLimit] = useState<number>(600); // Default 10 minutes
  const [callStartTime, setCallStartTime] = useState<number | null>(null);
  const [currentCallDuration, setCurrentCallDuration] = useState<number>(0);

  const [showTranscriptEditor, setShowTranscriptEditor] = useState(false);
  const [transcriptSnapshot, setTranscriptSnapshot] = useState<SavedMessage[]>([]);
  const [frozenCallDuration, setFrozenCallDuration] = useState<number>(0);

  const MERGE_WINDOW_MS = 1800;

  console.log('Agent received userImage:', user.image)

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

  useEffect(() => {
    const onCallStart = () => {
      setCallStatus(CallStatus.ACTIVE);
      setCallStartTime(Date.now());
    };
    const onCallEnd = () => {
      setCallStatus(prevStatus => {
        if (prevStatus === CallStatus.FINISHED) return prevStatus;
        
        // Use a functional update to get the latest currentCallDuration
        // Wait, currentCallDuration is also a state, so we can't easily access it here
        // without it being a dependency. But onCallEnd is inside a useEffect with [] dependency.
        // This is a classic React problem.
        return CallStatus.FINISHED;
      });
      setCallStartTime(null);
    };

    const onMessage = (message: any) => {
      if (message.type !== 'transcript') return;
      if (message.transcriptType !== 'final') return;

      const role = message.role as SavedMessage['role'];
      const text = (message.transcript ?? '').trim();
      if (!text) return;

      const now = Date.now();

      setMessages(prev => {
        const last = prev[prev.length - 1];

        if (last && last.role === role && (now - last.ts) < MERGE_WINDOW_MS) {
          const merged = {
            ...last,
            ts: now,
            content: `${last.content} ${text}`.replace(/\s+/g, ' ').trim(),
          };
          return [...prev.slice(0, -1), merged];
        }

        return [...prev, { role, content: text, ts: now }];
      });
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

  const handleGenerateFeedback = async (messages: SavedMessage[], durationOverride?: number) => {
    setIsGeneratingFeedback(true);
    const effectiveDuration = durationOverride ?? currentCallDuration;
    if (messages.length === 0 && effectiveDuration === 0) {
      console.log('No messages or duration to generate feedback for.');
      router.push('/practice');
      return;
    }

    console.log('Generating feedback for', messages.length, 'messages');

    const merged = mergeMessages(messages);

    // 1. Update the session with the transcript and duration
    const sessionRes = await fetch(`/api/sessions/${sessionId}`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        transcript: merged.map((m, i) => ({
          order: i,
          speaker: m.role === 'assistant' ? 'ai' : 'user',
          text: m.content
        })),
        endedAt: new Date(),
        durationSeconds: effectiveDuration,
      }),
    });

    if (!sessionRes.ok) {
      console.error('Error updating session transcript');
    }

    // 2. Generate and save feedback
    const feedbackRes = await fetch(`/api/feedback/${sessionId}`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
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
        aiRole: scenario?.aiRole ?? undefined,
        scenarioStages: scenario?.stages ?? undefined,
      }),
    });
    const feedbackData = await feedbackRes.json();

    if (feedbackData.success && feedbackData.data._id) {
      router.push(`/sessions/${sessionId}`);
    } else {
      console.log('Error saving feedback');
      router.push('/');
    }
  }

  useEffect(() => {
    if (callStatus !== CallStatus.FINISHED) return;

    const snapshotMsgs = [...messages];
    const snapshotDuration = currentCallDuration;

    if (snapshotDuration > 0) {
      setDailyTimeUsed(prev => prev + snapshotDuration);
      setCurrentCallDuration(0);
    }

    setTranscriptSnapshot(snapshotMsgs);
    setFrozenCallDuration(snapshotDuration);
    setShowTranscriptEditor(true);
  }, [callStatus]) // Only trigger on status change

  const handleCall = async () => {
    setCallStatus(CallStatus.CONNECTING);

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
          mode: practiceMode ?? "conversation",
          scenario: scenario?.id ?? undefined,
        }),
      });
      const sessionData = await sessionRes.json();
      if (sessionData.success) {
        setSessionId(sessionData.data._id);
        await vapi.start(process.env.NEXT_PUBLIC_VAPI_ASSISTANT_ID!, {
          variableValues: {
            taglishMode: user.preferences.taglishMode ? "enabled" : "disabled",
            preferredTone: user.preferences.preferredTone ?? "casual",
            tutorMode: user.preferences.tutorMode ?? "none",
            roleplayContext: scenario
              ? buildRoleplayContext(scenario)
              : "BASE PERSONA MODE ACTIVE. Apply the instructions below and continue with a general Tagalog conversation practice.",
          },
        });
      } else {
        console.error("Failed to create session");
        setCallStatus(CallStatus.INACTIVE);
      }
    } catch (err) {
      console.error("Error starting call:", err);
      setCallStatus(CallStatus.INACTIVE);
    }
  }

  const handleDisconnect = async () => {
    if (callStatus === CallStatus.FINISHED) return;
    setCallStatus(CallStatus.FINISHED);
    await vapi.stop();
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

  const latestMessage = messages[messages.length - 1]?.content;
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
      {showTranscriptEditor && (
        <TranscriptEditModal
          messages={transcriptSnapshot}
          onConfirm={handleTranscriptConfirm}
          onSkip={handleTranscriptSkip}
        />
      )}
      <div className="w-full flex justify-center mb-6">
        <div className="bg-zinc-900/50 border border-white/10 rounded-full px-4 py-1.5 flex items-center gap-2">
          <div className={cn("size-2 rounded-full", remainingSeconds < 60 ? "bg-red-500 animate-pulse" : "bg-emerald-500")} />
          <span className="text-xs font-medium text-zinc-400 uppercase tracking-wider">Time Remaining:</span>
          <span className={cn("text-sm font-bold tabular-nums", remainingSeconds < 60 ? "text-red-400" : "text-white")}>
            {formatTime(remainingSeconds)}
          </span>
        </div>
      </div>

      {scenario && !isCallInactiveOrFinished && (
        <div className="w-full flex justify-center mb-4">
          <span className="text-xs text-indigo-300 bg-indigo-500/10 border border-indigo-500/20 px-3 py-1 rounded-full">
            {scenario.title} — You: {scenario.userRole} · AI: {scenario.aiRole}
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

      {messages.length > 0 && (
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