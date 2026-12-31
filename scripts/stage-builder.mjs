import { Document } from '@gltf-transform/core';
import { KHRTextureBasisu } from '@gltf-transform/extensions';
import { createArmorKtx2Set, createStageMaterialKtx2, hexToRgb } from './texture-painter.mjs';

class StaticMeshBuilder {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.uvs = [];
    this.indices = [];
  }

  addVertex(x, y, z, nx, ny, nz, u, v) {
    const idx = this.positions.length / 3;
    const len = Math.hypot(nx, ny, nz) || 1;
    this.positions.push(x, y, z);
    this.normals.push(nx / len, ny / len, nz / len);
    this.uvs.push(u, v);
    return idx;
  }

  addBox(cx, cy, cz, sx, sy, sz, rotY = 0) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const cY = Math.cos(rotY), sY = Math.sin(rotY);
    const rot = (x, y, z) => [x * cY + z * sY, y, -x * sY + z * cY];
    const faces = [
      { n: [0, 0, 1], c: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
      { n: [0, 0, -1], c: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
      { n: [1, 0, 0], c: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]] },
      { n: [-1, 0, 0], c: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]] },
      { n: [0, 1, 0], c: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]] },
      { n: [0, -1, 0], c: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]] },
    ];
    const uvs = [[0, 1], [1, 1], [1, 0], [0, 0]];
    for (const f of faces) {
      const [nx, ny, nz] = rot(f.n[0], f.n[1], f.n[2]);
      const base = this.positions.length / 3;
      for (let i = 0; i < 4; i++) {
        const [px, py, pz] = rot(f.c[i][0], f.c[i][1], f.c[i][2]);
        this.addVertex(cx + px, cy + py, cz + pz, nx, ny, nz, uvs[i][0], uvs[i][1]);
      }
      this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }

  addCylinder(cx, y0, y1, cz, r0, r1, segs = 14) {
    const start0 = this.positions.length / 3;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const a = u * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      this.addVertex(cx + ca * r0, y0, cz + sa * r0, ca, 0.1, sa, u, 1);
    }
    const start1 = this.positions.length / 3;
    for (let i = 0; i <= segs; i++) {
      const u = i / segs;
      const a = u * Math.PI * 2;
      const ca = Math.cos(a), sa = Math.sin(a);
      this.addVertex(cx + ca * r1, y1, cz + sa * r1, ca, 0.1, sa, u, 0);
    }
    for (let i = 0; i < segs; i++) {
      this.indices.push(start0 + i, start1 + i, start1 + i + 1, start0 + i, start1 + i + 1, start0 + i + 1);
    }
    // Top cap
    const topC = this.addVertex(cx, y1, cz, 0, 1, 0, 0.5, 0.5);
    for (let i = 0; i < segs; i++) {
      this.indices.push(topC, start1 + i + 1, start1 + i);
    }
  }

  addStupa(cx, yBase, cz, scale = 1) {
    // Authentic Borobudur-inspired terraced bell stupa!
    this.addBox(cx, yBase + 0.3 * scale, cz, 1.8 * scale, 0.6 * scale, 1.8 * scale);
    this.addCylinder(cx, yBase + 0.6 * scale, yBase + 1.05 * scale, cz, 0.85 * scale, 0.72 * scale, 16);
    this.addCylinder(cx, yBase + 1.05 * scale, yBase + 2.15 * scale, cz, 0.74 * scale, 0.44 * scale, 16);
    this.addCylinder(cx, yBase + 2.15 * scale, yBase + 2.55 * scale, cz, 0.44 * scale, 0.18 * scale, 14);
    this.addBox(cx, yBase + 2.75 * scale, cz, 0.28 * scale, 0.36 * scale, 0.28 * scale);
    this.addCylinder(cx, yBase + 2.93 * scale, yBase + 3.65 * scale, cz, 0.12 * scale, 0.03 * scale, 10);
  }
}

function attachBuilder(doc, buffer, mesh, builder, mat) {
  if (builder.indices.length === 0) return;
  mesh.addPrimitive(
    doc.createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(builder.positions)).setBuffer(buffer))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(builder.normals)).setBuffer(buffer))
      .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(builder.uvs)).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(builder.indices)).setBuffer(buffer))
      .setMaterial(mat)
  );
}

/**
 * Builds one of the 3 Nusantara arena prop GLBs with genuine KTX2 textures.
 */
