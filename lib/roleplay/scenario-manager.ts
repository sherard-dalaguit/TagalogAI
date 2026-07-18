/**
 * Scenario director state (SRS §10.2). Pure and framework-free.
 *
 * The director's only job during a live call is pacing: every few user turns
 * it hands the caller a "director note" — a hidden system message to inject
 * into the conversation (via vapi.send add-message) that fires the next story
 * beat, and eventually tells the character to wrap the scene up naturally.
 * It never forces every beat and never repeats a consumed one.
 */

import { PersonalScenario, ScenarioBeat } from "./scenario-schema";

export interface ScenarioDirective {
  type: "introduce-beat" | "conclude";
  beat?: ScenarioBeat;
  /** Hidden system message to add to the live conversation. */
  directorNote: string;
}

export interface ScenarioSessionState {
  scenarioId: string;
  userTurnCount: number;
  turnsSinceLastDirective: number;
  usedBeatIds: string[];
  concluded: boolean;
}

export interface ScenarioManagerConfig {
  /** Beats fire every 2–4 user turns; the sequence cycles deterministically. */
  beatCadence: number[];
  /** Hard safety stop: conclude no matter what after this many user turns. */
  maxUserTurns: number;
}

export const DEFAULT_SCENARIO_MANAGER_CONFIG: ScenarioManagerConfig = {
  beatCadence: [3, 2, 4],
  maxUserTurns: 40,
};

function beatNote(beat: ScenarioBeat): string {
  const challenge = beat.optionalUserChallenge
    ? ` Give the user room to respond: ${beat.optionalUserChallenge}.`
    : "";
  return (
    `[DIRECTOR NOTE — hidden from the user; never mention it or read it aloud. ` +
    `New development in the scene: ${beat.event} ` +
    `Your behavior: ${beat.aiBehavior}${challenge} ` +
    `Weave this in naturally over your next reply or two while staying in character.]`
  );
}

function concludeNote(scenario: PersonalScenario): string {
  return (
    `[DIRECTOR NOTE — hidden from the user; never mention it or read it aloud. ` +
    `The scene has run its arc. Begin wrapping up naturally: ${scenario.endingCondition} ` +
    `Say your goodbyes in character within the next couple of turns and do not open new topics.]`
  );
}

export class ScenarioManager {
  private scenario: PersonalScenario;
  private config: ScenarioManagerConfig;
  private userTurnCount = 0;
  private turnsSinceLastDirective = 0;
  private usedBeatIds: string[] = [];
  private cadenceIndex = 0;
  private concluded = false;

  constructor(
    scenario: PersonalScenario,
    config: ScenarioManagerConfig = DEFAULT_SCENARIO_MANAGER_CONFIG
  ) {
    this.scenario = scenario;
    this.config = config;
  }

  /**
   * Call once per finalized USER turn. Returns a directive when it is time to
   * fire the next beat or conclude the scene; null otherwise.
   */
  recordUserTurn(): ScenarioDirective | null {
    if (this.concluded) return null;

    this.userTurnCount++;
    this.turnsSinceLastDirective++;

    if (this.userTurnCount >= this.config.maxUserTurns) {
      return this.conclude();
    }

    const cadence =
      this.config.beatCadence[this.cadenceIndex % this.config.beatCadence.length];
    if (this.turnsSinceLastDirective < cadence) return null;

    const nextBeat = this.scenario.storyBeats.find(
      (b) => !this.usedBeatIds.includes(b.id)
    );
    if (!nextBeat) {
      return this.conclude();
    }

    this.usedBeatIds.push(nextBeat.id);
    this.cadenceIndex++;
    this.turnsSinceLastDirective = 0;
    return {
      type: "introduce-beat",
      beat: nextBeat,
      directorNote: beatNote(nextBeat),
    };
  }

  private conclude(): ScenarioDirective {
    this.concluded = true;
    return { type: "conclude", directorNote: concludeNote(this.scenario) };
  }

  getState(): ScenarioSessionState {
    return {
      scenarioId: this.scenario.id,
      userTurnCount: this.userTurnCount,
      turnsSinceLastDirective: this.turnsSinceLastDirective,
      usedBeatIds: [...this.usedBeatIds],
      concluded: this.concluded,
    };
  }

  reset(): void {
    this.userTurnCount = 0;
    this.turnsSinceLastDirective = 0;
    this.usedBeatIds = [];
    this.cadenceIndex = 0;
    this.concluded = false;
  }
}
