/**
 * TIDAL LEDGER deterministic rule core.
 *
 * This module is deliberately free of PlayCanvas and DOM imports. The browser
 * and the Node test-suite drive the exact same 60 Hz state machine, which
 * makes gameplay assertions reproducible and keeps rendering concerns out of
 * the rules.
 */
export const TICK = 1 / 60;

export const PLAYER_RADIUS = 0.3;
export const NAV_RADIUS = 0.34;
export const WALK_SPEED = 3.15;
export const CROUCH_SPEED = 1.55;
export const INTERACT_SECONDS = 1.2;
export const ALARM_AT = 1;
export const DECOY_NOISE_RADIUS = 6.0;
export const WALK_NOISE_RADIUS = 3.1;
export const CROUCH_NOISE_RADIUS = 0.85;
const DETECTION_DECAY = 0.55;
const GUARD_TURN = 3.9; // radians/second
const GUARD_SCAN_TURN = 0.75;
const PERIPHERAL_RADIUS = 1.15;

const TAU = Math.PI * 2;

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function angleDelta(from, to) {
  let d = (to - from) % TAU;
  if (d > Math.PI) d -= TAU;
  if (d < -Math.PI) d += TAU;
  return d;
}

export function collides(x, z, radius, blockers) {
  for (const b of blockers) {
    const minX = b.x - b.w / 2;
    const maxX = b.x + b.w / 2;
    const minZ = b.z - b.d / 2;
    const maxZ = b.z + b.d / 2;
    const cx = clamp(x, minX, maxX);
    const cz = clamp(z, minZ, maxZ);
    const dx = x - cx;
    const dz = z - cz;
    if (dx * dx + dz * dz < radius * radius) return true;
  }
  return false;
}

/** Liang-Barsky segment/AABB test used for vision occlusion. */
export function segmentHitsRect(ax, az, bx, bz, rect) {
  const dx = bx - ax;
  const dz = bz - az;
  let t0 = 0;
  let t1 = 1;
  const axes = [
    [ax, dx, rect.x - rect.w / 2, rect.x + rect.w / 2],
    [az, dz, rect.z - rect.d / 2, rect.z + rect.d / 2]
  ];
  for (const [origin, delta, min, max] of axes) {
    if (Math.abs(delta) < 1e-9) {
      if (origin < min || origin > max) return false;
    } else {
      let near = (min - origin) / delta;
      let far = (max - origin) / delta;
      if (near > far) [near, far] = [far, near];
      t0 = Math.max(t0, near);
      t1 = Math.min(t1, far);
      if (t0 > t1) return false;
    }
  }
  return true;
}

export function lineBlocked(ax, az, bx, bz, blockers) {
  for (const b of blockers) {
    if (segmentHitsRect(ax, az, bx, bz, b)) return true;
  }
  return false;
}

class MinHeap {
  constructor() {
    this.items = [];
  }

  push(item) {
    const a = this.items;
    a.push(item);
    let i = a.length - 1;
    while (i > 0) {
      const p = (i - 1) >> 1;
      if (a[p].f <= a[i].f) break;
      [a[p], a[i]] = [a[i], a[p]];
      i = p;
    }
  }

  pop() {
    const a = this.items;
    if (!a.length) return null;
    const top = a[0];
    const last = a.pop();
    if (a.length) {
      a[0] = last;
      let i = 0;
      for (;;) {
        const l = i * 2 + 1;
        const r = l + 1;
        let small = i;
        if (l < a.length && a[l].f < a[small].f) small = l;
        if (r < a.length && a[r].f < a[small].f) small = r;
        if (small === i) break;
        [a[small], a[i]] = [a[i], a[small]];
        i = small;
      }
    }
    return top;
  }
}

/**
 * Coarse 0.5 m navigation grid for guard pathing. It is intentionally a
 * separate layer from player collision: guards walk cell centres, players move
 * continuously and slide along blockers.
 */
export class NavGrid {
  constructor(level, cell = 0.5, radius = NAV_RADIUS) {
    this.level = level;
    this.cell = cell;
    this.radius = radius;
    this.cols = Math.ceil(level.width / cell);
    this.rows = Math.ceil(level.height / cell);
    this.blocked = new Uint8Array(this.cols * this.rows);
    for (let iz = 0; iz < this.rows; iz++) {
      for (let ix = 0; ix < this.cols; ix++) {
        const x = this.worldX(ix);
        const z = this.worldZ(iz);
        this.blocked[iz * this.cols + ix] = collides(x, z, radius, level.blockers) ? 1 : 0;
      }
    }
  }

