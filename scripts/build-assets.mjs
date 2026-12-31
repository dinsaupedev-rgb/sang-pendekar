import fs from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { NodeIO } from '@gltf-transform/core';
import { EXTMeshoptCompression, KHRMeshQuantization, KHRTextureBasisu } from '@gltf-transform/extensions';
import { meshopt } from '@gltf-transform/functions';
import { MeshoptEncoder } from 'meshoptimizer';
import { buildFighterDocument } from './character-sculptor.mjs';
import { buildStageDocument } from './stage-builder.mjs';
import { createStageMaterialKtx2 } from './texture-painter.mjs';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.resolve(__dirname, '..');
const UPLOAD_DIR = '/home/antigravity/upload/07b869eb-20b0-4df2-92f9-8ef4290d831f';
const ASSET_OUT = path.join(ROOT, 'apps/asset-worker/assets');

const FIGHTER_SPECS = [
  {
    id: 'satria',
    build: 'balanced',
    weaponType: 'keris',
    palette: {
      skin: '#c48d68', skinShadow: '#8d5b3e', hair: '#171516',
      tunic: '#1e1d20', tunicTrim: '#b8904a',
      batikPrimary: '#5e1e1b', batikSecondary: '#2d1413', batikAccent: '#d29e4a',
      leather: '#5c3c28', brass: '#c59c4d', trousers: '#1a1a1d', boots: '#24201c',
    },
  },
  {
    id: 'kirana',
    build: 'athletic_female',
    weaponType: 'karambit_dual',
    palette: {
      skin: '#cea07c', skinShadow: '#986a4c', hair: '#181414',
      tunic: '#1d1d21', tunicTrim: '#c49849',
      batikPrimary: '#7d1e1e', batikSecondary: '#3b1111', batikAccent: '#dfaf55',
      leather: '#583826', brass: '#cc9f4b', trousers: '#19191d', boots: '#29201a',
    },
  },
  {
    id: 'ki_ageng',
    build: 'elder_master',
    weaponType: 'keris_garuda',
    palette: {
      skin: '#be8a66', skinShadow: '#85583c', hair: '#878b8e',
      tunic: '#20262b', tunicTrim: '#b49e55',
      batikPrimary: '#243c2a', batikSecondary: '#16241b', batikAccent: '#cbb25a',
      leather: '#5e3c25', brass: '#bfa354', trousers: '#1a1c1f', boots: '#453020',
    },
  },
  {
    id: 'bima',
    build: 'heavy_muscular',
    weaponType: 'golok',
    palette: {
      skin: '#b87f5a', skinShadow: '#7f4f33', hair: '#181412',
      tunic: '#201e1c', tunicTrim: '#a87d3c',
      batikPrimary: '#6d251e', batikSecondary: '#361411', batikAccent: '#d6a44e',
      leather: '#5d3922', brass: '#c99c47', trousers: '#1c1b1b', boots: '#3d2c20',
    },
  },
  {
    id: 'nayla',
    build: 'stealth_female',
    weaponType: 'karambit_stealth',
    palette: {
      skin: '#cca07e', skinShadow: '#94674a', hair: '#131418',
      tunic: '#181b21', tunicTrim: '#7c6b4d',
      batikPrimary: '#242938', batikSecondary: '#151822', batikAccent: '#8d836b',
      leather: '#352b25', brass: '#8d7a52', trousers: '#16181f', boots: '#1b1d22',
    },
  },
];

const STAGES = [
  { id: 'keraton_pendopo', outName: 'stage_pendopo.glb' },
  { id: 'candi_senja', outName: 'stage_candi.glb' },
  { id: 'gelanggang_bambu', outName: 'stage_bambu.glb' },
];

async function writeMeshoptGlb(doc, io, outPath) {
  await doc.transform(meshopt({ encoder: MeshoptEncoder, level: 'medium' }));
  const glb = await io.writeBinary(doc);
  await fs.writeFile(outPath, glb);

  // Inspect written GLB JSON chunk to record verified extensions
  const jsonLen = new DataView(glb.buffer, glb.byteOffset + 12, 4).getUint32(0, true);
  const gltfJson = JSON.parse(Buffer.from(glb.slice(20, 20 + jsonLen)).toString('utf8'));
  return {
    bytes: glb.byteLength,
    extensionsUsed: gltfJson.extensionsUsed ?? [],
    animations: (gltfJson.animations ?? []).length,
    skins: (gltfJson.skins ?? []).length,
    textures: (gltfJson.textures ?? []).length,
  };
}

