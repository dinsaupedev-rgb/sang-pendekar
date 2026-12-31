import type { WebSocket } from 'ws';
import type {
  ClientMessage,
  FighterId,
  PlayerSlot,
  RoomSummary,
  ServerMessage,
  StageId,
} from '@silat/shared';

export interface ClientPeer {
  id: string;
  ws: WebSocket;
  roomCode: string | null;
  slot: PlayerSlot | null;
  fighterId: FighterId;
  stageId: StageId;
}

interface MatchRoom {
  code: string;
  peers: [ClientPeer | null, ClientPeer | null];
  fighters: [FighterId | null, FighterId | null];
  ready: [boolean, boolean];
  rematchVotes: [boolean, boolean];
  stageId: StageId;
  started: boolean;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function send(peer: ClientPeer | null, msg: ServerMessage): void {
  if (!peer || peer.ws.readyState !== 1) return;
  peer.ws.send(JSON.stringify(msg));
}

export class MatchmakingHub {
  private rooms = new Map<string, MatchRoom>();
  private quickQueue: ClientPeer[] = [];

  private generateCode(): string {
    for (let attempt = 0; attempt < 100; attempt++) {
      let code = '';
      for (let i = 0; i < 4; i++) {
        code += CODE_CHARS[Math.floor(Math.random() * CODE_CHARS.length)];
      }
      if (!this.rooms.has(code)) return code;
    }
    return `R${Math.floor(100 + Math.random() * 899)}`;
  }

  private summarize(room: MatchRoom): RoomSummary {
    return {
      roomCode: room.code,
      players: (room.peers[0] ? 1 : 0) + (room.peers[1] ? 1 : 0),
      stageId: room.stageId,
      fighters: [...room.fighters] as [FighterId | null, FighterId | null],
      ready: [...room.ready] as [boolean, boolean],
      started: room.started,
    };
  }

  private broadcast(room: MatchRoom, msg: ServerMessage): void {
    send(room.peers[0], msg);
    send(room.peers[1], msg);
  }

  getStats(): { rooms: number; queued: number } {
    return { rooms: this.rooms.size, queued: this.quickQueue.length };
  }

