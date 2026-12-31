import { Document } from '@gltf-transform/core';
import { KHRTextureBasisu } from '@gltf-transform/extensions';
import {
  createArmorKtx2Set,
  createBatikKtx2Set,
  createTunicKtx2Set,
  extractPortraitAndFaceKtx2,
  hexToRgb,
} from './texture-painter.mjs';

/**
 * 23-bone humanoid skeleton hierarchy for all Pencak Silat fighters.
 * Facing +Z, +X = fighter's left, -X = fighter's right, +Y = up.
 */
export const BONE_NAMES = [
  'Root',           // 0
  'Hips',           // 1
  'Spine',          // 2
  'Chest',          // 3
  'Neck',           // 4
  'Head',           // 5
  'ShoulderL',      // 6
  'UpperArmL',      // 7
  'ForearmL',       // 8
  'HandL',          // 9
  'WeaponAnchorL',  // 10
  'ShoulderR',      // 11
  'UpperArmR',      // 12
  'ForearmR',       // 13
  'HandR',          // 14
  'WeaponAnchorR',  // 15
  'ThighL',         // 16
  'ShinL',          // 17
  'FootL',          // 18
  'ThighR',         // 19
  'ShinR',          // 20
  'FootR',          // 21
  'SampinCloth',    // 22
];

const B = Object.fromEntries(BONE_NAMES.map((n, i) => [n, i]));

const BONE_PARENTS = {
  Root: null,
  Hips: 'Root',
  Spine: 'Hips',
  Chest: 'Spine',
  Neck: 'Chest',
  Head: 'Neck',
  ShoulderL: 'Chest',
  UpperArmL: 'ShoulderL',
  ForearmL: 'UpperArmL',
  HandL: 'ForearmL',
  WeaponAnchorL: 'HandL',
  ShoulderR: 'Chest',
  UpperArmR: 'ShoulderR',
  ForearmR: 'UpperArmR',
  HandR: 'ForearmR',
  WeaponAnchorR: 'HandR',
  ThighL: 'Hips',
  ShinL: 'ThighL',
  FootL: 'ShinL',
  ThighR: 'Hips',
  ShinR: 'ThighR',
  FootR: 'ShinR',
  SampinCloth: 'Hips',
};

function getProportions(build) {
  switch (build) {
    case 'athletic_female':
      return {
        hipY: 0.91, waistY: 1.07, chestY: 1.29, neckY: 1.44, headY: 1.54,
        shoulderX: 0.175, upperArmLen: 0.255, forearmLen: 0.235,
        hipX: 0.098, kneeY: 0.49, ankleY: 0.08,
        chestRx: 0.155, chestRz: 0.118, waistRx: 0.115, waistRz: 0.092, hipRx: 0.16, hipRz: 0.118,
        armR: 0.044, thighR: 0.082, calfR: 0.056, headRx: 0.095, headRy: 0.118, headRz: 0.106,
      };
    case 'stealth_female':
      return {
        hipY: 0.90, waistY: 1.06, chestY: 1.27, neckY: 1.42, headY: 1.52,
        shoulderX: 0.17, upperArmLen: 0.25, forearmLen: 0.23,
        hipX: 0.094, kneeY: 0.48, ankleY: 0.078,
        chestRx: 0.148, chestRz: 0.11, waistRx: 0.11, waistRz: 0.088, hipRx: 0.152, hipRz: 0.112,
        armR: 0.042, thighR: 0.078, calfR: 0.054, headRx: 0.093, headRy: 0.115, headRz: 0.104,
      };
    case 'heavy_muscular':
      return {
        hipY: 0.96, waistY: 1.15, chestY: 1.41, neckY: 1.58, headY: 1.69,
        shoulderX: 0.255, upperArmLen: 0.30, forearmLen: 0.275,
        hipX: 0.118, kneeY: 0.52, ankleY: 0.088,
        chestRx: 0.235, chestRz: 0.155, waistRx: 0.178, waistRz: 0.132, hipRx: 0.19, hipRz: 0.138,
        armR: 0.072, thighR: 0.108, calfR: 0.072, headRx: 0.108, headRy: 0.128, headRz: 0.118,
      };
    case 'elder_master':
      return {
        hipY: 0.92, waistY: 1.10, chestY: 1.32, neckY: 1.48, headY: 1.59,
        shoulderX: 0.195, upperArmLen: 0.27, forearmLen: 0.25,
        hipX: 0.102, kneeY: 0.49, ankleY: 0.08,
        chestRx: 0.178, chestRz: 0.124, waistRx: 0.148, waistRz: 0.112, hipRx: 0.165, hipRz: 0.12,
        armR: 0.052, thighR: 0.086, calfR: 0.06, headRx: 0.10, headRy: 0.122, headRz: 0.112,
      };
    default: // balanced (satria)
      return {
        hipY: 0.95, waistY: 1.13, chestY: 1.36, neckY: 1.52, headY: 1.63,
        shoulderX: 0.21, upperArmLen: 0.28, forearmLen: 0.26,
        hipX: 0.105, kneeY: 0.51, ankleY: 0.085,
        chestRx: 0.192, chestRz: 0.132, waistRx: 0.148, waistRz: 0.11, hipRx: 0.172, hipRz: 0.124,
        armR: 0.056, thighR: 0.092, calfR: 0.063, headRx: 0.102, headRy: 0.124, headRz: 0.114,
      };
  }
}

/**
 * Geometry builder for skinned meshes (groups triangles per material slot).
 */
class SkinnedGeometryBuilder {
  constructor() {
    this.positions = [];
    this.normals = [];
    this.uvs = [];
    this.joints = [];
    this.weights = [];
    this.indices = [];
  }

  addVertex(x, y, z, nx, ny, nz, u, v, j0, w0, j1 = 0, w1 = 0) {
    const idx = this.positions.length / 3;
    const nLen = Math.hypot(nx, ny, nz) || 1;
    const sumW = w0 + w1 || 1;
    this.positions.push(x, y, z);
    this.normals.push(nx / nLen, ny / nLen, nz / nLen);
    this.uvs.push(u, v);
    this.joints.push(j0, j1, 0, 0);
    this.weights.push(w0 / sumW, w1 / sumW, 0, 0);
    return idx;
  }

  /**
   * Lofts a smooth organic vertical tube/form through elliptical stations.
   * Each station: { cx, y, cz, rx, rz, v, j0, w0, j1, w1, bulgeFront?, bulgeBack?, pinchSide? }
   */
  addLoft(stations, radialSegs = 20, capBottom = false, capTop = false) {
    const ringStarts = [];
    for (let s = 0; s < stations.length; s++) {
      const st = stations[s];
      ringStarts.push(this.positions.length / 3);
      for (let r = 0; r <= radialSegs; r++) {
        // Angle 0 at -Z (back), PI at +Z (front) so u=0.5 is dead-center front!
        const u = r / radialSegs;
        const theta = (u - 0.5) * Math.PI * 2;
        const sinT = Math.sin(theta);
        const cosT = Math.cos(theta); // +1 at front (+Z), -1 at back (-Z)

        let rx = st.rx;
        let rz = st.rz;
        if (st.bulgeFront && cosT > 0) rz += st.bulgeFront * Math.pow(cosT, 2);
        if (st.bulgeBack && cosT < 0) rz += st.bulgeBack * Math.pow(-cosT, 2);
        if (st.pinchSide) rx *= 1 - st.pinchSide * Math.pow(Math.abs(sinT), 3);

        const x = st.cx + sinT * rx;
        const y = st.y;
        const z = st.cz + cosT * rz;

        // Approximate smooth normal using neighbor ring slope
        const prev = stations[Math.max(0, s - 1)];
        const next = stations[Math.min(stations.length - 1, s + 1)];
        const dy = next.y - prev.y || 0.001;
        const dr = ((next.rx + next.rz) - (prev.rx + prev.rz)) * 0.5;
        const slopeY = -dr / dy;

        const nx = sinT / (rx || 0.01);
        const nz = cosT / (rz || 0.01);
        const ny = slopeY * Math.hypot(nx, nz) * 0.45;

        this.addVertex(x, y, z, nx, ny, nz, u, st.v, st.j0, st.w0 ?? 1, st.j1 ?? 0, st.w1 ?? 0);
      }
    }

    const stride = radialSegs + 1;
    for (let s = 0; s < stations.length - 1; s++) {
      const a0 = ringStarts[s];
      const b0 = ringStarts[s + 1];
      for (let r = 0; r < radialSegs; r++) {
        const v00 = a0 + r;
        const v01 = a0 + r + 1;
        const v10 = b0 + r;
        const v11 = b0 + r + 1;
        this.indices.push(v00, v01, v11, v00, v11, v10);
      }
    }

    if (capBottom) {
      const st = stations[0];
      const cIdx = this.addVertex(st.cx, st.y, st.cz, 0, -1, 0, 0.5, st.v, st.j0, st.w0 ?? 1, st.j1 ?? 0, st.w1 ?? 0);
      const r0 = ringStarts[0];
      for (let r = 0; r < radialSegs; r++) {
        this.indices.push(cIdx, r0 + r + 1, r0 + r);
      }
    }
    if (capTop) {
      const st = stations[stations.length - 1];
      const cIdx = this.addVertex(st.cx, st.y, st.cz, 0, 1, 0, 0.5, st.v, st.j0, st.w0 ?? 1, st.j1 ?? 0, st.w1 ?? 0);
      const r0 = ringStarts[stations.length - 1];
      for (let r = 0; r < radialSegs; r++) {
        this.indices.push(cIdx, r0 + r, r0 + r + 1);
      }
    }
  }

  /**
   * Adds a sculpted rounded/beveled limb or curved armor plate along a 3D spine curve.
   */
  addTubeAlongPoints(points, radialSegs = 14, capEnds = true) {
    const ringStarts = [];
    for (let i = 0; i < points.length; i++) {
      const pt = points[i];
      const prev = points[Math.max(0, i - 1)];
      const next = points[Math.min(points.length - 1, i + 1)];
      let tx = next.x - prev.x;
      let ty = next.y - prev.y;
      let tz = next.z - prev.z;
      const tLen = Math.hypot(tx, ty, tz) || 1;
      tx /= tLen; ty /= tLen; tz /= tLen;

      // Reference up to compute orthonormal basis
      let rx = 0, ry = 0, rz = 1;
      if (Math.abs(tz) > 0.92) { rx = 1; rz = 0; }
      // bitangent = normalize(cross(T, ref))
      let bx = ty * rz - tz * ry;
      let by = tz * rx - tx * rz;
      let bz = tx * ry - ty * rx;
      const bLen = Math.hypot(bx, by, bz) || 1;
      bx /= bLen; by /= bLen; bz /= bLen;
      // normal2 = cross(B, T)
      const ux = by * tz - bz * ty;
      const uy = bz * tx - bx * tz;
      const uz = bx * ty - by * tx;

      ringStarts.push(this.positions.length / 3);
      for (let r = 0; r <= radialSegs; r++) {
        const u = r / radialSegs;
        const a = u * Math.PI * 2;
        const ca = Math.cos(a) * (pt.rx ?? pt.r);
        const sa = Math.sin(a) * (pt.ry ?? pt.r);
        const nx = bx * Math.cos(a) + ux * Math.sin(a);
        const ny = by * Math.cos(a) + uy * Math.sin(a);
        const nz = bz * Math.cos(a) + uz * Math.sin(a);
        const vx = pt.x + bx * ca + ux * sa;
        const vy = pt.y + by * ca + uy * sa;
        const vz = pt.z + bz * ca + uz * sa;
        this.addVertex(vx, vy, vz, nx, ny, nz, u, pt.v ?? i / Math.max(1, points.length - 1), pt.j0, pt.w0 ?? 1, pt.j1 ?? 0, pt.w1 ?? 0);
      }
    }

    for (let i = 0; i < points.length - 1; i++) {
      const a0 = ringStarts[i];
      const b0 = ringStarts[i + 1];
      for (let r = 0; r < radialSegs; r++) {
        this.indices.push(a0 + r, b0 + r, b0 + r + 1, a0 + r, b0 + r + 1, a0 + r + 1);
      }
    }

    if (capEnds) {
      const p0 = points[0];
      const c0 = this.addVertex(p0.x, p0.y, p0.z, 0, -1, 0, 0.5, 0, p0.j0, p0.w0 ?? 1, p0.j1 ?? 0, p0.w1 ?? 0);
      for (let r = 0; r < radialSegs; r++) this.indices.push(c0, ringStarts[0] + r, ringStarts[0] + r + 1);

      const p1 = points[points.length - 1];
      const c1 = this.addVertex(p1.x, p1.y, p1.z, 0, 1, 0, 0.5, 1, p1.j0, p1.w0 ?? 1, p1.j1 ?? 0, p1.w1 ?? 0);
      const last = ringStarts[points.length - 1];
      for (let r = 0; r < radialSegs; r++) this.indices.push(c1, last + r + 1, last + r);
    }
  }

