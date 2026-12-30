// The installed Chrome, headless, with its own profile, over the DevTools protocol. One at a time.
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { CHROME, OUT } from './paths.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };

async function lock() {
  const dir = path.join(OUT, '.chrome-lock');
  fs.mkdirSync(OUT, { recursive: true });
  for (let waited = 0; ; waited++) {
    try {
      fs.mkdirSync(dir);
      fs.writeFileSync(path.join(dir, 'pid'), String(process.pid));
      return () => fs.rmSync(dir, { recursive: true, force: true });
    } catch {
      const pid = Number(fs.existsSync(path.join(dir, 'pid')) ? fs.readFileSync(path.join(dir, 'pid'), 'utf8') : 0);
      if (waited > 4 && !alive(pid)) fs.rmSync(dir, { recursive: true, force: true });
      if (waited % 40 === 39) console.log('waiting for the other Chrome …');
      await sleep(500);
    }
  }
}

export async function openChrome({ gpu = false } = {}) {
  const release = await lock();
  const profile = path.join(OUT, 'chrome');
  const portFile = path.join(profile, 'DevToolsActivePort');
  fs.rmSync(portFile, { force: true });
  const child = spawn(CHROME, [
    '--headless=new', `--user-data-dir=${path.resolve(profile)}`, '--remote-debugging-port=0', '--no-first-run',
    '--no-default-browser-check', '--disable-extensions', '--disable-sync', '--disable-background-networking',
    '--disable-component-update', '--disable-lcd-text', '--force-color-profile=srgb', '--hide-scrollbars',
    '--renderer-process-limit=1', '--js-flags=--max-old-space-size=512',
    '--disable-web-security', // our map answers only our own website; this profile opens nothing else
    ...(gpu ? ['--use-angle=swiftshader', '--enable-unsafe-swiftshader'] : ['--disable-gpu']), 'about:blank',
  ], { stdio: 'ignore' });
  for (let i = 0; !fs.existsSync(portFile) || !fs.readFileSync(portFile, 'utf8').includes('\n'); i++) {
    if (i > 200) { child.kill(); release(); throw new Error('Chrome did not start'); }
    await sleep(50);
  }
  const [port, where] = fs.readFileSync(portFile, 'utf8').trim().split('\n');
  const socket = new WebSocket(`ws://127.0.0.1:${port}${where}`);
  await new Promise((ok, no) => { socket.onopen = ok; socket.onerror = no; });

  let next = 0;
  const waiting = new Map(), listeners = new Set();
  socket.onmessage = ({ data }) => {
    const m = JSON.parse(data);
    if (m.id) { const w = waiting.get(m.id); waiting.delete(m.id); m.error ? w.no(new Error(m.error.message)) : w.ok(m.result); }
    else for (const l of listeners) l(m);
  };
  const send = (method, params = {}, sessionId) => new Promise((ok, no) => {
    waiting.set(++next, { ok, no });
    socket.send(JSON.stringify({ id: next, method, params, sessionId }));
  });

  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const cdp = (method, params) => send(method, params, sessionId);
  await cdp('Page.enable');
  await cdp('Runtime.enable');
  const log = [];
  listeners.add((m) => {
    if (m.method === 'Runtime.exceptionThrown') log.push(m.params.exceptionDetails.exception?.description ?? m.params.exceptionDetails.text);
    if (m.method === 'Runtime.consoleAPICalled' && m.params.type === 'error') log.push(m.params.args.map((a) => a.value ?? a.description).join(' '));
  });

  return {
    log,
    async open(url, { width = 360, height = 800, scale = 2 } = {}) {
      await cdp('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
      const loaded = new Promise((ok) => {
        const l = (m) => { if (m.method === 'Page.loadEventFired') { listeners.delete(l); ok(); } };
        listeners.add(l);
      });
      await cdp('Page.navigate', { url });
      await loaded;
    },
    async run(expression) {
      const { result, exceptionDetails } = await cdp('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (exceptionDetails) throw new Error(exceptionDetails.exception?.description ?? exceptionDetails.text);
      return result.value;
    },
    async shoot(file, clip) {
      const { data } = await cdp('Page.captureScreenshot', { format: 'png', captureBeyondViewport: Boolean(clip), ...(clip && { clip: { ...clip, scale: 1 } }) });
      fs.mkdirSync(path.dirname(file), { recursive: true });
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
    },
    async close() {
      const gone = new Promise((ok) => child.once('exit', ok));
      send('Browser.close').catch(() => {});
      await Promise.race([gone, sleep(4000).then(() => child.kill())]);
      release();
    },
  };
}
