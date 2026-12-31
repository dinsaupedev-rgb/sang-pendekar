import sharp from 'sharp';
import { NodeBasisEncoder } from 'ktx2-encoder';

let sharedEncoder = null;

async function getBasisEncoder() {
  if (!sharedEncoder) {
    sharedEncoder = new NodeBasisEncoder();
    await sharedEncoder.init();
  }
  return sharedEncoder;
}

export function hexToRgb(hex) {
  const clean = hex.replace('#', '');
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function clampByte(v) {
  return v < 0 ? 0 : v > 255 ? 255 : Math.round(v);
}

function lerp(a, b, t) {
  return a + (b - a) * t;
}

function fract(x) {
  return x - Math.floor(x);
}

function hash2(x, y) {
  return fract(Math.sin(x * 127.1 + y * 311.7) * 43758.5453123);
}

function valueNoise(x, y) {
  const ix = Math.floor(x);
  const iy = Math.floor(y);
  const fx = x - ix;
  const fy = y - iy;
  const ux = fx * fx * (3 - 2 * fx);
  const uy = fy * fy * (3 - 2 * fy);
  const a = hash2(ix, iy);
  const b = hash2(ix + 1, iy);
  const c = hash2(ix, iy + 1);
  const d = hash2(ix + 1, iy + 1);
  return lerp(lerp(a, b, ux), lerp(c, d, ux), uy);
}

function fbm(x, y, octaves = 4) {
  let sum = 0;
  let amp = 0.5;
  let freq = 1;
  for (let i = 0; i < octaves; i++) {
    sum += amp * valueNoise(x * freq, y * freq);
    freq *= 2.02;
    amp *= 0.5;
  }
  return sum;
}

/**
 * Encodes a raw RGBA Uint8Array into a genuine mipmapped Basis Universal KTX2 texture
 * ready for Three.js KTX2Loader + KHR_texture_basisu.
 */
export async function encodeRgbaToKtx2(rgba, width, height, { isNormal = false, isUASTC = true } = {}) {
  const encoder = await getBasisEncoder();
  const ktx2 = await encoder.encode(rgba, {
    isUASTC,
    isNormalMap: isNormal,
    isYFlip: false,
    generateMipmap: true,
    isPerceptual: !isNormal,
    isSRGB: !isNormal,
    uastcLevel: 1,
    qualityLevel: 140,
    imageDecoder: async (buf) => ({ width, height, data: buf }),
  });
  return new Uint8Array(ktx2);
}

/**
 * Builds a tangent-space normal map RGBA buffer from a grayscale height field (0..1).
 */
export function heightToNormalRgba(heightField, width, height, strength = 2.0) {
  const out = new Uint8Array(width * height * 4);
  for (let y = 0; y < height; y++) {
    const ym = (y - 1 + height) % height;
    const yp = (y + 1) % height;
    for (let x = 0; x < width; x++) {
      const xm = (x - 1 + width) % width;
      const xp = (x + 1) % width;
      const dx = (heightField[y * width + xp] - heightField[y * width + xm]) * strength;
      const dy = (heightField[yp * width + x] - heightField[ym * width + x]) * strength;
      let nx = -dx;
      let ny = -dy;
      let nz = 1.0;
      const len = Math.hypot(nx, ny, nz) || 1;
      nx /= len;
      ny /= len;
      nz /= len;
      const idx = (y * width + x) * 4;
      out[idx] = clampByte((nx * 0.5 + 0.5) * 255);
      out[idx + 1] = clampByte((ny * 0.5 + 0.5) * 255);
      out[idx + 2] = clampByte((nz * 0.5 + 0.5) * 255);
      out[idx + 3] = 255;
    }
  }
  return out;
}

/**
 * Authentic Nusantara Batik PBR texture generator tailored to each fighter's modeling sheet.
 */
export async function createBatikKtx2Set(fighterId, palette, size = 256) {
  const c1 = hexToRgb(palette.batikPrimary);
  const c2 = hexToRgb(palette.batikSecondary);
  const gold = hexToRgb(palette.batikAccent);

  const rgba = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const weave = 0.06 * Math.sin(x * 1.4) * Math.sin(y * 1.4);
      let motif = 0;
      let goldLine = 0;

      if (fighterId === 'satria') {
        // Diagonal Javanese Parang + flame scroll motif
        const diag = (u * 5 + v * 5);
        const wave = Math.sin(diag * Math.PI * 2 + Math.sin(v * Math.PI * 10) * 0.8);
        const petal = Math.cos((u * 6 - v * 6) * Math.PI * 2) * Math.sin((u * 6 + v * 6) * Math.PI * 2);
        motif = wave * 0.5 + 0.5;
        goldLine = Math.pow(Math.max(0, 1 - Math.abs(wave) * 3.8), 2) * 0.85 + (petal > 0.72 ? 0.9 : 0);
      } else if (fighterId === 'kirana') {
        // Crisp Crimson & Gold Diamond Songket / Kawung lattice
        const gx = fract(u * 8) - 0.5;
        const gy = fract(v * 8) - 0.5;
        const diamond = Math.abs(gx) + Math.abs(gy);
        const innerStar = Math.hypot(gx, gy);
        motif = diamond < 0.42 ? 0.85 : 0.2;
        goldLine =
          (Math.abs(diamond - 0.42) < 0.055 ? 0.95 : 0) +
          (Math.abs(diamond - 0.24) < 0.04 ? 0.75 : 0) +
          (innerStar < 0.085 ? 1.0 : 0);
      } else if (fighterId === 'ki_ageng') {
        // Deep Emerald & Gold Sacred Mandala / Kawung Batik
        const gx = fract(u * 6) - 0.5;
        const gy = fract(v * 6) - 0.5;
        const r = Math.hypot(gx, gy);
        const ang = Math.atan2(gy, gx);
        const lotus = Math.cos(ang * 8) * 0.07 + 0.34;
        motif = r < lotus ? 0.8 : 0.15;
        goldLine =
          (Math.abs(r - lotus) < 0.04 ? 0.95 : 0) +
          (Math.abs(r - 0.16) < 0.03 ? 0.85 : 0) +
          (Math.abs(Math.abs(gx) + Math.abs(gy) - 0.5) < 0.035 ? 0.8 : 0);
      } else if (fighterId === 'bima') {
        // Maroon & Gold Harimau (Tiger-stripe + rosette + gold bottom hem)
        const gx = fract(u * 7) - 0.5;
        const gy = fract(v * 7) - 0.5;
        const d = Math.abs(gx) + Math.abs(gy);
        const stripes = Math.sin((u * 14 + Math.sin(v * 18) * 0.35) * Math.PI);
        motif = d < 0.38 ? 0.82 : stripes > 0.2 ? 0.45 : 0.15;
        goldLine = (Math.abs(d - 0.36) < 0.045 ? 0.9 : 0) + (Math.hypot(gx, gy) < 0.09 ? 0.95 : 0);
        // Ornamental golden hem border near bottom
        if (v > 0.84 && v < 0.94) {
          goldLine = Math.max(goldLine, 0.55 + 0.45 * Math.sin(u * Math.PI * 32));
        }
      } else {
        // Nayla: Dark Indigo Nocturnal subtle batik
        const gx = fract(u * 7) - 0.5;
        const gy = fract(v * 7) - 0.5;
        const swirl = fbm(u * 10, v * 10, 3);
        const filigree = Math.abs(Math.sin((u * 10 + swirl * 1.4) * Math.PI));
        motif = swirl * 0.7 + 0.15;
        goldLine = (filigree < 0.12 ? 0.55 : 0) + (Math.abs(Math.abs(gx) + Math.abs(gy) - 0.44) < 0.025 ? 0.45 : 0);
      }

      // Hem border accent along v=0.92..0.98
      if (v > 0.91 && v < 0.97) {
        goldLine = Math.max(goldLine, 0.72);
      }

      const grain = (fbm(u * 28, v * 28, 2) - 0.5) * 0.12;
      const mixT = Math.min(1, Math.max(0, motif + grain));
      const gT = Math.min(1, Math.max(0, goldLine));

      let r = lerp(c2[0], c1[0], mixT);
      let g = lerp(c2[1], c1[1], mixT);
      let b = lerp(c2[2], c1[2], mixT);

      r = lerp(r, gold[0], gT) + weave * 255;
      g = lerp(g, gold[1], gT) + weave * 255;
      b = lerp(b, gold[2], gT) + weave * 255;

      const idx = (y * size + x) * 4;
      rgba[idx] = clampByte(r);
      rgba[idx + 1] = clampByte(g);
      rgba[idx + 2] = clampByte(b);
      rgba[idx + 3] = 255;
      height[y * size + x] = 0.5 + weave * 1.6 + gT * 0.25 + grain;
    }
  }

  const normalRgba = heightToNormalRgba(height, size, size, 2.2);
  const [baseColorKtx2, normalKtx2] = await Promise.all([
    encodeRgbaToKtx2(rgba, size, size, { isNormal: false }),
    encodeRgbaToKtx2(normalRgba, size, size, { isNormal: true }),
  ]);

  return { baseColorKtx2, normalKtx2 };
}

