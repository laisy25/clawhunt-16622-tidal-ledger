import * as pc from 'playcanvas';
import { clamp } from '../core/game.js';

const TAU = Math.PI * 2;
const RAD = Math.PI / 180;

const COLORS = {
  floor: [0.035, 0.055, 0.075],
  wall: [0.085, 0.12, 0.15],
  shelf: [0.14, 0.19, 0.22],
  shelfTop: [0.28, 0.34, 0.35],
  crate: [0.3, 0.22, 0.16],
  crateTop: [0.55, 0.4, 0.26],
  amber: [1.0, 0.68, 0.34],
  cyan: [0.32, 0.9, 0.83],
  red: [1.0, 0.28, 0.22],
  green: [0.24, 0.9, 0.56]
};

function makeRng(seed = 7107) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function rayRectDistance(ox, oz, dx, dz, rect, maxDist) {
  let t0 = 0;
  let t1 = maxDist;
  for (const [origin, delta, min, max] of [
    [ox, dx, rect.x - rect.w / 2, rect.x + rect.w / 2],
    [oz, dz, rect.z - rect.d / 2, rect.z + rect.d / 2]
  ]) {
    if (Math.abs(delta) < 1e-9) {
      if (origin < min || origin > max) return null;
    } else {
      let near = (min - origin) / delta;
      let far = (max - origin) / delta;
      if (near > far) [near, far] = [far, near];
      t0 = Math.max(t0, near);
      t1 = Math.min(t1, far);
      if (t0 > t1) return null;
    }
  }
  return t0 > 0 ? t0 : null;
}

function nearestSightDistance(ox, oz, dx, dz, maxDist, blockers) {
  let nearest = maxDist;
  for (const blocker of blockers) {
    const hit = rayRectDistance(ox, oz, dx, dz, blocker, nearest);
    if (hit !== null && hit < nearest) nearest = hit;
  }
  return nearest;
}

function canvasTexture(app, canvas) {  const texture = new pc.Texture(app.graphicsDevice, {
    width: canvas.width,
    height: canvas.height,
    format: pc.PIXELFORMAT_RGBA8,
    mipmaps: true,
    minFilter: pc.FILTER_LINEAR_MIPMAP_LINEAR,
    magFilter: pc.FILTER_LINEAR,
    addressU: pc.ADDRESS_CLAMP_TO_EDGE,
    addressV: pc.ADDRESS_CLAMP_TO_EDGE,
    srgb: true
  });
  texture.setSource(canvas);
  return texture;
}

function makeFloorCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 768;
  const ctx = canvas.getContext('2d');
  const rand = makeRng(7107);

  ctx.fillStyle = '#08111a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Cool pools of light that give the otherwise flat floor some depth.
  for (const [x, y, radius, color] of [
    [150, 300, 310, 'rgba(38,89,104,0.2)'],
    [510, 470, 260, 'rgba(42,74,102,0.16)'],
    [840, 160, 330, 'rgba(45,81,92,0.15)'],
    [760, 610, 240, 'rgba(63,48,36,0.11)']
  ]) {
    const g = ctx.createRadialGradient(x, y, 0, x, y, radius);
    g.addColorStop(0, color);
    g.addColorStop(1, 'rgba(0,0,0,0)');
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, canvas.width, canvas.height);
  }

  // Fine grain + a few wet streaks.
  for (let i = 0; i < 4200; i++) {
    const x = rand() * canvas.width;
    const y = rand() * canvas.height;
    const a = 0.015 + rand() * 0.035;
    ctx.fillStyle = `rgba(180,215,225,${a})`;
    ctx.fillRect(x, y, 1 + rand() * 2, 1 + rand() * 2);
  }
  for (let i = 0; i < 8; i++) {
    const x = rand() * canvas.width;
    const y = rand() * canvas.height;
    const w = 90 + rand() * 160;
    const g = ctx.createLinearGradient(x, y, x + w, y);
    g.addColorStop(0, 'rgba(90,160,178,0)');
    g.addColorStop(0.5, 'rgba(90,160,178,0.09)');
    g.addColorStop(1, 'rgba(90,160,178,0)');
    ctx.fillStyle = g;
    ctx.fillRect(x, y, w, 2 + rand() * 3);
  }

  // One-metre grid.
  ctx.lineWidth = 1;
  for (let x = 0; x <= 16; x++) {
    ctx.strokeStyle = x % 4 === 0 ? 'rgba(125,196,201,0.19)' : 'rgba(110,158,170,0.09)';
    ctx.beginPath();
    ctx.moveTo(x * 64 + 0.5, 0);
    ctx.lineTo(x * 64 + 0.5, 768);
    ctx.stroke();
  }
  for (let z = 0; z <= 12; z++) {
    ctx.strokeStyle = z % 4 === 0 ? 'rgba(125,196,201,0.19)' : 'rgba(110,158,170,0.09)';
    ctx.beginPath();
    ctx.moveTo(0, z * 64 + 0.5);
    ctx.lineTo(1024, z * 64 + 0.5);
    ctx.stroke();
  }

  // Small floor stencils at the entry and exit edges.
  ctx.save();
  ctx.translate(104, 650);
  ctx.rotate(-Math.PI / 2);
  ctx.fillStyle = 'rgba(236,190,119,0.36)';
  ctx.font = 'bold 22px Consolas, monospace';
  ctx.fillText('ENTRY / SERVICE', 0, 0);
  ctx.restore();

  return canvas;
}

function makeExitCanvas() {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext('2d');
  ctx.clearRect(0, 0, 512, 256);

  const gradient = ctx.createLinearGradient(0, 0, 512, 0);
  gradient.addColorStop(0, 'rgba(65,255,160,0)');
  gradient.addColorStop(0.5, 'rgba(80,255,180,0.18)');
  gradient.addColorStop(1, 'rgba(65,255,160,0)');
  ctx.fillStyle = gradient;
  ctx.fillRect(0, 0, 512, 256);

  ctx.strokeStyle = 'rgba(109,255,184,0.85)';
  ctx.lineWidth = 6;
  ctx.strokeRect(22, 30, 468, 196);
  for (let i = 0; i < 7; i++) {
    ctx.fillStyle = i % 2 ? 'rgba(109,255,184,0.2)' : 'rgba(109,255,184,0.95)';
    ctx.beginPath();
    ctx.moveTo(310 + i * 23, 82);
    ctx.lineTo(332 + i * 23, 128);
    ctx.lineTo(310 + i * 23, 174);
    ctx.lineTo(295 + i * 23, 152);
    ctx.lineTo(307 + i * 23, 128);
    ctx.lineTo(295 + i * 23, 104);
    ctx.closePath();
    ctx.fill();
  }
  ctx.fillStyle = 'rgba(200,255,229,0.92)';
  ctx.font = 'bold 58px "Bahnschrift", "Arial Narrow", sans-serif';
  ctx.fillText('EXFIL', 58, 122);
  ctx.font = '20px Consolas, monospace';
  ctx.fillText('PIER 07 / NORTH LOADING', 58, 162);
  return canvas;
}

function standardMaterial(color, options = {}) {
  const material = new pc.StandardMaterial();
  material.diffuse = new pc.Color(...color);
  material.emissive = new pc.Color(...(options.emissive || [0, 0, 0]));
  material.useLighting = options.useLighting !== false;
  material.useMetalness = false;
  if (options.roughness !== undefined) material.gloss = 1 - options.roughness;
  if (options.opacity !== undefined) material.opacity = options.opacity;
  if (options.blend) material.blendType = options.blend;
  if (options.depthWrite === false) material.depthWrite = false;
  if (options.cull === false) material.cull = pc.CULLFACE_NONE;
  material.update();
  return material;
}

function unlitMaterial(color) {
  const material = new pc.StandardMaterial();
  material.diffuse = new pc.Color(...color);
  material.emissive = new pc.Color(...color);
  material.useLighting = false;
  material.useMetalness = false;
  material.update();
  return material;
}

