import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSETS_DIR = path.resolve(__dirname, '../assets');
const PORT = Number(process.env.ASSET_PORT || process.env.PORT || 8787);

const MIME_MAP = {
  '.glb': 'model/gltf-binary',
  '.ktx2': 'image/ktx2',
  '.wasm': 'application/wasm',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
};

const CORS = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
  'Access-Control-Allow-Headers': 'Content-Type, Range, If-None-Match',
  'Cross-Origin-Resource-Policy': 'cross-origin',
};

const server = http.createServer((req, res) => {
  if (req.method === 'OPTIONS') {
    res.writeHead(204, CORS);
    res.end();
    return;
  }

  const reqUrl = new URL(req.url || '/', `http://localhost:${PORT}`);
  const relPath = decodeURIComponent(reqUrl.pathname).replace(/^\/+/, '');

  if (relPath === '' || relPath === 'health') {
    res.writeHead(200, { 'Content-Type': 'application/json; charset=utf-8', ...CORS });
    res.end(
      JSON.stringify({
        ok: true,
        service: 'sang-pendekar-asset-worker-local',
        edge: 'local-r2-emulator',
        port: PORT,
        formats: ['glb', 'meshopt', 'ktx2', 'wasm'],
      })
    );
    return;
  }

  const absPath = path.resolve(ASSETS_DIR, relPath);
  if (!absPath.startsWith(ASSETS_DIR)) {
    res.writeHead(403, CORS);
    res.end('Forbidden');
    return;
  }

  fs.stat(absPath, (err, stat) => {
    if (err || !stat.isFile()) {
      res.writeHead(404, { 'Content-Type': 'application/json', ...CORS });
      res.end(JSON.stringify({ error: 'Asset not found', key: relPath }));
      return;
    }

    const ext = path.extname(absPath).toLowerCase();
    const contentType = MIME_MAP[ext] || 'application/octet-stream';
    const etag = `"${stat.size}-${Math.floor(stat.mtimeMs)}"`;
    const cacheControl =
      relPath === 'manifest.json'
        ? 'public, max-age=5'
        : 'public, max-age=31536000, immutable';

    if (req.headers['if-none-match'] === etag) {
      res.writeHead(304, { ETag: etag, ...CORS });
      res.end();
      return;
    }

    const rangeHeader = req.headers.range;
    if (rangeHeader) {
      const m = /^bytes=(\d+)-(\d*)$/.exec(rangeHeader);
      if (m) {
        const start = Number(m[1]);
        const end = m[2] ? Math.min(stat.size - 1, Number(m[2])) : stat.size - 1;
        res.writeHead(206, {
          'Content-Type': contentType,
          'Content-Range': `bytes ${start}-${end}/${stat.size}`,
          'Content-Length': end - start + 1,
          'Accept-Ranges': 'bytes',
          ETag: etag,
          'Cache-Control': cacheControl,
          ...CORS,
        });
        if (req.method === 'HEAD') { res.end(); return; }
        fs.createReadStream(absPath, { start, end }).pipe(res);
        return;
      }
    }

    res.writeHead(200, {
      'Content-Type': contentType,
      'Content-Length': stat.size,
      'Accept-Ranges': 'bytes',
      ETag: etag,
      'Cache-Control': cacheControl,
      ...CORS,
    });
    if (req.method === 'HEAD') { res.end(); return; }
    fs.createReadStream(absPath).pipe(res);
  });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`[asset-worker] Local R2/Worker CDN serving ${ASSETS_DIR} on http://localhost:${PORT}`);
});
