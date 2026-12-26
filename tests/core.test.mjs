import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

import { LEVEL, makeTestLevel } from '../src/core/level.js';
import {
  CROUCH_SPEED,
  NavGrid,
  StealthGame,
  TICK,
  WALK_SPEED,
  collides,
  lineBlocked
} from '../src/core/game.js';

function guardLevel({ player = { x: 7, z: 5 }, guardStart = { x: 5, z: 5 }, extraBlockers = [], playerStart = player } = {}) {
  return makeTestLevel({
    playerStart,
    ledgers: [{ id: 'A', x: 3, z: 8, label: 'Test ledger' }],
    exit: { x: 10, z: 1, radius: 0.7 },
    blockers: [
      ...makeTestLevel().blockers,
      ...extraBlockers
    ],
    guards: [
      {
        id: 'T1',
        name: 'Test guard',
        start: guardStart,
        waypoints: [guardStart, { x: 9, z: guardStart.z }],
        speed: 1.2,
        pause: 0.8,
        range: 8,
        fovDeg: 70
      }
    ]
  });
}

function run(game, seconds, input = {}) {
  const ticks = Math.round(seconds / TICK);
  for (let i = 0; i < ticks; i++) game.step(input, TICK);
  return game.snapshot();
}

test('level data is coherent, navigable, and free of spawn collisions', () => {
  assert.equal(LEVEL.ledgers.length, 3);
  assert.equal(LEVEL.guards.length, 3);
  assert.equal(LEVEL.decoys, 2);
  assert.equal(LEVEL.ledgers.filter((entry) => entry.id === 'A').length, 1);

  const nav = new NavGrid(LEVEL);
  assert.equal(nav.isFree(LEVEL.playerStart.x, LEVEL.playerStart.z), true);
  assert.equal(nav.isFree(LEVEL.exit.x, LEVEL.exit.z), true);
  for (const ledger of LEVEL.ledgers) assert.equal(nav.isFree(ledger.x, ledger.z), true, ledger.id);

  for (const guard of LEVEL.guards) {
    for (const point of guard.waypoints) assert.equal(nav.isFree(point.x, point.z), true, `${guard.id} waypoint`);
    for (let i = 0; i < guard.waypoints.length; i++) {
      const a = guard.waypoints[i];
      const b = guard.waypoints[(i + 1) % guard.waypoints.length];
      const path = nav.findPath(a.x, a.z, b.x, b.z);
      assert.ok(path.length > 0, `${guard.id} path segment ${i}`);
    }
  }

  const startToExit = nav.findPath(LEVEL.playerStart.x, LEVEL.playerStart.z, LEVEL.exit.x, LEVEL.exit.z);
  assert.ok(startToExit.length > 10);
  for (const ledger of LEVEL.ledgers) {
    assert.ok(nav.findPath(LEVEL.playerStart.x, LEVEL.playerStart.z, ledger.x, ledger.z).length > 0);
  }
});

test('player moves at normalised speed and cannot enter a blocker', () => {
  const level = makeTestLevel({
    blockers: [
      ...makeTestLevel().blockers,
      { id: 'wall-x', kind: 'wall', x: 3.2, z: 5, w: 0.4, d: 3 }
    ]
  });
  const straight = new StealthGame(makeTestLevel());
  straight.start();
  let state = run(straight, 0.5, { right: true });
  assert.ok(Math.abs(state.player.x - (2 + WALK_SPEED * 0.5)) < 0.001);

  const diagonal = new StealthGame(makeTestLevel());
  diagonal.start();
  state = run(diagonal, 0.5, { right: true, down: true });
  const distance = Math.hypot(state.player.x - 2, state.player.z - 5);
  assert.ok(Math.abs(distance - WALK_SPEED * 0.5) < 0.001, 'diagonal speed must be normalised');

  const blocked = new StealthGame(level);
  blocked.start();
  state = run(blocked, 1.2, { right: true });
  assert.ok(state.player.x <= 2.7001, `circle must stop at blocker, got ${state.player.x}`);
});

test('crouching is slower, quieter, and harder to see', () => {
  const walk = new StealthGame(makeTestLevel());
  walk.start();
  const walkState = run(walk, 0.5, { right: true });
  const walkDistance = walkState.player.x - 2;

  const crouch = new StealthGame(makeTestLevel());
  crouch.start();
  const crouchState = run(crouch, 0.5, { right: true, crouch: true });
  const crouchDistance = crouchState.player.x - 2;
  assert.ok(crouchDistance < walkDistance);
  assert.ok(Math.abs(crouchDistance - CROUCH_SPEED * 0.5) < 0.001);

  const standing = new StealthGame(guardLevel({ player: { x: 7, z: 5 }, guardStart: { x: 5, z: 5 } }));
  standing.start();
  const s1 = run(standing, 0.35);
  const crouched = new StealthGame(guardLevel({ player: { x: 7, z: 5 }, guardStart: { x: 5, z: 5 } }));
  crouched.start();
  const s2 = run(crouched, 0.35, { crouch: true });
  assert.ok(s2.guards[0].alertness > 0);
  assert.ok(s2.guards[0].alertness < s1.guards[0].alertness, 'crouch must slow detection');
});