  worldX(ix) {
    return ix * this.cell + this.cell / 2;
  }

  worldZ(iz) {
    return iz * this.cell + this.cell / 2;
  }

  index(ix, iz) {
    return iz * this.cols + ix;
  }

  isFreeIndex(ix, iz) {
    return ix >= 0 && iz >= 0 && ix < this.cols && iz < this.rows && !this.blocked[this.index(ix, iz)];
  }

  isFree(x, z) {
    if (x < 0 || z < 0 || x > this.level.width || z > this.level.height) return false;
    return !collides(x, z, this.radius, this.level.blockers);
  }

  nearestFree(x, z) {
    let best = null;
    let bestDist = Infinity;
    for (let iz = 0; iz < this.rows; iz++) {
      for (let ix = 0; ix < this.cols; ix++) {
        if (this.blocked[this.index(ix, iz)]) continue;
        const wx = this.worldX(ix);
        const wz = this.worldZ(iz);
        const d = (wx - x) ** 2 + (wz - z) ** 2;
        if (d < bestDist) {
          bestDist = d;
          best = { ix, iz };
        }
      }
    }
    return best;
  }

  findPath(sx, sz, tx, tz) {
    let start = { ix: Math.floor(sx / this.cell), iz: Math.floor(sz / this.cell) };
    let goal = { ix: Math.floor(tx / this.cell), iz: Math.floor(tz / this.cell) };

    if (!this.isFreeIndex(start.ix, start.iz)) start = this.nearestFree(sx, sz);
    if (!this.isFreeIndex(goal.ix, goal.iz)) goal = this.nearestFree(tx, tz);
    if (!start || !goal) return [];

    const startId = this.index(start.ix, start.iz);
    const goalId = this.index(goal.ix, goal.iz);
    if (startId === goalId) return [];

    const size = this.cols * this.rows;
    const gScore = new Float64Array(size).fill(Infinity);
    const came = new Int32Array(size).fill(-1);
    const closed = new Uint8Array(size);
    const open = new MinHeap();
    const heuristic = (ix, iz) => {
      const dx = Math.abs(ix - goal.ix);
      const dz = Math.abs(iz - goal.iz);
      return Math.max(dx, dz) + (Math.sqrt(2) - 1) * Math.min(dx, dz);
    };

    gScore[startId] = 0;
    open.push({ id: startId, ix: start.ix, iz: start.iz, f: heuristic(start.ix, start.iz) });

    let found = false;
    while (open.items.length) {
      const node = open.pop();
      if (closed[node.id]) continue;
      closed[node.id] = 1;
      if (node.id === goalId) {
        found = true;
        break;
      }
      for (let dz = -1; dz <= 1; dz++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dz) continue;
          const nx = node.ix + dx;
          const nz = node.iz + dz;
          if (!this.isFreeIndex(nx, nz)) continue;
          if (dx !== 0 && dz !== 0) {
            if (!this.isFreeIndex(node.ix + dx, node.iz) || !this.isFreeIndex(node.ix, node.iz + dz)) continue;
          }
          const id = this.index(nx, nz);
          if (closed[id]) continue;
          const tentative = gScore[node.id] + (dx !== 0 && dz !== 0 ? Math.sqrt(2) : 1);
          if (tentative < gScore[id]) {
            gScore[id] = tentative;
            came[id] = node.id;
            open.push({ id, ix: nx, iz: nz, f: tentative + heuristic(nx, nz) });
          }
        }
      }
    }
    if (!found) return [];

    const path = [];
    let id = goalId;
    while (id !== startId && id >= 0) {
      const ix = id % this.cols;
      const iz = Math.floor(id / this.cols);
      path.push({ x: this.worldX(ix), z: this.worldZ(iz) });
      id = came[id];
    }
    path.reverse();
    return path;
  }
}

function initialHeading(from, to) {
  const dx = to.x - from.x;
  const dz = to.z - from.z;
  if (Math.abs(dx) + Math.abs(dz) < 1e-8) return 0;
  return Math.atan2(dx, dz);
}

export class StealthGame {
  constructor(level) {
    this.level = level;
    this.nav = new NavGrid(level);
    this.reset('title');
  }

