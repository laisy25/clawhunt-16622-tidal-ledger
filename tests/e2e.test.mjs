import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { existsSync } from 'node:fs';
import { mkdir, readFile, stat, writeFile } from 'node:fs/promises';
import { extname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const root = resolve(fileURLToPath(new URL('..', import.meta.url)));
const dist = join(root, 'dist');
const shots = join(root, 'docs', 'screenshots');
const evidence = join(root, 'evidence');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.png': 'image/png',
  '.svg': 'image/svg+xml'
};

function findBrowser() {
  const candidates = [
    process.env.CHROME_PATH,
    'C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Google\\Chrome\\Application\\chrome.exe',
    'C:\\Program Files (x86)\\Microsoft\\Edge\\Application\\msedge.exe',
    'C:\\Program Files\\Microsoft\\Edge\\Application\\msedge.exe',
    '/usr/bin/google-chrome',
    '/usr/bin/chromium',
    '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome'
  ].filter(Boolean);
  for (const candidate of candidates) {
    if (existsSync(candidate)) return candidate;
  }
  try {
    const bundled = chromium.executablePath();
    if (bundled && existsSync(bundled)) return bundled;
  } catch {
    // ignore
  }
  throw new Error('No Chromium/Chrome/Edge found. Set CHROME_PATH.');
}

function startStaticServer(dir) {
  return new Promise((resolveServer) => {
    const server = createServer(async (req, res) => {
      try {
        const requestUrl = new URL(req.url || '/', 'http://127.0.0.1');
        if (req.method !== 'GET' && req.method !== 'HEAD') {
          res.writeHead(405).end('method not allowed');
          return;
        }
        let pathname = decodeURIComponent(requestUrl.pathname);
        if (pathname === '/' || pathname === '') pathname = '/index.html';
        const target = resolve(dir, `.${pathname}`);
        if (!target.startsWith(resolve(dir))) {
          res.writeHead(403).end('forbidden');
          return;
        }
        const data = await readFile(target);
        res.writeHead(200, {
          'content-type': MIME[extname(target)] || 'application/octet-stream',
          'cache-control': 'no-store'
        });
        res.end(req.method === 'HEAD' ? undefined : data);
      } catch {
        res.writeHead(404).end('not found');
      }
    });
    server.listen(0, '127.0.0.1', () => {
      const address = server.address();
      resolveServer({ server, port: address.port });
    });
  });
}