export async function buildStageDocument(stageId) {
  const doc = new Document();
  doc.createExtension(KHRTextureBasisu).setRequired(true);
  const buffer = doc.createBuffer();

  const makeKtx2Tex = (name, bytes) => doc.createTexture(name).setImage(bytes).setMimeType('image/ktx2');

  const stoneColors = stageId === 'candi_senja'
    ? ['#5c4c42', '#2d231f']
    : stageId === 'gelanggang_bambu'
      ? ['#475249', '#232924']
      : ['#3c3632', '#1d1917'];

  const [stoneTex, teakTex, brassTex, bambooTex] = await Promise.all([
    createStageMaterialKtx2('stone', stoneColors[0], stoneColors[1], 256),
    createStageMaterialKtx2('teak', '#4e311d', '#24140a', 256),
    createArmorKtx2Set('#c79b47', true, 128),
    createStageMaterialKtx2('bamboo', '#4e7743', '#233c1e', 256),
  ]);

  const matStone = doc.createMaterial('mat_stone')
    .setBaseColorTexture(makeKtx2Tex(`${stageId}_stone`, stoneTex.baseColorKtx2))
    .setNormalTexture(makeKtx2Tex(`${stageId}_stone_n`, stoneTex.normalKtx2))
    .setRoughnessFactor(0.78)
    .setMetallicFactor(0.06);

  const matTeak = doc.createMaterial('mat_teak')
    .setBaseColorTexture(makeKtx2Tex(`${stageId}_teak`, teakTex.baseColorKtx2))
    .setNormalTexture(makeKtx2Tex(`${stageId}_teak_n`, teakTex.normalKtx2))
    .setRoughnessFactor(0.62)
    .setMetallicFactor(0.08);

  const matBrass = doc.createMaterial('mat_brass')
    .setBaseColorTexture(makeKtx2Tex(`${stageId}_brass`, brassTex.baseColorKtx2))
    .setNormalTexture(makeKtx2Tex(`${stageId}_brass_n`, brassTex.normalKtx2))
    .setRoughnessFactor(0.28)
    .setMetallicFactor(0.88);

  const matBamboo = doc.createMaterial('mat_bamboo')
    .setBaseColorTexture(makeKtx2Tex(`${stageId}_bamboo`, bambooTex.baseColorKtx2))
    .setNormalTexture(makeKtx2Tex(`${stageId}_bamboo_n`, bambooTex.normalKtx2))
    .setRoughnessFactor(0.54)
    .setMetallicFactor(0.04);

  const stoneB = new StaticMeshBuilder();
  const teakB = new StaticMeshBuilder();
  const brassB = new StaticMeshBuilder();
  const bambooB = new StaticMeshBuilder();

  if (stageId === 'keraton_pendopo') {
    // 1. Octagonal carved stone fighting ring curb + royal brass trim ring
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = 7.75;
      stoneB.addBox(Math.cos(a) * r, 0.24, Math.sin(a) * r, 3.15, 0.48, 0.65, -a + Math.PI * 0.5);
      brassB.addBox(Math.cos(a) * 7.38, 0.04, Math.sin(a) * 7.38, 2.95, 0.08, 0.14, -a + Math.PI * 0.5);
    }
    // 2. 8 Grand Carved Javanese Teak Pendopo Pillars (Soko Guru) in the mid-ground
    const pillarAngles = [-2.55, -1.95, -1.2, -0.6, 0.55, 2.6];
    for (const a of pillarAngles) {
      const px = Math.cos(a) * 9.8;
      const pz = Math.sin(a) * 9.8;
      stoneB.addBox(px, 0.45, pz, 1.15, 0.9, 1.15, -a);
      teakB.addBox(px, 3.6, pz, 0.54, 5.6, 0.54, -a);
      brassB.addBox(px, 1.05, pz, 0.66, 0.22, 0.66, -a);
      brassB.addBox(px, 6.0, pz, 0.85, 0.34, 0.85, -a);
    }
    // 3. Joglo Pendopo carved timber roof canopy framing the rear vista
    teakB.addBox(0, 6.55, -8.8, 18.5, 0.55, 1.1);
    teakB.addBox(0, 7.65, -9.6, 15.2, 0.9, 3.8);
    teakB.addBox(0, 8.95, -10.2, 9.6, 1.4, 2.8);
    brassB.addBox(0, 9.95, -10.2, 0.42, 0.9, 0.42);
    // 4. 4 Ornate Bronze Torch Braziers matching StageSpec torchPositions
    const torches = [[-6.5, -5.5], [6.5, -5.5], [-7.2, 2.5], [7.2, 2.5]];
    for (const [tx, tz] of torches) {
      stoneB.addCylinder(tx, 0, 1.45, tz, 0.42, 0.28, 12);
      brassB.addCylinder(tx, 1.45, 2.15, tz, 0.22, 0.48, 14);
      brassB.addCylinder(tx, 2.15, 2.38, tz, 0.52, 0.44, 14);
    }
  } else if (stageId === 'candi_senja') {
    // 1. Stepped volcanic andesite perimeter ruins
    for (let i = 0; i < 16; i++) {
      const a = (i / 16) * Math.PI * 2;
      const r = 7.95;
      const h = (i % 3 === 0) ? 1.15 : 0.65;
      stoneB.addBox(Math.cos(a) * r, h * 0.5, Math.sin(a) * r, 3.1, h, 0.72, -a + Math.PI * 0.5);
    }
    // 2. Monumental Javanese Candi Bentar (Split Temple Gateway) behind the arena!
    for (const side of [-1, 1]) {
      const gx = side * 3.1;
      const gz = -10.8;
      stoneB.addBox(gx, 1.2, gz, 2.8, 2.4, 2.2);
      stoneB.addBox(gx + side * 0.2, 3.1, gz, 2.3, 1.5, 1.85);
      stoneB.addBox(gx + side * 0.35, 4.5, gz, 1.75, 1.35, 1.45);
      stoneB.addBox(gx + side * 0.45, 5.7, gz, 1.2, 1.1, 1.1);
      stoneB.addBox(gx + side * 0.52, 6.7, gz, 0.72, 0.9, 0.72);
      brassB.addBox(gx + side * 0.52, 7.35, gz, 0.32, 0.5, 0.32);
    }
    // 3. 6 Borobudur-inspired Terraced Stupas framing left, right, and horizon!
    const stupas = [
      [-8.6, -7.8, 1.2], [8.6, -7.8, 1.2],
      [-11.2, -2.5, 1.05], [11.2, -2.5, 1.05],
      [-7.2, -13.5, 1.5], [7.2, -13.5, 1.5],
    ];
    for (const [sx, sz, sc] of stupas) {
      stoneB.addStupa(sx, 0, sz, sc);
    }
    // 4. Two stone fire-bowl incense altars
    for (const side of [-1, 1]) {
      stoneB.addBox(side * 6.2, 0.75, -6.0, 0.9, 1.5, 0.9);
      brassB.addCylinder(side * 6.2, 1.5, 1.9, -6.0, 0.32, 0.5, 12);
    }
  } else {
    // GELANGGANG BAMBU: Packed-earth arena ring bordered by carved stone curb + Gapura + Bamboo clusters
    for (let i = 0; i < 20; i++) {
      const a = (i / 20) * Math.PI * 2;
      const r = 7.45;
      stoneB.addBox(Math.cos(a) * r, 0.16, Math.sin(a) * r, 2.25, 0.32, 0.55, -a + Math.PI * 0.5);
    }
    // Traditional Javanese Gapura Gate at rear
    for (const side of [-1, 1]) {
      stoneB.addBox(side * 2.5, 1.8, -9.8, 0.85, 3.6, 0.95);
      teakB.addBox(side * 2.5, 3.85, -9.8, 1.05, 0.45, 1.15);
    }
    teakB.addBox(0, 4.35, -9.8, 7.4, 0.58, 1.1);
    teakB.addBox(0, 5.0, -9.8, 6.2, 0.7, 1.65);
    brassB.addBox(0, 5.55, -9.8, 0.35, 0.55, 0.35);

    // Stone Garden Lanterns at torch positions
    for (const side of [-1, 1]) {
      stoneB.addCylinder(side * 5.8, 0, 1.2, -5.8, 0.35, 0.25, 10);
      brassB.addBox(side * 5.8, 1.55, -5.8, 0.48, 0.58, 0.48);
      stoneB.addBox(side * 5.8, 2.02, -5.8, 0.85, 0.32, 0.85);
    }

    // Perimeter bamboo fencing & static bamboo trunks (plus dynamic TSL wind-swaying stalks added in scene!)
    for (let i = 0; i < 28; i++) {
      const a = -Math.PI * 0.92 + (i / 27) * Math.PI * 1.84;
      const r = 9.2 + (i % 3) * 1.4;
      const bx = Math.cos(a) * r;
      const bz = Math.sin(a) * r;
      if (bz > 5.5 && Math.abs(bx) < 6.5) continue; // Keep front camera sightline clear!
      const h = 5.5 + (i % 4) * 1.3;
      bambooB.addCylinder(bx, 0, h, bz, 0.11, 0.08, 8);
    }
  }

  const mesh = doc.createMesh(`${stageId}_props`);
  attachBuilder(doc, buffer, mesh, stoneB, matStone);
  attachBuilder(doc, buffer, mesh, teakB, matTeak);
  attachBuilder(doc, buffer, mesh, brassB, matBrass);
  attachBuilder(doc, buffer, mesh, bambooB, matBamboo);

  const node = doc.createNode(`${stageId}_root`).setMesh(mesh);
  doc.createScene(`${stageId}_scene`).addChild(node);
  return doc;
}
