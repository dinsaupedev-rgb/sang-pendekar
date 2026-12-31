import * as THREE from 'three/webgpu';
import {
  abs,
  clamp,
  color,
  cos,
  dot,
  float,
  Fn,
  length,
  max,
  mix,
  normalView,
  positionLocal,
  positionViewDirection,
  positionWorld,
  pow,
  sin,
  smoothstep,
  texture,
  time,
  uniform,
  uv,
  vec3,
} from 'three/tsl';

export interface FighterShaderUniforms {
  hitFlash: ReturnType<typeof uniform<'float'>>;
  guardFlash: ReturnType<typeof uniform<'float'>>;
  rageIntensity: ReturnType<typeof uniform<'float'>>;
}

/**
 * Upgrades a loaded GLB MeshStandardMaterial (preserving KTX2 albedo & normal maps)
 * into a WebGPU/TSL MeshStandardNodeMaterial with rim lighting, hit-flash, guard shimmer,
 * and animated rising Nusantara Rage Aura waves.
 */
export function upgradeFighterMaterialWithTSL(
  source: THREE.MeshStandardMaterial,
  auraHex: string,
  emissiveHex: string,
  sharedUniforms: FighterShaderUniforms
): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({
    name: `${source.name}_tsl`,
    color: source.color.clone(),
    map: source.map,
    normalMap: source.normalMap,
    roughness: source.roughness,
    metalness: source.metalness,
    side: source.side,
  });

  const auraCol = color(auraHex);
  const flashCol = color(emissiveHex);
  const rimTint = color('#f3c57a');
  const guardCol = color('#68d8ff');

  const computeEmissive = Fn(() => {
    const ndotv = clamp(dot(normalView, positionViewDirection), 0.0, 1.0);
    const fresnel = pow(float(1.0).sub(ndotv), 3.0);

    // Subtle warm golden hero rim so fighters stay readable in dark arenas
    const heroRim = rimTint.mul(fresnel).mul(0.24);

    // Rising energy veins when in Rage / Jurus Pamungkas
    const wave = sin(positionWorld.y.mul(12.0).sub(time.mul(9.5))).mul(0.5).add(0.5);
    const wave2 = cos(positionWorld.x.mul(9.0).add(positionWorld.z.mul(9.0)).add(time.mul(6.0))).mul(0.5).add(0.5);
    const rageGlow = auraCol
      .mul(fresnel.mul(1.8).add(wave.mul(wave2).mul(0.65)))
      .mul(sharedUniforms.rageIntensity);

    // Crisp hit-flash & block deflection flash
    const hitGlow = mix(flashCol, vec3(1.0, 0.96, 0.88), 0.55).mul(sharedUniforms.hitFlash.mul(1.45));
    const guardGlow = guardCol.mul(fresnel.mul(1.5).add(0.35)).mul(sharedUniforms.guardFlash);

    return heroRim.add(rageGlow).add(hitGlow).add(guardGlow);
  });

  mat.emissiveNode = computeEmissive();
  return mat;
}

export function createFighterUniformSet(): FighterShaderUniforms {
  return {
    hitFlash: uniform(0.0),
    guardFlash: uniform(0.0),
    rageIntensity: uniform(0.0),
  };
}

/**
 * TSL Shader for Nusantara Arena Courtyard Floor:
 * Combines KTX2 stone texture, concentric inlaid brass Gelanggang fighting ring markings,
 * and procedural rain-wet puddle roughness variation.
 */
