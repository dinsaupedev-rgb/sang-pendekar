import * as THREE from 'three/webgpu';
import {
  ROUND_TIME_SECONDS,
  ROUNDS_TO_WIN,
  type FighterId,
  type FighterSyncState,
  type InputSnapshot,
  type PlayerSlot,
  type StageId,
} from '@silat/shared';
import type { AssetManager } from '../engine/assets';
import type { SilatAudioEngine } from '../engine/audio';
import { FightingCameraRig } from '../engine/camera';
import { RapierPhysicsWorld } from '../engine/physics';
import type { RendererContext } from '../engine/renderer';
import { SilatAIController, type AIDifficulty, type PracticeDummyMode } from './ai';
import { CombatSystem, type CombatHitEvent, type PracticeFrameInfo } from './combat';
import { FighterEntity } from './fighter';
import { emptyInput, InputManager } from './input';
import type { MultiplayerClient } from './netcode';
import { ArenaStageManager } from './stages';

export type GameMode = 'vs_ai' | 'local_2p' | 'online_ws' | 'practice';

export type MatchPhase = 'menu' | 'intro' | 'fighting' | 'round_over' | 'match_over';

export interface HudSnapshot {
  p1Hp: number;
  p1MaxHp: number;
  p1Rage: number;
  p1RageReady: boolean;
  p2Hp: number;
  p2MaxHp: number;
  p2Rage: number;
  p2RageReady: boolean;
  p1Rounds: number;
  p2Rounds: number;
  roundNumber: number;
  timerSeconds: number;
  p1Combo: number;
  p1ComboDamage: number;
  p2Combo: number;
  p2ComboDamage: number;
  practiceInfo: PracticeFrameInfo | null;
  physicsStepsPerSec: number;
  fps: number;
}

export interface MatchCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onCallout: (title: string, subtitle?: string, tone?: 'gold' | 'crimson' | 'jurus' | 'ko') => void;
  onHitBanner: (evt: CombatHitEvent) => void;
  onMatchOver: (winnerSlot: PlayerSlot | 'draw', winnerName: string, p1Rounds: number, p2Rounds: number) => void;
}

export class MatchEngine {
  readonly physics = new RapierPhysicsWorld();
  readonly cameraRig: FightingCameraRig;
  readonly stageManager: ArenaStageManager;
  readonly input = new InputManager();
  readonly ai = new SilatAIController();
  readonly combat: CombatSystem;

  private fighters: [FighterEntity | null, FighterEntity | null] = [null, null];
  private showcaseFighter: FighterEntity | null = null;
  private showcasePos = new THREE.Vector3(0, 0, 0);

  mode: GameMode = 'vs_ai';
  phase: MatchPhase = 'menu';
  paused = false;

  selectedP1: FighterId = 'satria';
  selectedP2: FighterId = 'kirana';
  selectedStage: StageId = 'keraton_pendopo';

  // Practice controls
  practiceDummy: PracticeDummyMode = 'stand';
  practiceAutoHeal = true;
  practiceShowHitboxes = false;
  private practiceIdleHealTimer = 0;

  // Online sync
  netcode: MultiplayerClient | null = null;
  localOnlineSlot: PlayerSlot = 0;
  private netFrame = 0;

  // Match rounds & timer
  private p1Rounds = 0;
  private p2Rounds = 0;
  private roundNumber = 1;
  private roundTimer = ROUND_TIME_SECONDS;
  private phaseTimer = 0;
  private slowMoScale = 1.0;

  // Telemetry & main loop
  private rafId = 0;
  private lastTime = 0;
  private fpsFrames = 0;
  private fpsAccum = 0;
  private currentFps = 60;
  private stepCountWindow = 0;
  private currentPhysicsHz = 120;
  private hudEmitAccum = 0;