  reset(mode = 'title') {
    this.mode = mode;
    this.paused = false;
    this.time = 0;
    this.tick = 0;
    this.timeLimit = 180; // generous safety valve, not a mission requirement
    this.player = {
      x: this.level.playerStart.x,
      z: this.level.playerStart.z,
      crouched: false,
      facingX: 0,
      facingZ: -1,
      heading: Math.PI,
      moved: 0
    };
    this.objectives = this.level.ledgers.map((ledger) => ({ ...ledger, collected: false }));
    this.decoysLeft = this.level.decoys;
    this.decoy = null;
    this.interaction = { ledgerId: null, progress: 0 };
    this.nextStepNoiseAt = 0.18;
    this.stats = { decoysUsed: 0, ledgersCopied: 0, alarms: 0, peakAlert: 0 };
    this.failureReason = null;
    this.winRank = null;
    this.guards = this.level.guards.map((definition) => {
      const start = { ...definition.start };
      const waypointIndex = definition.waypoints.length > 1 ? 1 : 0;
      const next = definition.waypoints[waypointIndex] || start;
      return {
        id: definition.id,
        name: definition.name,
        x: start.x,
        z: start.z,
        heading: initialHeading(start, next),
        waypointIndex,
        pauseRemaining: 0,
        alertness: 0,
        seeing: false,
        lastSeen: null,
        investigate: null,
        path: null,
        pathPurpose: null,
        scanPhase: 0,
        scanBase: null,
        definition
      };
    });
    this.maxAlertness = 0;
  }

  start() {
    this.reset('playing');
  }

  restart() {
    this.reset('playing');
  }

  togglePause() {
    if (this.mode === 'playing') this.paused = !this.paused;
  }

  setPaused(value) {
    if (this.mode === 'playing') this.paused = Boolean(value);
  }

  get isRunning() {
    return this.mode === 'playing' && !this.paused;
  }

  /**
   * Fork the mutable rule state without recomputing the navigation grid.
   * Used by offline planners and by tests that need to compare candidate
   * actions from the same instant. The browser build never exposes this.
   */
  clone() {
    const copy = Object.assign(Object.create(StealthGame.prototype), this);
    copy.player = { ...this.player };
    copy.objectives = this.objectives.map((entry) => ({ ...entry }));
    copy.decoy = this.decoy ? { ...this.decoy } : null;
    copy.interaction = { ...this.interaction };
    copy.stats = { ...this.stats };
    copy.input = this.input ? { ...this.input } : undefined;
    copy.guards = this.guards.map((guard) => ({
      ...guard,
      lastSeen: guard.lastSeen ? { ...guard.lastSeen } : null,
      investigate: guard.investigate ? { ...guard.investigate } : null,
      path: guard.path ? guard.path.map((point) => ({ ...point })) : null
    }));
    return copy;
  }

  allCollected() {
    return this.objectives.every((entry) => entry.collected);
  }

  nearestLedger(maxDistance = 1.05) {
    let found = null;
    let best = Infinity;
    for (const ledger of this.objectives) {
      if (ledger.collected) continue;
      const d = Math.hypot(ledger.x - this.player.x, ledger.z - this.player.z);
      if (d <= maxDistance && d < best) {
        best = d;
        found = ledger;
      }
    }
    return found;
  }

  prompt() {
    if (this.mode === 'title') return '按 Enter 开始潜入';
    if (this.mode === 'won') return '任务完成';
    if (this.mode === 'lost') return '警报已触发 · 按 Enter 重试';
    if (this.paused) return '已暂停 · 按 P 继续';
    const near = this.nearestLedger();
    if (near) return `按住 E 复制「${near.label}」`;
    if (this.allCollected()) return '芯片齐备 · 前往东北侧 EXFIL 撤离';
    const left = this.objectives.filter((entry) => !entry.collected).length;
    return `还需复制 ${left} 枚账目芯片`;
  }

  /** A single short sound pulse, attenuated only by distance. Walls do not muffle it. */
  emitNoise(x, z, radius, kind = 'noise') {
    for (const guard of this.guards) {
      if (guard.alertness > 0.38) continue;
      const d = Math.hypot(guard.x - x, guard.z - z);
      if (d > radius) continue;
      // Do not restart an identical investigation every step while standing still.
      const same = guard.investigate && Math.hypot(guard.investigate.x - x, guard.investigate.z - z) < 0.8;
      if (same && kind === 'step') continue;
      guard.investigate = { x, z, remaining: 5.5, kind };
      guard.path = null;
      guard.pathPurpose = null;
      guard.scanPhase = 0;
      guard.scanBase = null;
      guard.pauseRemaining = 0;
    }
  }

