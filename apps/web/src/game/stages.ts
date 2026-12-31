import * as THREE from 'three/webgpu';
import { STAGE_MAP, type StageId, type StageSpec } from '@silat/shared';
import type { AssetManager } from '../engine/assets';
import {
  createArenaFloorTSLMaterial,
  createGroundMistTSLMaterial,
  createSkyDomeTSLMaterial,
  createTorchFlameTSLMaterial,
  createWindBambooTSLMaterial,
} from '../engine/tsl-shaders';

export class ArenaStageManager {
  private stageGroup = new THREE.Group();
  private torchLights: { light: THREE.PointLight; baseIntensity: number; phase: number }[] = [];
  private emberPoints: THREE.Points | null = null;
  private emberTime = 0;

  currentStageId: StageId = 'keraton_pendopo';

  constructor(private scene: THREE.Scene, private assets: AssetManager) {
    this.scene.add(this.stageGroup);
  }

  async loadStage(stageId: StageId): Promise<StageSpec> {
    this.clearCurrent();
    this.currentStageId = stageId;
    const spec = STAGE_MAP[stageId];

    // Atmospheric scene fog
    this.scene.fog = new THREE.FogExp2(spec.fogColor, spec.fogDensity);
    this.scene.background = new THREE.Color(spec.skyTop);

    // 1. TSL Atmospheric Sky Dome
    const skyGeo = new THREE.SphereGeometry(56, 28, 18);
    const skyMat = createSkyDomeTSLMaterial(spec.skyTop, spec.skyHorizon, spec.sunColor);
    const sky = new THREE.Mesh(skyGeo, skyMat);
    this.stageGroup.add(sky);

    // 2. Three-Point Cinematic Fighting Game Lighting + Soft Shadows
    const hemi = new THREE.HemisphereLight(spec.ambientColor, '#171412', spec.ambientIntensity);
    this.stageGroup.add(hemi);

    const sun = new THREE.DirectionalLight(spec.sunColor, spec.sunIntensity);
    sun.position.set(...spec.sunPosition);
    sun.castShadow = true;
    sun.shadow.mapSize.set(2048, 2048);
    sun.shadow.camera.near = 1;
    sun.shadow.camera.far = 36;
    const d = 11;
    sun.shadow.camera.left = -d;
    sun.shadow.camera.right = d;
    sun.shadow.camera.top = d;
    sun.shadow.camera.bottom = -d;
    sun.shadow.bias = -0.0005;
    this.stageGroup.add(sun);

    const rimLight = new THREE.DirectionalLight(spec.rimLightColor, 1.45);
    rimLight.position.set(-spec.sunPosition[0] * 0.8, 5.5, -spec.sunPosition[2] * 0.8);
    this.stageGroup.add(rimLight);

    // Subtle front fill light so faces and Batik detail stay richly visible!
    const fillLight = new THREE.DirectionalLight('#f2dfc4', 0.85);
    fillLight.position.set(0, 4.2, 9.5);
    this.stageGroup.add(fillLight);

    // 3. TSL Courtyard Arena Floor with loaded KTX2 stone maps
    const [albedoMap, normalMap] = await Promise.all([
      this.assets.loadKtx2Texture('textures/arena_stone_albedo.ktx2', 1),
      this.assets.loadKtx2Texture('textures/arena_stone_normal.ktx2', 4),
    ]);

    const floorGeo = new THREE.CircleGeometry(28, 64);
    floorGeo.rotateX(-Math.PI * 0.5);
    const floorMat = createArenaFloorTSLMaterial({
      baseColor: spec.floorColor,
      accentColor: spec.floorAccent,
      wetness: spec.wetness,
      albedoMap,
      normalMap,
      arenaRadius: spec.arenaRadius,
    });
    const floor = new THREE.Mesh(floorGeo, floorMat);
    floor.receiveShadow = true;
    this.stageGroup.add(floor);

    // 4. Load Meshopt + KTX2 Architectural Stage Props GLB from Cloudflare Worker CDN!
    const propsRoot = await this.assets.instantiateStageProps(stageId);
    this.stageGroup.add(propsRoot);

    // 5. TSL Drifting Nusantara Ground Mist Ring
    const mistGeo = new THREE.PlaneGeometry(32, 32);
    mistGeo.rotateX(-Math.PI * 0.5);
    const mistMat = createGroundMistTSLMaterial(spec.mistColor);
    const mist = new THREE.Mesh(mistGeo, mistMat);
    mist.position.y = 0.28;
    this.stageGroup.add(mist);

    // 6. TSL Animated Torch Flames + Warm Point Lights at Braziers
    const flameMat = createTorchFlameTSLMaterial();
    const flameGeo = new THREE.PlaneGeometry(0.62, 1.15, 4, 8);
    for (let i = 0; i < spec.torchPositions.length; i++) {
      const [tx, ty, tz] = spec.torchPositions[i];
      const flame1 = new THREE.Mesh(flameGeo, flameMat);
      flame1.position.set(tx, ty + 0.48, tz);
      const flame2 = new THREE.Mesh(flameGeo, flameMat);
      flame2.position.set(tx, ty + 0.48, tz);
      flame2.rotation.y = Math.PI * 0.5;
      this.stageGroup.add(flame1, flame2);

      const pt = new THREE.PointLight('#ff8b32', 6.5, 16, 1.6);
      pt.position.set(tx, ty + 0.85, tz);
      this.stageGroup.add(pt);
      this.torchLights.push({ light: pt, baseIntensity: 6.5, phase: i * 1.7 });
    }

    // 7. Extra TSL Wind-Swaying Bamboo Grove for Gelanggang Bambu!
    if (stageId === 'gelanggang_bambu') {
      const windMat = createWindBambooTSLMaterial('#4c7b40');
      const stalkGeo = new THREE.CylinderGeometry(0.06, 0.095, 7.2, 7, 10);
      stalkGeo.translate(0, 3.6, 0);
      for (let i = 0; i < 34; i++) {
        const angle = -Math.PI * 0.96 + (i / 33) * Math.PI * 1.92;
        const rad = 10.6 + (i % 4) * 1.5;
        const bx = Math.cos(angle) * rad;
        const bz = Math.sin(angle) * rad;
        if (bz > 5.0 && Math.abs(bx) < 7.0) continue;
        const stalk = new THREE.Mesh(stalkGeo, windMat);
        stalk.position.set(bx, 0, bz);
        stalk.scale.setScalar(0.85 + (i % 3) * 0.18);
        this.stageGroup.add(stalk);
      }
    }

    // 8. Floating Nusantara Embers / Fireflies
    const count = 90;
    const pos = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      const a = Math.random() * Math.PI * 2;
      const r = 2 + Math.random() * 12;
      pos[i * 3 + 0] = Math.cos(a) * r;
      pos[i * 3 + 1] = 0.3 + Math.random() * 5.2;
      pos[i * 3 + 2] = Math.sin(a) * r;
    }
    const pGeo = new THREE.BufferGeometry();
    pGeo.setAttribute('position', new THREE.BufferAttribute(pos, 3));
    const pMat = new THREE.PointsMaterial({
      color: stageId === 'gelanggang_bambu' ? '#a5f5d6' : '#ffad4d',
      size: 0.09,
      transparent: true,
      opacity: 0.72,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
    });
    this.emberPoints = new THREE.Points(pGeo, pMat);
    this.stageGroup.add(this.emberPoints);

    return spec;
  }

  update(dt: number): void {
    this.emberTime += dt;
    for (const t of this.torchLights) {
      const flicker =
        Math.sin(this.emberTime * 11.5 + t.phase) * 0.9 +
        Math.cos(this.emberTime * 19.2 + t.phase * 2.1) * 0.55;
      t.light.intensity = t.baseIntensity + flicker;
    }

    if (this.emberPoints) {
      const attr = this.emberPoints.geometry.getAttribute('position') as THREE.BufferAttribute;
      for (let i = 0; i < attr.count; i++) {
        let y = attr.getY(i) + dt * (0.28 + (i % 5) * 0.06);
        const x = attr.getX(i) + Math.sin(this.emberTime * 1.4 + i) * dt * 0.16;
        if (y > 5.8) y = 0.25;
        attr.setXYZ(i, x, y, attr.getZ(i));
      }
      attr.needsUpdate = true;
    }
  }

  private clearCurrent(): void {
    this.torchLights = [];
    this.emberPoints = null;
    while (this.stageGroup.children.length > 0) {
      const child = this.stageGroup.children[0];
      this.stageGroup.remove(child);
    }
  }
}
