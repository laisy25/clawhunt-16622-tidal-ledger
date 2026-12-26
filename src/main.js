import { LEVEL } from './core/level.js';
import { StealthGame, TICK } from './core/game.js';
import { GameScene } from './render/scene.js';

const $ = (id) => document.getElementById(id);
const canvas = $('game');
const TEST_MODE = new URLSearchParams(window.location.search).has('test');

const ui = {
  loading: $('loading'),
  hud: $('hud'),
  title: $('title-screen'),
  pause: $('pause-screen'),
  result: $('result-screen'),
  prompt: $('prompt'),
  chips: $('hud-chips'),
  decoys: $('hud-decoys'),
  alert: $('hud-alert'),
  meter: $('hud-meter-fill'),
  time: $('hud-time'),
  resultKicker: $('result-kicker'),
  resultTitle: $('result-title'),
  resultCopy: $('result-copy'),
  resultChips: $('result-chips'),
  resultTime: $('result-time'),
  resultDecoys: $('result-decoys')
};

const game = new StealthGame(LEVEL);
let scene = null;

function formatTime(seconds) {
  const total = Math.max(0, seconds);
  const m = Math.floor(total / 60);
  const s = Math.floor(total % 60);
  const tenths = Math.floor((total * 10) % 10);
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}.${tenths}`;
}

function show(element, visible) {
  element.classList.toggle('is-hidden', !visible);
}

function begin() {
  game.start();
  syncUi();
}

function restart() {
  game.restart();
  syncUi();
}

function togglePause() {
  if (game.mode !== 'playing') return;
  game.togglePause();
  syncUi();
}

const keys = new Set();
const heldCodes = {
  up: ['KeyW', 'ArrowUp'],
  down: ['KeyS', 'ArrowDown'],
  left: ['KeyA', 'ArrowLeft'],
  right: ['KeyD', 'ArrowRight']
};

function inputState() {
  const any = (codes) => codes.some((code) => keys.has(code));
  return {
    up: any(heldCodes.up),
    down: any(heldCodes.down),
    left: any(heldCodes.left),
    right: any(heldCodes.right),
    crouch: keys.has('ShiftLeft') || keys.has('ShiftRight'),
    interact: keys.has('KeyE')
  };
}

function handleStartKey() {
  if (game.mode === 'title') begin();
  else if (game.mode === 'won' || game.mode === 'lost') restart();
}

window.addEventListener('keydown', (event) => {
  if (
    ['ArrowUp', 'ArrowDown', 'ArrowLeft', 'ArrowRight', 'Space', 'ShiftLeft', 'ShiftRight'].includes(event.code)
  ) {
    event.preventDefault();
  }
  if (event.repeat) return;
  keys.add(event.code);
  if (event.code === 'Enter') handleStartKey();
  if (event.code === 'KeyP') togglePause();
  if (event.code === 'KeyR') game.throwDecoy();
});

window.addEventListener('keyup', (event) => {
  keys.delete(event.code);
});

window.addEventListener('blur', () => {
  keys.clear();
});

document.addEventListener('visibilitychange', () => {
  if (document.hidden) keys.clear();
});

$('btn-start').addEventListener('click', begin);
$('btn-restart').addEventListener('click', restart);
$('btn-resume').addEventListener('click', togglePause);

function updateResult(state) {
  const won = state.mode === 'won';
  ui.resultKicker.textContent = won ? 'MISSION COMPLETE' : 'ALARM TRIGGERED';
  ui.resultTitle.textContent = won ? (state.winRank ? `档案已带出 · ${state.winRank} 级` : '档案已带出') : '航线暴露';
  ui.resultCopy.textContent = won
    ? state.winRank === 'S'
      ? '三枚账目芯片已复制并带离七号栈桥。守卫没有把你的名字写进夜班记录。'
      : '三枚账目芯片已带离。时间或诱饵还可以更省，但任务完成了。'
    : '守卫的警觉达到 100%。没有警报豁免，重新规划路线、蹲伏和诱饵时机。';
  ui.resultChips.textContent = `${state.chipsCollected} / ${state.objectives.length}`;
  ui.resultTime.textContent = formatTime(state.time);
  ui.resultDecoys.textContent = String(state.stats.decoysUsed);
}

function syncUi() {
  const state = game.snapshot();
  const playing = state.mode === 'playing';
  const ended = state.mode === 'won' || state.mode === 'lost';

  show(ui.title, state.mode === 'title');
  show(ui.hud, !state.mode || state.mode !== 'title');
  show(ui.pause, state.paused && playing);
  show(ui.result, ended);
  show(ui.prompt, playing && !state.paused);

  ui.chips.textContent = `${state.chipsCollected} / ${state.objectives.length}`;
  ui.decoys.textContent = String(state.decoysLeft);
  const alertPercent = Math.round(state.maxAlertness * 100);
  ui.alert.textContent = `${alertPercent}%`;
  ui.meter.style.width = `${Math.min(100, alertPercent)}%`;
  ui.meter.dataset.level = alertPercent >= 70 ? 'high' : alertPercent >= 35 ? 'mid' : 'low';
  ui.time.textContent = formatTime(state.time);

  const prompt = state.prompt;
  if (ui.prompt.textContent !== prompt) ui.prompt.textContent = prompt;
  if (ended) updateResult(state);

  document.body.dataset.mode = state.mode;
  document.body.dataset.paused = state.paused ? 'true' : 'false';
}

let lastTime = performance.now();
let accumulator = 0;

function frame(now) {
  const dt = Math.min((now - lastTime) / 1000, 0.1);
  lastTime = now;

  if (game.isRunning && !TEST_MODE) {
    accumulator += dt;
    let steps = 0;
    while (accumulator >= TICK && steps < 8) {
      game.step(inputState(), TICK);
      accumulator -= TICK;
      steps += 1;
    }
    if (steps === 8) accumulator = 0;
  } else {
    accumulator = 0;
  }

  if (scene) scene.update(game, dt);
  syncUi();
  requestAnimationFrame(frame);
}

try {
  scene = new GameScene(canvas, LEVEL);
  scene.update(game, 0);
  show(ui.loading, false);
  syncUi();
  requestAnimationFrame(frame);
} catch (error) {
  console.error(error);
  ui.loading.textContent = 'PlayCanvas / WebGL2 初始化失败。请使用支持 WebGL2 的桌面 Chrome 或 Edge。';
  ui.loading.classList.add('is-error');
}

window.__TIDAL__ = {
  version: '0.1.0',
  get ready() {
    return Boolean(scene);
  },
  getState: () => ({ ...game.snapshot(), version: '0.1.0' }),
  start: () => {
    if (game.mode === 'title') begin();
  },
  restart,
  setPaused: (value) => {
    game.setPaused(Boolean(value));
    syncUi();
  }
};

/**
 * Fixed-step driver used by acceptance tests. It is only installed when the
 * page is opened with ?test=1; the normal real-time loop is frozen in that
 * mode so a preset operation sequence cannot race with requestAnimationFrame.
 */
if (TEST_MODE) {
  const routeDirections = {
    E: [1, 0],
    W: [-1, 0],
    S: [0, 1],
    N: [0, -1],
    SE: [1, 1],
    NE: [1, -1],
    SW: [-1, 1],
    NW: [-1, -1]
  };

  function advance(input, ticks = 1) {
    for (let i = 0; i < ticks && game.mode === 'playing'; i++) game.step(input, TICK);
    syncUi();
    return game.snapshot();
  }

  window.__TIDAL__.test = {
    advance,
    replay(actions, ticksPerAction = 12) {
      for (const label of actions) {
        if (game.mode !== 'playing') break;
        if (label === 'interact') {
          advance({ interact: true }, ticksPerAction);
          continue;
        }
        if (label === 'throw') {
          game.throwDecoy();
          advance({}, ticksPerAction);
          continue;
        }
        const crouch = label.startsWith('crouch-');
        const direction = routeDirections[label.replace('crouch-', '')];
        if (!direction) throw new Error(`Unknown route action: ${label}`);
        advance(
          {
            right: direction[0] > 0,
            left: direction[0] < 0,
            down: direction[1] > 0,
            up: direction[1] < 0,
            crouch
          },
          ticksPerAction
        );
      }
      return game.snapshot();
    }
  };
}