test('vision cone, line-of-sight occlusion, and peripheral awareness work', () => {
  const front = new StealthGame(guardLevel());
  front.start();
  const frontState = run(front, 0.2);
  assert.ok(frontState.guards[0].alertness > 0);
  assert.equal(frontState.guards[0].seeing, true);

  const behind = new StealthGame(guardLevel({ player: { x: 3, z: 5 }, playerStart: { x: 3, z: 5 } }));
  behind.start();
  assert.equal(run(behind, 0.4).guards[0].alertness, 0, 'a guard must not see behind itself at range');

  const peripheral = new StealthGame(guardLevel({ player: { x: 4.35, z: 5 }, playerStart: { x: 4.35, z: 5 } }));
  peripheral.start();
  assert.ok(run(peripheral, 0.2).guards[0].alertness > 0, 'close peripheral awareness must work');

  const wall = new StealthGame(
    guardLevel({
      extraBlockers: [{ id: 'vision-wall', kind: 'wall', x: 6, z: 5, w: 0.4, d: 3 }]
    })
  );
  wall.start();
  assert.equal(run(wall, 0.5).guards[0].alertness, 0, 'a wall must block sight');
  assert.equal(lineBlocked(5, 5, 7, 5, wall.level.blockers), true);
});

test('detection fills to an alarm and losing sight makes it decay', () => {
  const caught = new StealthGame(guardLevel());
  caught.start();
  const lost = run(caught, 4);
  assert.equal(lost.mode, 'lost');
  assert.equal(lost.failureReason, 'ALARM');
  assert.equal(lost.stats.alarms, 1);

  const decay = new StealthGame(guardLevel());
  decay.start();
  run(decay, 0.3);
  const seen = decay.guards[0].alertness;
  assert.ok(seen > 0.1);
  // Place the player behind the guard's back. This is a deliberate rule-level
  // state injection: the next test asserts the decay branch in isolation.
  decay.player.x = 3;
  decay.player.z = 5;
  const decayed = run(decay, 0.25);
  assert.ok(decayed.guards[0].alertness < seen, 'alertness must decay without sight');
  assert.equal(decayed.mode, 'playing');
});

test('a thrown decoy spends a charge, lands, and pulls a guard to the sound', () => {
  const level = guardLevel({
    playerStart: { x: 2, z: 5 },
    guardStart: { x: 8, z: 5 },
    extraBlockers: [{ id: 'sound-wall', kind: 'wall', x: 4.5, z: 5, w: 0.4, d: 2.5 }]
  });
  const game = new StealthGame(level);
  game.start();

  run(game, 0.12, { right: true });
  assert.ok(game.decoysLeft === 2);
  assert.equal(game.throwDecoy(), true);
  assert.equal(game.decoysLeft, 1);
  assert.equal(game.stats.decoysUsed, 1);
  assert.equal(game.decoy.state, 'flying');

  const landed = run(game, 0.45);
  assert.equal(landed.decoy.state, 'landed');
  const guard = landed.guards[0];
  assert.ok(guard.investigate, 'guard should investigate the decoy');
  assert.ok(Math.abs(guard.investigate.x - landed.decoy.x) < 0.01);
  assert.equal(landed.guards[0].mode, 'investigate');

  const before = { x: guard.x, z: guard.z };
  const moved = run(game, 1.0);
  const after = moved.guards[0];
  assert.ok(Math.hypot(after.x - before.x, after.z - before.z) > 0.4, 'guard should walk toward the noise');
  assert.equal(game.decoysLeft, 1);
  assert.equal(game.throwDecoy(), false, 'a landed decoy blocks a second throw until it clears');
});

