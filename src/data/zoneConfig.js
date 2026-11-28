/**
 * Battle Royale Safe Zone Configuration for Tri-Zone Basin.
 *
 * 5 progressive shrinking stages across the 200x200 arena.
 * Initial circle covers the entire arena (radius 94).
 * Zone begins after the cargo plane finishes and ~18s landing buffer elapses.
 */

export const ZONE_INITIAL_RADIUS = 94;
export const ZONE_POST_PLANE_DELAY = 18; // Seconds after plane exits / players land
export const ZONE_CHECK_INTERVAL = 0.2; // 5 checks per second max (200 ms)

/**
 * 5-stage safe zone progression:
 * - waitTime: seconds before this stage starts shrinking
 * - shrinkTime: seconds to smoothly shrink to endRadius
 * - endRadius: target safe circle radius at the end of this stage
 * - dps: damage per second outside the safe circle during this stage
 */
export const ZONE_STAGES = [
  { stage: 1, waitTime: 48, shrinkTime: 28, endRadius: 62, dps: 2 },
  { stage: 2, waitTime: 35, shrinkTime: 24, endRadius: 40, dps: 4 },
  { stage: 3, waitTime: 28, shrinkTime: 20, endRadius: 24, dps: 7 },
  { stage: 4, waitTime: 22, shrinkTime: 16, endRadius: 12, dps: 12 },
  { stage: 5, waitTime: 16, shrinkTime: 12, endRadius: 3.5, dps: 22 },
];