  constructor(
    private ctx: RendererContext,
    private assets: AssetManager,
    private audio: SilatAudioEngine,
    private cb: MatchCallbacks
  ) {
    this.cameraRig = new FightingCameraRig(ctx.camera);
    this.stageManager = new ArenaStageManager(ctx.scene, assets);
    this.combat = new CombatSystem(
      ctx.scene,
      this.physics,
      audio,
      this.cameraRig,
      (evt) => {
        this.practiceIdleHealTimer = 0;
        this.cb.onHitBanner(evt);
      },
      (attacker) => {
        this.cb.onCallout(attacker.spec.jurusName, `${attacker.spec.name} · ${attacker.spec.weaponName}`, 'jurus');
      }
    );
  }

  async init(): Promise<void> {
    await this.physics.init();
    await this.stageManager.loadStage(this.selectedStage);
    await this.showTitleShowcase('satria', 'kirana');

    this.lastTime = performance.now();
    const tick = (now: number) => {
      this.rafId = requestAnimationFrame(tick);
      const rawDt = Math.min(0.05, Math.max(0.001, (now - this.lastTime) / 1000));
      this.lastTime = now;
      this.update(rawDt);
    };
    this.rafId = requestAnimationFrame(tick);
  }

  setDifficulty(diff: AIDifficulty): void {
    this.ai.difficulty = diff;
  }

  setPracticeHitboxes(enabled: boolean): void {
    this.practiceShowHitboxes = enabled;
    this.combat.hitboxDebugGroup.visible = enabled;
  }

  refillPracticeRage(): void {
    if (this.fighters[0]) {
      this.fighters[0].rage = 100;
      this.fighters[0].rageUsedThisRound = false;
    }
    if (this.fighters[1]) {
      this.fighters[1].rage = 100;
      this.fighters[1].rageUsedThisRound = false;
    }
  }

  async changeStage(stageId: StageId): Promise<void> {
    this.selectedStage = stageId;
    const spec = await this.stageManager.loadStage(stageId);
    this.physics.buildArenaWalls(spec.arenaRadius);
  }

  /**
   * Dramatic live 3D Title Screen duel standoff in the arena!
   */
  async showTitleShowcase(f1Id: FighterId, f2Id: FighterId): Promise<void> {
    this.phase = 'menu';
    this.paused = false;
    this.clearShowcase();
    await this.spawnFighters(f1Id, f2Id);
    if (this.fighters[0]) this.fighters[0].resetForRound(-1.55, 0, Math.PI * 0.5);
    if (this.fighters[1]) this.fighters[1].resetForRound(1.55, 0, -Math.PI * 0.5);
    this.physics.resetFighterPosition(0, -1.55, 0);
    this.physics.resetFighterPosition(1, 1.55, 0);
    this.cameraRig.mode = 'title';
  }

  /**
   * Live 3D turntable preview of the hovered/selected Pencak Silat warrior!
   */
  async showCharacterPreview(fighterId: FighterId): Promise<void> {
    this.phase = 'menu';
    this.clearFighters();
    this.clearShowcase();
    const f = await FighterEntity.create(0, fighterId, this.assets);
    f.resetForRound(0, 0, 0.25);
    this.showcaseFighter = f;
    this.ctx.scene.add(f.group);
    this.cameraRig.mode = 'select';
  }

  async startMatch(
    mode: GameMode,
    p1Id: FighterId,
    p2Id: FighterId,
    stageId: StageId,
    onlineSlot: PlayerSlot = 0
  ): Promise<void> {
    this.mode = mode;
    this.selectedP1 = p1Id;
    this.selectedP2 = p2Id;
    this.localOnlineSlot = onlineSlot;
    this.paused = false;
    this.slowMoScale = 1.0;
    this.clearShowcase();

    if (this.stageManager.currentStageId !== stageId) {
      await this.changeStage(stageId);
    }

    await this.spawnFighters(p1Id, p2Id);
    this.p1Rounds = 0;
    this.p2Rounds = 0;
    this.roundNumber = 1;
    this.netFrame = 0;
    this.beginRound();
  }