  throwDecoy() {
    if (this.mode !== 'playing' || this.paused) return false;
    if (this.decoysLeft <= 0 || this.decoy) return false;
    const fx = this.player.facingX;
    const fz = this.player.facingZ;
    let landing = null;
    for (let d = 0.7; d <= 5.4; d += 0.18) {
      const x = this.player.x + fx * d;
      const z = this.player.z + fz * d;
      if (!this.nav.isFree(x, z)) break;
      landing = { x, z };
    }
    if (!landing) {
      // A wall immediately in front: drop the decoy at the player's feet.
      landing = { x: this.player.x, z: this.player.z };
    }
    this.decoysLeft -= 1;
    this.stats.decoysUsed += 1;
    this.decoy = {
      fromX: this.player.x,
      fromZ: this.player.z,
      x: landing.x,
      z: landing.z,
      state: 'flying',
      landAt: this.time + 0.34,
      landedAt: null
    };
    return true;
  }

  setInput(input = {}) {
    this.input = input;
  }

  step(input = {}, dt = TICK) {
    if (this.mode !== 'playing' || this.paused) return;
    const h = Math.min(dt, 0.05);
    this.input = input;
    this.time += h;
    this.tick += 1;
    this.stats.peakAlert = Math.max(this.stats.peakAlert, this.maxAlertness);

    this.updateDecoy();

    const dx = (input.right ? 1 : 0) - (input.left ? 1 : 0);
    const dz = (input.down ? 1 : 0) - (input.up ? 1 : 0);
    const len = Math.hypot(dx, dz);
    const moving = len > 0;
    this.player.crouched = Boolean(input.crouch);

    let moved = 0;
    if (moving) {
      const speed = this.player.crouched ? CROUCH_SPEED : WALK_SPEED;
      const nx = dx / len;
      const nz = dz / len;
      moved = this.movePlayer(nx * speed * h, nz * speed * h);
      this.player.facingX = nx;
      this.player.facingZ = nz;
      this.player.heading = Math.atan2(nx, nz);
    }
    this.player.moved = moved;

    if (moved > 0 && this.time >= this.nextStepNoiseAt) {
      const radius = this.player.crouched ? CROUCH_NOISE_RADIUS : WALK_NOISE_RADIUS;
      this.emitNoise(this.player.x, this.player.z, radius, 'step');
      this.nextStepNoiseAt = this.time + (this.player.crouched ? 0.58 : 0.38);
    }

    this.updateInteraction(input, moving, h);
    this.updateGuards(h);
    this.maxAlertness = this.guards.reduce((max, guard) => Math.max(max, guard.alertness), 0);
    this.stats.peakAlert = Math.max(this.stats.peakAlert, this.maxAlertness);

    if (this.mode !== 'playing') return;
    if (this.allCollected() && Math.hypot(this.player.x - this.level.exit.x, this.player.z - this.level.exit.z) <= this.level.exit.radius) {
      this.mode = 'won';
      this.winRank = this.time <= 40 ? 'S' : this.time <= 75 ? 'A' : 'B';
      return;
    }
  }

  updateDecoy() {
    if (!this.decoy) return;
    if (this.decoy.state === 'flying' && this.time >= this.decoy.landAt) {
      this.decoy.state = 'landed';
      this.decoy.landedAt = this.time;
      this.emitNoise(this.decoy.x, this.decoy.z, DECOY_NOISE_RADIUS, 'decoy');
    } else if (this.decoy.state === 'landed' && this.time - this.decoy.landedAt > 1.8) {
      this.decoy = null;
    }
  }

  movePlayer(dx, dz) {
    const blockers = this.level.blockers;
    let moved = 0;
    // Axis-separated movement gives natural wall sliding.
    if (dx !== 0) {
      const nx = this.player.x + dx;
      if (!collides(nx, this.player.z, PLAYER_RADIUS, blockers)) {
        this.player.x = clamp(nx, 0, this.level.width);
        moved += Math.abs(dx);
      }
    }
    if (dz !== 0) {
      const nz = this.player.z + dz;
      if (!collides(this.player.x, nz, PLAYER_RADIUS, blockers)) {
        this.player.z = clamp(nz, 0, this.level.height);
        moved += Math.abs(dz);
      }
    }
    return moved;
  }