function zoneMaterial(color) {
  const material = new pc.StandardMaterial();
  material.diffuse = new pc.Color(...color);
  material.emissive = new pc.Color(...color);
  material.useLighting = false;
  material.useMetalness = false;
  material.opacity = 0.16;
  material.blendType = pc.BLEND_NORMAL;
  material.depthWrite = false;
  material.cull = pc.CULLFACE_NONE;
  material.update();
  return material;
}

function makeConePositions(range, fovDeg, segments, blockers = null, originX = 0, originZ = 0, heading = 0) {
  const half = (fovDeg / 2) * RAD;
  const positions = new Float32Array((segments + 2) * 3);
  for (let i = 0; i <= segments; i++) {
    const angle = -half + (i / segments) * half * 2;
    let distance = range;
    if (blockers) {
      distance = nearestSightDistance(
        originX,
        originZ,
        Math.sin(heading + angle),
        Math.cos(heading + angle),
        range,
        blockers
      );
    }
    positions[(i + 1) * 3] = Math.sin(angle) * distance;
    positions[(i + 1) * 3 + 1] = 0;
    positions[(i + 1) * 3 + 2] = Math.cos(angle) * distance;
  }
  return positions;
}

export class GameScene {
  constructor(canvas, level) {
    this.canvas = canvas;
    this.level = level;
    this.app = new pc.Application(canvas, {});
    this.app.setCanvasFillMode(pc.FILLMODE_FILL_WINDOW);
    this.app.setCanvasResolution(pc.RESOLUTION_AUTO);
    this.app.scene.ambientLight = new pc.Color(0.34, 0.4, 0.47);

    this.camera = new pc.Entity('camera');
    this.camera.addComponent('camera', {
      clearColor: new pc.Color(0.012, 0.018, 0.028),
      fov: 41,
      nearClip: 0.1,
      farClip: 80
    });
    this.app.root.addChild(this.camera);
    this.camera.setPosition(8, 14.2, 18.4);
    this.camera.lookAt(8, 0.2, 5.35);

    this.addLights();
    this.buildStatic();
    this.buildExit();
    this.buildPlayer();
    this.buildGuards();
    this.buildChips();
    this.buildDecoy();
    this.app.start();
  }

  addLights() {
    const moon = new pc.Entity('moon');
    moon.addComponent('light', {
      type: 'directional',
      color: new pc.Color(0.68, 0.78, 0.94),
      intensity: 1.35
    });
    moon.setEulerAngles(52, 28, 0);
    this.app.root.addChild(moon);

    const warm = new pc.Entity('warm-fill');
    warm.addComponent('light', {
      type: 'directional',
      color: new pc.Color(0.95, 0.62, 0.37),
      intensity: 0.38
    });
    warm.setEulerAngles(310, 210, 0);
    this.app.root.addChild(warm);
  }

  addBox(parent, size, position, material, name = 'box') {
    const entity = new pc.Entity(name);
    entity.addComponent('render', { type: 'box', material });
    entity.setLocalScale(size[0], size[1], size[2]);
    entity.setLocalPosition(position[0], position[1], position[2]);
    parent.addChild(entity);
    return entity;
  }

  addCylinder(parent, size, position, material, name = 'cylinder') {
    const entity = new pc.Entity(name);
    entity.addComponent('render', { type: 'cylinder', material });
    entity.setLocalScale(size[0], size[1], size[2]);
    entity.setLocalPosition(position[0], position[1], position[2]);
    parent.addChild(entity);
    return entity;
  }

  addSphere(parent, size, position, material, name = 'sphere') {
    const entity = new pc.Entity(name);
    entity.addComponent('render', { type: 'sphere', material });
    entity.setLocalScale(size[0], size[1], size[2]);
    entity.setLocalPosition(position[0], position[1], position[2]);
    parent.addChild(entity);
    return entity;
  }

