// Capture the four real in-game screenshots over the Chrome DevTools Protocol.
//
//   node serve.ts                       # game on http://localhost:8080
//   chrome --headless=new --remote-debugging-port=9222 ...
//   node tools/capture.mjs
//
// The win scene is captured first so its score and time land in localStorage and the title screen
// can show real bests. Frames are JPEG at 1600x900, the size the entry ships.
import { mkdirSync, writeFileSync } from 'node:fs';

const DEBUG_URL = process.env.CHROME_DEBUG ?? 'http://127.0.0.1:9222';
const GAME_URL = process.env.GAME_URL ?? 'http://127.0.0.1:8080/game/';
const WIDTH = 1600;
const HEIGHT = 900;
const QUALITY = 86;

const SHOTS = [
  { file: '04-win.jpg', query: '?shot=win&seed=7', settle: 1400 },
  { file: '01-title.jpg', query: '?shot=title&seed=7', settle: 1400 },
  { file: '02-twist.jpg', query: '?shot=twist&seed=7', settle: 700 },
  { file: '03-gem.jpg', query: '?shot=gem&seed=7', settle: 700 },
];

let nextId = 1;
const pending = new Map();

function connect(url) {
  return new Promise((resolve, reject) => {
    const ws = new WebSocket(url);
    ws.addEventListener('open', () => resolve(ws));
    ws.addEventListener('error', (event) => reject(new Error(`websocket error: ${event.message ?? 'unknown'}`)));
    ws.addEventListener('message', (event) => {
      const msg = JSON.parse(event.data);
      const waiter = pending.get(msg.id);
      if (!waiter) return;
      pending.delete(msg.id);
      if (msg.error) waiter.reject(new Error(msg.error.message));
      else waiter.resolve(msg.result);
    });
  });
}

function send(ws, method, params = {}, sessionId = undefined) {
  const id = nextId++;
  ws.send(JSON.stringify({ id, method, params, ...(sessionId ? { sessionId } : {}) }));
  return new Promise((resolve, reject) => pending.set(id, { resolve, reject }));
}

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function main() {
  const version = await (await fetch(`${DEBUG_URL}/json/version`)).json();
  const ws = await connect(version.webSocketDebuggerUrl);
  const { targetId } = await send(ws, 'Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send(ws, 'Target.attachToTarget', { targetId, flatten: true });

  await send(ws, 'Page.enable', {}, sessionId);
  await send(ws, 'Runtime.enable', {}, sessionId);
  await send(
    ws,
    'Emulation.setDeviceMetricsOverride',
    { width: WIDTH, height: HEIGHT, deviceScaleFactor: 1, mobile: false },
    sessionId,
  );
  mkdirSync('screenshots', { recursive: true });

  const only = process.env.ONLY;
  const list = only ? SHOTS.filter((shot) => shot.file.includes(only)) : SHOTS;
  for (const shot of list) {
    await send(ws, 'Page.navigate', { url: `${GAME_URL}${shot.query}` }, sessionId);
    const deadline = Date.now() + 20000;
    let ready = false;
    while (Date.now() < deadline) {
      const state = await send(
        ws,
        'Runtime.evaluate',
        { expression: 'Boolean(window.__shotReady) && !document.getElementById("loading")', returnByValue: true },
        sessionId,
      );
      if (state.result?.value) {
        ready = true;
        break;
      }
      await sleep(200);
    }
    if (!ready) throw new Error(`${shot.query} never reported a rendered frame`);
    await sleep(shot.settle);
    if (process.env.PROBE) {
      const probe = await send(ws, 'Runtime.evaluate', { expression: process.env.PROBE, returnByValue: true }, sessionId);
      console.log('probe:', JSON.stringify(probe.result?.value));
    }
    const image = await send(ws, 'Page.captureScreenshot', { format: 'jpeg', quality: QUALITY }, sessionId);
    const bytes = Buffer.from(image.data, 'base64');
    writeFileSync(`screenshots/${shot.file}`, bytes);
    console.log(`${shot.file}  ${(bytes.length / 1024).toFixed(1)} kB  from ${shot.query}`);
  }

  await send(ws, 'Target.closeTarget', { targetId });
  ws.close();
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