  /**
   * Adds a sculpted box/blade/panel transformed into world space.
   */
  addBox(cx, cy, cz, sx, sy, sz, rotX, rotY, rotZ, j0, w0 = 1, j1 = 0, w1 = 0) {
    const hx = sx * 0.5, hy = sy * 0.5, hz = sz * 0.5;
    const faces = [
      { n: [0, 0, 1], c: [[-hx, -hy, hz], [hx, -hy, hz], [hx, hy, hz], [-hx, hy, hz]] },
      { n: [0, 0, -1], c: [[hx, -hy, -hz], [-hx, -hy, -hz], [-hx, hy, -hz], [hx, hy, -hz]] },
      { n: [1, 0, 0], c: [[hx, -hy, hz], [hx, -hy, -hz], [hx, hy, -hz], [hx, hy, hz]] },
      { n: [-1, 0, 0], c: [[-hx, -hy, -hz], [-hx, -hy, hz], [-hx, hy, hz], [-hx, hy, -hz]] },
      { n: [0, 1, 0], c: [[-hx, hy, hz], [hx, hy, hz], [hx, hy, -hz], [-hx, hy, -hz]] },
      { n: [0, -1, 0], c: [[-hx, -hy, -hz], [hx, -hy, -hz], [hx, -hy, hz], [-hx, -hy, hz]] },
    ];
    const uvs = [[0, 1], [1, 1], [1, 0], [0, 0]];
    const cxR = Math.cos(rotX), sxR = Math.sin(rotX);
    const cyR = Math.cos(rotY), syR = Math.sin(rotY);
    const czR = Math.cos(rotZ), szR = Math.sin(rotZ);

    const rot = (x, y, z) => {
      // Z -> X -> Y
      let x1 = x * czR - y * szR, y1 = x * szR + y * czR, z1 = z;
      let y2 = y1 * cxR - z1 * sxR, z2 = y1 * sxR + z1 * cxR, x2 = x1;
      let x3 = x2 * cyR + z2 * syR, z3 = -x2 * syR + z2 * cyR, y3 = y2;
      return [x3, y3, z3];
    };

    for (const f of faces) {
      const [nx, ny, nz] = rot(f.n[0], f.n[1], f.n[2]);
      const base = this.positions.length / 3;
      for (let i = 0; i < 4; i++) {
        const [px, py, pz] = rot(f.c[i][0], f.c[i][1], f.c[i][2]);
        this.addVertex(cx + px, cy + py, cz + pz, nx, ny, nz, uvs[i][0], uvs[i][1], j0, w0, j1, w1);
      }
      this.indices.push(base, base + 1, base + 2, base, base + 2, base + 3);
    }
  }

  /**
   * Adds a double-sided draped cloth panel (for batik sampin front diamond & rear tails).
   */
  addClothPanel(gridCols, gridRows, sampleFn) {
    const startFront = this.positions.length / 3;
    for (let r = 0; r <= gridRows; r++) {
      const v = r / gridRows;
      for (let c = 0; c <= gridCols; c++) {
        const u = c / gridCols;
        const p = sampleFn(u, v);
        this.addVertex(p.x, p.y, p.z, p.nx, p.ny, p.nz, u, v, p.j0, p.w0 ?? 1, p.j1 ?? 0, p.w1 ?? 0);
      }
    }
    const stride = gridCols + 1;
    for (let r = 0; r < gridRows; r++) {
      for (let c = 0; c < gridCols; c++) {
        const a = startFront + r * stride + c;
        const b = a + 1;
        const d = a + stride;
        const e = d + 1;
        // u goes +X, v goes -Y => (a, d, e) & (a, e, b) face +Z outward!
        this.indices.push(a, d, e, a, e, b);
      }
    }
    // Back side (reversed winding & normal)
    const startBack = this.positions.length / 3;
    for (let r = 0; r <= gridRows; r++) {
      const v = r / gridRows;
      for (let c = 0; c <= gridCols; c++) {
        const u = c / gridCols;
        const p = sampleFn(u, v);
        this.addVertex(p.x - p.nx * 0.008, p.y - p.ny * 0.008, p.z - p.nz * 0.008, -p.nx, -p.ny, -p.nz, u, v, p.j0, p.w0 ?? 1, p.j1 ?? 0, p.w1 ?? 0);
      }
    }
    for (let r = 0; r < gridRows; r++) {
      for (let c = 0; c < gridCols; c++) {
        const a = startBack + r * stride + c;
        const b = a + 1;
        const d = a + stride;
        const e = d + 1;
        this.indices.push(a, b, e, a, e, d);
      }
    }
  }
}

/**
 * Helper to create a clean quaternion [x, y, z, w] from XYZ Euler angles in degrees!
 */
function eulerDeg(rx, ry, rz) {
  const x = (rx * Math.PI) / 360;
  const y = (ry * Math.PI) / 360;
  const z = (rz * Math.PI) / 360;
  const cx = Math.cos(x), sx = Math.sin(x);
  const cy = Math.cos(y), sy = Math.sin(y);
  const cz = Math.cos(z), sz = Math.sin(z);
  return [
    sx * cy * cz + cx * sy * sz,
    cx * sy * cz - sx * cy * sz,
    cx * cy * sz + sx * sy * cz,
    cx * cy * cz - sx * sy * sz,
  ];
}

/**
 * Defines all 24 Pencak Silat martial arts animation clips (bone Euler deg keyframes + hip offsets).
 * All moves follow authentic Pencak Silat Pasang guard & dynamic Tekken combat timing!
 */