  private beginRound(): void {
    const f0 = this.fighters[0];
    const f1 = this.fighters[1];
    if (!f0 || !f1) return;

    f0.resetForRound(-1.75, 0, Math.PI * 0.5);
    f1.resetForRound(1.75, 0, -Math.PI * 0.5);
    this.physics.resetFighterPosition(0, -1.75, 0);
    this.physics.resetFighterPosition(1, 1.75, 0);
    this.combat.resetRound();

    this.roundTimer = ROUND_TIME_SECONDS;
    this.phase = 'intro';
    this.phaseTimer = 1.65;
    this.slowMoScale = 1.0;
    this.cameraRig.mode = 'combat';

    const label =
      this.mode === 'practice'
        ? 'LATIHAN SILAT'
        : this.p1Rounds === ROUNDS_TO_WIN - 1 && this.p2Rounds === ROUNDS_TO_WIN - 1
          ? 'RONDE FINAL'
          : `RONDE ${this.roundNumber}`;

    this.audio.playGamelanGong(true);
    this.cb.onCallout(label, 'SIAP PASANG...', 'gold');
    this.emitHud();
  }

  applyRemoteRoundSync(winnerSlot: PlayerSlot | 'draw', roundNum: number): void {
    if (this.phase === 'round_over' || this.phase === 'match_over') return;
    if (roundNum !== this.roundNumber) return;
    this.finishRound(winnerSlot, false);
  }

  applyRemoteSnapshot(remoteSlot: PlayerSlot, state: FighterSyncState): void {
    const target = this.fighters[remoteSlot];
    if (!target) return;
    // Soft authoritative reconciliation if drift exceeds 0.35m
    const dx = state.x - target.position.x;
    const dy = state.y - target.position.y;
    const dz = state.z - target.position.z;
    if (Math.hypot(dx, dy, dz) > 0.35) {
      this.physics.syncDirectState(remoteSlot, state.x, state.y, state.z, state.vx, state.vy, state.vz);
    }
    target.facing = state.facing;
  }

  private finishRound(winnerSlot: PlayerSlot | 'draw', notifyNet = true): void {
    if (this.phase !== 'fighting') return;
    this.phase = 'round_over';
    this.phaseTimer = 2.6;
    this.slowMoScale = 0.32;

    if (winnerSlot === 0) this.p1Rounds++;
    else if (winnerSlot === 1) this.p2Rounds++;

    if (notifyNet && this.mode === 'online_ws' && this.netcode && this.localOnlineSlot === 0) {
      this.netcode.sendRoundEvent(winnerSlot, this.roundNumber);
    }

    const f0 = this.fighters[0];
    const f1 = this.fighters[1];
    if (winnerSlot === 0 && f0) {
      f0.state = 'victory';
      f0.playAnimation('victory', 0.12, true);
    } else if (winnerSlot === 1 && f1) {
      f1.state = 'victory';
      f1.playAnimation('victory', 0.12, true);
    }

    const title = winnerSlot === 'draw' ? 'SERI!' : 'K.O.!';
    const subtitle =
      winnerSlot === 0 && f0
        ? `${f0.spec.name} WINS ROUND ${this.roundNumber}`
        : winnerSlot === 1 && f1
          ? `${f1.spec.name} WINS ROUND ${this.roundNumber}`
          : 'DOUBLE KNOCKOUT';

    this.cb.onCallout(title, subtitle, 'ko');
    this.emitHud();
  }

