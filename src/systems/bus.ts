/** Tiny typed event bus. The Phase 5 systems only talk to each other through this. */
export interface SystemEvents {
  xp: { amount: number; reason: string };
  money: { amount: number; reason: string };
  levelUp: { level: number };
  questStep: { id: string; step: number };
  questDone: { id: string };
  achievement: { id: string };
  purchase: { shop: string; item: string; price: number };
  arrive: { place: string };
  interact: { target: string };
  raceStart: { id: string; mode: RaceMode };
  raceFinish: { id: string; mode: RaceMode; ms: number; par: number; rank: number };
  moved: { metres: number; riding: boolean };
}
export type RaceMode = 'walk' | 'cycle';

type Handler<T> = (payload: T) => void;

export class Bus {
  private handlers = new Map<keyof SystemEvents, Handler<never>[]>();
  on<K extends keyof SystemEvents>(type: K, fn: Handler<SystemEvents[K]>) {
    const list = this.handlers.get(type) ?? [];
    list.push(fn as Handler<never>);
    this.handlers.set(type, list);
  }
  emit<K extends keyof SystemEvents>(type: K, payload: SystemEvents[K]) {
    for (const fn of this.handlers.get(type) ?? []) (fn as Handler<SystemEvents[K]>)(payload);
  }
}