  handleMessage(peer: ClientPeer, msg: ClientMessage): void {
    switch (msg.type) {
      case 'ping':
        send(peer, { type: 'pong', clientTime: msg.clientTime, serverTime: Date.now() });
        return;

      case 'quick_match': {
        this.leaveCurrentRoom(peer, false);
        peer.fighterId = msg.fighterId;
        peer.stageId = msg.stageId;
        this.quickQueue = this.quickQueue.filter((p) => p.id !== peer.id && p.ws.readyState === 1);

        const opponent = this.quickQueue.shift();
        if (opponent) {
          const code = this.generateCode();
          const room: MatchRoom = {
            code,
            peers: [opponent, peer],
            fighters: [opponent.fighterId, peer.fighterId],
            ready: [true, true],
            rematchVotes: [false, false],
            stageId: opponent.stageId,
            started: true,
          };
          this.rooms.set(code, room);
          opponent.roomCode = code;
          opponent.slot = 0;
          peer.roomCode = code;
          peer.slot = 1;

          const summary = this.summarize(room);
          send(opponent, { type: 'room_joined', room: summary, slot: 0 });
          send(peer, { type: 'room_joined', room: summary, slot: 1 });
          this.broadcast(room, { type: 'match_start', room: summary, startTime: Date.now() + 800 });
        } else {
          this.quickQueue.push(peer);
          send(peer, { type: 'queue_waiting', position: this.quickQueue.length });
        }
        return;
      }

      case 'create_room': {
        this.leaveCurrentRoom(peer, false);
        this.removeFromQueue(peer);
        const code = this.generateCode();
        peer.fighterId = msg.fighterId;
        peer.stageId = msg.stageId;
        const room: MatchRoom = {
          code,
          peers: [peer, null],
          fighters: [msg.fighterId, null],
          ready: [false, false],
          rematchVotes: [false, false],
          stageId: msg.stageId,
          started: false,
        };
        this.rooms.set(code, room);
        peer.roomCode = code;
        peer.slot = 0;
        send(peer, { type: 'room_joined', room: this.summarize(room), slot: 0 });
        return;
      }

      case 'join_room': {
        this.leaveCurrentRoom(peer, false);
        this.removeFromQueue(peer);
        const code = msg.roomCode.trim().toUpperCase();
        const room = this.rooms.get(code);
        if (!room) {
          send(peer, { type: 'error', message: `Room "${code}" not found.` });
          return;
        }
        if (room.peers[0] && room.peers[1]) {
          send(peer, { type: 'error', message: `Room "${code}" is full.` });
          return;
        }
        const slot: PlayerSlot = room.peers[0] ? 1 : 0;
        room.peers[slot] = peer;
        room.fighters[slot] = msg.fighterId;
        room.ready[slot] = false;
        peer.roomCode = code;
        peer.slot = slot;
        peer.fighterId = msg.fighterId;

        const summary = this.summarize(room);
        send(peer, { type: 'room_joined', room: summary, slot });
        this.broadcast(room, { type: 'room_updated', room: summary });
        return;
      }

      case 'select_loadout': {
        if (!peer.roomCode || peer.slot === null) return;
        const room = this.rooms.get(peer.roomCode);
        if (!room) return;
        room.fighters[peer.slot] = msg.fighterId;
        if (msg.stageId && peer.slot === 0) {
          room.stageId = msg.stageId;
        }
        this.broadcast(room, { type: 'room_updated', room: this.summarize(room) });
        return;
      }

      case 'set_ready': {
        if (!peer.roomCode || peer.slot === null) return;
        const room = this.rooms.get(peer.roomCode);
        if (!room) return;
        room.ready[peer.slot] = msg.ready;
        const summary = this.summarize(room);
        this.broadcast(room, { type: 'room_updated', room: summary });

        if (room.peers[0] && room.peers[1] && room.ready[0] && room.ready[1] && !room.started) {
          room.started = true;
          room.rematchVotes = [false, false];
          this.broadcast(room, {
            type: 'match_start',
            room: this.summarize(room),
            startTime: Date.now() + 600,
          });
        }
        return;
      }

      case 'input_frame': {
        if (!peer.roomCode || peer.slot === null) return;
        const room = this.rooms.get(peer.roomCode);
        if (!room) return;
        const other = room.peers[peer.slot === 0 ? 1 : 0];
        send(other, {
          type: 'remote_input',
          slot: peer.slot,
          frame: msg.frame,
          input: msg.input,
          state: msg.state,
        });
        return;
      }

      case 'round_event': {
        if (!peer.roomCode || peer.slot === null) return;
        const room = this.rooms.get(peer.roomCode);
        if (!room) return;
        // Host (slot 0) broadcasts authoritative round sync
        if (peer.slot === 0) {
          this.broadcast(room, {
            type: 'round_sync',
            winnerSlot: msg.winnerSlot,
            roundNumber: msg.roundNumber,
          });
        }
        return;
      }

      case 'request_rematch': {
        if (!peer.roomCode || peer.slot === null) return;
        const room = this.rooms.get(peer.roomCode);
        if (!room) return;
        room.rematchVotes[peer.slot] = true;
        if (room.rematchVotes[0] && room.rematchVotes[1]) {
          room.rematchVotes = [false, false];
          room.started = true;
          this.broadcast(room, { type: 'rematch_start', room: this.summarize(room) });
        }
        return;
      }

      case 'leave_room':
        this.removeFromQueue(peer);
        this.leaveCurrentRoom(peer, true);
        return;
    }
  }

  removeFromQueue(peer: ClientPeer): void {
    this.quickQueue = this.quickQueue.filter((p) => p.id !== peer.id);
  }

  leaveCurrentRoom(peer: ClientPeer, notifyOpponent = true): void {
    if (!peer.roomCode || peer.slot === null) return;
    const room = this.rooms.get(peer.roomCode);
    const oldSlot = peer.slot;
    peer.roomCode = null;
    peer.slot = null;
    if (!room) return;

    room.peers[oldSlot] = null;
    room.ready[oldSlot] = false;
    room.started = false;

    const other = room.peers[oldSlot === 0 ? 1 : 0];
    if (other) {
      if (notifyOpponent) {
        send(other, { type: 'opponent_left', reason: 'Opponent disconnected from the arena.' });
      }
      send(other, { type: 'room_updated', room: this.summarize(room) });
    } else {
      this.rooms.delete(room.code);
    }
  }

  handleDisconnect(peer: ClientPeer): void {
    this.removeFromQueue(peer);
    this.leaveCurrentRoom(peer, true);
  }
}
