import * as THREE from 'three/webgpu';
import {
  FIGHTER_MAP,
  type AnimClipName,
  type FighterId,
  type FighterSpec,
  type FighterSyncState,
  type MoveDefinition,
} from '@silat/shared';
import type { AssetManager } from '../engine/assets';
import {
  createFighterUniformSet,
  upgradeFighterMaterialWithTSL,
  type FighterShaderUniforms,
} from '../engine/tsl-shaders';

export type FighterActionState =
  | 'idle'
  | 'walk'
  | 'crouch'
  | 'sidestep'
  | 'guard_high'
  | 'guard_low'
  | 'attack'
  | 'hitstun'
  | 'blockstun'
  | 'launched'
  | 'knockdown'
  | 'wakeup'
  | 'victory'
  | 'defeat';

export class FighterEntity {
  readonly slot: 0 | 1;
  readonly spec: FighterSpec;
  readonly group = new THREE.Group();
  readonly uniforms: FighterShaderUniforms;

  private modelRoot: THREE.Object3D;
  private mixer: THREE.AnimationMixer;
  private actions = new Map<string, THREE.AnimationAction>();
  private currentClip: AnimClipName = 'idle';
  private bones = new Map<string, THREE.Object3D>();
  private drawnWeaponNodes: THREE.Object3D[] = [];

  // Combat state
  hp: number;
  maxHp: number;
  rage = 0; // 0..100 (also auto-ready when HP <= 30%)
  rageUsedThisRound = false;
  state: FighterActionState = 'idle';
  facing = 0; // radians around Y (0 faces +Z, +PI/2 faces +X, -PI/2 faces -X)

  activeMove: MoveDefinition | null = null;
  moveFrame = 0;
  moveHasHit = false;
  queuedFollowUp: string | null = null;

  hitStunFrames = 0;
  blockStunFrames = 0;
  sidestepFrames = 0;
  sidestepDir = 1; // +1 or -1 perpendicular to fight axis
  knockdownFrames = 0;
  wakeupFrames = 0;
  juggleCount = 0;
  comboHitsTaken = 0;
  weaponDrawn = false;

  // Visual shader decay timers
  private hitFlashVal = 0;
  private guardFlashVal = 0;

  // Position cache synced from Rapier 120Hz body
  position = new THREE.Vector3();

  private constructor(
    slot: 0 | 1,
    spec: FighterSpec,
    modelRoot: THREE.Object3D,
    animations: THREE.AnimationClip[]
  ) {
    this.slot = slot;
    this.spec = spec;
    this.maxHp = spec.maxHealth;
    this.hp = spec.maxHealth;
    this.modelRoot = modelRoot;
    this.uniforms = createFighterUniformSet();

    // Upgrade GLB PBR materials (keeping decoded KTX2 maps!) to custom TSL NodeMaterials
    this.modelRoot.traverse((obj) => {
      if (obj.name) {
        this.bones.set(obj.name, obj);
      }
      if (obj.name === 'WeaponDrawnR' || obj.name === 'WeaponDrawnL') {
        obj.visible = false;
        this.drawnWeaponNodes.push(obj);
      }
      if ((obj as THREE.Mesh).isMesh) {
        const mesh = obj as THREE.Mesh;
        mesh.castShadow = true;
        mesh.receiveShadow = true;
        mesh.frustumCulled = false;

        if (Array.isArray(mesh.material)) {
          mesh.material = mesh.material.map((m) =>
            m instanceof THREE.MeshStandardMaterial
              ? upgradeFighterMaterialWithTSL(m, spec.palette.auraColor, spec.palette.emissiveAccent, this.uniforms)
              : m
          );
        } else if (mesh.material instanceof THREE.MeshStandardMaterial) {
          mesh.material = upgradeFighterMaterialWithTSL(
            mesh.material,
            spec.palette.auraColor,
            spec.palette.emissiveAccent,
            this.uniforms
          );
        }
      }
    });

    // Subtle ground contact ring/shadow disc under each warrior for crisp Tekken readability
    const ringGeo = new THREE.RingGeometry(0.38, 0.48, 32);
    ringGeo.rotateX(-Math.PI * 0.5);
    const ringMat = new THREE.MeshBasicMaterial({
      color: slot === 0 ? '#d8a64e' : '#cc4b37',
      transparent: true,
      opacity: 0.42,
      depthWrite: false,
    });
    const ring = new THREE.Mesh(ringGeo, ringMat);
    ring.position.y = 0.015;
    this.group.add(ring);
    this.group.add(this.modelRoot);

    this.mixer = new THREE.AnimationMixer(this.modelRoot);
    for (const clip of animations) {
      const action = this.mixer.clipAction(clip);
      const isLoop =
        clip.name === 'idle' ||
        clip.name === 'walk_fwd' ||
        clip.name === 'walk_back' ||
        clip.name === 'guard_high' ||
        clip.name === 'guard_low' ||
        clip.name === 'launched';
      action.setLoop(isLoop ? THREE.LoopRepeat : THREE.LoopOnce, isLoop ? Infinity : 1);
      action.clampWhenFinished = !isLoop;
      this.actions.set(clip.name, action);
    }

    this.playAnimation('idle', 0);
  }

