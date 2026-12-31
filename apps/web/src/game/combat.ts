import * as THREE from 'three/webgpu';
import {
  getMoveForFighter,
  type AttackButton,
  type InputDirection,
  type InputSnapshot,
  type MoveDefinition,
} from '@silat/shared';
import type { SilatAudioEngine } from '../engine/audio';
import type { FightingCameraRig } from '../engine/camera';
import type { RapierPhysicsWorld } from '../engine/physics';
import { createImpactWaveTSLMaterial } from '../engine/tsl-shaders';
import type { FighterEntity } from './fighter';

export interface CombatHitEvent {
  attackerSlot: 0 | 1;
  defenderSlot: 0 | 1;
  move: MoveDefinition;
  blocked: boolean;
  counterHit: boolean;
  wallSplat: boolean;
  damage: number;
  comboCount: number;
  isJurus: boolean;
}

export interface PracticeFrameInfo {
  moveName: string;
  notation: string;
  hitLevel: string;
  startup: number;
  frameAdvantage: number;
  lastDamage: number;
  comboDamage: number;
}

interface ActiveImpactVfx {
  mesh: THREE.Mesh;
  progress: { value: number };
  age: number;
  duration: number;
  baseScale: number;
}

interface SparkParticle {
  mesh: THREE.Mesh;
  vel: THREE.Vector3;
  age: number;
  maxAge: number;
}

/**
 * Tekken-inspired 3D Pencak Silat Combat Resolver.
 * Runs cleanly at 60 combat frames per second (every 2nd Rapier 120Hz physics substep).
 */
export class CombatSystem {
  hitStopFrames = 0;
  comboCounter: [number, number] = [0, 0];
  comboDamage: [number, number] = [0, 0];
  comboDecayFrames: [number, number] = [0, 0];
  lastPracticeInfo: PracticeFrameInfo | null = null;

  private prevButtons: [
    Record<'lp' | 'rp' | 'lk' | 'rk' | 'throwBtn' | 'rageBtn' | 'sidestepUp' | 'sidestepDown', boolean>,
    Record<'lp' | 'rp' | 'lk' | 'rk' | 'throwBtn' | 'rageBtn' | 'sidestepUp' | 'sidestepDown', boolean>,
  ] = [
    { lp: false, rp: false, lk: false, rk: false, throwBtn: false, rageBtn: false, sidestepUp: false, sidestepDown: false },
    { lp: false, rp: false, lk: false, rk: false, throwBtn: false, rageBtn: false, sidestepUp: false, sidestepDown: false },
  ];

  private vfxGroup = new THREE.Group();
  private waves: ActiveImpactVfx[] = [];
  private sparks: SparkParticle[] = [];
  private sparkGeo = new THREE.OctahedronGeometry(0.055, 0);

  // Practice mode optional 3D hitbox visualizer
  hitboxDebugGroup = new THREE.Group();
  private hitboxSpheres: [THREE.Mesh, THREE.Mesh];

  constructor(
    scene: THREE.Scene,
    private physics: RapierPhysicsWorld,
    private audio: SilatAudioEngine,
    private cameraRig: FightingCameraRig,
    private onHitEvent: (evt: CombatHitEvent) => void,
    private onJurusTriggered: (attacker: FighterEntity) => void
  ) {
    scene.add(this.vfxGroup);
    this.hitboxDebugGroup.visible = false;
    const dbgGeo = new THREE.SphereGeometry(1, 14, 10);
    const dbgMat0 = new THREE.MeshBasicMaterial({ color: '#ff3b30', wireframe: true, transparent: true, opacity: 0.7 });
    const dbgMat1 = new THREE.MeshBasicMaterial({ color: '#ffcc00', wireframe: true, transparent: true, opacity: 0.7 });
    this.hitboxSpheres = [new THREE.Mesh(dbgGeo, dbgMat0), new THREE.Mesh(dbgGeo, dbgMat1)];
    this.hitboxSpheres[0].visible = false;
    this.hitboxSpheres[1].visible = false;
    this.hitboxDebugGroup.add(this.hitboxSpheres[0], this.hitboxSpheres[1]);
    scene.add(this.hitboxDebugGroup);
  }