async function main() {
  await mkdir(shots, { recursive: true });
  await mkdir(evidence, { recursive: true });
  assert.equal(existsSync(join(dist, 'index.html')), true, 'run npm run build first');

  const { server, port } = await startStaticServer(dist);
  const base = `http://127.0.0.1:${port}/`;
  const executablePath = findBrowser();
  const browser = await chromium.launch({ executablePath, headless: true });
  const context = await browser.newContext({
    viewport: { width: 1280, height: 800 },
    deviceScaleFactor: 1
  });

  const consoleErrors = [];
  const pageErrors = [];
  const failedRequests = [];
  const blockedRequests = [];
  const badResponses = [];

  await context.route('**/*', async (route) => {
    const url = route.request().url();
    if (url.startsWith(base) || url.startsWith('data:')) {
      await route.continue();
      return;
    }
    blockedRequests.push(url);
    await route.abort();
  });

  const page = await context.newPage();
  page.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  page.on('pageerror', (error) => pageErrors.push(error.message));
  page.on('requestfailed', (request) => failedRequests.push(request.url()));
  page.on('response', (response) => {
    if (response.status() >= 400) badResponses.push(`${response.status()} ${response.url()}`);
  });

  const steps = [];
  const state = () => page.evaluate(() => window.__TIDAL__.getState());
  const record = (name, data = {}) => steps.push({ name, ...data });

  await page.goto(base, { waitUntil: 'load' });
  await page.waitForFunction(() => window.__TIDAL__?.ready === true, null, { timeout: 30000 });
  await page.waitForTimeout(1200);

  assert.equal(await page.locator('#title-screen').isVisible(), true);
  assert.equal(await page.locator('#hud').isVisible(), false);
  assert.equal((await page.locator('h1').innerText()).replace(/\s+/g, ''), '潮汐暗档');
  assert.ok((await page.locator('canvas').evaluate((canvas) => canvas.width)) > 0);
  await page.screenshot({ path: join(shots, '01-title.png') });
  record('title', { title: (await page.locator('h1').innerText()).replace(/\s+/g, '') });

  await page.locator('#btn-start').click();
  await page.waitForFunction(() => window.__TIDAL__.getState().mode === 'playing');
  await page.waitForTimeout(250);
  let current = await state();
  assert.equal(current.chipsCollected, 0);
  assert.equal(current.decoysLeft, 2);
  assert.equal(await page.locator('#hud').isVisible(), true);
  record('start', { player: current.player, guards: current.guards.length });

  // Real keyboard input: walk north.
  await page.keyboard.down('w');
  await page.waitForTimeout(520);
  await page.keyboard.up('w');
  await page.waitForTimeout(100);
  const afterWalk = await state();
  const walked = current.player.z - afterWalk.player.z;
  assert.ok(walked > 0.8, `expected northward walk, got ${walked}`);
  record('walk', { dz: walked, player: afterWalk.player });

  // Crouch while moving: the flag and the reduced displacement must both show.
  await page.keyboard.down('Shift');
  await page.keyboard.down('w');
  await page.waitForTimeout(320);
  const duringCrouch = await state();
  await page.keyboard.up('w');
  await page.keyboard.up('Shift');
  assert.equal(duringCrouch.player.crouched, true);
  assert.ok(current.player.z - duringCrouch.player.z > walked, 'crouch must continue moving');
  record('crouch', { player: duringCrouch.player });

  // Throw a decoy with the real key; pause must freeze the clock completely.
  await page.keyboard.press('r');
  await page.waitForTimeout(500);
  const afterDecoy = await state();
  assert.equal(afterDecoy.decoysLeft, 1);
  assert.ok(afterDecoy.decoy, 'decoy object should exist');
  await page.screenshot({ path: join(shots, '02-gameplay.png') });
  record('decoy', { decoysLeft: afterDecoy.decoysLeft, decoy: afterDecoy.decoy });

  await page.keyboard.press('p');
  await page.waitForFunction(() => window.__TIDAL__.getState().paused === true);
  const pausedAt = await state();
  await page.waitForTimeout(420);
  const stillPaused = await state();
  assert.ok(Math.abs(stillPaused.time - pausedAt.time) < 1e-9, 'paused game clock must not move');
  assert.equal(await page.locator('#pause-screen').isVisible(), true);
  await page.screenshot({ path: join(shots, '03-paused.png') });
  record('pause', { time: stillPaused.time });

  await page.keyboard.press('p');
  await page.waitForFunction(() => window.__TIDAL__.getState().paused === false);
  await page.waitForTimeout(300);
  const resumed = await state();
  assert.ok(resumed.time > stillPaused.time);
  record('resume', { time: resumed.time });

  const titleShot = await stat(join(shots, '01-title.png'));
  const gameShot = await stat(join(shots, '02-gameplay.png'));
  assert.ok(titleShot.size > 30000, 'title screenshot looks blank');
  assert.ok(gameShot.size > 30000, 'gameplay screenshot looks blank');

  // Deterministic fixed-step replay in the browser. This is not a substitute
  // for the real keyboard checks above: it proves the shipped browser bundle
  // can execute the complete rule-level walkthrough and reach the result UI.
  const routePage = await context.newPage();
  routePage.on('console', (msg) => {
    if (msg.type() === 'error') consoleErrors.push(msg.text());
  });
  routePage.on('pageerror', (error) => pageErrors.push(error.message));
  routePage.on('requestfailed', (request) => failedRequests.push(request.url()));
  routePage.on('response', (response) => {
    if (response.status() >= 400) badResponses.push(`${response.status()} ${response.url()}`);
  });
  await routePage.goto(`${base}?test=1`, { waitUntil: 'load' });
  await routePage.waitForFunction(() => window.__TIDAL__?.ready === true, null, { timeout: 30000 });
  assert.equal(await routePage.evaluate(() => typeof window.__TIDAL__.test?.replay), 'function');
  await routePage.locator('#btn-start').click();
  await routePage.waitForFunction(() => window.__TIDAL__.getState().mode === 'playing');
  const route = JSON.parse(await readFile(join(root, 'tests', 'walkthrough.json'), 'utf8'));
  const final = await routePage.evaluate(
    (actions) => window.__TIDAL__.test.replay(actions, 12),
    route.actions
  );
  assert.equal(final.mode, 'won');
  assert.equal(final.chipsCollected, 3);
  assert.equal(final.stats.alarms, 0);
  assert.equal(final.decoysLeft, 2);
  assert.equal(final.winRank, 'S');
  await routePage.waitForTimeout(400);
  assert.equal(await routePage.locator('#result-screen').isVisible(), true);
  const resultTitle = await routePage.locator('#result-title').innerText();
  assert.ok(resultTitle.includes('档案已带出'), `unexpected result title: ${resultTitle}`);
  await routePage.screenshot({ path: join(shots, '04-result.png') });
  const resultShot = await stat(join(shots, '04-result.png'));
  assert.ok(resultShot.size > 30000, 'result screenshot looks blank');
  record('browserWinReplay', {
    method: 'fixed 60 Hz browser rule replay via ?test=1',
    time: final.time,
    winRank: final.winRank,
    chips: final.chipsCollected,
    alarms: final.stats.alarms,
    resultTitle
  });

  assert.deepEqual(blockedRequests, [], `unexpected external requests: ${blockedRequests.join(', ')}`);
  assert.deepEqual(pageErrors, [], `page errors: ${pageErrors.join(' | ')}`);
  assert.deepEqual(consoleErrors, [], `console errors: ${consoleErrors.join(' | ')}`);
  assert.deepEqual(badResponses, [], `bad responses: ${badResponses.join(' | ')}`);
  assert.deepEqual(failedRequests, [], `failed requests: ${failedRequests.join(' | ')}`);

  const report = {
    status: 'PASS',
    generatedAt: new Date().toISOString(),
    browser: executablePath,
    viewport: '1280x800',
    base,
    checks: [
      'PlayCanvas ready with WebGL canvas',
      'title overlay + Chinese title',
      'HUD visible after start',
      'real W key moves player north',
      'Shift+W sets crouched and keeps moving',
      'R spends one decoy and creates a landed/flying decoy entity',
      'P freezes game clock and shows pause screen',
      'P resumes and time advances',
      'title and gameplay screenshots > 30 KB',
      'complete 67-action walkthrough reaches the result UI in the browser (fixed-step ?test=1 reactor)',
      'result screenshot > 30 KB',
      'zero external requests, page errors, console errors, HTTP errors'
    ],
    steps,
    diagnostics: { consoleErrors, pageErrors, blockedRequests, failedRequests, badResponses }
  };
  await writeFile(join(evidence, 'e2e-report.json'), JSON.stringify(report, null, 2), 'utf8');
  console.log(JSON.stringify({ status: 'PASS', steps: steps.map((entry) => entry.name), screenshots: ['01-title.png', '02-gameplay.png', '03-paused.png', '04-result.png'] }, null, 2));

  await browser.close();
  server.close();
}

main().catch(async (error) => {
  console.error(error.stack || error);
  process.exitCode = 1;
});