  static async create(slot: 0 | 1, fighterId: FighterId, assets: AssetManager): Promise<FighterEntity> {
    const spec = FIGHTER_MAP[fighterId];
    const loaded = await assets.instantiateFighter(fighterId);
    return new FighterEntity(slot, spec, loaded.root, loaded.animations);
  }

  isRageReady(): boolean {
    if (this.rageUsedThisRound) return false;
    return this.hp <= this.maxHp * 0.32 || this.rage >= 100;
  }

  resetForRound(x: number, z: number, facingRad: number): void {
    this.hp = this.maxHp;
    this.rage = 0;
    this.rageUsedThisRound = false;
    this.state = 'idle';
    this.facing = facingRad;
    this.activeMove = null;
    this.moveFrame = 0;
    this.moveHasHit = false;
    this.queuedFollowUp = null;
    this.hitStunFrames = 0;
    this.blockStunFrames = 0;
    this.sidestepFrames = 0;
    this.knockdownFrames = 0;
    this.wakeupFrames = 0;
    this.juggleCount = 0;
    this.comboHitsTaken = 0;
    this.setWeaponDrawn(false);
    this.position.set(x, 0, z);
    this.group.position.copy(this.position);
    this.group.rotation.y = facingRad;
    this.playAnimation('idle', 0.05, true);
  }

  setWeaponDrawn(drawn: boolean): void {
    this.weaponDrawn = drawn;
    for (const n of this.drawnWeaponNodes) {
      n.visible = drawn;
    }
  }

  playAnimation(clip: AnimClipName, fadeSeconds = 0.08, forceRestart = false, timeScale = 1.0): void {
    if (this.currentClip === clip && !forceRestart) return;
    const next = this.actions.get(clip);
    if (!next) return;
    const prev = this.actions.get(this.currentClip);
    next.reset();
    next.setEffectiveTimeScale(timeScale);
    next.setEffectiveWeight(1);
    next.play();
    if (prev && prev !== next && fadeSeconds > 0) {
      prev.crossFadeTo(next, fadeSeconds, false);
    } else if (prev && prev !== next) {
      prev.stop();
    }
    this.currentClip = clip;
  }

  triggerHitFlash(strength = 1.0): void {
    this.hitFlashVal = Math.max(this.hitFlashVal, strength);
  }

  triggerGuardFlash(strength = 1.0): void {
    this.guardFlashVal = Math.max(this.guardFlashVal, strength);
  }

  getBoneWorldPos(boneName: string, out = new THREE.Vector3()): THREE.Vector3 {
    const b = this.bones.get(boneName);
    if (b) {
      b.getWorldPosition(out);
      return out;
    }
    return out.copy(this.position).add(new THREE.Vector3(0, 1.15, 0));
  }

  updateVisuals(dt: number, interpPos: { x: number; y: number; z: number }): void {
    this.position.set(interpPos.x, interpPos.y, interpPos.z);
    this.group.position.copy(this.position);
    this.group.rotation.y = this.facing;
    this.mixer.update(dt);

    // Decay shader flashes & drive TSL Rage aura intensity
    this.hitFlashVal = Math.max(0, this.hitFlashVal - dt * 6.5);
    this.guardFlashVal = Math.max(0, this.guardFlashVal - dt * 7.0);
    const targetRage = this.weaponDrawn ? 1.35 : this.isRageReady() ? 0.65 : 0.0;
    const curRage = Number(this.uniforms.rageIntensity.value);
    this.uniforms.rageIntensity.value = curRage + (targetRage - curRage) * Math.min(1, dt * 8);
    this.uniforms.hitFlash.value = this.hitFlashVal;
    this.uniforms.guardFlash.value = this.guardFlashVal;
  }

  toSyncState(vel: { x: number; y: number; z: number }): FighterSyncState {
    return {
      x: this.position.x,
      y: this.position.y,
      z: this.position.z,
      vx: vel.x,
      vy: vel.y,
      vz: vel.z,
      facing: this.facing,
      hp: this.hp,
      rage: this.rage,
      state: this.state,
      moveId: this.activeMove?.id ?? null,
      moveFrame: this.moveFrame,
      hitStunFrames: this.hitStunFrames,
      blockStunFrames: this.blockStunFrames,
      juggleCount: this.juggleCount,
      weaponDrawn: this.weaponDrawn,
    };
  }
}