  private update(rawDt: number): void {
    // Telemetry FPS + real Rapier 120Hz step verification
    this.fpsFrames++;
    this.fpsAccum += rawDt;
    if (this.fpsAccum >= 0.5) {
      this.currentFps = Math.round(this.fpsFrames / this.fpsAccum);
      this.currentPhysicsHz = Math.round(this.stepCountWindow / this.fpsAccum);
      this.fpsFrames = 0;
      this.stepCountWindow = 0;
      this.fpsAccum = 0;
    }

    this.stageManager.update(rawDt);

    if (this.paused) {
      this.ctx.renderer.render(this.ctx.scene, this.ctx.camera);
      return;
    }

    const simDt = rawDt * this.slowMoScale;
    if (this.slowMoScale < 1.0) {
      this.slowMoScale = Math.min(1.0, this.slowMoScale + rawDt * 0.75);
    }

    // Character select live 3D showcase turntable
    if (this.showcaseFighter) {
      this.showcaseFighter.facing += rawDt * 0.42;
      this.showcaseFighter.updateVisuals(rawDt, { x: 0, y: 0, z: 0 });
      this.cameraRig.update(rawDt, this.showcasePos, this.showcasePos, this.showcasePos);
      this.ctx.renderer.render(this.ctx.scene, this.ctx.camera);
      return;
    }

    const f0 = this.fighters[0];
    const f1 = this.fighters[1];
    if (!f0 || !f1) {
      this.ctx.renderer.render(this.ctx.scene, this.ctx.camera);
      return;
    }

    // Phase timers (Intro -> MULAI -> Round Over -> Next Round / Match Over)
    if (this.phase === 'intro') {
      this.phaseTimer -= rawDt;
      if (this.phaseTimer <= 0) {
        this.phase = 'fighting';
        this.audio.playGamelanGong(false);
        this.cb.onCallout('MULAI!', 'FIGHT!', 'crimson');
      }
    } else if (this.phase === 'fighting') {
      if (this.mode !== 'practice') {
        this.roundTimer = Math.max(0, this.roundTimer - rawDt);
        if (this.roundTimer <= 0) {
          const p1Ratio = f0.hp / f0.maxHp;
          const p2Ratio = f1.hp / f1.maxHp;
          const winner: PlayerSlot | 'draw' = p1Ratio > p2Ratio ? 0 : p2Ratio > p1Ratio ? 1 : 'draw';
          this.finishRound(winner);
        }
      } else if (this.practiceAutoHeal) {
        this.practiceIdleHealTimer += rawDt;
        if (this.practiceIdleHealTimer > 2.2) {
          f0.hp = Math.min(f0.maxHp, f0.hp + rawDt * 90);
          f1.hp = Math.min(f1.maxHp, f1.hp + rawDt * 90);
        }
      }
    } else if (this.phase === 'round_over') {
      this.phaseTimer -= rawDt;
      if (this.phaseTimer <= 0) {
        if (this.p1Rounds >= ROUNDS_TO_WIN || this.p2Rounds >= ROUNDS_TO_WIN) {
          this.phase = 'match_over';
          this.cameraRig.mode = 'victory';
          const winner: PlayerSlot | 'draw' =
            this.p1Rounds > this.p2Rounds ? 0 : this.p2Rounds > this.p1Rounds ? 1 : 'draw';
          const winnerName =
            winner === 0 ? f0.spec.name : winner === 1 ? f1.spec.name : 'DRAW';
          this.cb.onMatchOver(winner, winnerName, this.p1Rounds, this.p2Rounds);
        } else {
          this.roundNumber++;
          this.beginRound();
        }
      }
    }

    // Step Rapier3D WASM physics at FIXED 120Hz; execute 60Hz Tekken combat on every even substep!
    const alpha = this.physics.advance(simDt, (_subDt, stepIndex) => {
      if (this.phase === 'menu') return;
      if (stepIndex % 2 !== 0) return; // Exactly 60Hz combat clock synchronized to 120Hz physics!

      let in0: InputSnapshot = emptyInput();
      let in1: InputSnapshot = emptyInput();

      if (this.phase === 'fighting') {
        if (this.mode === 'vs_ai') {
          in0 = this.input.poll(0);
          in1 = this.ai.computeInput(f1, f0);
        } else if (this.mode === 'local_2p') {
          in0 = this.input.poll(0);
          in1 = this.input.poll(1);
        } else if (this.mode === 'practice') {
          in0 = this.input.poll(0);
          in1 = this.ai.computeInput(f1, f0, this.practiceDummy);
        } else if (this.mode === 'online_ws') {
          const localInp = this.input.poll(0);
          const remoteInp = this.netcode?.latestRemoteInput ?? emptyInput();
          if (this.localOnlineSlot === 0) {
            in0 = localInp;
            in1 = remoteInp;
          } else {
            in0 = remoteInp;
            in1 = localInp;
          }
          this.netFrame++;
          if (this.netcode?.connected) {
            const localF = this.localOnlineSlot === 0 ? f0 : f1;
            const sendState = this.netFrame % 3 === 0 ? localF.toSyncState(this.physics.getVelocity(this.localOnlineSlot)) : undefined;
            this.netcode.sendInputFrame(this.netFrame, localInp, sendState);
          }
        }
      }

      this.combat.stepCombatFrame(f0, f1, in0, in1, this.phase === 'fighting');

      // Check KO in fighting phase
      if (this.phase === 'fighting' && this.mode !== 'practice') {
        if (f0.hp <= 0 || f1.hp <= 0) {
          const winner: PlayerSlot | 'draw' =
            f0.hp <= 0 && f1.hp <= 0 ? 'draw' : f1.hp <= 0 ? 0 : 1;
          this.finishRound(winner);
        }
      } else if (this.phase === 'fighting' && this.mode === 'practice') {
        // In practice mode prevent actual KO death
        if (f0.hp <= 1) f0.hp = f0.maxHp;
        if (f1.hp <= 1) f1.hp = f1.maxHp;
      }
    });

    this.stepCountWindow += this.physics.lastFrameSteps;

    // Update interpolated fighter transforms & skeletal animations
    const animDt = this.combat.hitStopFrames > 0 ? 0 : simDt;
    f0.updateVisuals(animDt, this.physics.getInterpolatedPos(0, alpha));
    f1.updateVisuals(animDt, this.physics.getInterpolatedPos(1, alpha));

    this.combat.updateVfx(rawDt, this.ctx.camera);

    const victorPos = this.p1Rounds >= this.p2Rounds ? f0.position : f1.position;
    this.cameraRig.update(rawDt, f0.position, f1.position, victorPos);

    this.ctx.renderer.render(this.ctx.scene, this.ctx.camera);

    this.hudEmitAccum += rawDt;
    if (this.hudEmitAccum >= 1 / 30 && this.phase !== 'menu') {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private emitHud(): void {
    const f0 = this.fighters[0];
    const f1 = this.fighters[1];
    if (!f0 || !f1) return;
    this.cb.onHudUpdate({
      p1Hp: f0.hp,
      p1MaxHp: f0.maxHp,
      p1Rage: f0.rage,
      p1RageReady: f0.isRageReady(),
      p2Hp: f1.hp,
      p2MaxHp: f1.maxHp,
      p2Rage: f1.rage,
      p2RageReady: f1.isRageReady(),
      p1Rounds: this.p1Rounds,
      p2Rounds: this.p2Rounds,
      roundNumber: this.roundNumber,
      timerSeconds: Math.ceil(this.roundTimer),
      p1Combo: this.combat.comboCounter[0],
      p1ComboDamage: this.combat.comboDamage[0],
      p2Combo: this.combat.comboCounter[1],
      p2ComboDamage: this.combat.comboDamage[1],
      practiceInfo: this.mode === 'practice' ? this.combat.lastPracticeInfo : null,
      physicsStepsPerSec: this.currentPhysicsHz,
      fps: this.currentFps,
    });
  }

  private async spawnFighters(p1Id: FighterId, p2Id: FighterId): Promise<void> {
    this.clearFighters();
    const [f0, f1] = await Promise.all([
      FighterEntity.create(0, p1Id, this.assets),
      FighterEntity.create(1, p2Id, this.assets),
    ]);
    this.fighters = [f0, f1];
    this.ctx.scene.add(f0.group, f1.group);
    this.physics.createFighterBody(0, -1.75, 0, f0.spec.weight);
    this.physics.createFighterBody(1, 1.75, 0, f1.spec.weight);
  }

  private clearFighters(): void {
    for (const slot of [0, 1] as const) {
      const f = this.fighters[slot];
      if (f) {
        this.ctx.scene.remove(f.group);
        this.fighters[slot] = null;
      }
    }
  }

  private clearShowcase(): void {
    if (this.showcaseFighter) {
      this.ctx.scene.remove(this.showcaseFighter.group);
      this.showcaseFighter = null;
    }
  }

  dispose(): void {
    cancelAnimationFrame(this.rafId);
    this.input.dispose();
  }
}