  buildStatic() {
    this.staticRoot = new pc.Entity('static');
    this.app.root.addChild(this.staticRoot);

    // Floor.
    const floorTex = canvasTexture(this.app, makeFloorCanvas());
    const floorMat = new pc.StandardMaterial();
    floorMat.diffuseMap = floorTex;
    floorMat.emissiveMap = floorTex;
    floorMat.emissive = new pc.Color(0.64, 0.72, 0.76);
    floorMat.useLighting = false;
    floorMat.useMetalness = false;
    floorMat.update();

    const floor = new pc.Entity('floor');
    floor.addComponent('render', { type: 'plane', material: floorMat });
    floor.setLocalScale(this.level.width, 1, this.level.height);
    floor.setPosition(this.level.width / 2, -0.03, this.level.height / 2);
    this.staticRoot.addChild(floor);

    const wallMat = standardMaterial(COLORS.wall, { emissive: [0.015, 0.022, 0.032], roughness: 0.9 });
    const shelfMat = standardMaterial(COLORS.shelf, { emissive: [0.012, 0.015, 0.018], roughness: 0.8 });
    const shelfTopMat = standardMaterial(COLORS.shelfTop, { emissive: [0.035, 0.042, 0.045], roughness: 0.72 });
    const crateMat = standardMaterial(COLORS.crate, { emissive: [0.018, 0.012, 0.007], roughness: 0.86 });
    const crateTopMat = standardMaterial(COLORS.crateTop, { emissive: [0.08, 0.048, 0.018], roughness: 0.8 });
    const trimMat = standardMaterial(COLORS.cyan, { emissive: [0.12, 0.55, 0.52], roughness: 0.55 });

    for (const b of this.level.blockers) {
      const isWall = b.kind === 'wall';
      const isShelf = b.kind === 'shelf';
      const baseMat = isWall ? wallMat : isShelf ? shelfMat : crateMat;
      const topMat = isShelf ? shelfTopMat : crateTopMat;
      const group = new pc.Entity(b.id);
      group.setPosition(b.x, 0, b.z);
      this.staticRoot.addChild(group);

      this.addBox(group, [b.w, b.height, b.d], [0, b.height / 2, 0], baseMat, `${b.id}-body`);
      // A narrow cap catches the moon light and separates the top face from the body.
      this.addBox(group, [b.w + 0.035, 0.055, b.d + 0.035], [0, b.height + 0.028, 0], topMat, `${b.id}-cap`);

      if (isShelf) {
        // One thin cyan strip per shelf is enough to read its orientation.
        const alongX = b.w >= b.d;
        const strip = this.addBox(
          group,
          alongX ? [Math.min(b.w * 0.6, 1.1), 0.028, 0.035] : [0.035, 0.028, Math.min(b.d * 0.6, 1.1)],
          alongX ? [0, b.height * 0.58, b.d / 2 + 0.02] : [b.w / 2 + 0.02, b.height * 0.58, 0],
          trimMat,
          `${b.id}-strip`
        );
        strip.setLocalEulerAngles(0, 0, 0);
      }
    }

    // A row of service bollards outside the two yaw points adds scale.
    for (const [x, z] of [[6.0, 6.75], [10.0, 6.75], [4.4, 5.55], [11.4, 5.55]]) {
      this.addCylinder(this.staticRoot, [0.16, 0.36, 0.16], [x, 0.18, z], trimMat, 'floor-marker');
    }
  }