  resetRound(): void {
    this.hitStopFrames = 0;
    this.comboCounter = [0, 0];
    this.comboDamage = [0, 0];
    this.comboDecayFrames = [0, 0];
  }

  private getEdgePressed(slot: 0 | 1, input: InputSnapshot): AttackButton | null {
    const prev = this.prevButtons[slot];
    const lpEdge = input.lp && !prev.lp;
    const rpEdge = input.rp && !prev.rp;
    const lkEdge = input.lk && !prev.lk;
    const rkEdge = input.rk && !prev.rk;
    const throwEdge = (input.throwBtn && !prev.throwBtn) || (lpEdge && input.lk) || (lkEdge && input.lp);
    const rageEdge = (input.rageBtn && !prev.rageBtn) || (lpEdge && input.rp) || (rpEdge && input.lp);

    if (rageEdge) return 'RAGE';
    if (throwEdge) return 'THROW';
    if (lpEdge) return 'LP';
    if (rpEdge) return 'RP';
    if (lkEdge) return 'LK';
    if (rkEdge) return 'RK';
    return null;
  }

  private resolveDirection(fighter: FighterEntity, opponent: FighterEntity, input: InputSnapshot): InputDirection {
    const toOppX = opponent.position.x - fighter.position.x;
    const toOppZ = opponent.position.z - fighter.position.z;
    const dist = Math.hypot(toOppX, toOppZ) || 1;
    // Camera-right axis points from P1 -> P2 along XZ; forward relative to opponent is along toOpp
    const fwdDot = (input.moveX * toOppX) / dist;
    const pressingFwd = fwdDot > 0.35;
    const pressingBack = fwdDot < -0.35;

    if (fighter.state === 'sidestep') return 'SS';
    if (input.crouch && pressingFwd) return 'DF';
    if (input.crouch) return 'D';
    if (pressingFwd) return 'F';
    if (pressingBack) return 'B';
    return 'N';
  }

  private pickMove(fighter: FighterEntity, btn: AttackButton, dir: InputDirection): MoveDefinition | null {
    if (btn === 'RAGE') {
      if (!fighter.isRageReady()) return null;
      return getMoveForFighter(fighter.spec.id, 'jurus_pamungkas');
    }
    if (btn === 'THROW') {
      return getMoveForFighter(fighter.spec.id, 'throw_bantingan');
    }
    if (btn === 'LP') {
      if (dir === 'B') return getMoveForFighter(fighter.spec.id, 'b1_homing_chop');
      return getMoveForFighter(fighter.spec.id, 'lp_jab');
    }
    if (btn === 'RP') {
      if (dir === 'DF') return getMoveForFighter(fighter.spec.id, 'df2_launcher');
      if (dir === 'F') return getMoveForFighter(fighter.spec.id, 'f2_palm_breaker');
      return getMoveForFighter(fighter.spec.id, 'rp_cross');
    }
    if (btn === 'LK') {
      if (dir === 'D' || dir === 'DF') return getMoveForFighter(fighter.spec.id, 'd3_low_poke');
      return getMoveForFighter(fighter.spec.id, 'lk_front_kick');
    }
    if (btn === 'RK') {
      if (dir === 'D' || dir === 'DF') return getMoveForFighter(fighter.spec.id, 'd4_sweep');
      if (dir === 'F') return getMoveForFighter(fighter.spec.id, 'uf4_hopkick');
      return getMoveForFighter(fighter.spec.id, 'rk_roundhouse');
    }
    return null;
  }

