import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { DATA, SCANS, load } from './lib/load.js';
import { ENGINE, REFERENCE, vendor } from './lib/paths.js';
import { readReview, writeReview, today, VERDICTS } from './lib/reviews.js';
import { appendManifestRow } from './lib/manifest.js';

const PORT = Number(process.env.PORT || 4747);

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.png': 'image/png',
  '.webp': 'image/webp',
  '.pdf': 'application/pdf',
  '.svg': 'image/svg+xml',
  '.md': 'text/markdown; charset=utf-8',
};

const STATIC_ROOTS = {
  '/viewer/': path.join(ENGINE, 'viewer'),
  '/scans/': SCANS,
  '/reference/': REFERENCE,
  '/vendor/marked/': vendor('marked', 'lib'),
  '/vendor/leaflet/': vendor('leaflet', 'dist'),
};

const clients = new Set();
let pending = null;
fs.watch(DATA, { recursive: true }, (_event, filename) => {
  clearTimeout(pending);
  pending = setTimeout(() => {
    for (const res of clients) res.write('data: reload\n\n');
  }, 150);
});

function sendFile(res, file) {
  fs.stat(file, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404).end('Niet gevonden');
      return;
    }
    res.writeHead(200, {
      'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
      'Content-Length': stat.size,
      'Cache-Control': file.startsWith(path.join(ENGINE, 'viewer')) ? 'no-cache' : 'max-age=300',
    });
    fs.createReadStream(file).pipe(res);
  });
}

function json(res, status, body) {
  res.writeHead(status, { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store' });
  res.end(JSON.stringify(body));
}

function fail(status, message) {
  return Object.assign(new Error(message), { status });
}

function readBody(req, limit) {
  return new Promise((resolve, reject) => {
    const chunks = [];
    let size = 0;
    req.on('data', (c) => {
      size += c.length;
      if (size > limit) { reject(fail(413, 'Bestand te groot.')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => resolve(Buffer.concat(chunks)));
    req.on('error', reject);
  });
}

function openReview(id) {
  const r = readReview(id);
  if (!r) throw fail(404, `Vraag ${id} bestaat niet.`);
  if (r.status === 'closed') throw fail(409, `${id} is al afgerond.`);
  return r;
}

function saveAnswer(id, body) {
  const r = openReview(id);
  let input;
  try { input = JSON.parse(body.toString('utf8')); } catch { throw fail(400, 'Ongeldige JSON.'); }
  const { verdict, text = '', by = '', files = [] } = input;
  if (!VERDICTS[verdict]) throw fail(400, 'Onbekend antwoord.');
  const reviewers = (load().config.reviewers || []).map(String);
  if (!String(by).trim()) throw fail(400, 'Vul in wie antwoordt.');
  if (reviewers.length && !reviewers.includes(by)) throw fail(400, `${by} staat niet in reviewers in data/config.yaml.`);
  if (verdict === 'no' && r.kind === 'reading' && !String(text).trim()) throw fail(400, 'Schrijf erbij wat er wel staat.');
  if (!Array.isArray(files) || files.some((f) => typeof f !== 'string' || !f.startsWith(`${r.source}/`) || !fs.existsSync(path.join(SCANS, f)))) throw fail(400, 'Onbekend bestand.');
  if (verdict === 'done' && !files.length) throw fail(400, 'Upload eerst een uitsnede.');
  const answer = { verdict, by, date: today() };
  if (String(text).trim()) answer.text = String(text).trim();
  if (files.length) answer.files = files;
  writeReview({ ...r, status: 'answered', answer });
  return { ok: true };
}

function saveUpload(id, name, body) {
  const r = openReview(id);
  if (!body.length) throw fail(400, 'Leeg bestand.');
  const ext = path.extname(name).toLowerCase();
  if (!['.jpg', '.jpeg', '.png', '.webp', '.pdf'].includes(ext)) throw fail(400, 'Alleen jpg, png, webp of pdf.');
  const base = path.basename(name, path.extname(name)).normalize('NFKD').replace(/[^\w.-]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 60) || 'uitsnede';
  const dir = path.join(SCANS, r.source);
  fs.mkdirSync(dir, { recursive: true });
  let file = `${r.id}-${base}${ext}`;
  for (let n = 2; fs.existsSync(path.join(dir, file)); n++) file = `${r.id}-${base}-${n}${ext}`;
  fs.writeFileSync(path.join(dir, file), body);
  const rel = `${r.source}/${file}`;
  const now = new Date();
  appendManifestRow({
    file: rel, sha256: crypto.createHash('sha256').update(body).digest('hex'), bytes: body.length, origin: '',
    retrieved: `${today()} ${now.toTimeString().slice(0, 5)}`, method: 'gebruiker', note: `geüpload in de viewer bij controlevraag ${r.id} (${name})`,
  });
  return { file: rel };
}

const server = http.createServer((req, res) => {
  const url = new URL(req.url, 'http://localhost');
  const pathname = decodeURIComponent(url.pathname);

  if (pathname === '/') return sendFile(res, path.join(ENGINE, 'viewer', 'index.html'));

  if (pathname === '/api/data') {
    const body = JSON.stringify(load());
    res.writeHead(200, { 'Content-Type': TYPES['.json'], 'Cache-Control': 'no-store' });
    return res.end(body);
  }


  const api = pathname.match(/^\/api\/reviews\/(V\d+)\/(answer|upload)$/);
  if (api) {
    if (req.method !== 'POST') return res.writeHead(405).end();
    const host = (req.headers.host || '').replace(/:\d+$/, '');
    if (req.headers['x-kwartiertje'] !== '1' || !['localhost', '127.0.0.1'].includes(host)) return json(res, 403, { error: 'Alleen vanuit de viewer.' });
    return readBody(req, api[2] === 'upload' ? 60e6 : 1e5)
      .then((body) => (api[2] === 'answer' ? saveAnswer(api[1], body) : saveUpload(api[1], url.searchParams.get('name') || 'uitsnede.jpg', body)))
      .then((out) => json(res, 200, out))
      .catch((e) => json(res, e.status || 500, { error: e.message }));
  }

  if (pathname === '/api/events') {
    res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
    res.write(': ok\n\n');
    clients.add(res);
    req.on('close', () => clients.delete(res));
    return;
  }

  for (const [prefix, dir] of Object.entries(STATIC_ROOTS)) {
    if (!pathname.startsWith(prefix)) continue;
    const file = path.resolve(dir, '.' + pathname.slice(prefix.length - 1));
    if (!file.startsWith(dir + path.sep)) return res.writeHead(403).end();
    return sendFile(res, file);
  }

  res.writeHead(404).end('Niet gevonden');
});

server.listen(PORT, '127.0.0.1', () => {
  const { problems } = load();
  const errors = problems.filter((p) => p.level === 'error').length;
  console.log(`Kwartiertje viewer: http://localhost:${PORT}`);
  console.log(errors ? `${errors} fout(en) in de data, zie /#/problemen` : 'Data zonder fouten geladen.');
});
