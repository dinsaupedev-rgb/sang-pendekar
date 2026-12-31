import fs from 'node:fs/promises';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ASSETS_DIR = path.resolve(__dirname, '../assets');
const BUCKET = process.env.R2_BUCKET || 'sang-pendekar-assets';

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

const files = await walk(ASSETS_DIR);
for (const f of files) {
  console.log(`Uploading ${f.rel} -> r2://${BUCKET}/${f.rel}`);
  execFileSync('npx', ['wrangler', 'r2', 'object', 'put', `${BUCKET}/${f.rel}`, `--file=${f.full}`], {
    stdio: 'inherit',
  });
}
console.log(`Uploaded ${files.length} assets to R2 bucket ${BUCKET}.`);