  buildExit() {
    this.exitRoot = new pc.Entity('exit');
    this.exitRoot.setPosition(this.level.exit.x, 0, this.level.exit.z);
    this.app.root.addChild(this.exitRoot);

    const tex = canvasTexture(this.app, makeExitCanvas());
    this.exitMat = new pc.StandardMaterial();
    this.exitMat.diffuseMap = tex;
    this.exitMat.emissiveMap = tex;
    this.exitMat.emissive = new pc.Color(0.52, 0.95, 0.72);
    this.exitMat.useLighting = false;
    this.exitMat.useMetalness = false;
    this.exitMat.opacity = 0.76;
    this.exitMat.blendType = pc.BLEND_NORMAL;
    this.exitMat.depthWrite = false;
    this.exitMat.update();

    const sign = new pc.Entity('exit-sign');
    sign.addComponent('render', { type: 'plane', material: this.exitMat });
    sign.setLocalScale(2.25, 1, 1.12);
    sign.setLocalPosition(0, 0.035, 0.34);
    this.exitRoot.addChild(sign);

    const postMat = standardMaterial(COLORS.green, { emissive: [0.1, 0.55, 0.3], roughness: 0.5 });
    const postL = this.addBox(this.exitRoot, [0.12, 1.15, 0.12], [-0.95, 0.575, 0], postMat, 'exit-post-l');
    const postR = this.addBox(this.exitRoot, [0.12, 1.15, 0.12], [0.95, 0.575, 0], postMat, 'exit-post-r');
    const top = this.addBox(this.exitRoot, [2.02, 0.1, 0.12], [0, 1.18, 0], postMat, 'exit-top');
    this.exitPosts = [postL, postR, top];

    const lamp = new pc.Entity('exit-lamp');
    lamp.addComponent('light', {
      type: 'point',
      color: new pc.Color(0.3, 1, 0.6),
      intensity: 0.95,
      range: 4.2,
      castShadows: false
    });
    lamp.setLocalPosition(0, 1.3, 0.1);
    this.exitRoot.addChild(lamp);
    this.exitLamp = lamp;
  }

  buildPlayer() {
    this.playerRoot = new pc.Entity('player');
    this.playerRoot.setPosition(this.level.playerStart.x, 0, this.level.playerStart.z);
    this.app.root.addChild(this.playerRoot);

    this.playerVisual = new pc.Entity('player-visual');
    this.playerRoot.addChild(this.playerVisual);

    const bodyMat = standardMaterial(COLORS.amber, { emissive: [0.24, 0.12, 0.035], roughness: 0.64 });
    const headMat = standardMaterial([1.0, 0.83, 0.58], { emissive: [0.17, 0.11, 0.05], roughness: 0.6 });
    const visorMat = standardMaterial(COLORS.cyan, { emissive: [0.08, 0.6, 0.62], roughness: 0.35 });
    this.playerBodyMat = bodyMat;
    this.addCylinder(this.playerVisual, [0.53, 1.22, 0.53], [0, 0.62, 0], bodyMat, 'player-body');
    this.addSphere(this.playerVisual, [0.4, 0.4, 0.4], [0, 1.45, 0], headMat, 'player-head');
    this.addBox(this.playerVisual, [0.2, 0.075, 0.11], [0, 1.47, 0.3], visorMat, 'player-visor');
    this.addBox(this.playerVisual, [0.08, 0.1, 0.08], [0, 0.8, 0.28], visorMat, 'player-tag');
  }

  createConeMesh(range, fovDeg, segments = 28) {
    const positions = makeConePositions(range, fovDeg, segments);
    const indices = [];
    for (let i = 1; i <= segments; i++) indices.push(0, i, i + 1);
    return pc.createMesh(this.app.graphicsDevice, positions, { indices });
  }