  /**
   * Executes one 60Hz combat tick for both fighters.
   */
  stepCombatFrame(
    f0: FighterEntity,
    f1: FighterEntity,
    in0: InputSnapshot,
    in1: InputSnapshot,
    canFight: boolean
  ): void {
    // Decay combo display timers
    for (const s of [0, 1] as const) {
      if (this.comboDecayFrames[s] > 0) {
        this.comboDecayFrames[s]--;
        if (this.comboDecayFrames[s] === 0) {
          this.comboCounter[s] = 0;
          this.comboDamage[s] = 0;
        }
      }
    }

    if (this.hitStopFrames > 0) {
      this.hitStopFrames--;
      return;
    }

    const fighters: [FighterEntity, FighterEntity] = [f0, f1];
    const inputs: [InputSnapshot, InputSnapshot] = [in0, in1];

    for (const slot of [0, 1] as const) {
      const me = fighters[slot];
      const opp = fighters[slot === 0 ? 1 : 0];
      const inp = inputs[slot];
      const body = this.physics.getBody(slot);
      if (!body) continue;

      // Auto-face opponent smoothly when neutral/moving/guarding
      const dx = opp.position.x - me.position.x;
      const dz = opp.position.z - me.position.z;
      const dist = Math.hypot(dx, dz) || 1;
      const fwdX = dx / dist;
      const fwdZ = dz / dist;
      // Perpendicular 3D sidestep axis
      const sideX = -fwdZ;
      const sideZ = fwdX;

      if (
        me.state === 'idle' ||
        me.state === 'walk' ||
        me.state === 'crouch' ||
        me.state === 'guard_high' ||
        me.state === 'guard_low' ||
        me.state === 'sidestep'
      ) {
        me.facing = Math.atan2(dx, dz);
      }

      if (!canFight) {
        this.physics.setHorizontalVelocity(slot, 0, 0);
        this.savePrevButtons(slot, inp);
        continue;
      }

      // 1. Handle hitstun / blockstun / air launch / knockdown / wakeup
      if (me.state === 'launched') {
        if (body.grounded && me.hitStunFrames <= 26) {
          me.state = 'knockdown';
          me.knockdownFrames = 32;
          me.juggleCount = 0;
          me.playAnimation('knockdown', 0.06, true);
          this.audio.playHit('light');
          this.cameraRig.addShake(0.14);
        } else {
          if (me.hitStunFrames > 0) me.hitStunFrames--;
        }
        this.savePrevButtons(slot, inp);
        continue;
      }

      if (me.state === 'knockdown') {
        this.physics.setHorizontalVelocity(slot, 0, 0);
        me.knockdownFrames--;
        if (me.knockdownFrames <= 0) {
          me.state = 'wakeup';
          me.wakeupFrames = 22;
          me.playAnimation('wakeup', 0.06, true);
        }
        this.savePrevButtons(slot, inp);
        continue;
      }

      if (me.state === 'wakeup') {
        this.physics.setHorizontalVelocity(slot, 0, 0);
        me.wakeupFrames--;
        if (me.wakeupFrames <= 0) {
          me.state = 'idle';
          me.comboHitsTaken = 0;
          me.playAnimation('idle', 0.1);
        }
        this.savePrevButtons(slot, inp);
        continue;
      }

      if (me.state === 'hitstun') {
        me.hitStunFrames--;
        const v = this.physics.getVelocity(slot);
        this.physics.setHorizontalVelocity(slot, v.x * 0.86, v.z * 0.86);
        if (me.hitStunFrames <= 0) {
          me.state = 'idle';
          me.comboHitsTaken = 0;
          me.playAnimation('idle', 0.1);
        }
        this.savePrevButtons(slot, inp);
        continue;
      }

      if (me.state === 'blockstun') {
        me.blockStunFrames--;
        const v = this.physics.getVelocity(slot);
        this.physics.setHorizontalVelocity(slot, v.x * 0.84, v.z * 0.84);
        if (me.blockStunFrames <= 0) {
          me.state = inp.crouch ? 'guard_low' : 'idle';
          me.playAnimation(inp.crouch ? 'guard_low' : 'idle', 0.08);
        }
        this.savePrevButtons(slot, inp);
        continue;
      }

      // 2. Active Attack Execution & Tekken Combo String Cancels!
      const pressedBtn = this.getEdgePressed(slot, inp);

      if (me.state === 'attack' && me.activeMove) {
        const mv = me.activeMove;
        me.moveFrame++;

        // Buffer target combo string follow-up!
        if (pressedBtn && mv.followUps && mv.followUps[pressedBtn]) {
          me.queuedFollowUp = mv.followUps[pressedBtn] ?? null;
        }

        // Apply forward lunge during startup frames
        if (me.moveFrame <= mv.startup) {
          const lungeSpeed = (mv.forwardLunge / Math.max(1, mv.startup)) * 18;
          this.physics.setHorizontalVelocity(slot, fwdX * lungeSpeed, fwdZ * lungeSpeed);
        } else {
          const v = this.physics.getVelocity(slot);
          this.physics.setHorizontalVelocity(slot, v.x * 0.78, v.z * 0.78);
        }

        // Whoosh sound right before active frames
        if (me.moveFrame === Math.max(1, mv.startup - 2)) {
          this.audio.playWhoosh(mv.damage >= 18 || Boolean(mv.isRageArt));
        }

        // Active hitbox frames!
        const inActive = me.moveFrame >= mv.startup && me.moveFrame < mv.startup + mv.active;
        const dbgSphere = this.hitboxSpheres[slot];
        if (inActive) {
          const limbPos = me.getBoneWorldPos(mv.limbBone);
          dbgSphere.visible = true;
          dbgSphere.position.copy(limbPos);
          dbgSphere.scale.setScalar(mv.hitboxRadius);
          if (!me.moveHasHit) {
            this.tryResolveHit(me, opp, mv, limbPos, fwdX, fwdZ);
          }
        } else {
          dbgSphere.visible = false;
        }

        // String cancel transition (Tekken 1,2,4 / 1,1,2 / 3,4 chains!)
        if (
          me.queuedFollowUp &&
          mv.cancelWindow &&
          me.moveFrame >= mv.cancelWindow[0] &&
          me.moveFrame <= mv.cancelWindow[1]
        ) {
          const nextMove = getMoveForFighter(me.spec.id, me.queuedFollowUp);
          this.startMove(me, nextMove);
          this.savePrevButtons(slot, inp);
          continue;
        }

        const totalFrames = mv.startup + mv.active + mv.recovery;
        if (me.moveFrame >= totalFrames) {
          me.activeMove = null;
          me.moveFrame = 0;
          me.moveHasHit = false;
          me.queuedFollowUp = null;
          me.setWeaponDrawn(false);
          me.state = 'idle';
          me.playAnimation('idle', 0.1);
          dbgSphere.visible = false;
        }
        this.savePrevButtons(slot, inp);
        continue;
      }

      // 3. Active 3D Sidestep Execution!
      if (me.state === 'sidestep') {
        me.sidestepFrames--;
        const ssSpeed = me.spec.sidestepSpeed * (me.sidestepFrames > 5 ? 1.0 : 0.45);
        this.physics.setHorizontalVelocity(slot, sideX * me.sidestepDir * ssSpeed, sideZ * me.sidestepDir * ssSpeed);
        if (pressedBtn) {
          const mv = this.pickMove(me, pressedBtn, 'SS');
          if (mv) this.startMove(me, mv);
        } else if (me.sidestepFrames <= 0) {
          me.state = 'idle';
          me.playAnimation('idle', 0.08);
        }
        this.savePrevButtons(slot, inp);
        continue;
      }

      // 4. Neutral State: Start Attack, Sidestep, Guard, Crouch, or Walk!
      const dir = this.resolveDirection(me, opp, inp);

      if (pressedBtn) {
        const mv = this.pickMove(me, pressedBtn, dir);
        if (mv) {
          this.startMove(me, mv);
          this.savePrevButtons(slot, inp);
          continue;
        }
      }

      const ssUpEdge = inp.sidestepUp && !this.prevButtons[slot].sidestepUp;
      const ssDownEdge = inp.sidestepDown && !this.prevButtons[slot].sidestepDown;
      if (ssUpEdge || ssDownEdge) {
        me.state = 'sidestep';
        me.sidestepDir = ssUpEdge ? -1 : 1;
        me.sidestepFrames = 18;
        me.playAnimation(ssUpEdge ? 'sidestep_l' : 'sidestep_r', 0.05, true);
        this.audio.playWhoosh(false);
        this.savePrevButtons(slot, inp);
        continue;
      }

      // Movement along camera-aligned fighting plane
      // Screen-right vector in world XZ is perpendicular to camera direction;
      // approximate using fighter-to-opponent vector adjusted by slot side
      const screenRightX = slot === 0 ? fwdX : -fwdX;
      const screenRightZ = slot === 0 ? fwdZ : -fwdZ;
      const moveAlongLine = inp.moveX;
      // Is fighter holding back relative to opponent?
      const moveTowardOpp = (moveAlongLine * screenRightX * fwdX + moveAlongLine * screenRightZ * fwdZ);
      const holdingBack = moveTowardOpp < -0.35;

      // Explicit Guard button OR holding back while opponent attacks = Tekken Standing/Crouching Guard!
      const oppAttacking = opp.state === 'attack';
      const wantsGuard = inp.guard || (holdingBack && oppAttacking);

      if (wantsGuard && inp.crouch) {
        me.state = 'guard_low';
        this.physics.setHorizontalVelocity(slot, 0, 0);
        me.playAnimation('guard_low', 0.08);
      } else if (wantsGuard) {
        me.state = 'guard_high';
        this.physics.setHorizontalVelocity(slot, 0, 0);
        me.playAnimation('guard_high', 0.08);
      } else if (inp.crouch) {
        me.state = 'crouch';
        this.physics.setHorizontalVelocity(slot, 0, 0);
        me.playAnimation('guard_low', 0.08);
      } else if (Math.abs(moveAlongLine) > 0.15 || Math.abs(inp.moveZ) > 0.25) {
        me.state = 'walk';
        const isAdvancing = moveTowardOpp > 0.1;
        const speed = isAdvancing ? me.spec.walkSpeed : me.spec.backdashSpeed;
        const vx = screenRightX * moveAlongLine * speed + sideX * inp.moveZ * me.spec.sidestepSpeed * 0.65;
        const vz = screenRightZ * moveAlongLine * speed + sideZ * inp.moveZ * me.spec.sidestepSpeed * 0.65;
        this.physics.setHorizontalVelocity(slot, vx, vz);
        me.playAnimation(isAdvancing ? 'walk_fwd' : 'walk_back', 0.08);
      } else {
        me.state = 'idle';
        this.physics.setHorizontalVelocity(slot, 0, 0);
        me.playAnimation('idle', 0.1);
      }

      this.savePrevButtons(slot, inp);
    }
  }