  updateInteraction(input, moving, dt) {
    const nearest = this.nearestLedger();
    if (!nearest || !input.interact || moving) {
      this.interaction = { ledgerId: null, progress: 0 };
      return;
    }
    if (this.interaction.ledgerId !== nearest.id) {
      this.interaction = { ledgerId: nearest.id, progress: 0 };
    }
    this.interaction.progress = Math.min(INTERACT_SECONDS, this.interaction.progress + dt);
    if (this.interaction.progress >= INTERACT_SECONDS - 1e-9) {
      nearest.collected = true;
      this.interaction = { ledgerId: null, progress: 0 };
      this.stats.ledgersCopied += 1;
    }
  }

  canGuardSee(guard) {
    const def = guard.definition;
    const crouched = this.player.crouched;
    const range = def.range * (crouched ? 0.72 : 1);
    const dx = this.player.x - guard.x;
    const dz = this.player.z - guard.z;
    const dist = Math.hypot(dx, dz);
    const peripheral = PERIPHERAL_RADIUS * (crouched ? 0.82 : 1);
    if (dist > range && dist > peripheral) return 0;
    if (lineBlocked(guard.x, guard.z, this.player.x, this.player.z, this.level.blockers)) return 0;

    if (dist > peripheral) {
      const forwardX = Math.sin(guard.heading);
      const forwardZ = Math.cos(guard.heading);
      const cosAngle = (dx * forwardX + dz * forwardZ) / Math.max(dist, 1e-9);
      const cosLimit = Math.cos((def.fovDeg * Math.PI) / 360);
      if (cosAngle < cosLimit) return 0;
    }

    const distanceFactor = clamp(1.35 - 0.75 * (dist / Math.max(range, 0.001)), 0.55, 1.35);
    return 0.78 * distanceFactor * (crouched ? 0.6 : 1);
  }

  updateGuards(dt) {
    for (const guard of this.guards) {
      const def = guard.definition;
      const rate = this.canGuardSee(guard);
      const sees = rate > 0;
      guard.seeing = sees;

      if (sees) {
        guard.alertness = Math.min(1, guard.alertness + rate * dt);
        guard.lastSeen = { x: this.player.x, z: this.player.z };
        guard.investigate = { x: this.player.x, z: this.player.z, remaining: 5.5, kind: 'sight' };
        guard.path = null;
        guard.pathPurpose = null;
        guard.pauseRemaining = 0;
        guard.scanPhase = 0;
        guard.scanBase = null;
      } else {
        guard.alertness = Math.max(0, guard.alertness - DETECTION_DECAY * dt);
      }

      if (guard.alertness >= ALARM_AT) {
        this.mode = 'lost';
        this.failureReason = 'ALARM';
        this.stats.alarms += 1;
        return;
      }

      // A guard that has noticed something stops, turns, and stares. It does
      // not walk toward the player while sight is maintained (the player can
      // still break line of sight behind cover).
      if (sees || guard.alertness > 0.2) {
        const target = guard.lastSeen;
        if (target) this.turnGuardToward(guard, target.x, target.z, dt, GUARD_TURN);
        continue;
      }

      if (guard.investigate) {
        guard.investigate.remaining -= dt;
        if (guard.investigate.remaining <= 0) {
          guard.investigate = null;
          guard.path = null;
          guard.pathPurpose = null;
          guard.pauseRemaining = 0;
        } else {
          this.moveGuardInvestigate(guard, dt);
          continue;
        }
      }

      this.moveGuardPatrol(guard, dt);
    }
  }

  turnGuardToward(guard, x, z, dt, maxTurn) {
    const targetHeading = Math.atan2(x - guard.x, z - guard.z);
    const delta = angleDelta(guard.heading, targetHeading);
    const maxStep = maxTurn * dt;
    guard.heading += clamp(delta, -maxStep, maxStep);
  }

  moveGuardAlongPath(guard, dt, speed, purpose) {
    if (!guard.path) {
      guard.path = this.nav.findPath(guard.x, guard.z, guard.investigate ? guard.investigate.x : this.currentWaypoint(guard).x, guard.investigate ? guard.investigate.z : this.currentWaypoint(guard).z);
      guard.pathPurpose = purpose;
    }
    if (guard.path.length === 0) return false;
    const next = guard.path[0];
    const dx = next.x - guard.x;
    const dz = next.z - guard.z;
    const dist = Math.hypot(dx, dz);
    if (dist < 0.07) {
      guard.path.shift();
      return true;
    }
    const targetHeading = Math.atan2(dx, dz);
    const delta = angleDelta(guard.heading, targetHeading);
    const step = clamp(delta, -GUARD_TURN * dt, GUARD_TURN * dt);
    guard.heading += step;
    if (Math.abs(delta) < 0.46) {
      const move = Math.min(dist, speed * dt);
      guard.x += (dx / dist) * move;
      guard.z += (dz / dist) * move;
    }
    return true;
  }