  buildGuards() {
    this.guardEntities = new Map();
    for (const guard of this.level.guards) {
      const root = new pc.Entity(`guard-${guard.id}`);
      root.setPosition(guard.start.x, 0, guard.start.z);
      this.app.root.addChild(root);

      const uniform = standardMaterial([0.7, 0.35, 0.27], { emissive: [0.12, 0.035, 0.02], roughness: 0.66 });
      const head = standardMaterial([1.0, 0.76, 0.57], { emissive: [0.1, 0.065, 0.04], roughness: 0.6 });
      const visor = standardMaterial(COLORS.red, { emissive: [0.5, 0.08, 0.05], roughness: 0.3 });
      this.addCylinder(root, [0.5, 1.25, 0.5], [0, 0.62, 0], uniform, 'guard-body');
      this.addSphere(root, [0.36, 0.36, 0.36], [0, 1.45, 0], head, 'guard-head');
      this.addBox(root, [0.24, 0.085, 0.08], [0, 1.47, 0.3], visor, 'guard-visor');

      const coneMat = zoneMaterial(COLORS.amber);
      const cone = new pc.Entity('vision-cone');
      const segments = 28;
      const mesh = this.createConeMesh(guard.range, guard.fovDeg, segments);
      mesh.aabb = new pc.BoundingBox(
        new pc.Vec3(0, 0, guard.range / 2),
        new pc.Vec3(guard.range / 2, 0.1, guard.range / 2)
      );
      cone.addComponent('render', { meshInstances: [new pc.MeshInstance(mesh, coneMat)] });
      cone.setLocalPosition(0, 0.055, 0);
      root.addChild(cone);

      const light = new pc.Entity('guard-light');
      light.addComponent('light', {
        type: 'point',
        color: new pc.Color(1, 0.55, 0.27),
        intensity: 0.25,
        range: 1.7,
        castShadows: false
      });
      light.setLocalPosition(0, 1.6, 0.2);
      root.addChild(light);

      this.guardEntities.set(guard.id, {
        root,
        uniform,
        visor,
        coneMat,
        coneMesh: mesh,
        coneSegments: segments,
        range: guard.range,
        fovDeg: guard.fovDeg,
        light,
        heading: 0,
        alertness: -1
      });
    }
  }

  buildChips() {
    this.chipEntities = new Map();
    for (const ledger of this.level.ledgers) {
      const root = new pc.Entity(`chip-${ledger.id}`);
      root.setPosition(ledger.x, 0, ledger.z);
      this.app.root.addChild(root);

      const baseMat = standardMaterial([0.07, 0.16, 0.18], { emissive: [0.02, 0.09, 0.1], roughness: 0.6 });
      const chipMat = standardMaterial(COLORS.cyan, { emissive: [0.18, 0.78, 0.72], roughness: 0.22 });
      this.addCylinder(root, [0.62, 0.1, 0.62], [0, 0.05, 0], baseMat, 'chip-base');
      this.addCylinder(root, [0.4, 0.14, 0.4], [0, 0.13, 0], chipMat, 'chip-ring');
      const chip = this.addBox(root, [0.28, 0.36, 0.12], [0, 1.15, 0], chipMat, 'chip');
      const halo = standardMaterial(COLORS.cyan, { emissive: [0.1, 0.5, 0.48], roughness: 0.4 });
      const marker = this.addCylinder(root, [0.11, 0.11, 0.11], [0, 1.55, 0], halo, 'chip-marker');

      const light = new pc.Entity('chip-light');
      light.addComponent('light', {
        type: 'point',
        color: new pc.Color(0.3, 0.9, 0.84),
        intensity: 0.85,
        range: 3.6,
        castShadows: false
      });
      light.setLocalPosition(0, 1.3, 0);
      root.addChild(light);

      this.chipEntities.set(ledger.id, { root, chip, marker, light });
    }
  }

  buildDecoy() {
    this.decoyRoot = new pc.Entity('decoy');
    this.decoyRoot.setPosition(0, -5, 0);
    this.app.root.addChild(this.decoyRoot);
    const mat = standardMaterial(COLORS.cyan, { emissive: [0.12, 0.65, 0.65], roughness: 0.35 });
    this.addSphere(this.decoyRoot, [0.22, 0.22, 0.22], [0, 0.16, 0], mat, 'decoy-ball');
    this.addCylinder(this.decoyRoot, [0.3, 0.04, 0.3], [0, 0.07, 0], mat, 'decoy-ring');
    this.decoyRoot.enabled = false;
  }

