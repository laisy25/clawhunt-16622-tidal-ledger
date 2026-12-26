/**
 * Level data for TIDAL LEDGER. Coordinates are metres on the X/Z floor plane.
 * The stealth simulation only reads this data; nothing here depends on PlayCanvas.
 */
export const LEVEL = {
  id: 'pier-07',
  name: '北堤档案室 / Pier 07 Archives',
  width: 16,
  height: 12,
  playerStart: { x: 1.35, z: 10.95 },
  exit: { x: 14.55, z: 1.35, radius: 0.78 },
  decoys: 2,
  ledgers: [
    { id: 'A', x: 1.55, z: 5.0, label: '西侧账目' },
    { id: 'B', x: 8.4, z: 2.55, label: '中厅账目' },
    { id: 'C', x: 14.45, z: 10.1, label: '东侧账目' }
  ],
  blockers: [
    // Outer shell. The visible floor is exactly 16 x 12.
    { id: 'wall-n', kind: 'wall', x: 8, z: -0.25, w: 16.8, d: 0.5, height: 1.35 },
    { id: 'wall-s', kind: 'wall', x: 8, z: 12.25, w: 16.8, d: 0.5, height: 1.35 },
    { id: 'wall-w', kind: 'wall', x: -0.25, z: 6, w: 0.5, d: 12.8, height: 1.35 },
    { id: 'wall-e', kind: 'wall', x: 16.25, z: 6, w: 0.5, d: 12.8, height: 1.35 },

    // Archive shelving forms the long central divide with two doorways.
    { id: 'shelf-a', kind: 'shelf', x: 3.55, z: 6.15, w: 2.8, d: 0.5, height: 1.32 },
    { id: 'shelf-b', kind: 'shelf', x: 8.45, z: 6.15, w: 3.0, d: 0.5, height: 1.32 },
    { id: 'shelf-c', kind: 'shelf', x: 12.95, z: 6.15, w: 2.0, d: 0.5, height: 1.32 },
    { id: 'shelf-d', kind: 'shelf', x: 5.65, z: 2.7, w: 0.5, d: 1.6, height: 1.18 },

    // Cover crates. A low-poly silhouette is enough; they all block line of sight.
    { id: 'crate-start', kind: 'crate', x: 3.1, z: 10.25, w: 1.5, d: 1.3, height: 0.92 },
    { id: 'crate-nw', kind: 'crate', x: 2.2, z: 2.0, w: 1.1, d: 1.1, height: 0.9 },
    { id: 'crate-south', kind: 'crate', x: 7.5, z: 9.55, w: 1.4, d: 1.3, height: 0.95 },
    { id: 'crate-ne', kind: 'crate', x: 13.7, z: 3.0, w: 1.2, d: 1.0, height: 0.9 },
    { id: 'crate-east', kind: 'crate', x: 13.2, z: 9.25, w: 1.25, d: 1.2, height: 0.95 }
  ],
  guards: [
    {
      id: 'G1',
      name: '北廊守卫',
      start: { x: 5.2, z: 1.0 },
      waypoints: [{ x: 5.2, z: 1.0 }, { x: 12.6, z: 1.0 }],
      speed: 1.15,
      pause: 1.1,
      range: 8.0,
      fovDeg: 70
    },
    {
      id: 'G2',
      name: '中厅守卫',
      start: { x: 5.2, z: 4.35 },
      waypoints: [{ x: 5.2, z: 4.35 }, { x: 13.35, z: 4.35 }],
      speed: 1.25,
      pause: 1.0,
      range: 8.0,
      fovDeg: 70
    },
    {
      id: 'G3',
      name: '南廊守卫',
      start: { x: 6.4, z: 8.1 },
      waypoints: [{ x: 6.4, z: 8.1 }, { x: 14.2, z: 8.1 }],
      speed: 1.2,
      pause: 1.0,
      range: 8.0,
      fovDeg: 70
    }
  ]
};

/** A small, guard-free arena used by the deterministic unit tests. */
export function makeTestLevel(overrides = {}) {
  return {
    id: 'test',
    name: 'Test',
    width: 12,
    height: 10,
    playerStart: { x: 2, z: 5 },
    exit: { x: 10, z: 1, radius: 0.7 },
    decoys: 2,
    ledgers: [{ id: 'A', x: 3, z: 5, label: 'Test ledger' }],
    blockers: [
      { id: 'n', kind: 'wall', x: 6, z: -0.25, w: 12.8, d: 0.5, height: 1 },
      { id: 's', kind: 'wall', x: 6, z: 10.25, w: 12.8, d: 0.5, height: 1 },
      { id: 'w', kind: 'wall', x: -0.25, z: 5, w: 0.5, d: 10.8, height: 1 },
      { id: 'e', kind: 'wall', x: 12.25, z: 5, w: 0.5, d: 10.8, height: 1 }
    ],
    guards: [],
    ...overrides
  };
}