  private startMove(fighter: FighterEntity, mv: MoveDefinition): void {
    fighter.state = 'attack';
    fighter.activeMove = mv;
    fighter.moveFrame = 0;
    fighter.moveHasHit = false;
    fighter.queuedFollowUp = null;

    if (mv.drawsWeapon) {
      fighter.setWeaponDrawn(true);
      this.audio.playWeaponDraw();
    }
    if (mv.isRageArt) {
      fighter.rageUsedThisRound = true;
      fighter.rage = 0;
      this.audio.playGamelanGong(false);
      this.cameraRig.triggerJurusCinematic(fighter.position, fighter.slot === 0 ? 1 : -1);
      this.onJurusTriggered(fighter);
      this.hitStopFrames = 14; // Dramatic Tekken Rage Art freeze flash!
    }

    const totalSec = (mv.startup + mv.active + mv.recovery) / 60;
    const speedScale = Math.max(0.7, Math.min(1.6, 0.55 / Math.max(0.25, totalSec)));
    fighter.playAnimation(mv.animation, 0.05, true, mv.isRageArt ? 1.0 : speedScale);
  }

  private tryResolveHit(
    attacker: FighterEntity,
    defender: FighterEntity,
    mv: MoveDefinition,
    limbWorldPos: THREE.Vector3,
    fwdX: number,
    fwdZ: number
  ): void {
    // Cannot hit opponent lying flat or invulnerable on wakeup
    if (defender.state === 'knockdown' || defender.state === 'wakeup' || defender.state === 'defeat') return;

    const dx = defender.position.x - attacker.position.x;
    const dz = defender.position.z - attacker.position.z;
    const horizDist = Math.hypot(dx, dz);
    const vertGap = Math.abs(defender.position.y - attacker.position.y);

    if (horizDist > mv.range + 0.35 || vertGap > 1.75) return;

    // 3D Sidestep Evasion check! Non-homing linear attacks whiff cleanly against active sidesteps!
    if (defender.state === 'sidestep' && !mv.homing && defender.sidestepFrames > 4) {
      return;
    }

    // High-crush check: crouching opponent cleanly ducks under 'high' strikes and throws!
    const defenderCrouching = defender.state === 'crouch' || defender.state === 'guard_low';
    if (defenderCrouching && (mv.hitLevel === 'high' || mv.hitLevel === 'throw')) {
      return;
    }

    attacker.moveHasHit = true;

    // Guard check!
    const isAirborne = defender.state === 'launched' || defender.position.y > 0.16;
    let blocked = false;
    if (!isAirborne && mv.hitLevel !== 'throw' && mv.hitLevel !== 'unblockable') {
      if (defender.state === 'guard_high' && (mv.hitLevel === 'high' || mv.hitLevel === 'mid')) {
        blocked = true;
      } else if (defender.state === 'guard_low' && mv.hitLevel === 'low') {
        blocked = true;
      }
    }

    const contactPoint = limbWorldPos.clone().lerp(
      new THREE.Vector3(defender.position.x, defender.position.y + 1.08, defender.position.z),
      0.45
    );

    if (blocked) {
      defender.state = 'blockstun';
      defender.blockStunFrames = mv.blockStun;
      defender.hp = Math.max(1, defender.hp - mv.chipDamage); // Chip damage never KOs!
      defender.rage = Math.min(100, defender.rage + 5);
      defender.triggerGuardFlash(1.0);
      this.physics.applyKnockbackAndLaunch(defender.slot, fwdX * mv.knockback * 0.65, 0, fwdZ * mv.knockback * 0.65);
      this.audio.playBlock();
      this.spawnImpactVfx(contactPoint, '#6fd4ff', 0.85, 8);
      this.hitStopFrames = 3;

      const adv = mv.blockStun - mv.recovery;
      this.lastPracticeInfo = {
        moveName: mv.silatName,
        notation: mv.notation,
        hitLevel: mv.hitLevel.toUpperCase(),
        startup: mv.startup,
        frameAdvantage: adv,
        lastDamage: mv.chipDamage,
        comboDamage: 0,
      };

      this.onHitEvent({
        attackerSlot: attacker.slot,
        defenderSlot: defender.slot,
        move: mv,
        blocked: true,
        counterHit: false,
        wallSplat: false,
        damage: mv.chipDamage,
        comboCount: 0,
        isJurus: Boolean(mv.isRageArt),
      });
      return;
    }

    // CLEAN HIT!!
    const counterHit = defender.state === 'attack' && defender.activeMove !== null && defender.moveFrame < defender.activeMove.startup;
    const isJuggleHit = defender.state === 'launched' || defender.position.y > 0.18;

    // Tekken juggle damage scaling
    const scalingTable = [1.0, 0.82, 0.68, 0.56, 0.46, 0.38];
    const comboIdx = Math.min(scalingTable.length - 1, defender.comboHitsTaken);
    const scale = isJuggleHit ? scalingTable[comboIdx] : 1.0;
    const chMult = counterHit ? 1.25 : 1.0;
    const dmg = Math.max(4, Math.round(mv.damage * attacker.spec.powerMultiplier * scale * chMult));

    defender.hp = Math.max(0, defender.hp - dmg);
    defender.activeMove = null;
    defender.setWeaponDrawn(false);
    defender.comboHitsTaken++;

    // Build Rage meters
    attacker.rage = Math.min(100, attacker.rage + (mv.isRageArt ? 0 : 9));
    defender.rage = Math.min(100, defender.rage + 14);

    // Update combo counter
    this.comboCounter[attacker.slot]++;
    this.comboDamage[attacker.slot] += dmg;
    this.comboDecayFrames[attacker.slot] = 95;

    // Wall Splat check!
    const defBody = this.physics.getBody(defender.slot);
    const wallSplat = Boolean(mv.wallSplat && defBody?.touchingWall);

    // Launch / Knockdown / Hitstun resolution
    const launchY = isJuggleHit
      ? Math.max(4.4, mv.launchVelocityY * 0.72) // keep opponent afloat for Tekken air juggles!
      : mv.launchVelocityY;

    if (defender.hp <= 0) {
      defender.state = 'defeat';
      defender.playAnimation('defeat', 0.05, true);
      this.physics.applyKnockbackAndLaunch(defender.slot, fwdX * (mv.knockback + 2.5), Math.max(4.0, launchY), fwdZ * (mv.knockback + 2.5));
      this.hitStopFrames = 14;
      this.cameraRig.addShake(0.36);
      this.audio.playHit('jurus');
      this.audio.playGamelanGong(true);
    } else if (launchY >= 5.0 || isJuggleHit) {
      defender.state = 'launched';
      defender.juggleCount++;
      defender.hitStunFrames = Math.max(36, mv.hitStun);
      defender.playAnimation('launched', 0.05, true);
      this.physics.applyKnockbackAndLaunch(
        defender.slot,
        fwdX * (isJuggleHit ? mv.knockback * 0.65 : mv.knockback),
        launchY,
        fwdZ * (isJuggleHit ? mv.knockback * 0.65 : mv.knockback)
      );
      this.hitStopFrames = mv.isRageArt ? 10 : 6;
      this.cameraRig.addShake(mv.isRageArt ? 0.34 : 0.22);
      this.audio.playHit(mv.isRageArt ? 'jurus' : 'launch');
    } else if (mv.knockdown || wallSplat) {
      defender.state = 'knockdown';
      defender.knockdownFrames = wallSplat ? 44 : 34;
      defender.playAnimation('knockdown', 0.06, true);
      this.physics.applyKnockbackAndLaunch(
        defender.slot,
        fwdX * (wallSplat ? -2.2 : mv.knockback * 1.15),
        Math.max(2.6, launchY),
        fwdZ * (wallSplat ? -2.2 : mv.knockback * 1.15)
      );
      this.hitStopFrames = wallSplat ? 8 : 6;
      this.cameraRig.addShake(0.24);
      this.audio.playHit(mv.isRageArt ? 'jurus' : 'heavy');
    } else {
      defender.state = 'hitstun';
      defender.hitStunFrames = mv.hitStun + (counterHit ? 6 : 0);
      defender.playAnimation(mv.hitLevel === 'low' ? 'hit_low' : 'hit_high', 0.04, true);
      this.physics.applyKnockbackAndLaunch(defender.slot, fwdX * mv.knockback, 0, fwdZ * mv.knockback);
      this.hitStopFrames = counterHit ? 6 : mv.damage >= 16 ? 5 : 3;
      this.cameraRig.addShake(counterHit ? 0.18 : 0.09);
      this.audio.playHit(mv.damage >= 16 || counterHit ? 'heavy' : 'light');
    }

    defender.triggerHitFlash(mv.isRageArt ? 1.5 : 1.0);
    const vfxCol = mv.isRageArt
      ? attacker.spec.palette.emissiveAccent
      : counterHit
        ? '#ff4d2e'
        : '#f6b94c';
    this.spawnImpactVfx(contactPoint, vfxCol, mv.isRageArt ? 2.4 : mv.isLauncher ? 1.7 : 1.15, mv.isRageArt ? 24 : 12);

    this.lastPracticeInfo = {
      moveName: mv.silatName,
      notation: mv.notation,
      hitLevel: mv.hitLevel.toUpperCase(),
      startup: mv.startup,
      frameAdvantage: mv.hitStun - mv.recovery,
      lastDamage: dmg,
      comboDamage: this.comboDamage[attacker.slot],
    };

    this.onHitEvent({
      attackerSlot: attacker.slot,
      defenderSlot: defender.slot,
      move: mv,
      blocked: false,
      counterHit,
      wallSplat,
      damage: dmg,
      comboCount: this.comboCounter[attacker.slot],
      isJurus: Boolean(mv.isRageArt),
    });
  }