function createAnimationCatalog(hipBaseY) {
  // Base Pencak Silat "Pasang" fighting stance (relaxed downward rest-arm skeleton:
  // negative X swings arms FORWARD toward +Z; negative Forearm X bends elbows UP toward chest/chin!)
  const pasang = {
    hipOffset: [0, -0.075, 0],
    Hips: [4, -22, 0],
    Spine: [6, 10, 0],
    Chest: [4, 14, 0],
    Neck: [-4, 4, 0],
    Head: [-2, 16, 0],
    ShoulderL: [0, 8, 0],
    UpperArmL: [-48, -14, 12],
    ForearmL: [-82, -18, -12],
    HandL: [-10, 0, 0],
    ShoulderR: [0, -8, 0],
    UpperArmR: [-34, 16, -12],
    ForearmR: [-102, 22, 14],
    HandR: [-10, 0, 0],
    ThighL: [-28, 10, 10],
    ShinL: [40, 0, 0],
    FootL: [-12, 0, 0],
    ThighR: [18, -12, -10],
    ShinR: [30, 0, 0],
    FootR: [-18, 0, 0],
    SampinCloth: [6, 0, 0],
  };

  const mergePose = (overrides) => ({
    ...pasang,
    ...overrides,
    hipOffset: overrides.hipOffset ?? pasang.hipOffset,
  });

  return {
    idle: {
      loop: true,
      frames: [
        { t: 0.0, pose: pasang },
        {
          t: 0.55,
          pose: mergePose({
            hipOffset: [0, -0.098, 0],
            Chest: [7, 16, 0],
            UpperArmL: [-52, -16, 14],
            ForearmL: [-86, -20, -14],
            UpperArmR: [-38, 18, -14],
            ForearmR: [-106, 24, 16],
            ThighL: [-34, 12, 12],
            ShinL: [48, 0, 0],
            SampinCloth: [10, 0, 0],
          }),
        },
        { t: 1.1, pose: pasang },
      ],
    },
    walk_fwd: {
      loop: true,
      frames: [
        {
          t: 0.0,
          pose: mergePose({
            hipOffset: [0, -0.07, 0.03],
            Hips: [6, -15, 0],
            ThighL: [-38, 8, 8], ShinL: [34, 0, 0],
            ThighR: [24, -8, -8], ShinR: [28, 0, 0],
            UpperArmL: [-46, 18, 16], UpperArmR: [-48, -18, -16],
          }),
        },
        {
          t: 0.28,
          pose: mergePose({
            hipOffset: [0, -0.04, 0],
            Hips: [5, 10, 0],
            ThighL: [22, 6, 8], ShinL: [26, 0, 0],
            ThighR: [-38, -8, -8], ShinR: [36, 0, 0],
            UpperArmL: [-54, 14, 18], UpperArmR: [-38, -22, -16],
          }),
        },
        {
          t: 0.56,
          pose: mergePose({
            hipOffset: [0, -0.07, 0.03],
            Hips: [6, -15, 0],
            ThighL: [-38, 8, 8], ShinL: [34, 0, 0],
            ThighR: [24, -8, -8], ShinR: [28, 0, 0],
            UpperArmL: [-46, 18, 16], UpperArmR: [-48, -18, -16],
          }),
        },
      ],
    },
    walk_back: {
      loop: true,
      frames: [
        {
          t: 0.0,
          pose: mergePose({
            hipOffset: [0, -0.075, -0.03],
            Chest: [-4, 18, 0],
            ThighL: [-18, 8, 8], ShinL: [32, 0, 0],
            ThighR: [30, -10, -10], ShinR: [40, 0, 0],
          }),
        },
        {
          t: 0.28,
          pose: mergePose({
            hipOffset: [0, -0.05, 0],
            Chest: [-2, 6, 0],
            ThighL: [24, 8, 8], ShinL: [38, 0, 0],
            ThighR: [-22, -8, -8], ShinR: [30, 0, 0],
          }),
        },
        {
          t: 0.56,
          pose: mergePose({
            hipOffset: [0, -0.075, -0.03],
            Chest: [-4, 18, 0],
            ThighL: [-18, 8, 8], ShinL: [32, 0, 0],
            ThighR: [30, -10, -10], ShinR: [40, 0, 0],
          }),
        },
      ],
    },
    sidestep_l: {
      loop: false,
      frames: [
        { t: 0.0, pose: pasang },
        {
          t: 0.14,
          pose: mergePose({
            hipOffset: [0.06, -0.11, 0],
            Hips: [8, -10, -14],
            Chest: [6, 12, 10],
            ThighL: [-28, 18, 28], ShinL: [46, 0, 0],
            ThighR: [-12, -12, -8], ShinR: [28, 0, 0],
            SampinCloth: [14, 0, -18],
          }),
        },
        { t: 0.34, pose: pasang },
      ],
    },
    sidestep_r: {
      loop: false,
      frames: [
        { t: 0.0, pose: pasang },
        {
          t: 0.14,
          pose: mergePose({
            hipOffset: [-0.06, -0.11, 0],
            Hips: [8, -28, 14],
            Chest: [6, 18, -10],
            ThighR: [-28, -18, -28], ShinR: [46, 0, 0],
            ThighL: [-12, 12, 8], ShinL: [28, 0, 0],
            SampinCloth: [14, 0, 18],
          }),
        },
        { t: 0.34, pose: pasang },
      ],
    },
    guard_high: {
      loop: true,
      frames: [
        {
          t: 0.0,
          pose: mergePose({
            hipOffset: [0, -0.09, -0.04],
            Chest: [10, 6, 0],
            UpperArmL: [-82, -26, 18], ForearmL: [-108, 0, -28],
            UpperArmR: [-84, 24, -18], ForearmR: [-110, 0, 28],
            ThighL: [-34, 10, 10], ShinL: [48, 0, 0],
          }),
        },
        {
          t: 0.4,
          pose: mergePose({
            hipOffset: [0, -0.10, -0.04],
            Chest: [12, 6, 0],
            UpperArmL: [-86, -28, 18], ForearmL: [-112, 0, -28],
            UpperArmR: [-86, 26, -18], ForearmR: [-112, 0, 28],
          }),
        },
      ],
    },
    guard_low: {
      loop: true,
      frames: [
        {
          t: 0.0,
          pose: mergePose({
            hipOffset: [0, -0.32, -0.02],
            Hips: [14, -14, 0],
            Spine: [18, 6, 0],
            Chest: [16, 8, 0],
            UpperArmL: [-42, -24, 14], ForearmL: [-54, 0, -24],
            UpperArmR: [-46, 22, -16], ForearmR: [-66, 0, 24],
            ThighL: [-76, 14, 14], ShinL: [98, 0, 0],
            ThighR: [-52, -14, -14], ShinR: [84, 0, 0],
            SampinCloth: [28, 0, 0],
          }),
        },
        {
          t: 0.4,
          pose: mergePose({
            hipOffset: [0, -0.34, -0.02],
            Hips: [16, -14, 0],
            Spine: [18, 6, 0],
            ThighL: [-78, 14, 14], ShinL: [102, 0, 0],
            ThighR: [-54, -14, -14], ShinR: [88, 0, 0],
          }),
        },
      ],
    },
    lp: {
      loop: false,
      frames: [
        { t: 0.0, pose: pasang },
        {
          t: 0.14,
          pose: mergePose({
            hipOffset: [0, -0.08, 0.14],
            Hips: [6, -34, 0],
            Spine: [8, -10, 0],
            Chest: [8, -18, 0],
            Head: [-4, 46, 0],
            ShoulderL: [0, 32, 0],
            UpperArmL: [-92, 6, 6],
            ForearmL: [-8, 0, 0],
            UpperArmR: [-36, -34, -22],
            ForearmR: [-105, 0, 18],
          }),
        },
        { t: 0.24, pose: mergePose({ hipOffset: [0, -0.08, 0.10], Chest: [6, -10, 0], UpperArmL: [-84, 8, 8], ForearmL: [-24, 0, 0] }) },
        { t: 0.42, pose: pasang },
      ],
    },
    rp: {
      loop: false,
      frames: [
        { t: 0.0, pose: pasang },
        {
          t: 0.08,
          pose: mergePose({
            hipOffset: [0, -0.09, 0.02],
            Hips: [6, -38, 0],
            Chest: [6, -12, 0],
            UpperArmR: [-20, -45, -24], ForearmR: [-105, 0, 15],
          }),
        },
        {
          t: 0.18,
          pose: mergePose({
            hipOffset: [0, -0.08, 0.22],
            Hips: [8, 28, 0],
            Spine: [8, 18, 0],
            Chest: [10, 26, 0],
            Head: [-6, -50, 0],
            ShoulderR: [0, -34, 0],
            UpperArmR: [-94, -4, -6],
            ForearmR: [-6, 0, 0],
            UpperArmL: [-42, 34, 24],
            ForearmL: [-102, 0, -22],
          }),
        },
        { t: 0.46, pose: pasang },
      ],
    },
    palm_thrust: {
      loop: false,
      frames: [
        { t: 0.0, pose: pasang },
        {
          t: 0.12,
          pose: mergePose({
            hipOffset: [0, -0.14, -0.06],
            Hips: [10, -42, 0],
            Chest: [12, -24, 0],
            UpperArmR: [-25, -48, -20], ForearmR: [-110, 0, 20],
            UpperArmL: [-55, 20, 18], ForearmL: [-95, 0, -18],
          }),
        },
        {
          t: 0.24,
          pose: mergePose({
            hipOffset: [0, -0.11, 0.34],
            Hips: [12, 32, 0],
            Spine: [12, 20, 0],
            Chest: [14, 28, 0],
            Head: [-8, -56, 0],
            UpperArmR: [-95, -2, -4], ForearmR: [-4, 0, 0], HandR: [62, 0, 0],
            UpperArmL: [-78, 12, 12], ForearmL: [-18, 0, 0], HandL: [58, 0, 0],
            ThighL: [-48, 12, 10], ShinL: [56, 0, 0],
          }),
        },
        { t: 0.56, pose: pasang },
      ],
    },
    uppercut: {
      loop: false,
      frames: [
        { t: 0.0, pose: pasang },
        {
          t: 0.14,
          pose: mergePose({
            hipOffset: [0, -0.26, 0.08],
            Hips: [18, -32, 0],
            Spine: [16, -12, 0],
            Chest: [14, -18, 0],
            UpperArmR: [24, -22, -26], ForearmR: [-84, 0, 22],
            ThighL: [-62, 14, 14], ShinL: [84, 0, 0],
            ThighR: [-32, -12, -12], ShinR: [64, 0, 0],
          }),
        },
        {
          t: 0.26,
          pose: mergePose({
            hipOffset: [0, 0.04, 0.24],
            Hips: [-10, 34, 0],
            Spine: [-12, 20, 0],
            Chest: [-14, 28, 0],
            Head: [6, -54, 0],
            UpperArmR: [-142, 8, -14], ForearmR: [-48, 0, 12],
            UpperArmL: [14, 24, 28], ForearmL: [-92, 0, -20],
            ThighL: [-14, 8, 8], ShinL: [16, 0, 0],
            ThighR: [12, -8, -8], ShinR: [18, 0, 0],
            SampinCloth: [-18, 0, 0],
          }),
        },
        { t: 0.62, pose: pasang },
      ],
    },
    lk: {
      loop: false,
      frames: [
        { t: 0.0, pose: pasang },
        {
          t: 0.11,
          pose: mergePose({
            hipOffset: [0, -0.04, 0.04],
            Hips: [-8, -26, -12],
            Chest: [8, 18, 12],
            ThighL: [-92, 10, 14], ShinL: [94, 0, 0],
            ThighR: [-8, -10, -6], ShinR: [16, 0, 0],
          }),
        },
        {
          t: 0.22,
          pose: mergePose({
            hipOffset: [0, -0.02, 0.18],
            Hips: [-18, -36, -16],
            Spine: [-6, 16, 14],
            Chest: [-4, 22, 12],
            ThighL: [-102, 6, 10], ShinL: [6, 0, 0], FootL: [34, 0, 0],
            ThighR: [-10, -8, -6], ShinR: [14, 0, 0],
            UpperArmL: [-32, 32, 36], UpperArmR: [-62, -22, -26],
            SampinCloth: [-24, 0, -16],
          }),
        },
        { t: 0.52, pose: pasang },
      ],
    },
    rk: {
      loop: false,
      frames: [
        { t: 0.0, pose: pasang },
        {
          t: 0.11,
          pose: mergePose({
            hipOffset: [0, -0.04, 0.06],
            Hips: [-10, 34, 18],
            Chest: [4, -18, -14],
            ThighR: [-84, -22, -24], ShinR: [92, 0, 0],
            ThighL: [-10, 12, 8], ShinL: [16, 0, 0],
          }),
        },
        {
          t: 0.23,
          pose: mergePose({
            hipOffset: [0, 0.02, 0.22],
            Hips: [-22, 56, 26],
            Spine: [-8, -20, -18],
            Chest: [-8, -28, -16],
            Head: [4, -28, 0],
            ThighR: [-112, -16, -22], ShinR: [4, 0, 0], FootR: [40, 0, 0],
            ThighL: [-10, 14, 8], ShinL: [14, 0, 0],
            UpperArmR: [-26, -34, -38], UpperArmL: [-68, 22, 26],
            SampinCloth: [-30, 0, 22],
          }),
        },
        { t: 0.56, pose: pasang },
      ],
    },
    spin_kick: {
      loop: false,
      frames: [
        { t: 0.0, pose: pasang },
        {
          t: 0.12,
          pose: mergePose({
            hipOffset: [0, -0.06, 0.08],
            Hips: [6, -120, 0],
            Chest: [8, -40, 0],
            ThighR: [-42, -10, -16], ShinR: [68, 0, 0],
          }),
        },
        {
          t: 0.24,
          pose: mergePose({
            hipOffset: [0, 0.04, 0.24],
            Hips: [-20, -240, 24],
            Spine: [-10, -24, -16],
            Chest: [-10, -32, -16],
            ThighR: [-114, -12, -28], ShinR: [4, 0, 0], FootR: [36, 0, 0],
            UpperArmL: [-40, 38, 44], UpperArmR: [-40, -38, -44],
            SampinCloth: [-32, 30, 24],
          }),
        },
        {
          t: 0.42,
          pose: mergePose({
            hipOffset: [0, -0.08, 0.12],
            Hips: [8, -340, 0],
            Chest: [6, 12, 0],
          }),
        },
        { t: 0.62, pose: pasang },
      ],
    },
    low_sweep: {
      loop: false,
      frames: [
        { t: 0.0, pose: pasang },
        {
          t: 0.14,
          pose: mergePose({
            hipOffset: [0, -0.44, 0.06],
            Hips: [26, -42, 16],
            Spine: [26, 12, -10],
            Chest: [22, 18, -12],
            UpperArmL: [-54, 18, 28], ForearmL: [-18, 0, 0],
            UpperArmR: [-36, -24, -32], ForearmR: [-44, 0, 0],
            ThighL: [-86, 14, 16], ShinL: [112, 0, 0],
            ThighR: [-42, -32, -46], ShinR: [12, 0, 0],
            SampinCloth: [36, 0, 20],
          }),
        },
        {
          t: 0.28,
          pose: mergePose({
            hipOffset: [0, -0.46, 0.24],
            Hips: [24, 52, 18],
            Spine: [22, -18, -12],
            Chest: [18, -22, -14],
            UpperArmL: [-62, 14, 34], ForearmL: [-12, 0, 0],
            ThighL: [-88, 12, 14], ShinL: [114, 0, 0],
            ThighR: [-66, 26, -34], ShinR: [4, 0, 0], FootR: [30, 0, 0],
            SampinCloth: [32, -24, 24],
          }),
        },
        { t: 0.66, pose: pasang },
      ],
    },
    throw_grab: {
      loop: false,
      frames: [
        { t: 0.0, pose: pasang },
        {
          t: 0.14,
          pose: mergePose({
            hipOffset: [0, -0.09, 0.26],
            Hips: [10, 0, 0],
            Chest: [14, 0, 0],
            UpperArmL: [-88, -16, 10], ForearmL: [-26, 0, -18],
            UpperArmR: [-88, 16, -10], ForearmR: [-26, 0, 18],
          }),
        },
        {
          t: 0.30,
          pose: mergePose({
            hipOffset: [0, -0.18, 0.10],
            Hips: [14, -68, -12],
            Spine: [18, -26, -10],
            Chest: [22, -34, -12],
            UpperArmL: [-110, -12, 24], ForearmL: [-72, 0, -16],
            UpperArmR: [-62, 28, -22], ForearmR: [-82, 0, 16],
          }),
        },
        {
          t: 0.46,
          pose: mergePose({
            hipOffset: [0, -0.12, 0.28],
            Hips: [12, 54, 14],
            Chest: [16, 36, 14],
            UpperArmL: [-54, 24, 30], ForearmL: [-16, 0, 0],
            UpperArmR: [-82, -24, -22], ForearmR: [-12, 0, 0],
          }),
        },
        { t: 0.68, pose: pasang },
      ],
    },
    jurus_pamungkas: {
      loop: false,
      frames: [
        { t: 0.0, pose: pasang },
        // Beat 1: Dramatic weapon unsheathe pose from hip!
        {
          t: 0.18,
          pose: mergePose({
            hipOffset: [0, -0.16, -0.08],
            Hips: [10, -48, 0],
            Spine: [10, -16, 0],
            Chest: [10, -24, 0],
            Head: [-6, 56, 0],
            UpperArmR: [-28, 36, 18], ForearmR: [-94, 0, 34], HandR: [0, 32, 0],
            UpperArmL: [-72, 28, 32], ForearmL: [-42, 0, -14],
            ThighL: [-46, 14, 14], ShinL: [62, 0, 0],
            SampinCloth: [18, -14, 0],
          }),
        },
        // Beat 2: Rising golden blade slash!
        {
          t: 0.38,
          pose: mergePose({
            hipOffset: [0, 0.02, 0.28],
            Hips: [-8, 36, -10],
            Spine: [-8, 22, 0],
            Chest: [-10, 34, -8],
            Head: [4, -56, 0],
            UpperArmR: [-136, -24, -36], ForearmR: [-14, 0, 0], HandR: [-24, -20, 0],
            UpperArmL: [-108, 22, 34], ForearmL: [-22, 0, 0],
            SampinCloth: [-22, 18, -12],
          }),
        },
        // Beat 3: Spinning overhead cross-slash!
        {
          t: 0.58,
          pose: mergePose({
            hipOffset: [0, -0.12, 0.42],
            Hips: [14, -54, 12],
            Spine: [14, -24, 8],
            Chest: [18, -32, 12],
            Head: [-8, 62, 0],
            UpperArmR: [-74, 44, 24], ForearmR: [-18, 0, 0], HandR: [32, 0, -20],
            UpperArmL: [-78, -40, -22], ForearmL: [-22, 0, 0],
            ThighL: [-54, 16, 16], ShinL: [68, 0, 0],
            SampinCloth: [28, -24, 16],
          }),
        },
        // Beat 4: Final blazing Keris/Golok/Karambit piercing thrust!
        {
          t: 0.78,
          pose: mergePose({
            hipOffset: [0, -0.14, 0.50],
            Hips: [14, 42, 0],
            Spine: [14, 22, 0],
            Chest: [16, 30, 0],
            Head: [-8, -60, 0],
            ShoulderR: [0, -34, 0],
            UpperArmR: [-94, -4, -6], ForearmR: [-4, 0, 0], HandR: [68, 0, 0],
            UpperArmL: [24, 34, 34], ForearmL: [-82, 0, -18],
            ThighL: [-56, 14, 14], ShinL: [66, 0, 0],
            ThighR: [36, -14, -14], ShinR: [24, 0, 0],
          }),
        },
        { t: 1.08, pose: pasang },
      ],
    },
    hit_high: {
      loop: false,
      frames: [
        { t: 0.0, pose: pasang },
        {
          t: 0.1,
          pose: mergePose({
            hipOffset: [0, -0.06, -0.16],
            Hips: [-14, -10, 0],
            Spine: [-16, 0, 0],
            Chest: [-18, 12, 0],
            Head: [-28, 18, 12],
            UpperArmL: [-24, 24, 42], ForearmL: [-42, 0, 0],
            UpperArmR: [-22, -24, -42], ForearmR: [-42, 0, 0],
          }),
        },
        { t: 0.36, pose: pasang },
      ],
    },
    hit_low: {
      loop: false,
      frames: [
        { t: 0.0, pose: pasang },
        {
          t: 0.1,
          pose: mergePose({
            hipOffset: [0, -0.18, -0.12],
            Hips: [22, -8, 0],
            Spine: [24, 0, 0],
            Chest: [24, 8, 0],
            Head: [22, 0, 0],
            UpperArmL: [-44, -22, 14], ForearmL: [-92, 0, -24],
            UpperArmR: [-44, 22, -14], ForearmR: [-92, 0, 24],
          }),
        },
        { t: 0.38, pose: pasang },
      ],
    },
    launched: {
      loop: true,
      frames: [
        {
          t: 0.0,
          pose: mergePose({
            hipOffset: [0, 0.05, -0.08],
            Hips: [-58, 0, 0],
            Spine: [-18, 0, 0],
            Chest: [-18, 0, 0],
            Head: [-24, 0, 0],
            UpperArmL: [-122, 24, 38], ForearmL: [-34, 0, 0],
            UpperArmR: [-122, -24, -38], ForearmR: [-34, 0, 0],
            ThighL: [-42, 12, 16], ShinL: [54, 0, 0],
            ThighR: [-28, -12, -16], ShinR: [44, 0, 0],
            SampinCloth: [-42, 0, 0],
          }),
        },
        {
          t: 0.4,
          pose: mergePose({
            hipOffset: [0, 0.02, -0.10],
            Hips: [-74, 8, 6],
            Spine: [-22, 0, 0],
            Chest: [-20, 0, 0],
            UpperArmL: [-136, 26, 44], UpperArmR: [-134, -26, -44],
            ThighL: [-30, 14, 18], ShinL: [62, 0, 0],
            ThighR: [-46, -14, -18], ShinR: [52, 0, 0],
          }),
        },
      ],
    },
    knockdown: {
      loop: false,
      frames: [
        {
          t: 0.0,
          pose: mergePose({
            hipOffset: [0, -0.18, -0.15],
            Hips: [-56, 0, 0],
            UpperArmL: [-110, 20, 38], UpperArmR: [-110, -20, -38],
          }),
        },
        {
          t: 0.28,
          pose: mergePose({
            hipOffset: [0, -(hipBaseY - 0.16), -0.35],
            Hips: [-88, 0, 0],
            Spine: [-4, 0, 0],
            Chest: [-4, 0, 0],
            Head: [14, 0, 0],
            UpperArmL: [-22, 22, 54], ForearmL: [-22, 0, 0],
            UpperArmR: [-22, -22, -54], ForearmR: [-22, 0, 0],
            ThighL: [-10, 10, 12], ShinL: [14, 0, 0],
            ThighR: [-8, -10, -12], ShinR: [12, 0, 0],
          }),
        },
        {
          t: 0.65,
          pose: mergePose({
            hipOffset: [0, -(hipBaseY - 0.15), -0.35],
            Hips: [-89, 0, 0],
            Head: [10, 12, 0],
            UpperArmL: [-18, 22, 58], UpperArmR: [-18, -22, -58],
            ThighL: [-8, 10, 12], ShinL: [10, 0, 0],
            ThighR: [-8, -10, -12], ShinR: [10, 0, 0],
          }),
        },
      ],
    },
    wakeup: {
      loop: false,
      frames: [
        {
          t: 0.0,
          pose: mergePose({
            hipOffset: [0, -(hipBaseY - 0.16), -0.30],
            Hips: [-86, 0, 0],
            UpperArmL: [-20, 22, 52], UpperArmR: [-20, -22, -52],
          }),
        },
        {
          t: 0.24,
          pose: mergePose({
            hipOffset: [0, -0.38, -0.06],
            Hips: [28, -10, 0],
            Spine: [22, 0, 0],
            ThighL: [-82, 12, 12], ShinL: [106, 0, 0],
            ThighR: [-66, -12, -12], ShinR: [92, 0, 0],
          }),
        },
        { t: 0.5, pose: pasang },
      ],
    },
    victory: {
      loop: false,
      frames: [
        { t: 0.0, pose: pasang },
        // Traditional Pencak Silat Hormat / Sembah martial salute!
        {
          t: 0.45,
          pose: mergePose({
            hipOffset: [0, -0.04, 0],
            Hips: [2, 0, 0],
            Spine: [6, 0, 0],
            Chest: [8, 0, 0],
            Head: [14, 0, 0],
            UpperArmL: [-68, -32, 14], ForearmL: [-102, 0, -48], HandL: [20, 0, 0],
            UpperArmR: [-68, 32, -14], ForearmR: [-102, 0, 48], HandR: [20, 0, 0],
            ThighL: [-14, 8, 8], ShinL: [20, 0, 0],
            ThighR: [-14, -8, -8], ShinR: [20, 0, 0],
          }),
        },
        {
          t: 1.2,
          pose: mergePose({
            hipOffset: [0, -0.02, 0],
            Hips: [0, 0, 0],
            Spine: [2, 0, 0],
            Chest: [2, 0, 0],
            Head: [4, 0, 0],
            UpperArmL: [-72, -30, 12], ForearmL: [-106, 0, -52],
            UpperArmR: [-72, 30, -12], ForearmR: [-106, 0, 52],
            ThighL: [-10, 6, 6], ShinL: [14, 0, 0],
            ThighR: [-10, -6, -6], ShinR: [14, 0, 0],
          }),
        },
      ],
    },
    defeat: {
      loop: false,
      frames: [
        { t: 0.0, pose: pasang },
        {
          t: 0.35,
          pose: mergePose({
            hipOffset: [0, -0.45, -0.15],
            Hips: [-42, 12, 10],
            Spine: [-12, 0, 0],
            UpperArmL: [-34, 24, 48], UpperArmR: [-34, -24, -48],
          }),
        },
        {
          t: 0.85,
          pose: mergePose({
            hipOffset: [0, -(hipBaseY - 0.14), -0.38],
            Hips: [-90, 12, 8],
            Head: [12, 24, 0],
            UpperArmL: [-14, 22, 68], ForearmL: [-16, 0, 0],
            UpperArmR: [-14, -22, -68], ForearmR: [-16, 0, 0],
            ThighL: [-6, 12, 14], ShinL: [12, 0, 0],
            ThighR: [-10, -12, -14], ShinR: [18, 0, 0],
          }),
        },
      ],
    },
  };
}