/**
 * Heavy Martial Arts Cotton Tunic with gold lapel trims, woven texture, chest emblem,
 * and back motifs (Kirana's Garuda, Bima's Tiger, Ki Ageng's collar filigree).
 */
export async function createTunicKtx2Set(fighterId, palette, size = 256) {
  const base = hexToRgb(palette.tunic);
  const trim = hexToRgb(palette.tunicTrim);
  const brass = hexToRgb(palette.brass);
  const rgba = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      // Cylindrical wrap: u=0.5 is front chest, u=0 / u=1 is center back
      const fabricWeave = 0.04 * (Math.sin(x * 1.9) * Math.cos(y * 1.9));
      const foldNoise = (fbm(u * 14, v * 14, 3) - 0.5) * 0.14;

      let r = base[0] * (1 + foldNoise + fabricWeave);
      let g = base[1] * (1 + foldNoise + fabricWeave);
      let b = base[2] * (1 + foldNoise + fabricWeave);
      let h = 0.5 + fabricWeave * 2.0 + foldNoise * 0.8;

      // Collar trim near top (v < 0.14)
      if (v < 0.12) {
        const collarGold = v > 0.08 ? 0.9 : 0.35;
        r = lerp(r, trim[0], collarGold);
        g = lerp(g, trim[1], collarGold);
        b = lerp(b, trim[2], collarGold);
        h += 0.18 * collarGold;
      }

      // Front V-lapel or asymmetric placket around u = 0.5
      const frontDx = u - 0.5;
      if (fighterId === 'satria') {
        // Authentic traditional Pencak Silat cross-over V-lapel (right lapel overlapping left cleanly to waist)
        const overlapV = Math.min(v, 0.78);
        const leftLapel = Math.abs(frontDx + (0.12 - overlapV * 0.17));
        const rightLapel = Math.abs(frontDx - (0.12 - overlapV * 0.17));
        const showLeft = leftLapel < 0.018 && v < 0.64;
        const showRight = rightLapel < 0.020 && v < 0.86;
        if (showLeft || showRight) {
          r = lerp(r, trim[0], 0.92);
          g = lerp(g, trim[1], 0.92);
          b = lerp(b, trim[2], 0.92);
          h += 0.24;
        }
      } else if (fighterId === 'kirana') {
        // Asymmetric mandarin placket with brass buttons
        const seam = Math.abs(frontDx - 0.08);
        if (seam < 0.015 && v > 0.12 && v < 0.85) {
          r = lerp(r, trim[0], 0.85);
          g = lerp(g, trim[1], 0.85);
          b = lerp(b, trim[2], 0.85);
          h += 0.2;
        }
        // Brass buttons along placket
        for (let bi = 0; bi < 4; bi++) {
          const bv = 0.22 + bi * 0.16;
          if (Math.hypot(frontDx - 0.08, v - bv) < 0.016) {
            r = brass[0]; g = brass[1]; b = brass[2]; h += 0.35;
          }
        }
      } else if (fighterId === 'ki_ageng') {
        // Ornate gold shoulder/collar yoke embroidery + central frog closures
        if (v < 0.22 && Math.sin(u * Math.PI * 24) * Math.sin(v * Math.PI * 16) > 0.25) {
          r = lerp(r, trim[0], 0.78);
          g = lerp(g, trim[1], 0.78);
          b = lerp(b, trim[2], 0.78);
          h += 0.15;
        }
        if (Math.abs(frontDx) < 0.012 && v > 0.15 && v < 0.82) {
          r = lerp(r, trim[0], 0.65); g = lerp(g, trim[1], 0.65); b = lerp(b, trim[2], 0.65);
        }
      }

      // Left-chest IPSI / Silat crest emblem around u = 0.61, v = 0.34
      const crestDist = Math.hypot((u - 0.61) * 1.4, v - 0.34);
      if (crestDist < 0.052) {
        const ring = crestDist > 0.036;
        const cCol = ring ? brass : hexToRgb(palette.batikPrimary);
        r = lerp(r, cCol[0], 0.92);
        g = lerp(g, cCol[1], 0.92);
        b = lerp(b, cCol[2], 0.92);
        h += 0.28;
      }

      // Back emblem near u=0 or u=1 (center back)
      const backDx = u > 0.5 ? 1 - u : u;
      if ((fighterId === 'kirana' || fighterId === 'bima' || fighterId === 'nayla') && backDx < 0.16 && v > 0.22 && v < 0.66) {
        const bx = backDx / 0.16;
        const by = (v - 0.44) / 0.22;
        const wing = Math.sin(bx * 12) * Math.cos(by * 10);
        const silhouette = Math.hypot(bx * 0.9, by * 1.1);
        if (silhouette < 0.92 && wing > -0.15) {
          const strength = fighterId === 'nayla' ? 0.35 : 0.82;
          r = lerp(r, trim[0], strength);
          g = lerp(g, trim[1], strength);
          b = lerp(b, trim[2], strength);
          h += 0.2 * strength;
        }
      }

      const idx = (y * size + x) * 4;
      rgba[idx] = clampByte(r);
      rgba[idx + 1] = clampByte(g);
      rgba[idx + 2] = clampByte(b);
      rgba[idx + 3] = 255;
      height[y * size + x] = h;
    }
  }

  const normalRgba = heightToNormalRgba(height, size, size, 1.8);
  const [baseColorKtx2, normalKtx2] = await Promise.all([
    encodeRgbaToKtx2(rgba, size, size, { isNormal: false }),
    encodeRgbaToKtx2(normalRgba, size, size, { isNormal: true }),
  ]);
  return { baseColorKtx2, normalKtx2 };
}