export function createArenaFloorTSLMaterial(opts: {
  baseColor: string;
  accentColor: string;
  wetness: number;
  albedoMap?: THREE.Texture | null;
  normalMap?: THREE.Texture | null;
  arenaRadius: number;
}): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({
    roughness: 0.72,
    metalness: 0.14,
  });

  if (opts.normalMap) {
    mat.normalMap = opts.normalMap;
    mat.normalScale = new THREE.Vector2(0.85, 0.85);
  }

  const baseCol = color(opts.baseColor);
  const accentCol = color(opts.accentColor);
  const brassCol = color('#cfa14c');
  const radius = float(opts.arenaRadius);
  const wetnessU = float(opts.wetness);

  const floorColorFn = Fn(() => {
    const dist = length(positionWorld.xz);
    const tiledUv = positionWorld.xz.mul(0.24);
    const stoneSample = opts.albedoMap ? texture(opts.albedoMap, tiledUv).rgb : vec3(0.55, 0.52, 0.48);

    // Subtle tile seam grid
    const gridX = smoothstep(0.95, 0.99, abs(sin(positionWorld.x.mul(1.9))));
    const gridZ = smoothstep(0.95, 0.99, abs(sin(positionWorld.z.mul(1.9))));
    const grout = max(gridX, gridZ).mul(0.25);

    let col = mix(baseCol, accentCol, stoneSample.r.mul(0.65)).mul(float(1.0).sub(grout));

    // Sacred Gelanggang concentric rings (center medallion, sparring ring, outer boundary ring)
    const centerRing = smoothstep(0.14, 0.03, abs(dist.sub(1.35)));
    const innerRing = smoothstep(0.10, 0.02, abs(dist.sub(3.8)));
    const outerRing = smoothstep(0.18, 0.04, abs(dist.sub(radius.sub(0.35))));
    const ringMask = max(centerRing.mul(0.65), max(innerRing.mul(0.45), outerRing.mul(0.85)));

    // 8-point Nusantara compass rays inside inner medallion
    const angle = positionWorld.x.mul(2.0).sin().mul(positionWorld.z.mul(2.0).cos()).abs();
    const centerMedallion = smoothstep(1.32, 1.15, dist).mul(smoothstep(0.5, 0.92, angle)).mul(0.28);

    col = mix(col, brassCol, clamp(ringMask.add(centerMedallion), 0.0, 0.85));

    // Distance vignette outside combat arena
    const outerFade = smoothstep(radius.add(1.0), radius.add(9.0), dist);
    col = mix(col, baseCol.mul(0.38), outerFade);

    return col;
  });

  const floorRoughnessFn = Fn(() => {
    // Organic rain-puddle sheen in world space
    const p1 = sin(positionWorld.x.mul(0.55).add(positionWorld.z.mul(0.42)));
    const p2 = cos(positionWorld.x.mul(0.37).sub(positionWorld.z.mul(0.61)));
    const puddle = smoothstep(0.15, 0.72, p1.mul(p2).mul(0.5).add(0.5));
    return mix(float(0.84), float(0.18), puddle.mul(wetnessU));
  });

  mat.colorNode = floorColorFn();
  mat.roughnessNode = floorRoughnessFn();
  return mat;
}

/**
 * TSL Animated Torch Flame Shader (vertex sway + layered procedural flame gradient).
 */
export function createTorchFlameTSLMaterial(): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  // Animate flame tongue flicker in vertex shader via TSL positionNode
  const flamePos = Fn(() => {
    const pos = positionLocal.toVar();
    const h = clamp(pos.y.add(0.45), 0.0, 1.2);
    const swayX = sin(time.mul(11.0).add(positionWorld.x.mul(3.0)).add(h.mul(5.5))).mul(0.08).mul(h);
    const swayZ = cos(time.mul(9.5).add(positionWorld.z.mul(3.0)).add(h.mul(4.5))).mul(0.08).mul(h);
    return vec3(pos.x.add(swayX), pos.y, pos.z.add(swayZ));
  });

  const flameColor = Fn(() => {
    const v = uv().y;
    const flicker = sin(time.mul(16.0).add(uv().x.mul(10.0)).sub(v.mul(12.0))).mul(0.12);
    const core = smoothstep(0.1, 0.65, float(1.0).sub(v).add(flicker));
    const hot = color('#fff5cc');
    const mid = color('#ff8a1f');
    const tip = color('#c4230e');
    return mix(tip, mix(mid, hot, core), smoothstep(0.0, 0.85, float(1.0).sub(v)));
  });

  const flameOpacity = Fn(() => {
    const st = uv();
    const center = abs(st.x.sub(0.5)).mul(2.0);
    const taper = float(1.0).sub(st.y.mul(0.85));
    const shape = smoothstep(taper, taper.mul(0.25), center);
    const fadeTop = smoothstep(1.0, 0.25, st.y);
    const fadeBot = smoothstep(0.0, 0.15, st.y);
    return clamp(shape.mul(fadeTop).mul(fadeBot).mul(0.95), 0.0, 1.0);
  });

  mat.positionNode = flamePos();
  mat.colorNode = flameColor();
  mat.opacityNode = flameOpacity();
  return mat;
}

