"use client";

import React, { useState, useEffect } from "react";
import { useRouter } from "next/navigation";
import Agent from "@/components/voice-agent/Agent";
import { SCENARIOS, RoleplayScenario } from "@/lib/roleplay/scenarios";
import { PERSONAL_SCENARIOS } from "@/lib/roleplay/personal-scenarios";
import { PersonalScenario } from "@/lib/roleplay/scenario-schema";
import { CoachActivity } from "@/lib/prompts/conversation-coach";

const DIFFICULTY_STYLES: Record<string, string> = {
  beginner: "text-green-400 bg-green-500/10 border-green-500/20",
  intermediate: "text-amber-400 bg-amber-500/10 border-amber-500/20",
  advanced: "text-red-400 bg-red-500/10 border-red-500/20",
};

const COACH_ACTIVITIES: { id: CoachActivity; title: string; description: string }[] = [
  { id: "guided-conversation", title: "Guided Conversation", description: "Natural conversation with targeted corrections along the way." },
  { id: "storytelling", title: "Storytelling Drill", description: "Tell 30–120 second stories using noong una, tapos, kaya, sa huli." },
  { id: "rapid-fire", title: "Rapid-Fire Drill", description: "Quick questions, fast answers. Train word retrieval under pressure." },
  { id: "sentence-expansion", title: "Sentence Expansion", description: "Start small, then grow your sentences with when, where, and why." },
];

