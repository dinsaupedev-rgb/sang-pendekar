import type { FighterId } from './fighters.js';

export type HitLevel = 'high' | 'mid' | 'low' | 'throw' | 'unblockable';

export type AnimClipName =
  | 'idle'
  | 'walk_fwd'
  | 'walk_back'
  | 'sidestep_l'
  | 'sidestep_r'
  | 'guard_high'
  | 'guard_low'
  | 'lp'
  | 'rp'
  | 'lk'
  | 'rk'
  | 'uppercut'
  | 'low_sweep'
  | 'spin_kick'
  | 'palm_thrust'
  | 'throw_grab'
  | 'jurus_pamungkas'
  | 'hit_high'
  | 'hit_low'
  | 'launched'
  | 'knockdown'
  | 'wakeup'
  | 'victory'
  | 'defeat';

export type AttackButton = 'LP' | 'RP' | 'LK' | 'RK' | 'THROW' | 'RAGE';

export type InputDirection = 'N' | 'F' | 'B' | 'D' | 'DF' | 'UF' | 'SS';

export interface MoveDefinition {
  id: string;
  name: string;
  silatName: string;
  notation: string;
  button: AttackButton;
  direction: InputDirection;
  hitLevel: HitLevel;
  /** Frame timings at 60Hz combat clock (2 Rapier 120Hz substeps per combat frame) */
  startup: number;
  active: number;
  recovery: number;
  damage: number;
  chipDamage: number;
  hitStun: number;
  blockStun: number;
  knockback: number;
  /** Vertical launch impulse for Tekken-style air juggles */
  launchVelocityY: number;
  knockdown: boolean;
  wallSplat: boolean;
  homing: boolean;
  range: number;
  hitboxRadius: number;
  limbBone: 'HandL' | 'HandR' | 'FootL' | 'FootR' | 'WeaponAnchorR';
  animation: AnimClipName;
  drawsWeapon?: boolean;
  isRageArt?: boolean;
  isLauncher?: boolean;
  /** Valid combo cancel window (frame range during hit/recovery) into next move IDs */
  cancelWindow?: [number, number];
  followUps?: Partial<Record<AttackButton, string>>;
  /** Forward step momentum during startup */
  forwardLunge: number;
}

