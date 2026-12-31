import * as THREE from 'three/webgpu';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { KTX2Loader } from 'three/examples/jsm/loaders/KTX2Loader.js';
import { MeshoptDecoder } from 'three/examples/jsm/libs/meshopt_decoder.module.js';
import * as SkeletonUtils from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { FighterId, StageId } from '@silat/shared';
import { FIGHTER_MAP, STAGE_MAP } from '@silat/shared';

export interface LoadedFighterAsset {
  root: THREE.Object3D;
  animations: THREE.AnimationClip[];
}

export class AssetManager {
  readonly cdnBaseUrl: string;
  private gltfLoader: GLTFLoader;
  private ktx2Loader: KTX2Loader;
  private gltfCache = new Map<string, Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>>();
  private ktx2Cache = new Map<string, Promise<THREE.CompressedTexture | null>>();

  constructor(renderer: THREE.WebGPURenderer) {
    const envUrl = (import.meta.env.VITE_ASSET_CDN_URL as string | undefined)?.replace(/\/+$/, '');
    this.cdnBaseUrl = envUrl && envUrl.length > 0 ? envUrl : '/cdn';

    this.ktx2Loader = new KTX2Loader();
    this.ktx2Loader.setTranscoderPath(`${this.cdnBaseUrl}/decoders/basis/`);
    // detectSupport accepts WebGPURenderer in Three 0.188+
    this.ktx2Loader.detectSupport(renderer as Parameters<KTX2Loader['detectSupport']>[0]);

    this.gltfLoader = new GLTFLoader();
    this.gltfLoader.setKTX2Loader(this.ktx2Loader);
    this.gltfLoader.setMeshoptDecoder(MeshoptDecoder);
  }

  getAssetUrl(relPath: string): string {
    return `${this.cdnBaseUrl}/${relPath.replace(/^\/+/, '')}`;
  }

  getPortraitUrl(fighterId: FighterId): string {
    return this.getAssetUrl(FIGHTER_MAP[fighterId].portraitFile);
  }

  private loadGlbCached(relPath: string): Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }> {
    const cached = this.gltfCache.get(relPath);
    if (cached) return cached;

    const promise = new Promise<{ scene: THREE.Group; animations: THREE.AnimationClip[] }>((resolve, reject) => {
      this.gltfLoader.load(
        this.getAssetUrl(relPath),
        (gltf) => {
          gltf.scene.traverse((obj) => {
            if ((obj as THREE.Mesh).isMesh) {
              const mesh = obj as THREE.Mesh;
              mesh.castShadow = true;
              mesh.receiveShadow = true;
              mesh.frustumCulled = false; // prevent skinned limbs clipping out of frustum
            }
          });
          resolve({ scene: gltf.scene, animations: gltf.animations });
        },
        undefined,
        (err) => reject(err)
      );
    });

    this.gltfCache.set(relPath, promise);
    return promise;
  }

  async instantiateFighter(fighterId: FighterId): Promise<LoadedFighterAsset> {
    const spec = FIGHTER_MAP[fighterId];
    const template = await this.loadGlbCached(spec.modelFile);
    // SkeletonUtils.clone preserves independent Skeleton & Bone bindings for mirror matches!
    const cloned = SkeletonUtils.clone(template.scene);
    cloned.scale.setScalar(spec.scale);
    return {
      root: cloned,
      animations: template.animations,
    };
  }

  async instantiateStageProps(stageId: StageId): Promise<THREE.Object3D> {
    const spec = STAGE_MAP[stageId];
    const template = await this.loadGlbCached(spec.propModelFile);
    return template.scene.clone(true);
  }

  async loadKtx2Texture(relPath: string, repeat = 1): Promise<THREE.CompressedTexture | null> {
    const key = `${relPath}@${repeat}`;
    const cached = this.ktx2Cache.get(key);
    if (cached) return cached;

    const promise = new Promise<THREE.CompressedTexture | null>((resolve) => {
      this.ktx2Loader.load(
        this.getAssetUrl(relPath),
        (tex) => {
          tex.wrapS = THREE.RepeatWrapping;
          tex.wrapT = THREE.RepeatWrapping;
          tex.repeat.set(repeat, repeat);
          resolve(tex);
        },
        undefined,
        () => resolve(null)
      );
    });
    this.ktx2Cache.set(key, promise);
    return promise;
  }

  async preloadCoreRoster(): Promise<void> {
    await Promise.allSettled([
      this.loadGlbCached(FIGHTER_MAP.satria.modelFile),
      this.loadGlbCached(FIGHTER_MAP.kirana.modelFile),
      this.loadGlbCached(STAGE_MAP.keraton_pendopo.propModelFile),
    ]);
  }

  dispose(): void {
    this.ktx2Loader.dispose();
  }
}
