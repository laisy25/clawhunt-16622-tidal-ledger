/**
 * Offline beam-search planner used during level balancing. It is NOT part of
 * the browser build and is not an "agent playtest": it only searches the
 * deterministic rule state with cloned snapshots.
 */
import { LEVEL } from '../src/core/level.js';
import { StealthGame, TICK } from '../src/core/game.js';

const STEP_SECONDS = 0.2;
const BEAM = Number(process.argv[2] || 180);
const MAX_STEPS = Number(process.argv[3] || 250);
const DIRECTIONS = [
  [0, 0], [1, 0], [-1, 0], [0, 1], [0, -1],
  [1, 1], [1, -1], [-1, 1], [-1, -1]
];

function label(action) {
  if (action.throw) return 'throw';
  if (action.interact) return 'interact';
  const dir = action.dir;
  const map = ['wait', 'E', 'W', 'S', 'N', 'SE', 'NE', 'SW', 'NW'];
  return `${action.crouch ? 'crouch-' : ''}${map[dir] || '?'}`;
}

function makeInput(action) {
  const [dx, dz] = DIRECTIONS[action.dir || 0];
  return {
    right: dx > 0,
    left: dx < 0,
    down: dz > 0,
    up: dz < 0,
    crouch: Boolean(action.crouch),
    interact: Boolean(action.interact)
  };
}

function nextTarget(state) {
  const remaining = state.objectives.filter((entry) => !entry.collected);
  if (remaining.length === 0) return { x: state.level.exit.x, z: state.level.exit.z, exit: true };
  let best = null;
  let bestDistance = Infinity;
  for (const entry of remaining) {
    const p = state.nav.findPath(state.player.x, state.player.z, entry.x, entry.z);
    const d = p.length;
    if (d < bestDistance) {
      bestDistance = d;
      best = entry;
    }
  }
  return best;
}

function pathMeters(state, target) {
  const path = state.nav.findPath(state.player.x, state.player.z, target.x, target.z);
  if (!path.length) return Math.hypot(target.x - state.player.x, target.z - state.player.z);
  let total = 0;
  let x = state.player.x;
  let z = state.player.z;
  for (const p of path) {
    total += Math.hypot(p.x - x, p.z - z);
    x = p.x;
    z = p.z;
  }
  total += Math.hypot(target.x - x, target.z - z);
  return total;
}

function score(state) {
  const target = nextTarget(state);
  const chips = state.objectives.filter((entry) => entry.collected).length;
  const alert = state.guards.reduce((max, guard) => Math.max(max, guard.alertness), 0);
  const distance = pathMeters(state, target);
  return chips * 120 + (state.interaction?.progress || 0) * 70 - distance * 12 - alert * 65 - state.time * 0.06 - state.stats.decoysUsed * 5;
}

function keyOf(state) {
  return [
    Math.round(state.player.x * 4),
    Math.round(state.player.z * 4),
    state.objectives.map((entry) => (entry.collected ? '1' : '0')).join(''),
    state.decoysLeft,
    state.decoy ? `${state.decoy.state}:${Math.round(state.decoy.landAt * 10)}` : '-',
    state.interaction?.ledgerId || '-',
    Math.round((state.interaction?.progress || 0) * 20),
    state.guards.map((guard) => Math.round(guard.alertness * 5)).join(''),
    state.guards.map((guard) => (guard.investigate ? 1 : 0)).join('')
  ].join('|');
}

function actionsFor(state) {
  const actions = [];
  for (let dir = 0; dir < DIRECTIONS.length; dir++) {
    actions.push({ dir, crouch: false });
    if (dir !== 0) actions.push({ dir, crouch: true });
  }
  actions.push({ interact: true });
  if (state.decoysLeft > 0 && !state.decoy) actions.push({ throw: true });
  return actions;
}

function search() {
  let states = [];
  const root = new StealthGame(LEVEL);
  root.start();
  states.push({ state: root, history: [] });

  let bestProgress = 0;
  for (let step = 0; step < MAX_STEPS; step++) {
    const expansions = [];
    const seen = new Set();
    for (const entry of states) {
      for (const action of actionsFor(entry.state)) {
        const next = entry.state.clone();
        if (action.throw) {
          if (!next.throwDecoy()) continue;
          for (let i = 0; i < Math.round(STEP_SECONDS / TICK); i++) {
            next.step({}, TICK);
            if (next.mode !== 'playing') break;
          }
        } else {
          const input = makeInput(action);
          for (let i = 0; i < Math.round(STEP_SECONDS / TICK); i++) {
            next.step(input, TICK);
            if (next.mode !== 'playing') break;
          }
        }
        if (next.mode === 'lost') continue;
        if (next.mode === 'won') {
          const full = [...entry.history, label(action)];
          console.log(JSON.stringify({
            found: true,
            steps: step + 1,
            seconds: next.time,
            chips: next.snapshot().chipsCollected,
            decoysUsed: next.stats.decoysUsed,
            actions: full
          }, null, 2));
          return true;
        }
        const chips = next.objectives.filter((item) => item.collected).length;
        if (chips > bestProgress) {
          bestProgress = chips;
          console.log(`step ${step + 1}: chips=${chips} time=${next.time.toFixed(1)}`);
        }
        const key = keyOf(next);
        if (seen.has(key)) continue;
        seen.add(key);
        expansions.push({ state: next, history: [...entry.history, label(action)], score: score(next) });
      }
    }
    if (!expansions.length) {
      console.log('no live states at step', step + 1);
      return false;
    }
    expansions.sort((a, b) => b.score - a.score);
    states = expansions.slice(0, BEAM);
    if ((step + 1) % 10 === 0) {
      const best = states[0];
      console.log(`layer ${step + 1}: time=${best.state.time.toFixed(1)} bestScore=${best.score.toFixed(1)} chips=${best.state.objectives.filter((x) => x.collected).length} pos=${best.state.player.x.toFixed(1)},${best.state.player.z.toFixed(1)}`);
    }
  }
  console.log('not found');
  return false;
}

search();
