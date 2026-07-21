/**
 * Personal fluency memory (SRS §18) — pure, framework-free logic.
 *
 * The profile accumulates insights from each session's review. Key safeguard:
 * a weakness only becomes "confirmed" (and thus visible to future prompts)
 * after it has been observed in at least two sessions — one mistake is never
 * treated as a permanent weakness.
 */

export interface FluencyWeakness {
  id: string;
  pattern: string;
  category: string;
  occurrences: number;
  firstSeenAt: string;
  lastSeenAt: string;
}

export interface LearnedPhrase {
  id: string;
  phrase: string;
  addedAt: string;
}

export interface RecentScenario {
  scenarioId: string;
  at: string;
}

export interface FluencyProfileData {
  weaknesses: FluencyWeakness[];
  learnedPhrases: LearnedPhrase[];
  comfortableTopics: string[];
  difficultTopics: string[];
  recentScenarios: RecentScenario[];
  currentFocus?: string;
}

export interface SessionInsights {
  mistakes: { category: string; mistake: string }[];
  usefulPhrases: string[];
  nextSessionFocus?: string;
  scenarioId?: string;
  at?: Date;
}

export const FLUENCY_PROFILE_LIMITS = {
  maxWeaknesses: 20,
  maxLearnedPhrases: 30,
  maxRecentScenarios: 10,
  /** Occurrences needed before a weakness is shown to prompts. */
  confirmationThreshold: 2,
  /**
   * Word-overlap (Jaccard) ratio above which two same-category patterns are
   * the same weakness. Reviews reword the same pattern differently each
   * session, so this leans permissive; bad merges can be deleted in the UI.
   */
  similarityThreshold: 0.3,
};

export function emptyFluencyProfile(): FluencyProfileData {
  return {
    weaknesses: [],
    learnedPhrases: [],
    comfortableTopics: [],
    difficultTopics: [],
    recentScenarios: [],
  };
}

function normalizeWords(text: string): Set<string> {
  return new Set(
    text
      .toLowerCase()
      .replace(/[^\p{L}\p{N}\s]/gu, " ")
      .split(/\s+/)
      .filter((w) => w.length > 2)
  );
}

export function patternSimilarity(a: string, b: string): number {
  const wordsA = normalizeWords(a);
  const wordsB = normalizeWords(b);
  if (wordsA.size === 0 || wordsB.size === 0) return 0;

  let shared = 0;
  for (const w of wordsA) if (wordsB.has(w)) shared++;
  return shared / (wordsA.size + wordsB.size - shared);
}

function newId(): string {
  return crypto.randomUUID();
}

/**
 * Folds one session's review insights into the profile. Returns a new profile
 * object; the input is not mutated.
 */
export function applySessionInsights(
  profile: FluencyProfileData,
  insights: SessionInsights
): FluencyProfileData {
  const at = (insights.at ?? new Date()).toISOString();
  const limits = FLUENCY_PROFILE_LIMITS;

  // Weaknesses: increment a matching pattern (same category + similar wording),
  // otherwise record a new one.
  let weaknesses = [...profile.weaknesses];
  for (const mistake of insights.mistakes) {
    const existing = weaknesses.find(
      (w) =>
        w.category === mistake.category &&
        patternSimilarity(w.pattern, mistake.mistake) >= limits.similarityThreshold
    );
    if (existing) {
      weaknesses = weaknesses.map((w) =>
        w.id === existing.id
          ? { ...w, occurrences: w.occurrences + 1, lastSeenAt: at }
          : w
      );
    } else {
      weaknesses.push({
        id: newId(),
        pattern: mistake.mistake,
        category: mistake.category,
        occurrences: 1,
        firstSeenAt: at,
        lastSeenAt: at,
      });
    }
  }
  if (weaknesses.length > limits.maxWeaknesses) {
    // Keep the most-established and most recent.
    weaknesses = [...weaknesses]
      .sort(
        (a, b) =>
          b.occurrences - a.occurrences ||
          b.lastSeenAt.localeCompare(a.lastSeenAt)
      )
      .slice(0, limits.maxWeaknesses);
  }

  // Learned phrases: dedupe (case-insensitive), newest last, capped.
  let learnedPhrases = [...profile.learnedPhrases];
  for (const phrase of insights.usefulPhrases) {
    const trimmed = phrase.trim();
    if (!trimmed) continue;
    const exists = learnedPhrases.some(
      (p) => p.phrase.toLowerCase() === trimmed.toLowerCase()
    );
    if (!exists) learnedPhrases.push({ id: newId(), phrase: trimmed, addedAt: at });
  }
  if (learnedPhrases.length > limits.maxLearnedPhrases) {
    learnedPhrases = learnedPhrases.slice(-limits.maxLearnedPhrases);
  }

  // Scenario history, newest first, capped.
  let recentScenarios = profile.recentScenarios;
  if (insights.scenarioId) {
    recentScenarios = [
      { scenarioId: insights.scenarioId, at },
      ...profile.recentScenarios,
    ].slice(0, limits.maxRecentScenarios);
  }

  return {
    ...profile,
    weaknesses,
    learnedPhrases,
    recentScenarios,
    currentFocus: insights.nextSessionFocus?.trim() || profile.currentFocus,
  };
}

/** Weaknesses established across at least two sessions. */
export function confirmedWeaknesses(profile: FluencyProfileData): FluencyWeakness[] {
  return profile.weaknesses.filter(
    (w) => w.occurrences >= FLUENCY_PROFILE_LIMITS.confirmationThreshold
  );
}

/**
 * Compact prompt block for future sessions (SRS §18.3). Includes only
 * confirmed weaknesses; returns "" when the profile has nothing useful yet,
 * so callers can skip the section entirely.
 */
export function buildFluencyPromptSummary(profile: FluencyProfileData): string {
  const confirmed = confirmedWeaknesses(profile)
    .sort((a, b) => b.occurrences - a.occurrences)
    .slice(0, 4);
  const phrases = profile.learnedPhrases.slice(-5);
  const parts: string[] = [];

  if (confirmed.length > 0) {
    parts.push(
      `Recurring weak spots (across multiple sessions — never lecture about these; just naturally create moments that exercise them):\n` +
        confirmed.map((w) => `- ${w.pattern} (${w.category})`).join("\n")
    );
  }
  if (profile.currentFocus) {
    parts.push(`Current practice focus: ${profile.currentFocus}`);
  }
  if (phrases.length > 0) {
    parts.push(
      `Phrases the user is learning — reuse them naturally in your own speech when they fit: ` +
        phrases.map((p) => `"${p.phrase}"`).join(", ")
    );
  }
  if (profile.difficultTopics.length > 0) {
    parts.push(
      `Topics the user finds harder (good practice territory when it fits the conversation): ${profile.difficultTopics.join(", ")}`
    );
  }

  if (parts.length === 0) return "";
  return `# Personal Fluency Memory\n\n${parts.join("\n\n")}`;
}
