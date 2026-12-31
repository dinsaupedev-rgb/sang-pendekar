import type { InputSnapshot } from '@silat/shared';
import type { FighterEntity } from './fighter';
import { emptyInput } from './input';

export type AIDifficulty = 'murid' | 'pendekar' | 'mahaguru';
export type PracticeDummyMode = 'stand' | 'guard' | 'crouch' | 'cpu';

/**
 * Pencak Silat Tekken-Style AI Opponent.
 * Spaces intelligently, reacts with High/Low guards, uses 3D sidesteps,
 * chains 1,2,4 combos & df+2 launchers into air juggles, and unleashes Jurus Pamungkas in Rage.
 */
export class SilatAIController {
  difficulty: AIDifficulty = 'pendekar';
  private decisionCooldown = 0;
  private plannedAction: 'approach' | 'retreat' | 'guard_h' | 'guard_l' | 'sidestep' | 'string_124' | 'launch' | 'sweep' | 'throw' | 'rage' = 'approach';
  private stringStep = 0;
  private stringTimer = 0;

  computeInput(me: FighterEntity, opp: FighterEntity, dummyMode?: PracticeDummyMode): InputSnapshot {
    const out = emptyInput();

    if (dummyMode && dummyMode !== 'cpu') {
      if (dummyMode === 'guard') {
        out.guard = true;
        if (opp.activeMove?.hitLevel === 'low') out.crouch = true;
      } else if (dummyMode === 'crouch') {
        out.crouch = true;
      }
      return out;
    }

    const dx = opp.position.x - me.position.x;
    const dz = opp.position.z - me.position.z;
    const dist = Math.hypot(dx, dz);
    // Relative X direction toward opponent for slot 1 (screen-left is -1 when on right)
    const dirToward = me.slot === 1 ? -1 : 1;

    const reactionProb =
      this.difficulty === 'mahaguru' ? 0.78 : this.difficulty === 'pendekar' ? 0.54 : 0.28;
    const aggression =
      this.difficulty === 'mahaguru' ? 0.82 : this.difficulty === 'pendekar' ? 0.58 : 0.36;

    // 1. Air juggle follow-up if opponent is launched!
    if (opp.state === 'launched' && dist < 2.2) {
      out.moveX = dirToward;
      if (this.stringTimer % 10 === 0) out.lp = true;
      else if (this.stringTimer % 10 === 4) out.rp = true;
      else if (this.stringTimer % 10 === 8) out.rk = true;
      this.stringTimer++;
      return out;
    }

    // 2. Reactive Guard against incoming opponent attack!
    if (opp.state === 'attack' && opp.activeMove && dist < 2.4 && this.decisionCooldown <= 6) {
      if (Math.random() < reactionProb) {
        this.plannedAction = opp.activeMove.hitLevel === 'low' ? 'guard_l' : 'guard_h';
        this.decisionCooldown = 16;
      }
    }

    // 3. Re-evaluate tactical plan when cooldown expires
    this.decisionCooldown--;
    if (this.decisionCooldown <= 0) {
      const r = Math.random();
      if (me.isRageReady() && dist < 2.4 && r < 0.42) {
        this.plannedAction = 'rage';
        this.decisionCooldown = 28;
      } else if (dist > 2.35) {
        this.plannedAction = r < 0.8 ? 'approach' : 'sidestep';
        this.decisionCooldown = 18 + Math.floor(Math.random() * 14);
      } else if (dist < 1.35 && r < 0.22 * aggression) {
        this.plannedAction = 'throw';
        this.decisionCooldown = 22;
      } else if (r < 0.34 * aggression) {
        this.plannedAction = 'string_124';
        this.stringStep = 0;
        this.stringTimer = 0;
        this.decisionCooldown = 34;
      } else if (r < 0.52 * aggression) {
        this.plannedAction = 'launch';
        this.decisionCooldown = 24;
      } else if (r < 0.68 * aggression) {
        this.plannedAction = 'sweep';
        this.decisionCooldown = 24;
      } else if (r < 0.80) {
        this.plannedAction = 'sidestep';
        this.decisionCooldown = 18;
      } else if (r < 0.90) {
        this.plannedAction = 'guard_h';
        this.decisionCooldown = 16;
      } else {
        this.plannedAction = 'retreat';
        this.decisionCooldown = 15;
      }
    }

    // 4. Execute planned tactic cleanly
    switch (this.plannedAction) {
      case 'approach':
        out.moveX = dirToward;
        break;
      case 'retreat':
        out.moveX = -dirToward;
        break;
      case 'guard_h':
        out.guard = true;
        break;
      case 'guard_l':
        out.guard = true;
        out.crouch = true;
        break;
      case 'sidestep':
        if (this.decisionCooldown === 17) {
          if (Math.random() < 0.5) out.sidestepUp = true;
          else out.sidestepDown = true;
        } else if (this.decisionCooldown === 6 && dist < 2.0) {
          out.rp = true;
        }
        break;
      case 'string_124':
        this.stringTimer++;
        if (this.stringTimer === 2) out.lp = true;
        else if (this.stringTimer === 13) out.rp = true;
        else if (this.stringTimer === 24) out.rk = true;
        break;
      case 'launch':
        out.crouch = true;
        out.moveX = dirToward;
        if (this.decisionCooldown === 22) out.rp = true;
        break;
      case 'sweep':
        out.crouch = true;
        if (this.decisionCooldown === 22) out.rk = true;
        break;
      case 'throw':
        if (this.decisionCooldown === 20) out.throwBtn = true;
        break;
      case 'rage':
        if (this.decisionCooldown === 26) out.rageBtn = true;
        break;
    }

    return out;
  }
}
