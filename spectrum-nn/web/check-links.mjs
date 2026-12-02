// Ověří, že všechny lokální odkazy v docs/index.html vracejí 200.
import fs from 'fs';
import http from 'http';
import path from 'path';
import { fileURLToPath } from 'url';

const here = path.dirname(fileURLToPath(import.meta.url));
const docs = path.resolve(here, '../../docs');
const html = fs.readFileSync(path.join(docs, 'index.html'), 'utf8');
const refs = new Set();
for (const m of html.matchAll(/(?:href|src)="([^"]+)"/g)) refs.add(m[1]);
const local = [...refs].filter(r => !/^(https?:)?\/\//.test(r) && !r.startsWith('#') && !r.startsWith('data:'));

const server = http.createServer((req, res) => {
  const urlPath = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = path.join(docs, urlPath === '/' ? 'index.html' : urlPath);
  if (!file.startsWith(docs) || !fs.existsSync(file) || fs.statSync(file).isDirectory()) {
    res.writeHead(404); res.end('not found'); return;
  }
  res.writeHead(200); fs.createReadStream(file).pipe(res);
});
await new Promise(resolve => server.listen(0, '127.0.0.1', resolve));
const port = server.address().port;
let failed = 0;
for (const ref of local) {
  const url = `http://127.0.0.1:${port}/${ref}`;
  try {
    const r = await fetch(url);
    console.log(r.status, ref);
    if (r.status !== 200) failed++;
  } catch (e) {
    console.log('ERR', ref, e.message); failed++;
  }
}
server.close();
console.log(failed === 0 ? `LINKS OK (${local.length} lokálních odkazů)` : `LINKS FAIL: ${failed}`);
if (failed) process.exit(1);