// Screenshots of the viewer for docs/viewer.md, taken on the demo family.
// node tools/screenshots.js <name>=<route>[@<width>x<height>] ...   e.g. overzicht= kaart=kaart/<id> plaatsen=plaatsen@1440x1000
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { ENGINE } from '../lib/paths.js';

const CHROME = process.env.CHROME || '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const PORT = Number(process.env.PORT || 4848);
const DEBUG = PORT + 1;
const OUT = process.env.OUT || path.join(ENGINE, 'docs', 'img');
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

const shots = process.argv.slice(2).map((a) => {
  const [name, rest = ''] = a.split('=');
  const [route, size = '1440x900'] = rest.split('@');
  const [width, height] = size.split('x').map(Number);
  return { name, route, width, height };
});
if (!shots.length) {
  console.error('Gebruik: node tools/screenshots.js <naam>=<route>[@<breedte>x<hoogte>] ...');
  process.exit(2);
}

async function waitFor(url) {
  for (let i = 0; i < 100; i++) {
    try { const r = await fetch(url); if (r.ok) return r; } catch {}
    await sleep(200);
  }
  throw new Error(`geen antwoord van ${url}`);
}

const server = spawn(process.execPath, [path.join(ENGINE, 'server.js')], {
  env: { ...process.env, PORT: String(PORT), KWARTIERTJE_DIR: process.env.KWARTIERTJE_DIR || path.join(ENGINE, 'demo') }, stdio: 'ignore',
});
const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'kwartiertje-shots-'));
const chrome = spawn(CHROME, ['--headless=new', '--disable-gpu', '--hide-scrollbars', '--no-first-run',
  `--user-data-dir=${profile}`, `--remote-debugging-port=${DEBUG}`, 'about:blank'], { stdio: 'ignore' });

try {
  await waitFor(`http://localhost:${PORT}/`);
  await waitFor(`http://localhost:${DEBUG}/json/version`);
  const target = (await (await fetch(`http://localhost:${DEBUG}/json/list`)).json()).find((t) => t.type === 'page');
  const ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((r) => ws.addEventListener('open', r, { once: true }));
  let seq = 0;
  const pending = new Map();
  ws.addEventListener('message', (e) => {
    const m = JSON.parse(e.data);
    if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); }
  });
  const send = (method, params = {}) => new Promise((resolve, reject) => {
    const id = ++seq;
    pending.set(id, (m) => (m.error ? reject(new Error(`${method}: ${m.error.message}`)) : resolve(m.result)));
    ws.send(JSON.stringify({ id, method, params }));
  });
  const evaluate = async (expression) => (await send('Runtime.evaluate', { expression, returnByValue: true })).result.value;

  fs.mkdirSync(OUT, { recursive: true });
  for (const s of shots) {
    await send('Emulation.setDeviceMetricsOverride', { width: s.width, height: s.height, deviceScaleFactor: 2, mobile: false });
    await send('Page.navigate', { url: `http://localhost:${PORT}/#/${s.route}` });
    for (let i = 0; i < 100 && (await evaluate("document.querySelector('#app')?.textContent.trim() === 'Laden…'")); i++) await sleep(100);
    await sleep(2500);
    const { data } = await send('Page.captureScreenshot', { format: 'webp', quality: 85 });
    const file = path.join(OUT, `${s.name}.webp`);
    fs.writeFileSync(file, Buffer.from(data, 'base64'));
    console.log(path.relative(ENGINE, file));
  }
  ws.close();
} finally {
  const exited = new Promise((r) => chrome.once('exit', r));
  chrome.kill();
  server.kill();
  await exited;
  fs.rmSync(profile, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
