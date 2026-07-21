"use client";

import React, { useEffect, useState } from "react";
import { Trash2 } from "lucide-react";
import {
  FluencyProfileData,
  FluencyWeakness,
  LearnedPhrase,
  FLUENCY_PROFILE_LIMITS,
} from "@/lib/fluency/profile-updater";

type Profile = FluencyProfileData & { _id?: string };

export default function FluencyMemoryPage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [comfortable, setComfortable] = useState("");
  const [difficult, setDifficult] = useState("");
  const [focus, setFocus] = useState("");

  useEffect(() => {
    async function fetchProfile() {
      try {
        const res = await fetch("/api/fluency-profile");
        const data = await res.json();
        if (data.success) {
          setProfile(data.data);
          setComfortable((data.data.comfortableTopics ?? []).join(", "));
          setDifficult((data.data.difficultTopics ?? []).join(", "));
          setFocus(data.data.currentFocus ?? "");
        }
      } catch (err) {
        console.error("Error loading fluency profile:", err);
      } finally {
        setLoading(false);
      }
    }
    fetchProfile();
  }, []);

  const patch = async (body: Record<string, unknown>) => {
    setSaving(true);
    try {
      const res = await fetch("/api/fluency-profile", {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(body),
      });
      const data = await res.json();
      if (data.success) setProfile(data.data);
    } catch (err) {
      console.error("Error updating fluency profile:", err);
    } finally {
      setSaving(false);
    }
  };

  const parseTopics = (value: string) =>
    value.split(",").map((t) => t.trim()).filter(Boolean);

  const saveEditableFields = () =>
    patch({
      comfortableTopics: parseTopics(comfortable),
      difficultTopics: parseTopics(difficult),
      currentFocus: focus.trim(),
    });

  if (loading) {
    return (
      <div className="flex items-center justify-center min-h-[60vh]">
        <div className="text-xl font-medium animate-pulse text-[#CAC5FE]">Loading your fluency memory...</div>
      </div>
    );
  }

  const weaknesses: FluencyWeakness[] = profile?.weaknesses ?? [];
  const phrases: LearnedPhrase[] = profile?.learnedPhrases ?? [];
  const confirmed = weaknesses.filter(
    (w) => w.occurrences >= FLUENCY_PROFILE_LIMITS.confirmationThreshold
  );
  const emerging = weaknesses.filter(
    (w) => w.occurrences < FLUENCY_PROFILE_LIMITS.confirmationThreshold
  );

  return (
    <div className="flex flex-col gap-8 max-w-4xl mx-auto">
      <div className="flex flex-col gap-2">
        <h1 className="text-3xl font-bold text-white">Fluency Memory</h1>
        <p className="text-[#9CA3AF]">
          What TagalogAI remembers about your Tagalog across sessions. Future conversations quietly practice your weak spots and reuse your learned phrases. Delete anything that feels wrong.
        </p>
      </div>

      {/* Recurring weaknesses */}
      <section className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
        <h2 className="text-lg font-semibold text-white mb-1">Recurring Weak Spots</h2>
        <p className="text-xs text-zinc-500 mb-4">
          Only patterns seen in {FLUENCY_PROFILE_LIMITS.confirmationThreshold}+ sessions influence future conversations. One-off mistakes stay here as “emerging” until they repeat.
        </p>
        {weaknesses.length === 0 ? (
          <p className="text-sm text-zinc-500">Nothing yet — finish a few sessions and reviews will feed this.</p>
        ) : (
          <div className="space-y-2">
            {[...confirmed, ...emerging].map((w) => (
              <div key={w.id} className="flex items-start justify-between gap-3 bg-zinc-950/60 rounded-xl px-4 py-3">
                <div>
                  <p className="text-sm text-zinc-200 leading-snug">{w.pattern}</p>
                  <p className="text-[11px] text-zinc-500 mt-0.5">
                    {w.category} · seen {w.occurrences}×
                    {w.occurrences < FLUENCY_PROFILE_LIMITS.confirmationThreshold && (
                      <span className="text-amber-400/80"> · emerging</span>
                    )}
                  </p>
                </div>
                <button
                  onClick={() => patch({ removeWeaknessIds: [w.id] })}
                  className="shrink-0 text-zinc-600 hover:text-red-400 transition-colors p-1"
                  title="Delete"
                >
                  <Trash2 className="h-4 w-4" />
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Learned phrases */}
      <section className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
        <h2 className="text-lg font-semibold text-white mb-4">Learned Phrases</h2>
        {phrases.length === 0 ? (
          <p className="text-sm text-zinc-500">No phrases saved yet.</p>
        ) : (
          <div className="flex flex-wrap gap-2">
            {phrases.map((p) => (
              <span
                key={p.id}
                className="group inline-flex items-center gap-1.5 text-sm text-emerald-100 bg-emerald-600/10 border border-emerald-500/20 pl-3 pr-2 py-1.5 rounded-full"
              >
                {p.phrase}
                <button
                  onClick={() => patch({ removePhraseIds: [p.id] })}
                  className="text-emerald-500/40 hover:text-red-400 transition-colors"
                  title="Delete"
                >
                  <Trash2 className="h-3 w-3" />
                </button>
              </span>
            ))}
          </div>
        )}
      </section>

      {/* Editable fields */}
      <section className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6 space-y-4">
        <h2 className="text-lg font-semibold text-white">Topics & Focus</h2>

        <div>
          <label className="block text-xs font-bold text-zinc-500 uppercase tracking-wider mb-1.5">
            Comfortable topics (comma-separated)
          </label>
          <input
            value={comfortable}
            onChange={(e) => setComfortable(e.target.value)}
            placeholder="software, movies, food"
            className="w-full bg-zinc-950 border border-zinc-800 focus:border-indigo-500/60 focus:outline-none rounded-xl px-4 py-2.5 text-sm text-zinc-200"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-zinc-500 uppercase tracking-wider mb-1.5">
            Difficult topics (comma-separated)
          </label>
          <input
            value={difficult}
            onChange={(e) => setDifficult(e.target.value)}
            placeholder="family gatherings, emotions, disagreements"
            className="w-full bg-zinc-950 border border-zinc-800 focus:border-indigo-500/60 focus:outline-none rounded-xl px-4 py-2.5 text-sm text-zinc-200"
          />
        </div>

        <div>
          <label className="block text-xs font-bold text-zinc-500 uppercase tracking-wider mb-1.5">
            Current focus
          </label>
          <input
            value={focus}
            onChange={(e) => setFocus(e.target.value)}
            placeholder="Past-tense storytelling with noong una / tapos / sa huli"
            className="w-full bg-zinc-950 border border-zinc-800 focus:border-indigo-500/60 focus:outline-none rounded-xl px-4 py-2.5 text-sm text-zinc-200"
          />
        </div>

        <button
          onClick={saveEditableFields}
          disabled={saving}
          className="bg-indigo-600 hover:bg-indigo-700 disabled:opacity-50 text-white font-medium text-sm px-5 py-2 rounded-full transition-colors"
        >
          {saving ? "Saving..." : "Save"}
        </button>
      </section>

      {/* Recent scenarios */}
      {profile && profile.recentScenarios.length > 0 && (
        <section className="bg-zinc-900 border border-zinc-800 rounded-2xl p-6">
          <h2 className="text-lg font-semibold text-white mb-3">Recent Scenarios</h2>
          <div className="flex flex-wrap gap-2">
            {profile.recentScenarios.map((s, i) => (
              <span key={i} className="text-xs text-zinc-400 bg-zinc-950/60 border border-zinc-800 px-2.5 py-1 rounded-full">
                {s.scenarioId}
              </span>
            ))}
          </div>
        </section>
      )}
    </div>
  );
}