export const CORE_MOVES: Record<string, MoveDefinition> = {
  lp_jab: {
    id: 'lp_jab',
    name: 'Lead Jab',
    silatName: 'Pukulan Depan',
    notation: '1',
    button: 'LP',
    direction: 'N',
    hitLevel: 'high',
    startup: 10,
    active: 4,
    recovery: 12,
    damage: 10,
    chipDamage: 1,
    hitStun: 18,
    blockStun: 11,
    knockback: 1.8,
    launchVelocityY: 0,
    knockdown: false,
    wallSplat: false,
    homing: false,
    range: 1.48,
    hitboxRadius: 0.42,
    limbBone: 'HandL',
    animation: 'lp',
    cancelWindow: [12, 22],
    followUps: { RP: 'combo_1_2', LP: 'combo_1_1' },
    forwardLunge: 0.8,
  },
  combo_1_1: {
    id: 'combo_1_1',
    name: 'Double Snap Jab',
    silatName: 'Pukulan Ganda',
    notation: '1, 1',
    button: 'LP',
    direction: 'N',
    hitLevel: 'high',
    startup: 9,
    active: 4,
    recovery: 14,
    damage: 11,
    chipDamage: 1,
    hitStun: 19,
    blockStun: 12,
    knockback: 2.0,
    launchVelocityY: 0,
    knockdown: false,
    wallSplat: false,
    homing: false,
    range: 1.52,
    hitboxRadius: 0.44,
    limbBone: 'HandL',
    animation: 'lp',
    cancelWindow: [11, 22],
    followUps: { RP: 'combo_1_1_2' },
    forwardLunge: 1.0,
  },
  combo_1_1_2: {
    id: 'combo_1_1_2',
    name: 'Flash Tiger Palm',
    silatName: 'Tamparan Kilat',
    notation: '1, 1, 2',
    button: 'RP',
    direction: 'N',
    hitLevel: 'mid',
    startup: 12,
    active: 5,
    recovery: 22,
    damage: 18,
    chipDamage: 3,
    hitStun: 26,
    blockStun: 14,
    knockback: 4.8,
    launchVelocityY: 2.2,
    knockdown: true,
    wallSplat: true,
    homing: false,
    range: 1.64,
    hitboxRadius: 0.48,
    limbBone: 'HandR',
    animation: 'palm_thrust',
    forwardLunge: 1.9,
  },
  combo_1_2: {
    id: 'combo_1_2',
    name: 'One-Two Cross',
    silatName: 'Pukulan Silang',
    notation: '1, 2',
    button: 'RP',
    direction: 'N',
    hitLevel: 'high',
    startup: 10,
    active: 4,
    recovery: 15,
    damage: 13,
    chipDamage: 2,
    hitStun: 20,
    blockStun: 12,
    knockback: 2.2,
    launchVelocityY: 0,
    knockdown: false,
    wallSplat: false,
    homing: false,
    range: 1.56,
    hitboxRadius: 0.45,
    limbBone: 'HandR',
    animation: 'rp',
    cancelWindow: [12, 24],
    followUps: { RK: 'combo_1_2_4', LK: 'combo_1_2_3' },
    forwardLunge: 1.1,
  },
  combo_1_2_4: {
    id: 'combo_1_2_4',
    name: 'Crescent Roundhouse',
    silatName: 'Tendangan Sabit',
    notation: '1, 2, 4',
    button: 'RK',
    direction: 'N',
    hitLevel: 'high',
    startup: 13,
    active: 5,
    recovery: 21,
    damage: 21,
    chipDamage: 3,
    hitStun: 28,
    blockStun: 14,
    knockback: 5.4,
    launchVelocityY: 2.6,
    knockdown: true,
    wallSplat: true,
    homing: true,
    range: 1.85,
    hitboxRadius: 0.52,
    limbBone: 'FootR',
    animation: 'spin_kick',
    forwardLunge: 1.8,
  },
  combo_1_2_3: {
    id: 'combo_1_2_3',
    name: 'Mid Snap Thrust',
    silatName: 'Tendangan T',
    notation: '1, 2, 3',
    button: 'LK',
    direction: 'N',
    hitLevel: 'mid',
    startup: 13,
    active: 5,
    recovery: 20,
    damage: 17,
    chipDamage: 2,
    hitStun: 24,
    blockStun: 13,
    knockback: 3.9,
    launchVelocityY: 0,
    knockdown: false,
    wallSplat: true,
    homing: false,
    range: 1.76,
    hitboxRadius: 0.48,
    limbBone: 'FootL',
    animation: 'lk',
    forwardLunge: 1.5,
  },
  rp_cross: {
    id: 'rp_cross',
    name: 'Right Straight',
    silatName: 'Pukulan Lurus',
    notation: '2',
    button: 'RP',
    direction: 'N',
    hitLevel: 'high',
    startup: 12,
    active: 4,
    recovery: 15,
    damage: 14,
    chipDamage: 2,
    hitStun: 20,
    blockStun: 12,
    knockback: 2.4,
    launchVelocityY: 0,
    knockdown: false,
    wallSplat: false,
    homing: false,
    range: 1.56,
    hitboxRadius: 0.45,
    limbBone: 'HandR',
    animation: 'rp',
    cancelWindow: [13, 24],
    followUps: { LP: 'combo_2_1', RK: 'combo_1_2_4' },
    forwardLunge: 1.1,
  },
  combo_2_1: {
    id: 'combo_2_1',
    name: 'Backfist Whip',
    silatName: 'Sabetan Punggung',
    notation: '2, 1',
    button: 'LP',
    direction: 'N',
    hitLevel: 'mid',
    startup: 11,
    active: 4,
    recovery: 17,
    damage: 15,
    chipDamage: 2,
    hitStun: 22,
    blockStun: 13,
    knockback: 2.9,
    launchVelocityY: 0,
    knockdown: false,
    wallSplat: false,
    homing: true,
    range: 1.58,
    hitboxRadius: 0.46,
    limbBone: 'HandL',
    animation: 'lp',
    cancelWindow: [13, 24],
    followUps: { RP: 'combo_1_1_2' },
    forwardLunge: 1.2,
  },
  lk_front_kick: {
    id: 'lk_front_kick',
    name: 'Front Side Kick',
    silatName: 'Tendangan Depan',
    notation: '3',
    button: 'LK',
    direction: 'N',
    hitLevel: 'mid',
    startup: 14,
    active: 5,
    recovery: 18,
    damage: 16,
    chipDamage: 2,
    hitStun: 22,
    blockStun: 13,
    knockback: 3.3,
    launchVelocityY: 0,
    knockdown: false,
    wallSplat: false,
    homing: false,
    range: 1.78,
    hitboxRadius: 0.48,
    limbBone: 'FootL',
    animation: 'lk',
    cancelWindow: [16, 28],
    followUps: { RK: 'combo_3_4' },
    forwardLunge: 1.4,
  },
  combo_3_4: {
    id: 'combo_3_4',
    name: 'Spinning Heel Slash',
    silatName: 'Tendangan Putar Belakang',
    notation: '3, 4',
    button: 'RK',
    direction: 'N',
    hitLevel: 'high',
    startup: 14,
    active: 5,
    recovery: 22,
    damage: 22,
    chipDamage: 3,
    hitStun: 28,
    blockStun: 14,
    knockback: 5.2,
    launchVelocityY: 3.2,
    knockdown: true,
    wallSplat: true,
    homing: true,
    range: 1.88,
    hitboxRadius: 0.52,
    limbBone: 'FootR',
    animation: 'spin_kick',
    forwardLunge: 1.7,
  },
  rk_roundhouse: {
    id: 'rk_roundhouse',
    name: 'High Whip Kick',
    silatName: 'Tendangan Sabit Tinggi',
    notation: '4',
    button: 'RK',
    direction: 'N',
    hitLevel: 'high',
    startup: 13,
    active: 5,
    recovery: 18,
    damage: 18,
    chipDamage: 2,
    hitStun: 24,
    blockStun: 13,
    knockback: 3.8,
    launchVelocityY: 1.6,
    knockdown: false,
    wallSplat: true,
    homing: true,
    range: 1.82,
    hitboxRadius: 0.5,
    limbBone: 'FootR',
    animation: 'rk',
    forwardLunge: 1.3,
  },
  df2_launcher: {
    id: 'df2_launcher',
    name: 'Rising Dragon Uppercut',
    silatName: 'Sodokan Naga (Launcher)',
    notation: 'd/f+2',
    button: 'RP',
    direction: 'DF',
    hitLevel: 'mid',
    startup: 15,
    active: 5,
    recovery: 23,
    damage: 18,
    chipDamage: 2,
    hitStun: 38,
    blockStun: 12,
    knockback: 1.6,
    launchVelocityY: 7.4,
    knockdown: false,
    wallSplat: false,
    homing: false,
    range: 1.62,
    hitboxRadius: 0.5,
    limbBone: 'HandR',
    animation: 'uppercut',
    isLauncher: true,
    forwardLunge: 1.7,
  },
  uf4_hopkick: {
    id: 'uf4_hopkick',
    name: 'Garuda Hop Kick',
    silatName: 'Tendangan Terbang (Launcher)',
    notation: 'f+4',
    button: 'RK',
    direction: 'F',
    hitLevel: 'mid',
    startup: 16,
    active: 5,
    recovery: 24,
    damage: 20,
    chipDamage: 3,
    hitStun: 40,
    blockStun: 12,
    knockback: 1.9,
    launchVelocityY: 7.8,
    knockdown: false,
    wallSplat: false,
    homing: false,
    range: 1.85,
    hitboxRadius: 0.52,
    limbBone: 'FootR',
    animation: 'rk',
    isLauncher: true,
    forwardLunge: 2.1,
  },
  d3_low_poke: {
    id: 'd3_low_poke',
    name: 'Ankle Shin Check',
    silatName: 'Sapuan Pendek',
    notation: 'd+3',
    button: 'LK',
    direction: 'D',
    hitLevel: 'low',
    startup: 14,
    active: 5,
    recovery: 17,
    damage: 13,
    chipDamage: 1,
    hitStun: 20,
    blockStun: 11,
    knockback: 1.9,
    launchVelocityY: 0,
    knockdown: false,
    wallSplat: false,
    homing: false,
    range: 1.72,
    hitboxRadius: 0.46,
    limbBone: 'FootL',
    animation: 'low_sweep',
    forwardLunge: 1.2,
  },
  d4_sweep: {
    id: 'd4_sweep',
    name: 'Silat Floor Sweep',
    silatName: 'Sapuan Bawah Harimau',
    notation: 'd+4',
    button: 'RK',
    direction: 'D',
    hitLevel: 'low',
    startup: 18,
    active: 6,
    recovery: 25,
    damage: 19,
    chipDamage: 2,
    hitStun: 32,
    blockStun: 10,
    knockback: 2.5,
    launchVelocityY: 3.1,
    knockdown: true,
    wallSplat: false,
    homing: true,
    range: 1.88,
    hitboxRadius: 0.54,
    limbBone: 'FootR',
    animation: 'low_sweep',
    forwardLunge: 1.6,
  },
  f2_palm_breaker: {
    id: 'f2_palm_breaker',
    name: 'Inner Force Palm',
    silatName: 'Dorongan Tenaga Dalam',
    notation: 'f+2',
    button: 'RP',
    direction: 'F',
    hitLevel: 'mid',
    startup: 15,
    active: 5,
    recovery: 21,
    damage: 22,
    chipDamage: 4,
    hitStun: 26,
    blockStun: 16,
    knockback: 5.8,
    launchVelocityY: 1.8,
    knockdown: true,
    wallSplat: true,
    homing: false,
    range: 1.72,
    hitboxRadius: 0.5,
    limbBone: 'HandR',
    animation: 'palm_thrust',
    forwardLunge: 2.2,
  },
  b1_homing_chop: {
    id: 'b1_homing_chop',
    name: 'Counter Ridge Hand',
    silatName: 'Tangkisan Balik',
    notation: 'b+1',
    button: 'LP',
    direction: 'B',
    hitLevel: 'high',
    startup: 12,
    active: 5,
    recovery: 18,
    damage: 16,
    chipDamage: 2,
    hitStun: 26,
    blockStun: 13,
    knockback: 3.2,
    launchVelocityY: 0,
    knockdown: false,
    wallSplat: true,
    homing: true,
    range: 1.64,
    hitboxRadius: 0.5,
    limbBone: 'HandL',
    animation: 'lp',
    forwardLunge: 1.1,
  },
  throw_bantingan: {
    id: 'throw_bantingan',
    name: 'Silat Lock Throw',
    silatName: 'Bantingan Kuncian',
    notation: '1+3 / G',
    button: 'THROW',
    direction: 'N',
    hitLevel: 'throw',
    startup: 12,
    active: 5,
    recovery: 24,
    damage: 32,
    chipDamage: 0,
    hitStun: 42,
    blockStun: 0,
    knockback: 5.6,
    launchVelocityY: 4.1,
    knockdown: true,
    wallSplat: true,
    homing: true,
    range: 1.52,
    hitboxRadius: 0.58,
    limbBone: 'HandR',
    animation: 'throw_grab',
    forwardLunge: 1.5,
  },
  jurus_pamungkas: {
    id: 'jurus_pamungkas',
    name: 'Jurus Pamungkas (Rage Art)',
    silatName: 'Jurus Pamungkas Pusaka',
    notation: 'R / 1+2',
    button: 'RAGE',
    direction: 'N',
    hitLevel: 'mid',
    startup: 18,
    active: 10,
    recovery: 34,
    damage: 54,
    chipDamage: 10,
    hitStun: 55,
    blockStun: 14,
    knockback: 7.5,
    launchVelocityY: 5.8,
    knockdown: true,
    wallSplat: true,
    homing: true,
    range: 2.35,
    hitboxRadius: 0.72,
    limbBone: 'WeaponAnchorR',
    animation: 'jurus_pamungkas',
    drawsWeapon: true,
    isRageArt: true,
    forwardLunge: 3.2,
  },
};

