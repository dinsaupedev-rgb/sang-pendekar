import type { FighterId } from './fighters.js';
import type { StageId } from './stages.js';

export const PHYSICS_HZ = 120;
export const PHYSICS_DT = 1 / PHYSICS_HZ;
export const COMBAT_HZ = 60;
export const COMBAT_DT = 1 / COMBAT_HZ;
export const ROUND_TIME_SECONDS = 99;
export const ROUNDS_TO_WIN = 2;

export interface InputSnapshot {
  moveX: number; // -1..1 (world/screen horizontal)
  moveZ: number; // -1..1 (3D sidestep axis)
  crouch: boolean;
  guard: boolean;
  lp: boolean;
  rp: boolean;
  lk: boolean;
  rk: boolean;
  throwBtn: boolean;
  rageBtn: boolean;
  sidestepUp: boolean;
  sidestepDown: boolean;
}

export interface FighterSyncState {
  x: number;
  y: number;
  z: number;
  vx: number;
  vy: number;
  vz: number;
  facing: number; // angle in radians
  hp: number;
  rage: number;
  state: string;
  moveId: string | null;
  moveFrame: number;
  hitStunFrames: number;
  blockStunFrames: number;
  juggleCount: number;
  weaponDrawn: boolean;
}

export type PlayerSlot = 0 | 1;

export interface RoomSummary {
  roomCode: string;
  players: number;
  stageId: StageId;
  fighters: [FighterId | null, FighterId | null];
  ready: [boolean, boolean];
  started: boolean;
}

export type ClientMessage =
  | { type: 'ping'; clientTime: number }
  | { type: 'quick_match'; fighterId: FighterId; stageId: StageId }
  | { type: 'create_room'; fighterId: FighterId; stageId: StageId }
  | { type: 'join_room'; roomCode: string; fighterId: FighterId }
  | { type: 'select_loadout'; fighterId: FighterId; stageId?: StageId }
  | { type: 'set_ready'; ready: boolean }
  | { type: 'input_frame'; frame: number; input: InputSnapshot; state?: FighterSyncState }
  | { type: 'round_event'; winnerSlot: PlayerSlot | 'draw'; roundNumber: number }
  | { type: 'request_rematch' }
  | { type: 'leave_room' };

export type ServerMessage =
  | { type: 'welcome'; clientId: string; serverTime: number }
  | { type: 'pong'; clientTime: number; serverTime: number }
  | { type: 'queue_waiting'; position: number }
  | { type: 'room_joined'; room: RoomSummary; slot: PlayerSlot }
  | { type: 'room_updated'; room: RoomSummary }
  | { type: 'match_start'; room: RoomSummary; startTime: number }
  | { type: 'remote_input'; slot: PlayerSlot; frame: number; input: InputSnapshot; state?: FighterSyncState }
  | { type: 'round_sync'; winnerSlot: PlayerSlot | 'draw'; roundNumber: number }
  | { type: 'rematch_start'; room: RoomSummary }
  | { type: 'opponent_left'; reason: string }
  | { type: 'error'; message: string };
