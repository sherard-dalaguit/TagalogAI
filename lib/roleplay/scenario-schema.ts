/**
 * Personal-fluency scenario schema (SRS §10.1).
 *
 * Distinct from the legacy `RoleplayScenario` (staged transactional drills in
 * scenarios.ts): these scenarios are social simulations with a characterized
 * AI, story beats a director can fire mid-scene, and a natural ending
 * condition. The `kind` discriminator lets both coexist in the same UI and
 * prompt builder. Emotional state config lands in a later commit (SRS §9.5).
 */

export type ScenarioCategory =
  | "dating"
  | "barkada"
  | "family"
  | "everyday"
  | "professional";

export type DifficultyLevel = "beginner" | "intermediate" | "advanced";

/** SRS §12.1 language levels. */
export type LanguageLevel =
  | "taglish-support"
  | "mostly-tagalog"
  | "full-immersion"
  | "native-casual";

export type BeatTrigger =
  | "turn-count"
  | "topic"
  | "user-choice"
  | "emotional-state"
  | "conversation-stall";

export interface ScenarioBeat {
  id: string;
  /**
   * MVP note: the director paces beats by turn count regardless of trigger;
   * the trigger informs the director note's framing. Topic/emotional triggers
   * become real once emotional state tracking lands.
   */
  trigger: BeatTrigger;
  /** What happens in the scene, e.g. "It starts raining." */
  event: string;
  /** How the character reacts to or plays the event. */
  aiBehavior: string;
  /** Something the event asks of the user, e.g. "must suggest what to do next". */
  optionalUserChallenge?: string;
}

export interface AiCharacter {
  name: string;
  ageRange?: string;
  relationshipToUser: string;
  personality: string[];
  speakingStyle: string;
  preferences?: string[];
  dislikes?: string[];
  /** Lines the character will assert if crossed — never rewarded when ignored. */
  boundaries?: string[];
  initialInterest?: "low" | "neutral" | "moderate" | "high";
  /**
   * Concrete things currently going on in the character's life, brought up
   * unprompted when the conversation gives room — real people have their own
   * material; they don't just react.
   */
  talkingPoints?: string[];
}

export interface PersonalScenario {
  kind: "personal";
  id: string;
  title: string;
  tagline: string;
  category: ScenarioCategory;
  location: string;
  userRole: string;
  aiCharacter: AiCharacter;
  openingSituation: string;
  /** Alternate openings; one is chosen at random per call for variety. */
  openingVariants?: string[];
  initialMood: string;
  userObjective?: string;
  aiObjective?: string;
  storyBeats: ScenarioBeat[];
  /** How the scene naturally wraps up when the arc is done. */
  endingCondition: string;
  difficulty: DifficultyLevel;
  languageLevel: LanguageLevel;
}