/**
 * Embossed Antique Brass & Carved Leather texture for pauldrons, bracers, belts, and blades.
 */
export async function createArmorKtx2Set(hexColor, isMetal = true, size = 128) {
  const col = hexToRgb(hexColor);
  const rgba = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      const n = fbm(u * 12, v * 12, 3);
      // Javanese Ukiran filigree scrollwork
      const scroll = Math.sin(u * Math.PI * 10 + Math.sin(v * Math.PI * 8) * 1.1) * Math.cos(v * Math.PI * 6);
      const border = (v < 0.1 || v > 0.9 || u < 0.08 || u > 0.92) ? 0.35 : 0;
      const patina = isMetal ? (0.78 + n * 0.35 + scroll * 0.16 + border * 0.25) : (0.72 + n * 0.32 + scroll * 0.12);

      const idx = (y * size + x) * 4;
      rgba[idx] = clampByte(col[0] * patina);
      rgba[idx + 1] = clampByte(col[1] * patina);
      rgba[idx + 2] = clampByte(col[2] * patina);
      rgba[idx + 3] = 255;
      height[y * size + x] = 0.5 + scroll * 0.25 + border + (n - 0.5) * 0.2;
    }
  }

  const normalRgba = heightToNormalRgba(height, size, size, isMetal ? 2.4 : 2.0);
  const [baseColorKtx2, normalKtx2] = await Promise.all([
    encodeRgbaToKtx2(rgba, size, size, { isNormal: false }),
    encodeRgbaToKtx2(normalRgba, size, size, { isNormal: true }),
  ]);
  return { baseColorKtx2, normalKtx2 };
}