  currentWaypoint(guard) {
    return guard.definition.waypoints[guard.waypointIndex] || guard.definition.waypoints[0];
  }

  moveGuardInvestigate(guard, dt) {
    const target = guard.investigate;
    if (!guard.path) {
      guard.path = this.nav.findPath(guard.x, guard.z, target.x, target.z);
      guard.pathPurpose = 'investigate';
    }
    if (guard.path.length > 0) {
      this.moveGuardAlongPath(guard, dt, guard.definition.speed * 1.25, 'investigate');
      return;
    }
    // At the point of interest, sweep the vision cone left and right.
    if (guard.scanBase === null) guard.scanBase = guard.heading;
    guard.scanPhase += dt * GUARD_SCAN_TURN;
    guard.heading = guard.scanBase + Math.sin(guard.scanPhase) * 0.72;
  }

  moveGuardPatrol(guard, dt) {
    if (guard.pauseRemaining > 0) {
      guard.pauseRemaining = Math.max(0, guard.pauseRemaining - dt);
      return;
    }
    const def = guard.definition;
    const waypoint = this.currentWaypoint(guard);
    const dist = Math.hypot(waypoint.x - guard.x, waypoint.z - guard.z);
    if (dist < 0.22) {
      guard.pauseRemaining = def.pause;
      guard.waypointIndex = (guard.waypointIndex + 1) % def.waypoints.length;
      guard.path = null;
      guard.pathPurpose = null;
      guard.alertness = Math.max(0, guard.alertness);
      return;
    }
    if (!guard.path || guard.pathPurpose !== 'patrol') {
      guard.path = this.nav.findPath(guard.x, guard.z, waypoint.x, waypoint.z);
      guard.pathPurpose = 'patrol';
    }
    if (guard.path.length > 0) {
      this.moveGuardAlongPath(guard, dt, def.speed, 'patrol');
      return;
    }
    // A* ends at a cell centre. Finish the last short, clear segment directly
    // so the guard can actually reach the hand-authored waypoint.
    const finalDist = Math.hypot(waypoint.x - guard.x, waypoint.z - guard.z);
    if (finalDist > 0.22 && finalDist < 1.2 && !lineBlocked(guard.x, guard.z, waypoint.x, waypoint.z, this.level.blockers)) {
      this.turnGuardToward(guard, waypoint.x, waypoint.z, dt, GUARD_TURN);
      const move = Math.min(finalDist, def.speed * dt);
      const dx = (waypoint.x - guard.x) / finalDist;
      const dz = (waypoint.z - guard.z) / finalDist;
      guard.heading = Math.atan2(dx, dz);
      guard.x += dx * move;
      guard.z += dz * move;
    }
  }

  snapshot() {
    return {
      mode: this.mode,
      paused: this.paused,
      time: this.time,
      tick: this.tick,
      player: {
        x: this.player.x,
        z: this.player.z,
        crouched: this.player.crouched,
        facingX: this.player.facingX,
        facingZ: this.player.facingZ,
        heading: this.player.heading
      },
      objectives: this.objectives.map((entry) => ({
        id: entry.id,
        label: entry.label,
        collected: entry.collected
      })),
      chipsCollected: this.objectives.filter((entry) => entry.collected).length,
      decoysLeft: this.decoysLeft,
      decoy: this.decoy ? { ...this.decoy } : null,
      interaction: { ...this.interaction },
      guards: this.guards.map((guard) => ({
        id: guard.id,
        name: guard.name,
        x: guard.x,
        z: guard.z,
        heading: guard.heading,
        alertness: guard.alertness,
        seeing: guard.seeing,
        mode: guard.seeing || guard.alertness > 0.2 ? 'suspicious' : guard.investigate ? 'investigate' : 'patrol',
        investigate: guard.investigate ? { ...guard.investigate } : null
      })),
      maxAlertness: this.maxAlertness,
      stats: { ...this.stats },
      prompt: this.prompt(),
      failureReason: this.failureReason,
      winRank: this.winRank,
      exit: { ...this.level.exit }
    };
  }
}

export function createGame(level) {
  return new StealthGame(level);
}