export interface FighterMoveListItem {
  moveId: string;
  notation: string;
  name: string;
  silatName: string;
  hitLevel: HitLevel;
  startup: number;
  damage: number;
  notes?: string;
}

export function getMoveForFighter(fighterId: FighterId, moveId: string): MoveDefinition {
  const base = CORE_MOVES[moveId] ?? CORE_MOVES.lp_jab;
  // Subtle fighter-specific frame/power flavor while keeping Tekken consistency
  if (fighterId === 'bima') {
    return {
      ...base,
      startup: base.startup + 1,
      damage: Math.round(base.damage * 1.15),
      range: base.range * 1.07,
      knockback: base.knockback * 1.15,
    };
  }
  if (fighterId === 'kirana' || fighterId === 'nayla') {
    return {
      ...base,
      startup: Math.max(8, base.startup - 1),
      recovery: Math.max(10, base.recovery - 1),
      damage: Math.round(base.damage * 0.95),
      forwardLunge: base.forwardLunge * 1.12,
    };
  }
  if (fighterId === 'ki_ageng') {
    return {
      ...base,
      hitStun: base.hitStun + 2,
      damage: Math.round(base.damage * 1.04),
      range: base.range * 1.03,
    };
  }
  return base;
}

export function getCommandList(fighterId: FighterId): FighterMoveListItem[] {
  const orderedIds = [
    'lp_jab',
    'combo_1_2',
    'combo_1_2_4',
    'combo_1_1_2',
    'rp_cross',
    'combo_2_1',
    'lk_front_kick',
    'combo_3_4',
    'rk_roundhouse',
    'df2_launcher',
    'uf4_hopkick',
    'd3_low_poke',
    'd4_sweep',
    'f2_palm_breaker',
    'b1_homing_chop',
    'throw_bantingan',
    'jurus_pamungkas',
  ];

  return orderedIds.map((id) => {
    const m = getMoveForFighter(fighterId, id);
    const notes: string[] = [];
    if (m.isLauncher) notes.push('Launcher');
    if (m.homing) notes.push('Homing');
    if (m.wallSplat) notes.push('Wall Splat');
    if (m.isRageArt) notes.push('Weapon Finisher · Rage Only');
    return {
      moveId: m.id,
      notation: m.notation,
      name: m.name,
      silatName: m.silatName,
      hitLevel: m.hitLevel,
      startup: m.startup,
      damage: m.damage,
      notes: notes.join(' · '),
    };
  });
}
