import crypto from 'node:crypto';
import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const DIST_DIR = path.resolve(__dirname, '../apps/web/dist');
const TOKEN = process.env.VERCEL_TOKEN;

if (!TOKEN) {
  console.error('Missing VERCEL_TOKEN environment variable.');
  process.exit(1);
}

async function walk(dir, base = '') {
  const entries = await fs.readdir(dir, { withFileTypes: true });
  const files = [];
  for (const e of entries) {
    const rel = base ? `${base}/${e.name}` : e.name;
    const full = path.join(dir, e.name);
    if (e.isDirectory()) {
      files.push(...(await walk(full, rel)));
    } else {
      files.push({ rel, full });
    }
  }
  return files;
}

async function main() {
  const files = await walk(DIST_DIR);
  console.log(`Preparing ${files.length} files from apps/web/dist for Vercel production deploy...`);

  const manifestEntries = [];
  for (const f of files) {
    const buf = await fs.readFile(f.full);
    const sha = crypto.createHash('sha1').update(buf).digest('hex');
    const upRes = await fetch('https://api.vercel.com/v2/files', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${TOKEN}`,
        'x-vercel-digest': sha,
        'Content-Type': 'application/octet-stream',
        'Content-Length': String(buf.byteLength),
      },
      body: buf,
    });
    if (!upRes.ok && upRes.status !== 409) {
      const errText = await upRes.text();
      throw new Error(`Upload failed for ${f.rel} (${upRes.status}): ${errText}`);
    }
    manifestEntries.push({
      file: f.rel,
      sha,
      size: buf.byteLength,
    });
  }
  console.log(`Uploaded ${manifestEntries.length} files to Vercel storage.`);

  const createRes = await fetch('https://api.vercel.com/v13/deployments?skipAutoDetectionConfirmation=1', {
    method: 'POST',
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      'Content-Type': 'application/json',
    },
    body: JSON.stringify({
      name: 'sang-pendekar',
      target: 'production',
      files: manifestEntries,
      projectSettings: {
        framework: null,
      },
      routes: [
        {
          src: '/cdn/models/(.*)\\.glb',
          headers: {
            'Content-Type': 'model/gltf-binary',
            'Cache-Control': 'public, max-age=31536000, immutable',
            'Cross-Origin-Resource-Policy': 'cross-origin',
          },
          continue: true,
        },
        {
          src: '/cdn/textures/(.*)\\.ktx2',
          headers: {
            'Content-Type': 'image/ktx2',
            'Cache-Control': 'public, max-age=31536000, immutable',
            'Cross-Origin-Resource-Policy': 'cross-origin',
          },
          continue: true,
        },
        {
          src: '/cdn/decoders/basis/(.*)\\.wasm',
          headers: {
            'Content-Type': 'application/wasm',
            'Cache-Control': 'public, max-age=31536000, immutable',
            'Cross-Origin-Resource-Policy': 'cross-origin',
          },
          continue: true,
        },
        {
          src: '/assets/(.*)',
          headers: {
            'Cache-Control': 'public, max-age=31536000, immutable',
          },
          continue: true,
        },
        { handle: 'filesystem' },
        { src: '/(.*)', dest: '/index.html' },
      ],
    }),
  });

  const deployment = await createRes.json();
  if (!createRes.ok) {
    throw new Error(`Deployment creation failed (${createRes.status}): ${JSON.stringify(deployment)}`);
  }

  console.log(`Deployment created: id=${deployment.id} state=${deployment.readyState} url=https://${deployment.url}`);

  // Poll until READY or ERROR
  let finalDep = deployment;
  for (let i = 0; i < 40; i++) {
    if (finalDep.readyState === 'READY' || finalDep.readyState === 'ERROR' || finalDep.readyState === 'CANCELED') {
      break;
    }
    await new Promise((r) => setTimeout(r, 1500));
    const pollRes = await fetch(`https://api.vercel.com/v13/deployments/${deployment.id}`, {
      headers: { Authorization: `Bearer ${TOKEN}` },
    });
    finalDep = await pollRes.json();
  }

  if (finalDep.readyState !== 'READY') {
    throw new Error(`Deployment ended in state ${finalDep.readyState}: ${JSON.stringify(finalDep.errorMessage || finalDep)}`);
  }

  const aliases = Array.isArray(finalDep.alias) ? finalDep.alias : [];
  const primaryAlias = aliases.find((a) => a.endsWith('.vercel.app') && !a.includes(finalDep.id)) || aliases[0] || finalDep.url;

  console.log(
    JSON.stringify(
      {
        ok: true,
        id: finalDep.id,
        readyState: finalDep.readyState,
        productionUrl: `https://${primaryAlias}`,
        deploymentUrl: `https://${finalDep.url}`,
        aliases: aliases.map((a) => `https://${a}`),
      },
      null,
      2
    )
  );
}

main().catch((err) => {
  console.error(err.message || err);
  process.exit(1);
});
