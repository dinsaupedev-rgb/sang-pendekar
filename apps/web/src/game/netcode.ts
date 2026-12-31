import type {
  ClientMessage,
  FighterId,
  FighterSyncState,
  InputSnapshot,
  PlayerSlot,
  RoomSummary,
  ServerMessage,
  StageId,
} from '@silat/shared';
import { emptyInput } from './input';

export interface NetcodeCallbacks {
  onStatusChange: (status: 'disconnected' | 'connecting' | 'connected', detail?: string) => void;
  onPingUpdate: (rttMs: number) => void;
  onQueueWaiting: (position: number) => void;
  onRoomJoined: (room: RoomSummary, slot: PlayerSlot) => void;
  onRoomUpdated: (room: RoomSummary) => void;
  onMatchStart: (room: RoomSummary) => void;
  onRemoteFrame: (slot: PlayerSlot, frame: number, input: InputSnapshot, state?: FighterSyncState) => void;
  onRoundSync: (winnerSlot: PlayerSlot | 'draw', roundNumber: number) => void;
  onRematchStart: (room: RoomSummary) => void;
  onOpponentLeft: (reason: string) => void;
  onError: (msg: string) => void;
}

export class MultiplayerClient {
  private ws: WebSocket | null = null;
  private pingTimer: number | null = null;
  readonly wsUrl: string;

  connected = false;
  slot: PlayerSlot | null = null;
  room: RoomSummary | null = null;
  rttMs = 0;
  latestRemoteInput: InputSnapshot = emptyInput();
  latestRemoteState: FighterSyncState | null = null;

  constructor(private cb: NetcodeCallbacks) {
    const envWs = import.meta.env.VITE_WS_URL as string | undefined;
    if (envWs && envWs.length > 0) {
      this.wsUrl = envWs;
    } else {
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const host = window.location.hostname || 'localhost';
      this.wsUrl = `${proto}//${host}:8080`;
    }
  }

  connect(): Promise<boolean> {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      return Promise.resolve(true);
    }

    return new Promise((resolve) => {
      this.cb.onStatusChange('connecting', this.wsUrl);
      try {
        const ws = new WebSocket(this.wsUrl);
        this.ws = ws;
        let settled = false;

        const timeout = window.setTimeout(() => {
          if (!settled) {
            settled = true;
            this.cb.onStatusChange('disconnected', 'Connection timed out');
            resolve(false);
          }
        }, 4500);

        ws.onopen = () => {
          window.clearTimeout(timeout);
          this.connected = true;
          this.cb.onStatusChange('connected', this.wsUrl);
          this.startPingLoop();
          if (!settled) {
            settled = true;
            resolve(true);
          }
        };

        ws.onmessage = (ev) => {
          try {
            const msg = JSON.parse(String(ev.data)) as ServerMessage;
            this.handleServerMessage(msg);
          } catch {
            // ignore malformed frame
          }
        };

        ws.onclose = () => {
          this.connected = false;
          this.stopPingLoop();
          this.cb.onStatusChange('disconnected', 'Socket closed');
          if (!settled) {
            settled = true;
            resolve(false);
          }
        };

        ws.onerror = () => {
          this.connected = false;
          this.cb.onStatusChange('disconnected', 'Unable to reach WebSocket server');
          if (!settled) {
            settled = true;
            resolve(false);
          }
        };
      } catch {
        this.cb.onStatusChange('disconnected', 'WebSocket init error');
        resolve(false);
      }
    });
  }

  private startPingLoop(): void {
    this.stopPingLoop();
    this.send({ type: 'ping', clientTime: performance.now() });
    this.pingTimer = window.setInterval(() => {
      this.send({ type: 'ping', clientTime: performance.now() });
    }, 2500);
  }

  private stopPingLoop(): void {
    if (this.pingTimer !== null) {
      window.clearInterval(this.pingTimer);
      this.pingTimer = null;
    }
  }

  send(msg: ClientMessage): void {
    if (this.ws && this.ws.readyState === WebSocket.OPEN) {
      this.ws.send(JSON.stringify(msg));
    }
  }

  quickMatch(fighterId: FighterId, stageId: StageId): void {
    this.send({ type: 'quick_match', fighterId, stageId });
  }

  createRoom(fighterId: FighterId, stageId: StageId): void {
    this.send({ type: 'create_room', fighterId, stageId });
  }

  joinRoom(roomCode: string, fighterId: FighterId): void {
    this.send({ type: 'join_room', roomCode, fighterId });
  }

  selectLoadout(fighterId: FighterId, stageId?: StageId): void {
    this.send({ type: 'select_loadout', fighterId, stageId });
  }

  setReady(ready: boolean): void {
    this.send({ type: 'set_ready', ready });
  }

  sendInputFrame(frame: number, input: InputSnapshot, state?: FighterSyncState): void {
    this.send({ type: 'input_frame', frame, input, state });
  }

  sendRoundEvent(winnerSlot: PlayerSlot | 'draw', roundNumber: number): void {
    this.send({ type: 'round_event', winnerSlot, roundNumber });
  }

  requestRematch(): void {
    this.send({ type: 'request_rematch' });
  }

  leaveRoom(): void {
    this.send({ type: 'leave_room' });
    this.room = null;
    this.slot = null;
  }

  private handleServerMessage(msg: ServerMessage): void {
    switch (msg.type) {
      case 'pong':
        this.rttMs = Math.max(1, Math.round(performance.now() - msg.clientTime));
        this.cb.onPingUpdate(this.rttMs);
        break;
      case 'queue_waiting':
        this.cb.onQueueWaiting(msg.position);
        break;
      case 'room_joined':
        this.room = msg.room;
        this.slot = msg.slot;
        this.cb.onRoomJoined(msg.room, msg.slot);
        break;
      case 'room_updated':
        this.room = msg.room;
        this.cb.onRoomUpdated(msg.room);
        break;
      case 'match_start':
        this.room = msg.room;
        this.cb.onMatchStart(msg.room);
        break;
      case 'remote_input':
        this.latestRemoteInput = msg.input;
        if (msg.state) this.latestRemoteState = msg.state;
        this.cb.onRemoteFrame(msg.slot, msg.frame, msg.input, msg.state);
        break;
      case 'round_sync':
        this.cb.onRoundSync(msg.winnerSlot, msg.roundNumber);
        break;
      case 'rematch_start':
        this.room = msg.room;
        this.cb.onRematchStart(msg.room);
        break;
      case 'opponent_left':
        this.cb.onOpponentLeft(msg.reason);
        break;
      case 'error':
        this.cb.onError(msg.message);
        break;
    }
  }

  dispose(): void {
    this.stopPingLoop();
    this.ws?.close();
  }
}