/**
 * Portrait crop boxes verified against the 1344x756 uploaded character sheets.
 */
export const PORTRAIT_CROPS = {
  satria: { sheetIndex: 1, left: 1154, top: 55, width: 162, height: 192 },
  kirana: { sheetIndex: 2, left: 1146, top: 68, width: 172, height: 192 },
  ki_ageng: { sheetIndex: 3, left: 1118, top: 40, width: 188, height: 212 },
  bima: { sheetIndex: 4, left: 1146, top: 26, width: 170, height: 172 },
  nayla: { sheetIndex: 5, left: 1148, top: 76, width: 168, height: 182 },
};

/**
 * Extracts crisp portrait webp from the user's uploaded modeling sheet AND creates a
 * seamless cylindrical UV-mapped 3D head texture with the real face likeness projected on the front!
 */
export async function extractPortraitAndFaceKtx2(uploadDir, fighterId, palette, outPortraitPath) {
  const crop = PORTRAIT_CROPS[fighterId];
  const srcPath = `${uploadDir}/pencak-silat-char-model-${crop.sheetIndex}.webp`;

  // 1. Export clean high-res portrait for Character Select & HUD
  await sharp(srcPath)
    .extract({ left: crop.left, top: crop.top, width: crop.width, height: crop.height })
    .resize(320, 360, { fit: 'cover', position: 'centre' })
    .sharpen({ sigma: 0.7 })
    .webp({ quality: 90 })
    .toFile(outPortraitPath);

  // 2. Extract tight face region (eyes, nose, mouth, jawline) for the 3D head front hemisphere
  const faceW = 128;
  const faceH = 144;
  const innerLeft = crop.left + Math.round(crop.width * 0.16);
  const innerTop = crop.top + Math.round(crop.height * 0.15);
  const innerW = Math.round(crop.width * 0.68);
  const innerH = Math.round(crop.height * 0.72);

  const faceBuf = await sharp(srcPath)
    .extract({ left: innerLeft, top: innerTop, width: innerW, height: innerH })
    .resize(faceW, faceH, { fit: 'cover', position: 'centre' })
    .ensureAlpha()
    .raw()
    .toBuffer();

  // 3. Paint full 256x256 cylindrical head texture: skin + hair at top/back + seamless face blend at front (u=0.5)
  const texSize = 256;
  const skin = hexToRgb(palette.skin);
  const hair = hexToRgb(palette.hair);
  const rgba = new Uint8Array(texSize * texSize * 4);

  for (let y = 0; y < texSize; y++) {
    const v = y / texSize; // 0 = crown of head, 1 = bottom of chin/neck
    for (let x = 0; x < texSize; x++) {
      const u = x / texSize; // 0.5 = front center of face, 0/1 = back of skull
      const backDist = Math.abs(u - 0.5) * 2; // 0 at front center, 1 at back

      // Base skin with subtle organic pore noise
      const n = (fbm(u * 24, v * 24, 2) - 0.5) * 14;
      let r = skin[0] + n;
      let g = skin[1] + n * 0.85;
      let b = skin[2] + n * 0.75;

      // Hair coverage on crown & back/sides
      const hairLine = backDist < 0.42 ? 0.25 : lerp(0.25, 0.76, (backDist - 0.42) / 0.58);
      if (v < hairLine) {
        const edge = Math.min(1, (hairLine - v) * 16);
        const strand = (fbm(u * 48, v * 12, 2) - 0.5) * 22;
        r = lerp(r, hair[0] + strand, edge);
        g = lerp(g, hair[1] + strand, edge);
        b = lerp(b, hair[2] + strand, edge);
      }

      // Blend extracted portrait face onto front region u in [0.29..0.71], v in [0.16..0.88]
      const fu = (u - 0.29) / 0.42;
      const fv = (v - 0.16) / 0.72;
      if (fu >= 0 && fu <= 1 && fv >= 0 && fv <= 1) {
        const fx = Math.min(faceW - 1, Math.floor(fu * faceW));
        const fy = Math.min(faceH - 1, Math.floor(fv * faceH));
        const fIdx = (fy * faceW + fx) * 4;

        // Smooth elliptical feather mask so portrait melts naturally into 3D skin/hair
        const dx = (fu - 0.5) * 2;
        const dy = (fv - 0.5) * 2;
        const radial = Math.hypot(dx * 1.15, dy * 1.05);
        const mask = Math.max(0, Math.min(1, 1 - Math.max(0, (radial - 0.58) / 0.38)));
        const smoothMask = mask * mask * (3 - 2 * mask);

        r = lerp(r, faceBuf[fIdx], smoothMask);
        g = lerp(g, faceBuf[fIdx + 1], smoothMask);
        b = lerp(b, faceBuf[fIdx + 2], smoothMask);
      }

      const idx = (y * texSize + x) * 4;
      rgba[idx] = clampByte(r);
      rgba[idx + 1] = clampByte(g);
      rgba[idx + 2] = clampByte(b);
      rgba[idx + 3] = 255;
    }
  }

  return encodeRgbaToKtx2(rgba, texSize, texSize, { isNormal: false });
}