  private spawnImpactVfx(pos: THREE.Vector3, hexColor: string, scale: number, sparkCount: number): void {
    // 1. Expanding TSL Shockwave ring facing camera!
    const { material, progress } = createImpactWaveTSLMaterial(hexColor);
    const plane = new THREE.Mesh(new THREE.PlaneGeometry(1.1 * scale, 1.1 * scale), material);
    plane.position.copy(pos);
    this.vfxGroup.add(plane);
    this.waves.push({
      mesh: plane,
      progress,
      age: 0,
      duration: 0.28 + scale * 0.06,
      baseScale: scale,
    });

    // 2. Burst of crisp glowing golden/crimson sparks
    const sparkMat = new THREE.MeshBasicMaterial({
      color: hexColor,
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
    });
    for (let i = 0; i < sparkCount; i++) {
      const m = new THREE.Mesh(this.sparkGeo, sparkMat);
      m.position.copy(pos);
      const a = Math.random() * Math.PI * 2;
      const elev = (Math.random() - 0.3) * 3.8;
      const spd = 2.2 + Math.random() * 4.5 * scale;
      this.vfxGroup.add(m);
      this.sparks.push({
        mesh: m,
        vel: new THREE.Vector3(Math.cos(a) * spd, elev + 1.5, Math.sin(a) * spd),
        age: 0,
        maxAge: 0.22 + Math.random() * 0.22,
      });
    }
  }