/**
 * TSL Ground Mist / Nusantara Atmospheric Fog Ribbon Shader.
 */
export function createGroundMistTSLMaterial(mistHex: string): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    side: THREE.DoubleSide,
  });

  const mistCol = color(mistHex);

  const mistOpacity = Fn(() => {
    const st = uv();
    const w1 = sin(st.x.mul(12.0).add(time.mul(0.45))).mul(0.5).add(0.5);
    const w2 = cos(st.y.mul(8.0).sub(time.mul(0.32)).add(st.x.mul(6.0))).mul(0.5).add(0.5);
    const dist = length(st.sub(0.5)).mul(2.0);
    // Ring mist thicker around arena perimeter, clear in center combat zone
    const ring = smoothstep(0.32, 0.72, dist).mul(smoothstep(1.0, 0.68, dist));
    return clamp(w1.mul(w2).mul(ring).mul(0.34), 0.0, 0.45);
  });

  mat.colorNode = mistCol;
  mat.opacityNode = mistOpacity();
  return mat;
}

/**
 * TSL Wind-Swaying Bamboo / Foliage Vertex Displacement Shader.
 */
export function createWindBambooTSLMaterial(hexBase = '#3f6837'): THREE.MeshStandardNodeMaterial {
  const mat = new THREE.MeshStandardNodeMaterial({
    color: new THREE.Color(hexBase),
    roughness: 0.56,
    metalness: 0.04,
  });

  const windPos = Fn(() => {
    const pos = positionLocal;
    const bend = pow(max(float(0.0), pos.y.mul(0.18)), 1.7);
    const gust = sin(time.mul(1.85).add(positionWorld.x.mul(0.65)).add(positionWorld.z.mul(0.45)));
    const flutter = cos(time.mul(3.1).add(positionWorld.z.mul(0.9))).mul(0.3);
    return vec3(pos.x.add(gust.mul(bend).mul(0.26)), pos.y, pos.z.add(flutter.mul(bend).mul(0.18)));
  });

  mat.positionNode = windPos();
  return mat;
}

/**
 * TSL Atmospheric Sky Dome Shader (twilight, sunset, or misty moonlit horizon).
 */
export function createSkyDomeTSLMaterial(topHex: string, horizonHex: string, glowHex: string): THREE.MeshBasicNodeMaterial {
  const mat = new THREE.MeshBasicNodeMaterial({
    side: THREE.BackSide,
    depthWrite: false,
  });

  const topCol = color(topHex);
  const horCol = color(horizonHex);
  const glowCol = color(glowHex);

  const skyFn = Fn(() => {
    const h = clamp(positionLocal.y.div(48.0), 0.0, 1.0);
    const grad = mix(horCol, topCol, pow(h, 0.55));
    const cloudBand = sin(positionLocal.x.mul(0.08).add(time.mul(0.06)))
      .mul(cos(positionLocal.z.mul(0.09).sub(time.mul(0.04))))
      .mul(0.5)
      .add(0.5);
    const horizonGlow = smoothstep(0.32, 0.0, h).mul(cloudBand.mul(0.45).add(0.25));
    return grad.add(glowCol.mul(horizonGlow).mul(0.35));
  });

  mat.colorNode = skyFn();
  return mat;
}

/**
 * TSL Impact Shockwave / Jurus Pamungkas Blade Slash Ring Material.
 */
export function createImpactWaveTSLMaterial(hexColor: string): {
  material: THREE.MeshBasicNodeMaterial;
  progress: ReturnType<typeof uniform<'float'>>;
} {
  const progress = uniform(0.0);
  const mat = new THREE.MeshBasicNodeMaterial({
    transparent: true,
    depthWrite: false,
    blending: THREE.AdditiveBlending,
    side: THREE.DoubleSide,
  });

  const col = color(hexColor);

  const waveOpacity = Fn(() => {
    const r = length(uv().sub(0.5)).mul(2.0);
    const ringPos = progress.mul(0.85).add(0.1);
    const band = smoothstep(0.18, 0.0, abs(r.sub(ringPos)));
    const fade = float(1.0).sub(progress);
    return clamp(band.mul(fade).mul(1.2), 0.0, 1.0);
  });

  mat.colorNode = mix(col, vec3(1.0, 0.96, 0.85), float(0.45));
  mat.opacityNode = waveOpacity();
  return { material: mat, progress };
}