export default function PracticePage() {
  const router = useRouter();
  const [loading, setLoading] = useState(true);
  const [user, setUser] = useState<any>(null);
  const [practiceMode, setPracticeMode] = useState<"casual" | "coach" | "roleplay" | null>(null);
  const [selectedScenario, setSelectedScenario] = useState<RoleplayScenario | PersonalScenario | null>(null);
  const [selectedActivity, setSelectedActivity] = useState<CoachActivity | null>(null);

  useEffect(() => {
    async function init() {
      try {
        const userRes = await fetch("/api/users/me");
        const userData = await userRes.json();
        if (userData.success) {
          setUser(userData.data);
        } else {
          router.push("/log-in");
        }
      } catch (err) {
        console.error("Initialization error:", err);
      } finally {
        setLoading(false);
      }
    }
    init();
  }, [router]);

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-xl font-medium animate-pulse text-[#CAC5FE]">
          Preparing your session...
        </div>
      </div>
    );
  }

  if (!user) {
    return (
      <div className="flex items-center justify-center min-h-[60vh] flex-col gap-4">
        <p className="text-red-400">Failed to initialize practice session.</p>
        <button
          onClick={() => window.location.reload()}
          className="w-fit bg-[#A39DFF] text-[#08090D] hover:bg-[#A39DFF]/80 rounded-full font-bold px-5 cursor-pointer min-h-10"
        >
          Try Again
        </button>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-10 relative">
      {user.preferences?.wallpaper && (
        <div
          className="fixed inset-0 z-0 opacity-40 pointer-events-none"
          style={{
            backgroundImage: `url(${user.preferences.wallpaper})`,
            backgroundSize: "cover",
            backgroundPosition: "center",
            filter: "blur(8px)",
          }}
        />
      )}

      <div className="flex flex-col gap-2 relative z-10">
        <h1 className="text-3xl font-bold text-white">Practice Tagalog</h1>
        <p className="text-[#9CA3AF]">
          Speak with our AI agent to improve your Tagalog skills in real-time.
        </p>
      </div>

      <div className="w-full max-w-5xl mx-auto relative z-10">
        {/* Phase 1: Mode Selection */}
        {practiceMode === null && (
          <div className="flex flex-col gap-6">
            <p className="text-zinc-300 text-sm md:text-base drop-shadow">Choose how you want to practice today.</p>
            <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-4 md:gap-6">
              <button
                onClick={() => setPracticeMode("casual")}
                className="text-left bg-zinc-950/80 backdrop-blur-md border border-white/20 rounded-2xl p-6 md:p-8 hover:border-[#A39DFF]/60 hover:bg-zinc-950/90 cursor-pointer transition-all"
              >
                <div className="text-2xl md:text-4xl mb-3 md:mb-4">💬</div>
                <h2 className="text-lg md:text-2xl font-bold text-white mb-1 md:mb-2">Casual Immersion</h2>
                <p className="text-sm md:text-base text-zinc-300">
                  Just talk. Natural everyday Tagalog conversation — no lessons, no corrections, you do most of the talking.
                </p>
              </button>

              <button
                onClick={() => setPracticeMode("coach")}
                className="text-left bg-zinc-950/80 backdrop-blur-md border border-white/20 rounded-2xl p-6 md:p-8 hover:border-[#A39DFF]/60 hover:bg-zinc-950/90 cursor-pointer transition-all"
              >
                <div className="text-2xl md:text-4xl mb-3 md:mb-4">🎯</div>
                <h2 className="text-lg md:text-2xl font-bold text-white mb-1 md:mb-2">Conversation Coach</h2>
                <p className="text-sm md:text-base text-zinc-300">
                  Targeted corrections and drills — one fix at a time, without killing the flow.
                </p>
              </button>

              <button
                onClick={() => setPracticeMode("roleplay")}
                className="text-left bg-zinc-950/80 backdrop-blur-md border border-white/20 rounded-2xl p-6 md:p-8 hover:border-[#A39DFF]/60 hover:bg-zinc-950/90 cursor-pointer transition-all"
              >
                <div className="text-2xl md:text-4xl mb-3 md:mb-4">🎭</div>
                <h2 className="text-lg md:text-2xl font-bold text-white mb-1 md:mb-2">Scenario Roleplay</h2>
                <p className="text-sm md:text-base text-zinc-300">
                  Practice real Filipino interactions — ordering food, asking directions, and more.
                </p>
              </button>
            </div>
          </div>
        )}

        {/* Phase 2b: Coach Activity Grid */}
        {practiceMode === "coach" && !selectedActivity && (
          <div className="flex flex-col gap-6">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setPracticeMode(null)}
                className="text-sm md:text-base text-zinc-300 hover:text-white transition-colors drop-shadow"
              >
                ← Back
              </button>
              <p className="text-zinc-300 text-sm md:text-base drop-shadow">Pick a coaching activity.</p>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {COACH_ACTIVITIES.map((a) => (
                <button
                  key={a.id}
                  onClick={() => setSelectedActivity(a.id)}
                  className="text-left bg-zinc-950/80 backdrop-blur-md border border-white/20 rounded-2xl p-5 md:p-6 hover:border-[#A39DFF]/60 hover:bg-zinc-950/90 cursor-pointer transition-all flex flex-col gap-2"
                >
                  <h3 className="text-sm md:text-base font-bold text-white leading-snug">{a.title}</h3>
                  <p className="text-xs md:text-sm text-zinc-300 leading-snug">{a.description}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Phase 2: Scenario Grid */}
        {practiceMode === "roleplay" && !selectedScenario && (
          <div className="flex flex-col gap-6">
            <div className="flex items-center gap-3">
              <button
                onClick={() => setPracticeMode(null)}
                className="text-sm md:text-base text-zinc-300 hover:text-white transition-colors drop-shadow"
              >
                ← Back
              </button>
              <p className="text-zinc-300 text-sm md:text-base drop-shadow">Pick a scenario to practice.</p>
            </div>

            <h2 className="text-sm font-bold uppercase tracking-wider text-[#A39DFF] drop-shadow">Social Scenarios</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {PERSONAL_SCENARIOS.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setSelectedScenario(s)}
                  className="text-left bg-zinc-950/80 backdrop-blur-md border border-[#A39DFF]/30 rounded-2xl p-5 md:p-6 hover:border-[#A39DFF]/70 hover:bg-zinc-950/90 cursor-pointer transition-all flex flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm md:text-base font-bold text-white leading-snug">{s.title}</h3>
                    <span className={`shrink-0 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${DIFFICULTY_STYLES[s.difficulty]}`}>
                      {s.difficulty}
                    </span>
                  </div>
                  <p className="text-xs md:text-sm text-zinc-300 leading-snug">{s.tagline}</p>
                  <p className="text-[11px] md:text-xs text-zinc-400 mt-auto capitalize">
                    {s.category} · {s.aiCharacter.name}
                  </p>
                </button>
              ))}
            </div>

            <h2 className="text-sm font-bold uppercase tracking-wider text-zinc-400 drop-shadow mt-2">Everyday Basics</h2>
            <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
              {SCENARIOS.map((s) => (
                <button
                  key={s.id}
                  onClick={() => setSelectedScenario(s)}
                  className="text-left bg-zinc-950/80 backdrop-blur-md border border-white/20 rounded-2xl p-5 md:p-6 hover:border-[#A39DFF]/60 hover:bg-zinc-950/90 cursor-pointer transition-all flex flex-col gap-2"
                >
                  <div className="flex items-start justify-between gap-2">
                    <h3 className="text-sm md:text-base font-bold text-white leading-snug">{s.title}</h3>
                    <span className={`shrink-0 text-[10px] font-bold uppercase px-2 py-0.5 rounded-full border ${DIFFICULTY_STYLES[s.difficulty]}`}>
                      {s.difficulty}
                    </span>
                  </div>
                  <p className="text-xs md:text-sm text-zinc-300 leading-snug">{s.tagline}</p>
                  <p className="text-[11px] md:text-xs text-zinc-400 mt-auto">AI: {s.aiRole}</p>
                </button>
              ))}
            </div>
          </div>
        )}

        {/* Phase 3: Agent */}
        {(practiceMode === "casual" ||
          (practiceMode === "roleplay" && selectedScenario) ||
          (practiceMode === "coach" && selectedActivity)) && (
          <Agent
            user={user}
            practiceMode={practiceMode}
            scenario={selectedScenario}
            coachActivity={selectedActivity}
          />
        )}
      </div>
    </div>
  );
}