  updateVfx(dt: number, camera: THREE.Camera): void {
    for (let i = this.waves.length - 1; i >= 0; i--) {
      const w = this.waves[i];
      w.age += dt;
      const t = Math.min(1, w.age / w.duration);
      w.progress.value = t;
      w.mesh.quaternion.copy(camera.quaternion);
      w.mesh.scale.setScalar(0.5 + t * 1.45 * w.baseScale);
      if (t >= 1) {
        this.vfxGroup.remove(w.mesh);
        w.mesh.geometry.dispose();
        (w.mesh.material as THREE.Material).dispose();
        this.waves.splice(i, 1);
      }
    }

    for (let i = this.sparks.length - 1; i >= 0; i--) {
      const s = this.sparks[i];
      s.age += dt;
      s.vel.y -= 9.5 * dt;
      s.mesh.position.addScaledVector(s.vel, dt);
      const t = 1 - s.age / s.maxAge;
      s.mesh.scale.setScalar(Math.max(0.01, t));
      if (s.age >= s.maxAge) {
        this.vfxGroup.remove(s.mesh);
        this.sparks.splice(i, 1);
      }
    }
  }

  private savePrevButtons(slot: 0 | 1, inp: InputSnapshot): void {
    this.prevButtons[slot] = {
      lp: inp.lp,
      rp: inp.rp,
      lk: inp.lk,
      rk: inp.rk,
      throwBtn: inp.throwBtn,
      rageBtn: inp.rageBtn,
      sidestepUp: inp.sidestepUp,
      sidestepDown: inp.sidestepDown,
    };
  }
}