test('interaction must be held; extraction is gated by all ledgers', () => {
  const level = makeTestLevel({
    playerStart: { x: 3, z: 5 },
    ledgers: [{ id: 'A', x: 3, z: 5, label: 'Test ledger' }],
    exit: { x: 5, z: 5, radius: 0.65 }
  });

  const early = new StealthGame(level);
  early.start();
  run(early, 1.1, { interact: true });
  assert.equal(early.snapshot().chipsCollected, 0, '1.1 s is not enough');
  run(early, 0.05, {});
  assert.equal(early.snapshot().interaction.progress, 0, 'releasing E resets the hold');

  const finish = new StealthGame(level);
  finish.start();
  const after = run(finish, 1.25, { interact: true });
  assert.equal(after.chipsCollected, 1);
  assert.equal(after.mode, 'playing');

  const tooEarly = new StealthGame(
    makeTestLevel({
      playerStart: { x: 9.4, z: 1.1 },
      ledgers: [{ id: 'A', x: 3, z: 8, label: 'Far ledger' }],
      exit: { x: 10, z: 1, radius: 0.8 }
    })
  );
  tooEarly.start();
  const still = run(tooEarly, 0.2, { right: true });
  assert.equal(still.mode, 'playing', 'exit must not work before collecting every ledger');

  const win = new StealthGame({
    ...level,
    playerStart: { x: 4.1, z: 5 }
  });
  win.start();
  win.objectives.forEach((entry) => { entry.collected = true; });
  const won = run(win, 0.4, { right: true });
  assert.equal(won.mode, 'won');
  assert.equal(won.winRank, 'S');
});

test('pause freezes time and input, and restart creates a clean deterministic run', () => {
  const game = new StealthGame(LEVEL);
  game.start();
  run(game, 0.2, { up: true });
  const before = game.snapshot();
  game.togglePause();
  run(game, 1, { down: true });
  const paused = game.snapshot();
  assert.equal(paused.paused, true);
  assert.equal(paused.time, before.time);
  assert.equal(paused.player.z, before.player.z);
  game.togglePause();
  run(game, 0.2, { up: true });
  assert.ok(game.snapshot().time > before.time);

  game.restart();
  const restarted = game.snapshot();
  assert.equal(restarted.mode, 'playing');
  assert.equal(restarted.time, 0);
  assert.equal(restarted.player.x, LEVEL.playerStart.x);
  assert.equal(restarted.chipsCollected, 0);
});

test('two identical input scripts produce byte-identical rule states', () => {
  const script = [
    { seconds: 0.7, input: { up: true, crouch: true } },
    { seconds: 0.5, input: { right: true, up: true } },
    { seconds: 0.3, input: { right: true } },
    { seconds: 0.4, input: {} },
    { seconds: 0.8, input: { down: true } }
  ];
  const play = () => {
    const game = new StealthGame(LEVEL);
    game.start();
    for (const leg of script) run(game, leg.seconds, leg.input);
    return JSON.stringify(game.snapshot());
  };
  assert.equal(play(), play());
});

test('the reference level has a verified alarm-free S-rank walkthrough', () => {
  const fixture = JSON.parse(readFileSync(new URL('./walkthrough.json', import.meta.url), 'utf8'));
  const game = new StealthGame(LEVEL);
  game.start();
  const directions = {
    E: [1, 0],
    W: [-1, 0],
    S: [0, 1],
    N: [0, -1],
    SE: [1, 1],
    NE: [1, -1],
    SW: [-1, 1],
    NW: [-1, -1]
  };
  const ticksPerAction = Math.round(fixture.secondsPerAction / TICK);
  for (const label of fixture.actions) {
    if (game.mode !== 'playing') break;
    if (label === 'interact') {
      for (let i = 0; i < ticksPerAction && game.mode === 'playing'; i++) game.step({ interact: true }, TICK);
      continue;
    }
    if (label === 'throw') {
      game.throwDecoy();
      for (let i = 0; i < ticksPerAction && game.mode === 'playing'; i++) game.step({}, TICK);
      continue;
    }
    const crouch = label.startsWith('crouch-');
    const direction = directions[label.replace('crouch-', '')];
    assert.ok(direction, `unknown route action ${label}`);
    const input = {
      right: direction[0] > 0,
      left: direction[0] < 0,
      down: direction[1] > 0,
      up: direction[1] < 0,
      crouch
    };
    for (let i = 0; i < ticksPerAction && game.mode === 'playing'; i++) game.step(input, TICK);
  }
  const final = game.snapshot();
  assert.equal(final.mode, 'won', `route ended in ${final.mode} at ${final.player.x},${final.player.z}`);
  assert.equal(final.stats.alarms, 0);
  assert.equal(final.chipsCollected, 3);
  assert.equal(final.winRank, 'S');
  assert.equal(final.decoysLeft, 2, 'the reference solution needs no decoy');
});

test('collision and sight primitives handle corners and exact edges', () => {
  const blocker = { id: 'b', x: 5, z: 5, w: 2, d: 2 };
  assert.equal(collides(4.2, 5, 0.3, [blocker]), true);
  assert.equal(collides(3.6, 5, 0.3, [blocker]), false);
  assert.equal(lineBlocked(0, 5, 9, 5, [blocker]), true);
  assert.equal(lineBlocked(0, 3, 9, 3, [blocker]), false);
});