async function main() {
  console.log('=== SANG PENDEKAR 3D Asset Pipeline (Meshopt GLB + BasisU KTX2) ===');
  await MeshoptEncoder.ready;

  await fs.mkdir(path.join(ASSET_OUT, 'models'), { recursive: true });
  await fs.mkdir(path.join(ASSET_OUT, 'portraits'), { recursive: true });
  await fs.mkdir(path.join(ASSET_OUT, 'textures'), { recursive: true });
  await fs.mkdir(path.join(ASSET_OUT, 'decoders/basis'), { recursive: true });

  const io = new NodeIO()
    .registerExtensions([EXTMeshoptCompression, KHRMeshQuantization, KHRTextureBasisu])
    .registerDependencies({ 'meshopt.encoder': MeshoptEncoder });

  const manifest = {
    generatedAt: new Date().toISOString(),
    compression: ['EXT_meshopt_compression', 'KHR_mesh_quantization', 'KHR_texture_basisu'],
    fighters: {},
    stages: {},
    textures: {},
  };

  // 1. Build all 5 rigged, animated fighter GLBs + portraits
  for (const spec of FIGHTER_SPECS) {
    const portraitPath = path.join(ASSET_OUT, 'portraits', `${spec.id}.webp`);
    const glbPath = path.join(ASSET_OUT, 'models', `${spec.id}.glb`);
    console.log(`Building fighter: ${spec.id} (${spec.build}, weapon: ${spec.weaponType})...`);
    const doc = await buildFighterDocument(spec, UPLOAD_DIR, portraitPath);
    const info = await writeMeshoptGlb(doc, io, glbPath);
    manifest.fighters[spec.id] = {
      model: `models/${spec.id}.glb`,
      portrait: `portraits/${spec.id}.webp`,
      ...info,
    };
    console.log(`  -> ${spec.id}.glb: ${(info.bytes / 1024).toFixed(1)} KB | anims=${info.animations} | tex=${info.textures} | ext=[${info.extensionsUsed.join(', ')}]`);
  }

  // 2. Build all 3 Nusantara arena stage prop GLBs
  for (const st of STAGES) {
    const glbPath = path.join(ASSET_OUT, 'models', st.outName);
    console.log(`Building stage: ${st.id}...`);
    const doc = await buildStageDocument(st.id);
    const info = await writeMeshoptGlb(doc, io, glbPath);
    manifest.stages[st.id] = {
      model: `models/${st.outName}`,
      ...info,
    };
    console.log(`  -> ${st.outName}: ${(info.bytes / 1024).toFixed(1)} KB | tex=${info.textures} | ext=[${info.extensionsUsed.join(', ')}]`);
  }

  // 3. Build standalone KTX2 arena floor & noise textures for TSL shaders
  const floorStone = await createStageMaterialKtx2('stone', '#443c35', '#1d1916', 256);
  await fs.writeFile(path.join(ASSET_OUT, 'textures/arena_stone_albedo.ktx2'), floorStone.baseColorKtx2);
  await fs.writeFile(path.join(ASSET_OUT, 'textures/arena_stone_normal.ktx2'), floorStone.normalKtx2);
  manifest.textures.arena_stone_albedo = {
    path: 'textures/arena_stone_albedo.ktx2',
    bytes: floorStone.baseColorKtx2.byteLength,
  };
  manifest.textures.arena_stone_normal = {
    path: 'textures/arena_stone_normal.ktx2',
    bytes: floorStone.normalKtx2.byteLength,
  };

  // 4. Copy Three.js BasisU transcoder & Meshopt decoder into worker assets so Cloudflare Worker serves them directly
  const threeLibs = path.join(ROOT, 'node_modules/three/examples/jsm/libs');
  await fs.copyFile(path.join(threeLibs, 'basis/basis_transcoder.js'), path.join(ASSET_OUT, 'decoders/basis/basis_transcoder.js'));
  await fs.copyFile(path.join(threeLibs, 'basis/basis_transcoder.wasm'), path.join(ASSET_OUT, 'decoders/basis/basis_transcoder.wasm'));
  await fs.copyFile(path.join(threeLibs, 'meshopt_decoder.module.js'), path.join(ASSET_OUT, 'decoders/meshopt_decoder.module.js'));

  await fs.writeFile(path.join(ASSET_OUT, 'manifest.json'), JSON.stringify(manifest, null, 2));

  // 5. Mirror assets into apps/web/public/cdn as zero-config Vercel fallback (overridden whenever VITE_ASSET_CDN_URL points to Cloudflare Worker)
  const webFallbackCdn = path.join(ROOT, 'apps/web/public/cdn');
  await fs.rm(webFallbackCdn, { recursive: true, force: true });
  await fs.cp(ASSET_OUT, webFallbackCdn, { recursive: true });

  console.log('=== Asset pipeline complete! Manifest written to apps/asset-worker/assets/manifest.json & apps/web/public/cdn ===');
}

main().catch((err) => {
  console.error('Asset pipeline failed:', err);
  process.exit(1);
});