/**
 * Generates stage architectural PBR textures (Carved Stone, Teak Wood, Bamboo) encoded as KTX2.
 */
export async function createStageMaterialKtx2(kind, hexBase, hexAccent, size = 256) {
  const c1 = hexToRgb(hexBase);
  const c2 = hexToRgb(hexAccent);
  const rgba = new Uint8Array(size * size * 4);
  const height = new Float32Array(size * size);

  for (let y = 0; y < size; y++) {
    const v = y / size;
    for (let x = 0; x < size; x++) {
      const u = x / size;
      let mixT = 0.5;
      let h = 0.5;

      if (kind === 'stone') {
        const n = fbm(u * 10, v * 10, 4);
        const brickRow = Math.floor(v * 6);
        const bx = fract(u * 3 + (brickRow % 2) * 0.5);
        const by = fract(v * 6);
        const mortar = (bx < 0.045 || bx > 0.955 || by < 0.06 || by > 0.94) ? 1 : 0;
        const carving = Math.sin(u * Math.PI * 12) * Math.sin(v * Math.PI * 12) * 0.1;
        mixT = mortar ? 0.08 : Math.min(1, Math.max(0, n * 0.75 + 0.2 + carving));
        h = mortar ? 0.15 : 0.65 + n * 0.25 + carving;
      } else if (kind === 'teak') {
        const grain = fbm(u * 4, v * 28, 3);
        const rings = Math.sin((u * 14 + grain * 2.5) * Math.PI) * 0.5 + 0.5;
        const relief = (v < 0.14 || v > 0.86) ? Math.sin(u * Math.PI * 16) * 0.4 + 0.5 : 0;
        mixT = rings * 0.55 + grain * 0.3 + relief * 0.25;
        h = 0.5 + rings * 0.18 + relief * 0.35;
      } else if (kind === 'bamboo') {
        const node = Math.abs(fract(v * 4) - 0.5) < 0.045 ? 1 : 0;
        const streak = fbm(u * 26, v * 4, 2);
        mixT = node ? 0.15 : 0.45 + streak * 0.45;
        h = node ? 0.9 : 0.5 + streak * 0.1;
      } else {
        // Noise / detail KTX2
        const n = fbm(u * 8, v * 8, 4);
        mixT = n;
        h = n;
      }

      const idx = (y * size + x) * 4;
      rgba[idx] = clampByte(lerp(c2[0], c1[0], mixT));
      rgba[idx + 1] = clampByte(lerp(c2[1], c1[1], mixT));
      rgba[idx + 2] = clampByte(lerp(c2[2], c1[2], mixT));
      rgba[idx + 3] = 255;
      height[y * size + x] = h;
    }
  }

  const normalRgba = heightToNormalRgba(height, size, size, 2.2);
  const [baseColorKtx2, normalKtx2] = await Promise.all([
    encodeRgbaToKtx2(rgba, size, size, { isNormal: false }),
    encodeRgbaToKtx2(normalRgba, size, size, { isNormal: true }),
  ]);
  return { baseColorKtx2, normalKtx2 };
}
