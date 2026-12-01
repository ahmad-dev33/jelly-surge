/**
 * Level definitions shared by the client renderer and the authoritative server.
 *
 * Coordinates come from the original `game.js` layout and are expressed in the
 * 1000×1500 design space. The simulation scales Y to the 1000×1800 world so the
 * server and the browser agree on distances.
 *
 * Keep this file in sync with `game.js` until the client loads levels from here.
 */

export const WORLD_WIDTH = 1000;
export const WORLD_HEIGHT = 1800;
export const LAYOUT_HEIGHT = 1500;
export const MAX_LEVEL = 4;

export type Owner = "player" | "enemy" | "neutral";

export interface BaseDefinition {
  x: number;
  y: number;
  owner: Owner;
  units: number;
  level: number;
}

export interface LevelDefinition {
  id: string;
  name: string;
  /** Seconds between AI decisions in solo mode. */
  aiDelay: number;
  bases: BaseDefinition[];
}

export const LEVELS: LevelDefinition[] = [
  {
    id: "lagoon_1",
    name: "Lagoon 1",
    aiDelay: 2.9,
    bases: [
      { x: 205, y: 1185, owner: "player", units: 30, level: 1 },
      { x: 795, y: 310, owner: "enemy", units: 26, level: 1 },
      { x: 505, y: 735, owner: "neutral", units: 18, level: 1 }
    ]
  },
  {
    id: "reef_2",
    name: "Reef 2",
    aiDelay: 2.5,
    bases: [
      { x: 190, y: 1190, owner: "player", units: 34, level: 1 },
      { x: 820, y: 280, owner: "enemy", units: 30, level: 1 },
      { x: 760, y: 940, owner: "neutral", units: 22, level: 1 },
      { x: 405, y: 620, owner: "neutral", units: 16, level: 1 }
    ]
  },
  {
    id: "bloom_3",
    name: "Bloom 3",
    aiDelay: 2.25,
    bases: [
      { x: 170, y: 1260, owner: "player", units: 42, level: 2 },
      { x: 820, y: 240, owner: "enemy", units: 38, level: 2 },
      { x: 235, y: 520, owner: "enemy", units: 20, level: 1 },
      { x: 805, y: 1030, owner: "neutral", units: 28, level: 1 },
      { x: 500, y: 760, owner: "neutral", units: 20, level: 1 }
    ]
  },
  {
    id: "current_4",
    name: "Current 4",
    aiDelay: 2.0,
    bases: [
      { x: 165, y: 1300, owner: "player", units: 45, level: 2 },
      { x: 845, y: 220, owner: "enemy", units: 44, level: 2 },
      { x: 160, y: 420, owner: "enemy", units: 24, level: 1 },
      { x: 820, y: 1150, owner: "neutral", units: 30, level: 2 },
      { x: 500, y: 760, owner: "neutral", units: 36, level: 2 },
      { x: 330, y: 990, owner: "neutral", units: 16, level: 1 }
    ]
  },
  {
    id: "pulse_5",
    name: "Pulse 5",
    aiDelay: 1.75,
    bases: [
      { x: 180, y: 1290, owner: "player", units: 50, level: 2 },
      { x: 815, y: 210, owner: "enemy", units: 50, level: 2 },
      { x: 210, y: 330, owner: "enemy", units: 30, level: 2 },
      { x: 830, y: 1180, owner: "enemy", units: 24, level: 1 },
      { x: 500, y: 735, owner: "neutral", units: 42, level: 2 },
      { x: 285, y: 890, owner: "neutral", units: 20, level: 1 },
      { x: 715, y: 600, owner: "neutral", units: 20, level: 1 }
    ]
  }
];

export function normalizeLevelIndex(index: number): number {
  const total = LEVELS.length;
  return ((Math.trunc(index) % total) + total) % total;
}

export function levelAt(index: number): LevelDefinition {
  return LEVELS[normalizeLevelIndex(index)]!;
}