  update(game, dt) {
    const state = game.snapshot();

    // Player.
    this.playerRoot.setPosition(state.player.x, 0, state.player.z);
    this.playerRoot.setEulerAngles(0, state.player.heading / RAD, 0);
    this.playerVisual.setLocalScale(1, state.player.crouched ? 0.66 : 1, 1);
    this.playerBodyMat.emissive.set(
      state.player.crouched ? 0.1 : 0.24,
      state.player.crouched ? 0.05 : 0.12,
      state.player.crouched ? 0.015 : 0.035
    );
    this.playerBodyMat.update();

    // Guards + cones.
    for (const g of state.guards) {
      const entry = this.guardEntities.get(g.id);
      if (!entry) continue;
      entry.root.setPosition(g.x, 0, g.z);
      entry.root.setEulerAngles(0, g.heading / RAD, 0);
      const conePositions = makeConePositions(
        entry.range,
        entry.fovDeg,
        entry.coneSegments,
        this.level.blockers,
        g.x,
        g.z,
        g.heading
      );
      entry.coneMesh.setPositions(conePositions);
      entry.coneMesh.update();
      if (Math.abs(entry.alertness - g.alertness) > 0.006 || entry.alertness < 0) {
        entry.alertness = g.alertness;
        const t = clamp(g.alertness, 0, 1);
        const bodyBase = [0.7, 0.35, 0.27];
        const alert = [1.0, 0.2, 0.14];
        const body = bodyBase.map((c, i) => c + (alert[i] - c) * t);
        entry.uniform.diffuse = new pc.Color(...body);
        entry.uniform.emissive = new pc.Color(0.12 + 0.28 * t, 0.035 + 0.02 * t, 0.02);
        entry.uniform.update();

        const coneBase = [1.0, 0.68, 0.34];
        const coneAlert = [1.0, 0.28, 0.2];
        const coneColor = coneBase.map((c, i) => c + (coneAlert[i] - c) * t);
        entry.coneMat.diffuse = new pc.Color(...coneColor);
        entry.coneMat.emissive = new pc.Color(...coneColor);
        entry.coneMat.opacity = 0.14 + t * 0.3;
        entry.coneMat.update();
        entry.light.light.color = new pc.Color(...coneColor);
        entry.light.light.intensity = 0.2 + t * 0.55;
      }
    }

    // Chips.
    for (const chip of state.objectives) {
      const entry = this.chipEntities.get(chip.id);
      if (!entry) continue;
      entry.root.enabled = !chip.collected;
      if (!chip.collected) {
        entry.chip.setLocalEulerAngles(0, (state.time * 52) % 360, 0);
        entry.chip.setLocalPosition(0, 1.14 + Math.sin(state.time * 2.4 + chip.id.charCodeAt(0)) * 0.08, 0);
        entry.marker.setLocalPosition(0, 1.54 + Math.sin(state.time * 2.4 + chip.id.charCodeAt(0)) * 0.035, 0);
      }
    }

    // Exit pulses once all chips are copied.
    const all = state.chipsCollected === state.objectives.length;
    const pulse = all ? 0.82 + Math.sin(state.time * 4.2) * 0.1 : 0.54;
    this.exitMat.opacity = pulse;
    this.exitLamp.light.intensity = all ? 1.35 + Math.sin(state.time * 4.2) * 0.25 : 0.7;

    // Decoy.
    if (state.decoy) {
      this.decoyRoot.enabled = true;
      let x = state.decoy.x;
      let z = state.decoy.z;
      let y = 0.16;
      if (state.decoy.state === 'flying') {
        const remaining = Math.max(0, state.decoy.landAt - state.time);
        const t = clamp(1 - remaining / 0.34, 0, 1);
        x = state.decoy.fromX + (state.decoy.x - state.decoy.fromX) * t;
        z = state.decoy.fromZ + (state.decoy.z - state.decoy.fromZ) * t;
        y = 0.16 + Math.sin(Math.PI * t) * 0.9;
      }
      this.decoyRoot.setPosition(x, y, z);
      this.decoyRoot.setEulerAngles(0, state.time * 120, 0);
    } else {
      this.decoyRoot.enabled = false;
    }
  }
}
