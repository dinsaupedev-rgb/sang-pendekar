/// <reference types="@cloudflare/workers-types" />

export interface Env {
  SILAT_ASSETS: R2Bucket;
  ALLOWED_ORIGIN?: string;
}

const MIME_MAP: Record<string, string> = {
  '.glb': 'model/gltf-binary',
  '.ktx2': 'image/ktx2',
  '.wasm': 'application/wasm',
  '.js': 'application/javascript; charset=utf-8',
  '.mjs': 'application/javascript; charset=utf-8',
  '.webp': 'image/webp',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
};

function getContentType(key: string): string {
  const dot = key.lastIndexOf('.');
  const ext = dot >= 0 ? key.slice(dot).toLowerCase() : '';
  return MIME_MAP[ext] ?? 'application/octet-stream';
}

function corsHeaders(origin = '*'): Record<string, string> {
  return {
    'Access-Control-Allow-Origin': origin,
    'Access-Control-Allow-Methods': 'GET, HEAD, OPTIONS',
    'Access-Control-Allow-Headers': 'Content-Type, Range, If-None-Match',
    'Cross-Origin-Resource-Policy': 'cross-origin',
  };
}

export default {
  async fetch(request: Request, env: Env): Promise<Response> {
    const origin = env.ALLOWED_ORIGIN ?? '*';
    if (request.method === 'OPTIONS') {
      return new Response(null, { status: 204, headers: corsHeaders(origin) });
    }

    const url = new URL(request.url);
    const key = url.pathname.replace(/^\/+/, '');

    if (key === '' || key === 'health') {
      return new Response(
        JSON.stringify({
          ok: true,
          service: 'sang-pendekar-asset-worker',
          edge: 'cloudflare-worker-r2',
          formats: ['glb', 'meshopt', 'ktx2', 'wasm'],
        }),
        {
          headers: {
            'Content-Type': 'application/json; charset=utf-8',
            ...corsHeaders(origin),
          },
        }
      );
    }

    if (request.method !== 'GET' && request.method !== 'HEAD') {
      return new Response('Method Not Allowed', { status: 405, headers: corsHeaders(origin) });
    }

    // Parse optional Range header for streaming large GLBs
    const rangeHeader = request.headers.get('range');
    let range: R2Range | undefined;
    if (rangeHeader) {
      const m = /^bytes=(\d+)-(\d*)$/.exec(rangeHeader);
      if (m) {
        const offset = Number(m[1]);
        const end = m[2] ? Number(m[2]) : undefined;
        range = end !== undefined ? { offset, length: end - offset + 1 } : { offset };
      }
    }

    const object = await env.SILAT_ASSETS.get(key, {
      range,
      onlyIf: request.headers,
    });

    if (!object) {
      return new Response(JSON.stringify({ error: 'Asset not found', key }), {
        status: 404,
        headers: { 'Content-Type': 'application/json', ...corsHeaders(origin) },
      });
    }

    const headers = new Headers(corsHeaders(origin));
    headers.set('Content-Type', getContentType(key));
    headers.set('ETag', object.httpEtag);
    headers.set('Accept-Ranges', 'bytes');
    headers.set(
      'Cache-Control',
      key === 'manifest.json'
        ? 'public, max-age=60, stale-while-revalidate=300'
        : 'public, max-age=31536000, immutable'
    );

    if (!('body' in object)) {
      return new Response(null, { status: 304, headers });
    }

    if (range && 'offset' in range && range.offset !== undefined) {
      const len = 'length' in range && range.length !== undefined ? range.length : object.size - range.offset;
      const end = Math.min(object.size - 1, range.offset + len - 1);
      headers.set('Content-Range', `bytes ${range.offset}-${end}/${object.size}`);
      headers.set('Content-Length', String(end - range.offset + 1));
      return new Response(request.method === 'HEAD' ? null : object.body, { status: 206, headers });
    }

    headers.set('Content-Length', String(object.size));
    return new Response(request.method === 'HEAD' ? null : object.body, { status: 200, headers });
  },
};
