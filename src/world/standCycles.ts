/**
 * The cycles parked at stands all over campus are real: walk up to one, press E (or C, or tap the prompt)
 * and you ride that exact cycle away; it disappears from the rack. Get off near an empty rack slot and it
 * goes back in the rack; get off anywhere else and it stays parked where you left it, ready to take again.
 * The parked scooters (`parkedBike`) work the same way, with E or V.
 */
import type { Props, PropKind } from '../buildings/props';

/** How close (m) you must stand to a parked cycle to take it. */
const REACH = 1.8;
/** Dismounting within this distance (m) of an empty rack slot racks the cycle there. */
const PARK_SNAP = 4;
/** A slot counts as taken if a cycle stands within this distance (m) of it. */
const SLOT_TAKEN = 0.35;

export const CYCLE_TEXT = { take: '🚲 Ride this cycle', park: '🅿️ Park the cycle' };
export const SCOOTER_TEXT = { take: '🛵 Ride this scooter', park: '🅿️ Park the scooter' };

type Spot = { x: number; z: number; rotY: number };

export class StandCycles {
  /** Where the racks put cycles originally; a cycle can be returned to any empty one. */
  private readonly slots: Spot[];
  /** Instance index of the cycle you're riding, if it came from a stand. */
  private held: number | null = null;
  /** Where you took it from, until you've ridden away (so "Park" doesn't pop up the moment you mount). */
  private takenAt: { x: number; z: number } | null = null;

  constructor(private props: Props, private kind: PropKind = 'parkedCycle') {
    this.slots = props.list(kind).map(({ x, z, rotY }) => ({ x, z, rotY }));
  }

  /** True while riding a cycle taken from a stand. */
  get riding() { return this.held !== null; }

  /** Index of the closest parked cycle within reach, or null. */
  nearest(x: number, z: number): number | null {
    let best: number | null = null, bestD = REACH * REACH;
    this.props.list(this.kind).forEach((c, i) => {
      if (i === this.held) return;
      const d = (c.x - x) ** 2 + (c.z - z) ** 2;
      if (d < bestD) { bestD = d; best = i; }
    });
    return best;
  }

  /** Take cycle `i` off the rack. Returns where (and facing which way) the rider should sit. */
  take(i: number): { x: number; z: number; heading: number } {
    const c = this.props.list(this.kind)[i];
    this.held = i;
    this.takenAt = { x: c.x, z: c.z };
    this.props.place(this.kind, i, null);
    // Prop and player share three.js yaw, and both face local -z: sit on it exactly as parked.
    return { x: c.x, z: c.z, heading: c.rotY };
  }

  /** The empty rack slot you'd park in from here, if any. */
  freeSlot(x: number, z: number): Spot | null {
    const cycles = this.props.list(this.kind);
    let best: Spot | null = null, bestD = PARK_SNAP * PARK_SNAP;
    for (const s of this.slots) {
      const d = (s.x - x) ** 2 + (s.z - z) ** 2;
      if (d >= bestD) continue;
      if (cycles.some((c, i) => i !== this.held && (c.x - s.x) ** 2 + (c.z - s.z) ** 2 < SLOT_TAKEN ** 2)) continue;
      bestD = d; best = s;
    }
    return best;
  }

  /** Riding a stand cycle, slow, away from where you took it, and next to an empty slot. */
  canPark(x: number, z: number, speed: number): boolean {
    if (this.held === null || Math.abs(speed) > 3) return false;
    if (this.takenAt) {
      if ((this.takenAt.x - x) ** 2 + (this.takenAt.z - z) ** 2 < (PARK_SNAP + 2) ** 2) return false;
      this.takenAt = null;
    }
    return this.freeSlot(x, z) !== null;
  }

  /** Get off: rack the cycle in a nearby empty slot, else leave it standing here. Returns where the rider steps to. */
  drop(x: number, z: number, heading: number): { x: number; z: number } {
    if (this.held === null) return { x, z };
    const at = this.freeSlot(x, z) ?? { x, z, rotY: heading };
    this.props.place(this.kind, this.held, at);
    this.held = null;
    // Step off to the cycle's right-hand side (local +x).
    return { x: at.x + Math.cos(at.rotY) * 0.75, z: at.z - Math.sin(at.rotY) * 0.75 };
  }
}
