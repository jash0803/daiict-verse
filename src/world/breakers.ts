/** Speed breakers: roads-paths.ts registers each one as it draws it; riding over one in free roam jolts you. */

/** Above this (m/s, ≈ 25 km/h) a breaker throws you and scrubs your speed. Same limit as Campus Round. */
export const BREAKER_SAFE = 7;

/** Centre, unit vector along the road, and half the road width. */
interface Breaker { x: number; z: number; ax: number; az: number; half: number }
const breakers: Breaker[] = [];

export function addBreaker(x: number, z: number, yaw: number, width: number) {
  breakers.push({ x, z, ax: Math.sin(yaw), az: Math.cos(yaw), half: width / 2 });
}

/** Did the move from (x0, z0) to (x1, z1) cross a breaker? */
export function crossedBreaker(x0: number, z0: number, x1: number, z1: number): boolean {
  return breakers.some((b) => {
    const a0 = (x0 - b.x) * b.ax + (z0 - b.z) * b.az, a1 = (x1 - b.x) * b.ax + (z1 - b.z) * b.az;
    if (a0 < 0 === a1 < 0 || Math.abs(a1 - a0) > 5) return false;
    return Math.abs((x1 - b.x) * b.az - (z1 - b.z) * b.ax) <= b.half;
  });
}
