/**
 * Minigame contract (E1). A game is a module `src/minigames/<camelId>.ts` (e.g. `canteenRush.ts` for id
 * `canteen-rush`) that exports `create(ctx): Minigame`. The harness lazy-loads it, freezes the player and
 * camera, hands it an overlay + touch/keyboard input, and shows the result card when it calls `ctx.finish()`.
 */
import type * as THREE from 'three';
import type { Places } from '../systems/places';
import type { Vec2 } from '../world/geo';

export type MgKey = 'left' | 'right' | 'up' | 'down' | 'action';

/** Per-frame input, the same on phones and keyboards. Taps/swipes are in overlay pixels and reset every frame. */
export interface MinigameInput {
  /** True on the frame the key/arrow (or on-screen pad button) went down. Space/Enter = `action`. */
  pressed(k: MgKey): boolean;
  held(k: MgKey): boolean;
  /** Short touches/clicks this frame. `target` is the element hit (use `data-*` on your own buttons). */
  readonly taps: readonly { x: number; y: number; target: Element | null }[];
  /** Released drags longer than 30 px this frame. `ms` = how long the drag took. */
  readonly swipes: readonly { dx: number; dy: number; ms: number }[];
  /** Live pointer while held (for aim/drag games), else null. */
  readonly pointer: { x: number; y: number } | null;
}

export interface MinigameContext {
  id: string;
  /** Full-screen layer above the HUD for the game's own DOM (score, targets, buttons). Cleared on exit. */
  root: HTMLElement;
  scene: THREE.Scene;
  places: Places;
  /** Where the player stood when the game started. */
  player: Vec2;
  /** Where it was started from (`concours`, `navratri`, `debug`, …). */
  from: string;
  /** The player's saved look and wing (for a dancing/bowling avatar). */
  look(): { shirt: string; skin: string; pants: string };
  wing(): string | null;
  /** Shows on-screen arrow/action buttons for touch (hidden on keyboard-only devices until touched). */
  pad(keys: MgKey[]): void;
  /** Small score line at the top of the overlay (the harness draws it). */
  hud(text: string): void;
  toast(text: string, icon?: string): void;
  /** End the round. The harness reads `score()` and shows the result card. */
  finish(): void;
}

export interface MinigameResult {
  score: number;
  /** Optional line under the score ("6 balls · 2 sixes"). */
  detail?: string;
}

export interface Minigame {
  /** Shown on the result card and share image. */
  name: string;
  icon: string;
  /** Score unit for the card ("runs", "₹ tips", "goals"). */
  unit: string;
  /** Lower is better (time trials). Default false. */
  lowerIsBetter?: boolean;
  enter(): void | Promise<void>;
  update(dt: number, time: number, input: MinigameInput): void;
  exit(): void;
  score(): MinigameResult;
  /** Reward for a score. Default: ₹ = min(60, score), XP = 20 + min(40, score). The harness caps ₹ at 100, XP at 80. */
  reward?(score: number): { rupees: number; xp: number };
  /** Point the camera at the game. Return false to keep the frozen follow camera. */
  camera?(cam: THREE.PerspectiveCamera, dt: number): boolean;
}

export interface MinigameModule { create(ctx: MinigameContext): Minigame }

/** Saved per game in localStorage `daiict-verse:minigames`. */
export interface MinigameRecord { best: number; plays: number; last: number }

export interface MinigameFinish { id: string; score: number; best: number; newBest: boolean; rupees: number; xp: number; from: string }