/**
 * Builds a complete sculpted, textured (KTX2), rigged (23-bone SkinnedMesh), animated glTF Document
 * for one of the 5 Pencak Silat fighters.
 */
export async function buildFighterDocument(fighterSpec, uploadDir, outPortraitPath) {
  const { id, build, palette, weaponType } = fighterSpec;
  const p = getProportions(build);

  // 1. Paint all PBR textures and encode as genuine BasisU KTX2!
  const [batikKtx2, tunicKtx2, brassKtx2, leatherKtx2, faceKtx2] = await Promise.all([
    createBatikKtx2Set(id, palette, 256),
    createTunicKtx2Set(id, palette, 256),
    createArmorKtx2Set(palette.brass, true, 128),
    createArmorKtx2Set(palette.leather, false, 128),
    extractPortraitAndFaceKtx2(uploadDir, id, palette, outPortraitPath),
  ]);

  const doc = new Document();
  doc.createExtension(KHRTextureBasisu).setRequired(true);
  const buffer = doc.createBuffer();

  const makeKtx2Tex = (name, bytes) =>
    doc.createTexture(name).setImage(bytes).setMimeType('image/ktx2');

  const rgbNorm = (hex) => {
    const [r, g, b] = hexToRgb(hex);
    return [r / 255, g / 255, b / 255, 1];
  };

  // Materials with KTX2 maps
  const matFace = doc.createMaterial('mat_face')
    .setBaseColorTexture(makeKtx2Tex(`${id}_face`, faceKtx2))
    .setRoughnessFactor(0.58)
    .setMetallicFactor(0.02);

  const matSkin = doc.createMaterial('mat_skin')
    .setBaseColorFactor(rgbNorm(palette.skin))
    .setRoughnessFactor(0.56)
    .setMetallicFactor(0.02);

  const matHair = doc.createMaterial('mat_hair')
    .setBaseColorFactor(rgbNorm(palette.hair))
    .setRoughnessFactor(0.76)
    .setMetallicFactor(0.05);

  const matTunic = doc.createMaterial('mat_tunic')
    .setBaseColorTexture(makeKtx2Tex(`${id}_tunic`, tunicKtx2.baseColorKtx2))
    .setNormalTexture(makeKtx2Tex(`${id}_tunic_n`, tunicKtx2.normalKtx2))
    .setRoughnessFactor(0.82)
    .setMetallicFactor(0.08);

  const matBatik = doc.createMaterial('mat_batik')
    .setBaseColorTexture(makeKtx2Tex(`${id}_batik`, batikKtx2.baseColorKtx2))
    .setNormalTexture(makeKtx2Tex(`${id}_batik_n`, batikKtx2.normalKtx2))
    .setRoughnessFactor(0.74)
    .setMetallicFactor(0.14);

  const matBrass = doc.createMaterial('mat_brass')
    .setBaseColorTexture(makeKtx2Tex(`${id}_brass`, brassKtx2.baseColorKtx2))
    .setNormalTexture(makeKtx2Tex(`${id}_brass_n`, brassKtx2.normalKtx2))
    .setRoughnessFactor(0.32)
    .setMetallicFactor(0.86);

  const matLeather = doc.createMaterial('mat_leather')
    .setBaseColorTexture(makeKtx2Tex(`${id}_leather`, leatherKtx2.baseColorKtx2))
    .setNormalTexture(makeKtx2Tex(`${id}_leather_n`, leatherKtx2.normalKtx2))
    .setRoughnessFactor(0.58)
    .setMetallicFactor(0.14);

  const matTrousers = doc.createMaterial('mat_trousers')
    .setBaseColorFactor(rgbNorm(palette.trousers))
    .setRoughnessFactor(0.88)
    .setMetallicFactor(0.04);

  const matBoots = doc.createMaterial('mat_boots')
    .setBaseColorFactor(rgbNorm(palette.boots))
    .setRoughnessFactor(0.68)
    .setMetallicFactor(0.12);

  const matBlade = doc.createMaterial('mat_blade')
    .setBaseColorFactor([0.82, 0.85, 0.90, 1])
    .setRoughnessFactor(0.18)
    .setMetallicFactor(0.95);

  const matIvory = doc.createMaterial('mat_ivory')
    .setBaseColorFactor([0.92, 0.87, 0.74, 1])
    .setRoughnessFactor(0.36)
    .setMetallicFactor(0.04);

  // 2. Compute Bone World Positions (Natural relaxed downward A-pose so X rotations swing arms cleanly forward!)
  const shoulderY = p.chestY + 0.055;
  const elbowX = p.shoulderX + p.upperArmLen * 0.22;
  const elbowY = shoulderY - p.upperArmLen * 0.975;
  const handX = elbowX + p.forearmLen * 0.14;
  const handY = elbowY - p.forearmLen * 0.99;

  const worldPos = {
    Root: [0, 0, 0],
    Hips: [0, p.hipY, 0],
    Spine: [0, p.waistY, 0],
    Chest: [0, p.chestY, 0],
    Neck: [0, p.neckY, 0],
    Head: [0, p.headY, 0],
    ShoulderL: [p.shoulderX * 0.62, shoulderY, 0],
    UpperArmL: [p.shoulderX + 0.015, shoulderY - 0.01, 0],
    ForearmL: [elbowX, elbowY, 0],
    HandL: [handX, handY, 0],
    WeaponAnchorL: [handX, handY - 0.05, 0.035],
    ShoulderR: [-p.shoulderX * 0.62, shoulderY, 0],
    UpperArmR: [-(p.shoulderX + 0.015), shoulderY - 0.01, 0],
    ForearmR: [-elbowX, elbowY, 0],
    HandR: [-handX, handY, 0],
    WeaponAnchorR: [-handX, handY - 0.05, 0.035],
    ThighL: [p.hipX, p.hipY - 0.05, 0],
    ShinL: [p.hipX, p.kneeY, 0],
    FootL: [p.hipX, p.ankleY, 0],
    ThighR: [-p.hipX, p.hipY - 0.05, 0],
    ShinR: [-p.hipX, p.kneeY, 0],
    FootR: [-p.hipX, p.ankleY, 0],
    SampinCloth: [0, p.hipY - 0.04, 0],
  };

  // Create glTF joint nodes & hierarchy
  const jointNodes = {};
  for (const name of BONE_NAMES) {
    const parentName = BONE_PARENTS[name];
    const wp = worldPos[name];
    const pp = parentName ? worldPos[parentName] : [0, 0, 0];
    const node = doc.createNode(name).setTranslation([wp[0] - pp[0], wp[1] - pp[1], wp[2] - pp[2]]);
    jointNodes[name] = node;
  }
  for (const name of BONE_NAMES) {
    const parentName = BONE_PARENTS[name];
    if (parentName) jointNodes[parentName].addChild(jointNodes[name]);
  }

  // Create Skin with exact inverseBindMatrices
  const ibmArray = new Float32Array(BONE_NAMES.length * 16);
  BONE_NAMES.forEach((name, idx) => {
    const [wx, wy, wz] = worldPos[name];
    const o = idx * 16;
    ibmArray[o + 0] = 1;
    ibmArray[o + 5] = 1;
    ibmArray[o + 10] = 1;
    ibmArray[o + 15] = 1;
    ibmArray[o + 12] = -wx;
    ibmArray[o + 13] = -wy;
    ibmArray[o + 14] = -wz;
  });
  const ibmAccessor = doc.createAccessor('inverseBindMatrices').setType('MAT4').setArray(ibmArray).setBuffer(buffer);
  const skin = doc.createSkin(`${id}_skin`).setInverseBindMatrices(ibmAccessor).setSkeleton(jointNodes.Root);
  for (const name of BONE_NAMES) skin.addJoint(jointNodes[name]);

  // 3. Sculpt each material group!
  const builders = {
    face: new SkinnedGeometryBuilder(),
    skin: new SkinnedGeometryBuilder(),
    hair: new SkinnedGeometryBuilder(),
    tunic: new SkinnedGeometryBuilder(),
    batik: new SkinnedGeometryBuilder(),
    brass: new SkinnedGeometryBuilder(),
    leather: new SkinnedGeometryBuilder(),
    trousers: new SkinnedGeometryBuilder(),
    boots: new SkinnedGeometryBuilder(),
    blade: new SkinnedGeometryBuilder(),
    ivory: new SkinnedGeometryBuilder(),
  };

  // --- A. SCULPTED HEAD + FACE (BOTTOM-to-TOP for outward normals + crisp projected likeness!) ---
  const hy = p.headY;
  builders.face.addLoft([
    { cx: 0, y: hy - p.headRy * 0.92, cz: 0.014, rx: p.headRx * 0.42, rz: p.headRz * 0.50, v: 0.96, j0: B.Head, j1: B.Neck, w0: 0.85, w1: 0.15 },
    { cx: 0, y: hy - p.headRy * 0.62, cz: 0.012, rx: p.headRx * (build === 'heavy_muscular' ? 0.84 : 0.72), rz: p.headRz * 0.84, v: 0.82, j0: B.Head, bulgeFront: 0.012 },
    { cx: 0, y: hy - p.headRy * 0.22, cz: 0.010, rx: p.headRx * 0.94, rz: p.headRz * 0.98, v: 0.64, j0: B.Head, bulgeFront: 0.016 },
    { cx: 0, y: hy + p.headRy * 0.12, cz: 0.008, rx: p.headRx * 1.0, rz: p.headRz * 1.02, v: 0.48, j0: B.Head, bulgeFront: 0.015 },
    { cx: 0, y: hy + p.headRy * 0.45, cz: 0.002, rx: p.headRx * 0.98, rz: p.headRz * 0.98, v: 0.30, j0: B.Head, bulgeFront: 0.008 },
    { cx: 0, y: hy + p.headRy * 0.82, cz: -0.004, rx: p.headRx * 0.74, rz: p.headRz * 0.78, v: 0.14, j0: B.Head },
    { cx: 0, y: hy + p.headRy * 0.98, cz: -0.005, rx: 0.016, rz: 0.016, v: 0.02, j0: B.Head },
  ], 24, true, true);

  // Subtle sculpted nose bridge & ears in skin material
  builders.skin.addTubeAlongPoints([
    { x: 0, y: hy + 0.018, z: p.headRz * 0.96, r: 0.012, j0: B.Head },
    { x: 0, y: hy - 0.014, z: p.headRz * 1.15, r: 0.015, j0: B.Head },
    { x: 0, y: hy - 0.024, z: p.headRz * 0.98, r: 0.013, j0: B.Head },
  ], 8, true);
  for (const side of [-1, 1]) {
    builders.skin.addBox(side * p.headRx * 0.98, hy + 0.004, -0.004, 0.016, 0.044, 0.024, 0, side * 0.25, 0, B.Head);
  }

  // Neck
  builders.skin.addLoft([
    { cx: 0, y: p.neckY - 0.04, cz: -0.004, rx: p.headRx * 0.66, rz: p.headRz * 0.62, v: 1.0, j0: B.Chest, j1: B.Neck, w0: 0.55, w1: 0.45 },
    { cx: 0, y: p.neckY + 0.02, cz: -0.002, rx: p.headRx * 0.56, rz: p.headRz * 0.54, v: 0.5, j0: B.Neck, j1: B.Head, w0: 0.7, w1: 0.3 },
    { cx: 0, y: hy - p.headRy * 0.72, cz: 0.004, rx: p.headRx * 0.55, rz: p.headRz * 0.54, v: 0.0, j0: B.Head, j1: B.Neck, w0: 0.8, w1: 0.2 },
  ], 14, false, false);

  // --- B. HAIR, HEADBAND (IKAT KEPALA), BRAIDS, BEARD ---
  if (id !== 'nayla') {
    // Traditional folded Batik Ikat Kepala / Headband matching sheets 1-4!
    builders.batik.addLoft([
      { cx: 0, y: hy + p.headRy * 0.28, cz: 0.004, rx: p.headRx * 1.09, rz: p.headRz * 1.11, v: 0.9, j0: B.Head, bulgeFront: 0.014 },
      { cx: 0, y: hy + p.headRy * 0.56, cz: 0.002, rx: p.headRx * 1.12, rz: p.headRz * 1.14, v: 0.5, j0: B.Head, bulgeFront: 0.018 },
      { cx: 0, y: hy + p.headRy * 0.80, cz: -0.004, rx: p.headRx * 1.02, rz: p.headRz * 1.04, v: 0.1, j0: B.Head, bulgeFront: id === 'satria' || id === 'ki_ageng' ? 0.024 : 0.006 },
    ], 22, false, false);

    // Satria & Ki Ageng triangular front blangkon peak!
    if (id === 'satria' || id === 'ki_ageng') {
      builders.batik.addBox(0, hy + p.headRy * 0.86, p.headRz * 0.96, 0.075, 0.055, 0.028, -0.35, 0, 0, B.Head);
    }

    // Dangling rear headband cloth tails!
    for (const side of [-1, 1]) {
      builders.batik.addTubeAlongPoints([
        { x: side * 0.02, y: hy + 0.03, z: -p.headRz * 1.06, rx: 0.024, ry: 0.009, j0: B.Head },
        { x: side * 0.045, y: hy - 0.06, z: -p.headRz * 1.24, rx: 0.028, ry: 0.008, j0: B.Head, j1: B.Neck, w0: 0.65, w1: 0.35 },
        { x: side * 0.058, y: hy - 0.15, z: -p.headRz * 1.32, rx: 0.022, ry: 0.006, j0: B.Neck, j1: B.Chest, w0: 0.5, w1: 0.5 },
      ], 8, true);
    }
  }

  // Sculpted Hair cap & braids
  builders.hair.addLoft([
    { cx: 0, y: hy + p.headRy * 0.36, cz: -0.014, rx: p.headRx * 1.04, rz: p.headRz * 1.05, v: 1.0, j0: B.Head },
    { cx: 0, y: hy + p.headRy * 0.78, cz: -0.010, rx: p.headRx * 0.98, rz: p.headRz * 1.00, v: 0.45, j0: B.Head },
    { cx: 0, y: hy + p.headRy * 1.08, cz: -0.008, rx: p.headRx * 0.32, rz: p.headRz * 0.36, v: 0.02, j0: B.Head },
  ], 18, false, true);

  if (id === 'kirana' || id === 'nayla') {
    // Long braided ponytail cascading down the back!
    const braidPts = [];
    for (let i = 0; i <= 7; i++) {
      const t = i / 7;
      braidPts.push({
        x: Math.sin(t * Math.PI * 3) * 0.012,
        y: hy - 0.02 - t * 0.36,
        z: -p.headRz * 1.02 - t * 0.08,
        r: 0.028 * (1 - t * 0.55) + (i % 2 === 0 ? 0.005 : 0),
        j0: t < 0.4 ? B.Head : B.Chest,
        j1: B.Neck,
        w0: 0.75,
        w1: 0.25,
      });
    }
    builders.hair.addTubeAlongPoints(braidPts, 10, true);
  }

  if (id === 'ki_ageng') {
    // Sculpted distinguished silver-grey beard & goatee matching sheet 3!
    builders.hair.addLoft([
      { cx: 0, y: hy - p.headRy * 0.98, cz: p.headRz * 0.52, rx: 0.036, rz: 0.044, v: 1, j0: B.Head },
      { cx: 0, y: hy - p.headRy * 0.65, cz: p.headRz * 0.62, rx: 0.068, rz: 0.056, v: 0.5, j0: B.Head },
      { cx: 0, y: hy - p.headRy * 0.38, cz: p.headRz * 0.64, rx: 0.072, rz: 0.042, v: 0, j0: B.Head },
    ], 14, true, false);
  }

  // --- C. TORSO & MARTIAL TUNIC (matched per fighter) ---
  builders.tunic.addLoft([
    { cx: 0, y: p.hipY - 0.02, cz: 0, rx: p.hipRx * 1.03, rz: p.hipRz * 1.04, v: 0.98, j0: B.Hips },
    { cx: 0, y: p.waistY - 0.04, cz: 0, rx: p.waistRx * 1.04, rz: p.waistRz * 1.05, v: 0.76, j0: B.Hips, j1: B.Spine, w0: 0.4, w1: 0.6 },
    { cx: 0, y: p.waistY + 0.06, cz: 0.006, rx: p.waistRx * 1.06, rz: p.waistRz * 1.06, v: 0.56, j0: B.Spine, j1: B.Chest, w0: 0.55, w1: 0.45 },
    { cx: 0, y: p.chestY - 0.02, cz: 0.012, rx: p.chestRx * 1.03, rz: p.chestRz * 1.05, v: 0.34, j0: B.Chest, bulgeFront: build.includes('female') ? 0.026 : 0.016 },
    { cx: 0, y: p.chestY + 0.07, cz: 0.006, rx: p.chestRx * 1.08, rz: p.chestRz * 0.96, v: 0.16, j0: B.Chest },
    { cx: 0, y: p.neckY - 0.01, cz: 0, rx: p.headRx * 0.92, rz: p.headRz * 0.85, v: 0.03, j0: B.Chest, j1: B.Neck, w0: 0.8, w1: 0.2 },
  ], 24, true, true);

  // Nayla's Stealth Hooded Cowl & Scarf around Neck/Shoulders (Sheet 5)
  if (id === 'nayla') {
    builders.tunic.addLoft([
      { cx: 0, y: p.neckY - 0.05, cz: -0.008, rx: p.chestRx * 0.72, rz: p.chestRz * 0.92, v: 0.9, j0: B.Chest },
      { cx: 0, y: p.neckY + 0.03, cz: -0.004, rx: p.headRx * 1.08, rz: p.headRz * 1.06, v: 0.4, j0: B.Neck, j1: B.Chest, w0: 0.65, w1: 0.35 },
      { cx: 0, y: p.neckY + 0.08, cz: -0.01, rx: p.headRx * 0.94, rz: p.headRz * 0.94, v: 0.05, j0: B.Neck },
    ], 18, false, false);
    // Folded hood resting behind neck/upper back
    builders.tunic.addBox(0, p.neckY - 0.02, -p.chestRz * 1.02, 0.20, 0.14, 0.09, 0.35, 0, 0, B.Chest);
  }

  // Fang Pendant Necklace for Ki Ageng & Bima (Sheets 3 & 4)
  if (id === 'ki_ageng' || id === 'bima') {
    builders.leather.addLoft([
      { cx: 0, y: p.neckY - 0.05, cz: 0.02, rx: 0.085, rz: 0.095, v: 0.5, j0: B.Chest },
      { cx: 0, y: p.neckY - 0.035, cz: 0.015, rx: 0.082, rz: 0.092, v: 0.2, j0: B.Chest },
    ], 14, false, false);
    builders.ivory.addTubeAlongPoints([
      { x: 0, y: p.chestY + 0.075, z: p.chestRz * 1.15, r: 0.013, j0: B.Chest },
      { x: 0.004, y: p.chestY + 0.028, z: p.chestRz * 1.24, r: 0.009, j0: B.Chest },
      { x: 0.008, y: p.chestY - 0.01, z: p.chestRz * 1.20, r: 0.002, j0: B.Chest },
    ], 8, true);
  }

  // Cross-Chest Leather Straps for Bima (Harimau) & Nayla (Bayangan)
  if (id === 'bima') {
    builders.leather.addBox(0, p.chestY - 0.02, p.chestRz * 1.02, 0.38, 0.042, 0.026, 0, 0, 0.62, B.Chest);
    builders.leather.addBox(0, p.chestY - 0.02, p.chestRz * 1.02, 0.38, 0.042, 0.026, 0, 0, -0.62, B.Chest);
    builders.leather.addBox(0, p.chestY - 0.02, -p.chestRz * 1.02, 0.38, 0.042, 0.026, 0, 0, 0.62, B.Chest);
    builders.leather.addBox(0, p.chestY - 0.02, -p.chestRz * 1.02, 0.38, 0.042, 0.026, 0, 0, -0.62, B.Chest);
  }
  if (id === 'nayla') {
    builders.leather.addBox(0, p.chestY - 0.02, p.chestRz * 1.06, 0.34, 0.036, 0.022, 0, 0, -0.72, B.Chest);
    // 3 chest throwing knives on diagonal strap (Sheet 5)
    for (let k = -1; k <= 1; k++) {
      builders.blade.addBox(0.03 + k * 0.026, p.chestY + 0.02 - k * 0.022, p.chestRz * 1.15, 0.014, 0.10, 0.008, 0, 0, -0.72, B.Chest);
    }
  }

  // --- D. SHOULDER PAULDRONS ---
  if (id === 'satria') {
    // Twin curved brass shoulder pauldrons (Sheet 1)
    for (const side of [-1, 1]) {
      const shBone = side > 0 ? B.ShoulderL : B.ShoulderR;
      const armBone = side > 0 ? B.UpperArmL : B.UpperArmR;
      builders.brass.addBox(side * (p.shoulderX + 0.01), shoulderY + 0.045, 0, 0.15, 0.042, 0.165, 0, 0, -side * 0.26, shBone, 0.65, armBone, 0.35);
    }
  } else if (id === 'bima') {
    // Iconic massive layered Brass Tiger-Head Pauldron on RIGHT shoulder (-X) (Sheet 4!)
    builders.brass.addLoft([
      { cx: -(p.shoulderX + 0.045), y: shoulderY - 0.09, cz: 0, rx: 0.115, rz: 0.125, v: 1.0, j0: B.UpperArmR, j1: B.ShoulderR, w0: 0.7, w1: 0.3 },
      { cx: -(p.shoulderX + 0.03), y: shoulderY + 0.01, cz: 0, rx: 0.135, rz: 0.145, v: 0.5, j0: B.UpperArmR, j1: B.ShoulderR, w0: 0.6, w1: 0.4 },
      { cx: -(p.shoulderX - 0.01), y: shoulderY + 0.085, cz: 0, rx: 0.095, rz: 0.105, v: 0.05, j0: B.ShoulderR, j1: B.Chest, w0: 0.7, w1: 0.3 },
    ], 16, true, true);
    // Layered plate tiers
    builders.brass.addBox(-(p.shoulderX + 0.06), shoulderY - 0.055, 0, 0.13, 0.036, 0.18, 0, 0, 0.32, B.UpperArmR, 0.8, B.ShoulderR, 0.2);
    builders.brass.addBox(-(p.shoulderX + 0.068), shoulderY - 0.10, 0, 0.12, 0.032, 0.165, 0, 0, 0.38, B.UpperArmR);
  } else if (id === 'nayla') {
    // Asymmetric blackened bronze layered shoulder guard on LEFT shoulder (+X) (Sheet 5!)
    builders.brass.addLoft([
      { cx: p.shoulderX + 0.025, y: shoulderY - 0.055, cz: 0, rx: 0.082, rz: 0.095, v: 1.0, j0: B.UpperArmL, j1: B.ShoulderL, w0: 0.65, w1: 0.35 },
      { cx: p.shoulderX + 0.01, y: shoulderY + 0.02, cz: 0, rx: 0.092, rz: 0.102, v: 0.45, j0: B.ShoulderL, j1: B.UpperArmL, w0: 0.6, w1: 0.4 },
      { cx: p.shoulderX - 0.02, y: shoulderY + 0.065, cz: 0, rx: 0.062, rz: 0.072, v: 0.05, j0: B.ShoulderL },
    ], 14, true, true);
  }

  // --- E. ARMS, SLEEVES, BRACERS & HANDS ---
  for (const side of [1, -1]) {
    const isLeft = side === 1;
    const jSh = isLeft ? B.ShoulderL : B.ShoulderR;
    const jUp = isLeft ? B.UpperArmL : B.UpperArmR;
    const jFo = isLeft ? B.ForearmL : B.ForearmR;
    const jHa = isLeft ? B.HandL : B.HandR;

    const sx = side * p.shoulderX;
    const ex = side * elbowX;
    const hx = side * handX;

    // Upper Arm (Bima is sleeveless muscular bare skin; others wear martial sleeves!)
    const upperBuilder = id === 'bima' ? builders.skin : builders.tunic;
    upperBuilder.addTubeAlongPoints([
      { x: sx - side * 0.02, y: shoulderY + 0.01, z: 0, r: p.armR * 1.25, j0: jSh, j1: jUp, w0: 0.45, w1: 0.55 },
      { x: sx + (ex - sx) * 0.35, y: shoulderY + (elbowY - shoulderY) * 0.35, z: 0, r: p.armR * (id === 'bima' ? 1.26 : 1.12), j0: jUp },
      { x: sx + (ex - sx) * 0.72, y: shoulderY + (elbowY - shoulderY) * 0.72, z: 0, r: p.armR * 1.06, j0: jUp, j1: jFo, w0: 0.85, w1: 0.15 },
      { x: ex, y: elbowY, z: 0, r: p.armR * 0.96, j0: jUp, j1: jFo, w0: 0.5, w1: 0.5 },
    ], 14, true);

    // Upper-arm brass/leather band matching sheets 1 & 4
    if (id === 'satria' || id === 'bima') {
      const bandBuilder = id === 'satria' ? builders.brass : builders.leather;
      bandBuilder.addTubeAlongPoints([
        { x: sx + (ex - sx) * 0.48, y: shoulderY + (elbowY - shoulderY) * 0.48, z: 0, r: p.armR * 1.22, j0: jUp },
        { x: sx + (ex - sx) * 0.62, y: shoulderY + (elbowY - shoulderY) * 0.62, z: 0, r: p.armR * 1.20, j0: jUp },
      ], 14, false);
    }

    // Forearm + Ornate Bracer (Brass for Satria/Kirana, Leather for Ki Ageng/Bima/Nayla!)
    const bracerBuilder = (id === 'satria' || id === 'kirana') ? builders.brass : builders.leather;
    const foreSkinBuilder = id === 'bima' ? builders.skin : builders.tunic;
    foreSkinBuilder.addTubeAlongPoints([
      { x: ex, y: elbowY, z: 0, r: p.armR * 0.95, j0: jFo, j1: jUp, w0: 0.65, w1: 0.35 },
      { x: ex + (hx - ex) * 0.32, y: elbowY + (handY - elbowY) * 0.32, z: 0, r: p.armR * 0.92, j0: jFo },
    ], 12, false);

    bracerBuilder.addTubeAlongPoints([
      { x: ex + (hx - ex) * 0.22, y: elbowY + (handY - elbowY) * 0.22, z: 0, r: p.armR * 1.08, j0: jFo },
      { x: ex + (hx - ex) * 0.62, y: elbowY + (handY - elbowY) * 0.62, z: 0, r: p.armR * 0.96, j0: jFo },
      { x: ex + (hx - ex) * 0.94, y: elbowY + (handY - elbowY) * 0.94, z: 0, r: p.armR * 0.84, j0: jFo, j1: jHa, w0: 0.85, w1: 0.15 },
    ], 14, true);

    // Sculpted Martial Hand / Glove (fingerless wraps for Kirana/Bima/Nayla!)
    const handBuilder = (id === 'bima' || id === 'nayla') ? builders.leather : builders.skin;
    handBuilder.addTubeAlongPoints([
      { x: hx, y: handY, z: 0.005, rx: p.armR * 0.72, ry: p.armR * 0.56, j0: jHa },
      { x: hx + side * 0.025, y: handY - 0.055, z: 0.015, rx: p.armR * 0.78, ry: p.armR * 0.54, j0: jHa },
      { x: hx + side * 0.032, y: handY - 0.095, z: 0.02, rx: p.armR * 0.62, ry: p.armR * 0.42, j0: jHa },
    ], 10, true);
    // Sculpted thumb & knuckles
    builders.skin.addBox(hx + side * 0.015, handY - 0.055, 0.032, 0.024, 0.044, 0.024, 0.3, 0, side * 0.25, jHa);
  }

  // --- F. WAIST SASH, LEATHER BELT & LAYERED BATIK KAIN SAMPIN ---
  // Wrapped Batik Waistband
  builders.batik.addLoft([
    { cx: 0, y: p.hipY - 0.04, cz: 0, rx: p.hipRx * 1.15, rz: p.hipRz * 1.16, v: 0.42, j0: B.Hips },
    { cx: 0, y: p.hipY + 0.05, cz: 0, rx: p.hipRx * 1.12, rz: p.hipRz * 1.14, v: 0.20, j0: B.Hips, j1: B.Spine, w0: 0.75, w1: 0.25 },
    { cx: 0, y: p.hipY + 0.11, cz: 0, rx: p.waistRx * 1.14, rz: p.waistRz * 1.14, v: 0.05, j0: B.Spine, j1: B.Hips, w0: 0.5, w1: 0.5 },
  ], 24, false, false);

  // Leather belt & brass buckle for Kirana, Bima, Nayla, Ki Ageng
  if (id !== 'satria') {
    builders.leather.addLoft([
      { cx: 0, y: p.hipY + 0.015, cz: 0, rx: p.hipRx * 1.19, rz: p.hipRz * 1.20, v: 0.9, j0: B.Hips },
      { cx: 0, y: p.hipY + 0.068, cz: 0, rx: p.hipRx * 1.18, rz: p.hipRz * 1.19, v: 0.1, j0: B.Hips },
    ], 22, false, false);
    builders.brass.addBox(0, p.hipY + 0.042, p.hipRz * 1.24, 0.062, 0.058, 0.024, 0, 0, 0, B.Hips);
  }

  // Wrap-around Draped Batik Kain Sampin Skirt (flared smoothly over upper thighs!)
  const sampinLen = id === 'ki_ageng' ? 0.36 : 0.33;
  builders.batik.addLoft([
    { cx: 0, y: p.hipY - sampinLen, cz: 0, rx: p.hipRx * 1.32, rz: p.hipRz * 1.34, v: 0.98, j0: B.SampinCloth, j1: B.Hips, w0: 0.85, w1: 0.15 },
    { cx: 0, y: p.hipY - sampinLen * 0.55, cz: 0, rx: p.hipRx * 1.24, rz: p.hipRz * 1.26, v: 0.55, j0: B.SampinCloth, j1: B.Hips, w0: 0.55, w1: 0.45 },
    { cx: 0, y: p.hipY - 0.01, cz: 0, rx: p.hipRx * 1.14, rz: p.hipRz * 1.15, v: 0.08, j0: B.Hips },
  ], 24, false, false);

  // Iconic Pointed Front Folded Batik Flap (seen clearly on all 5 modeling sheets!)
  const flapOffset = id === 'nayla' ? 0.04 : 0;
  builders.batik.addClothPanel(6, 6, (u, v) => {
    const widthAtV = (1 - v * 0.72) * (p.hipRx * 0.92);
    const x = flapOffset + (u - 0.5) * 2 * widthAtV;
    const y = p.hipY - 0.02 - v * (sampinLen + 0.11);
    const z = p.hipRz * (1.20 + v * 0.24) + Math.cos((u - 0.5) * Math.PI) * 0.022;
    return { x, y, z, nx: 0, ny: -0.08, nz: 1, j0: B.SampinCloth, j1: B.Hips, w0: Math.min(1, v * 1.15), w1: Math.max(0, 1 - v * 1.15) };
  });

  // --- G. TROUSERS, WRAPPED SHIN BINDINGS & FOOTWEAR ---
  for (const side of [1, -1]) {
    const isLeft = side === 1;
    const jTh = isLeft ? B.ThighL : B.ThighR;
    const jSh = isLeft ? B.ShinL : B.ShinR;
    const jFo = isLeft ? B.FootL : B.FootR;
    const lx = side * p.hipX;

    // Bloused Silat Trousers from hip to lower shin
    builders.trousers.addLoft([
      { cx: lx, y: p.ankleY + 0.21, cz: 0, rx: p.calfR * 1.05, rz: p.calfR * 1.05, v: 0.95, j0: jSh },
      { cx: lx, y: p.ankleY + 0.30, cz: 0, rx: p.calfR * 1.38, rz: p.calfR * 1.38, v: 0.76, j0: jSh },
      { cx: lx, y: p.kneeY, cz: 0.006, rx: p.thighR * 1.06, rz: p.thighR * 1.08, v: 0.52, j0: jTh, j1: jSh, w0: 0.52, w1: 0.48 },
      { cx: lx, y: (p.kneeY + p.hipY) * 0.5, cz: 0, rx: p.thighR * 1.18, rz: p.thighR * 1.18, v: 0.24, j0: jTh },
      { cx: lx * 0.85, y: p.hipY - 0.02, cz: 0, rx: p.thighR * 1.12, rz: p.thighR * 1.12, v: 0.04, j0: B.Hips, j1: jTh, w0: 0.55, w1: 0.45 },
    ], 16, false, true);

    if (id === 'ki_ageng') {
      // Ki Ageng wears loose trousers + traditional leather sandals with bare ankles/toes (Sheet 3!)
      builders.trousers.addLoft([
        { cx: lx, y: p.ankleY + 0.04, cz: 0, rx: p.calfR * 1.24, rz: p.calfR * 1.24, v: 0.98, j0: jSh },
        { cx: lx, y: p.ankleY + 0.22, cz: 0, rx: p.calfR * 1.28, rz: p.calfR * 1.28, v: 0.65, j0: jSh },
      ], 14, false, false);
      builders.skin.addBox(lx, 0.048, 0.038, 0.092, 0.048, 0.20, 0, 0, 0, jFo);
      builders.boots.addBox(lx, 0.015, 0.042, 0.104, 0.024, 0.245, 0, 0, 0, jFo);
      builders.leather.addBox(lx, 0.056, 0.055, 0.102, 0.022, 0.065, 0.2, 0, 0, jFo);
    } else {
      // Crisscrossed Leather Shin Wraps (Puttees) matching sheets 1, 2, 4, 5!
      builders.leather.addLoft([
        { cx: lx, y: p.ankleY + 0.01, cz: 0, rx: p.calfR * 0.92, rz: p.calfR * 0.95, v: 0.98, j0: jSh, j1: jFo, w0: 0.7, w1: 0.3 },
        { cx: lx, y: p.ankleY + 0.14, cz: 0, rx: p.calfR * 1.02, rz: p.calfR * 1.04, v: 0.5, j0: jSh },
        { cx: lx, y: p.ankleY + 0.26, cz: 0, rx: p.calfR * 1.12, rz: p.calfR * 1.12, v: 0.05, j0: jSh },
      ], 14, false, false);

      // Sculpted Martial Boots / Tabi Shoes
      builders.boots.addTubeAlongPoints([
        { x: lx, y: 0.044, z: -0.055, rx: 0.046, ry: 0.042, j0: jFo },
        { x: lx, y: 0.046, z: 0.035, rx: 0.052, ry: 0.044, j0: jFo },
        { x: lx, y: 0.036, z: 0.135, rx: 0.046, ry: 0.032, j0: jFo },
        { x: lx, y: 0.026, z: 0.175, rx: 0.032, ry: 0.020, j0: jFo },
      ], 12, true);
      // Sole
      builders.boots.addBox(lx, 0.012, 0.055, 0.102, 0.024, 0.245, 0, 0, 0, jFo);
    }
  }

  // --- H. SHEATHED HIP WEAPONS (matching each sheet's exact waist placement!) ---
  if (weaponType === 'keris' || weaponType === 'keris_garuda') {
    // Authentic Javanese Keris tucked diagonally across left front hip!
    const kx = p.hipX + 0.07;
    const ky = p.hipY + 0.02;
    const kz = p.hipRz * 1.24;
    // Wooden Warangka (boat crossguard) + curved pistol-grip Ukiran hilt
    builders.leather.addBox(kx, ky + 0.05, kz + 0.03, 0.11, 0.036, 0.036, 0.15, -0.3, -0.68, B.Hips);
    builders.leather.addBox(kx - 0.045, ky + 0.10, kz + 0.045, 0.04, 0.088, 0.036, 0.25, -0.25, 0.35, B.Hips);
    // Brass Pendok scabbard angling down-left
    builders.brass.addBox(kx + 0.09, ky - 0.12, kz - 0.01, 0.034, 0.34, 0.022, 0.12, -0.2, -0.58, B.Hips);
  } else if (weaponType === 'golok') {
    // Bima's heavy Parang / Golok in ornate scabbard at left hip + dagger (Sheet 4!)
    const gx = p.hipX + 0.11;
    const gy = p.hipY - 0.02;
    builders.leather.addBox(gx + 0.06, gy - 0.18, -0.02, 0.052, 0.52, 0.032, -0.42, 0.15, -0.35, B.Hips);
    builders.brass.addBox(gx + 0.12, gy - 0.39, -0.11, 0.058, 0.075, 0.038, -0.42, 0.15, -0.35, B.Hips);
    builders.leather.addBox(gx - 0.02, gy + 0.06, 0.09, 0.042, 0.14, 0.04, -0.42, 0.15, -0.35, B.Hips);
  } else {
    // Kirana & Nayla: Twin crossed Karambit curved sheaths at rear waist! (Sheets 2 & 5!)
    for (const side of [-1, 1]) {
      builders.leather.addBox(side * 0.075, p.hipY - 0.02, -p.hipRz * 1.24, 0.038, 0.24, 0.026, 0.1, 0, side * 0.95, B.Hips);
      builders.brass.addBox(side * 0.15, p.hipY - 0.07, -p.hipRz * 1.26, 0.034, 0.055, 0.028, 0.1, 0, side * 0.95, B.Hips);
    }
  }

  // 4. Assemble Main Skinned Character Mesh with primitives per material
  const charMesh = doc.createMesh(`${id}_body`);
  const matPairs = [
    ['face', matFace],
    ['skin', matSkin],
    ['hair', matHair],
    ['tunic', matTunic],
    ['batik', matBatik],
    ['brass', matBrass],
    ['leather', matLeather],
    ['trousers', matTrousers],
    ['boots', matBoots],
    ['blade', matBlade],
    ['ivory', matIvory],
  ];

  for (const [key, mat] of matPairs) {
    const b = builders[key];
    if (b.indices.length === 0) continue;
    const prim = doc.createPrimitive()
      .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(b.positions)).setBuffer(buffer))
      .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(b.normals)).setBuffer(buffer))
      .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(b.uvs)).setBuffer(buffer))
      .setAttribute('JOINTS_0', doc.createAccessor().setType('VEC4').setArray(new Uint16Array(b.joints)).setBuffer(buffer))
      .setAttribute('WEIGHTS_0', doc.createAccessor().setType('VEC4').setArray(new Float32Array(b.weights)).setBuffer(buffer))
      .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(b.indices)).setBuffer(buffer))
      .setMaterial(mat);
    charMesh.addPrimitive(prim);
  }

  // 5. Build Drawable Rigid Signature Weapon Mesh(es) parented to WeaponAnchorR (and WeaponAnchorL for dual Karambits)!
  const addRigidWeaponMesh = (meshName, targetJoint, type) => {
    const bladeB = new SkinnedGeometryBuilder();
    const hiltB = new SkinnedGeometryBuilder();
    const guardB = new SkinnedGeometryBuilder();

    if (type === 'keris' || type === 'keris_garuda') {
      // Sculpted wavy 7-luk Keris Pusaka!
      hiltB.addBox(0, -0.05, 0, 0.032, 0.11, 0.032, 0.25, 0, 0, 0);
      guardB.addBox(0, 0.02, 0, 0.085, 0.028, 0.024, 0, 0, 0.18, 0);
      const pts = [];
      for (let i = 0; i <= 10; i++) {
        const t = i / 10;
        const wave = Math.sin(t * Math.PI * 5) * 0.018 * (1 - t * 0.4);
        pts.push({ x: wave, y: 0.03 + t * 0.46, z: 0, rx: 0.026 * (1 - t * 0.85), ry: 0.006 * (1 - t * 0.6), j0: 0 });
      }
      bladeB.addTubeAlongPoints(pts, 6, true);
    } else if (type === 'golok') {
      // Heavy curved Golok / Parang Harimau machete!
      hiltB.addBox(0, -0.07, 0, 0.038, 0.15, 0.038, 0, 0, 0, 0);
      guardB.addBox(0, 0.01, 0, 0.068, 0.024, 0.042, 0, 0, 0, 0);
      const pts = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        const curve = Math.pow(t, 1.8) * 0.075;
        const width = 0.038 + Math.sin(t * Math.PI * 0.85) * 0.024 * (1 - t * 0.5);
        pts.push({ x: 0, y: 0.02 + t * 0.58, z: curve, rx: 0.007, ry: width, j0: 0 });
      }
      bladeB.addTubeAlongPoints(pts, 6, true);
    } else {
      // Curved claw Karambit with finger-retention ring!
      hiltB.addTubeAlongPoints([
        { x: 0, y: -0.06, z: -0.02, r: 0.016, j0: 0 },
        { x: 0, y: 0.01, z: 0.0, r: 0.018, j0: 0 },
      ], 8, true);
      guardB.addLoft([
        { cx: 0, y: -0.085, cz: -0.02, rx: 0.024, rz: 0.024, v: 0, j0: 0 },
        { cx: 0, y: -0.065, cz: -0.02, rx: 0.024, rz: 0.024, v: 1, j0: 0 },
      ], 10, false, false);
      const pts = [];
      for (let i = 0; i <= 8; i++) {
        const t = i / 8;
        const ang = t * Math.PI * 0.72;
        pts.push({
          x: 0,
          y: 0.02 + Math.sin(ang) * 0.19,
          z: 0.01 + (1 - Math.cos(ang)) * 0.17,
          rx: 0.005,
          ry: 0.022 * (1 - t * 0.82),
          j0: 0,
        });
      }
      bladeB.addTubeAlongPoints(pts, 6, true);
    }

    const wMesh = doc.createMesh(meshName);
    for (const [b, mat] of [[bladeB, matBlade], [hiltB, matLeather], [guardB, matBrass]]) {
      if (b.indices.length === 0) continue;
      wMesh.addPrimitive(
        doc.createPrimitive()
          .setAttribute('POSITION', doc.createAccessor().setType('VEC3').setArray(new Float32Array(b.positions)).setBuffer(buffer))
          .setAttribute('NORMAL', doc.createAccessor().setType('VEC3').setArray(new Float32Array(b.normals)).setBuffer(buffer))
          .setAttribute('TEXCOORD_0', doc.createAccessor().setType('VEC2').setArray(new Float32Array(b.uvs)).setBuffer(buffer))
          .setIndices(doc.createAccessor().setType('SCALAR').setArray(new Uint16Array(b.indices)).setBuffer(buffer))
          .setMaterial(mat)
      );
    }
    const wNode = doc.createNode(meshName).setMesh(wMesh);
    targetJoint.addChild(wNode);
  };

  addRigidWeaponMesh('WeaponDrawnR', jointNodes.WeaponAnchorR, weaponType);
  if (weaponType === 'karambit_dual' || weaponType === 'karambit_stealth') {
    addRigidWeaponMesh('WeaponDrawnL', jointNodes.WeaponAnchorL, weaponType);
  }

  // 6. Embed all 24 Skeletal Animation Clips!
  const animCatalog = createAnimationCatalog(p.hipY);
  const hipRestY = p.hipY;

  for (const [clipName, clipDef] of Object.entries(animCatalog)) {
    const anim = doc.createAnimation(clipName);
    const times = new Float32Array(clipDef.frames.map((f) => f.t));
    const timeAcc = doc.createAccessor(`${clipName}_t`).setType('SCALAR').setArray(times).setBuffer(buffer);

    // Hip translation track
    const hipTrans = new Float32Array(clipDef.frames.length * 3);
    clipDef.frames.forEach((f, idx) => {
      const off = f.pose.hipOffset ?? [0, 0, 0];
      hipTrans[idx * 3 + 0] = off[0];
      hipTrans[idx * 3 + 1] = hipRestY + off[1];
      hipTrans[idx * 3 + 2] = off[2];
    });
    const hipTransAcc = doc.createAccessor(`${clipName}_hips_T`).setType('VEC3').setArray(hipTrans).setBuffer(buffer);
    const hipTransSampler = doc.createAnimationSampler().setInput(timeAcc).setOutput(hipTransAcc).setInterpolation('LINEAR');
    anim.addSampler(hipTransSampler);
    anim.addChannel(doc.createAnimationChannel().setTargetNode(jointNodes.Hips).setTargetPath('translation').setSampler(hipTransSampler));

    // Rotation tracks for animated bones
    for (const boneName of BONE_NAMES) {
      if (boneName === 'Root' || boneName === 'WeaponAnchorL' || boneName === 'WeaponAnchorR') continue;
      const hasAny = clipDef.frames.some((f) => f.pose[boneName]);
      if (!hasAny) continue;

      const quats = new Float32Array(clipDef.frames.length * 4);
      clipDef.frames.forEach((f, idx) => {
        const deg = f.pose[boneName] ?? [0, 0, 0];
        const q = eulerDeg(deg[0], deg[1], deg[2]);
        quats[idx * 4 + 0] = q[0];
        quats[idx * 4 + 1] = q[1];
        quats[idx * 4 + 2] = q[2];
        quats[idx * 4 + 3] = q[3];
      });
      const qAcc = doc.createAccessor(`${clipName}_${boneName}_R`).setType('VEC4').setArray(quats).setBuffer(buffer);
      const qSampler = doc.createAnimationSampler().setInput(timeAcc).setOutput(qAcc).setInterpolation('LINEAR');
      anim.addSampler(qSampler);
      anim.addChannel(doc.createAnimationChannel().setTargetNode(jointNodes[boneName]).setTargetPath('rotation').setSampler(qSampler));
    }
  }

  // 7. Assemble Scene Root
  const meshNode = doc.createNode(`${id}_mesh`).setMesh(charMesh).setSkin(skin);
  const sceneRoot = doc.createNode(`${id}_root`).addChild(jointNodes.Root).addChild(meshNode);
  doc.createScene(`${id}_scene`).addChild(sceneRoot);

  return doc;
}
