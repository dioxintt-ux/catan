import crypto from 'node:crypto';
import type { WebSocket } from 'ws';
import {
  addPlayerToLobby,
  applyAction,
  createLobbyState,
  EngineError,
  getTotalVP,
  removePlayerFromLobby,
  toPublicState,
  type GameAction,
  type GameState,
  type RoomConfig,
} from '@catan/engine';
import { Storage } from './db.js';
import { nodeCryptoRng, QuantumRng } from './quantumRng.js';

interface ClientConn {
  ws: WebSocket;
  playerId: string;
}

interface RoomRecord {
  state: GameState;
  tokens: Record<string, string>; // token -> playerId
  clients: Set<ClientConn>;
  recordedWin: boolean;
  lastActivity: number;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';

function generateRoomCode(): string {
  let out = '';
  for (let i = 0; i < 6; i++) {
    out += CODE_CHARS[crypto.randomInt(0, CODE_CHARS.length)];
  }
  return out;
}

function generateId(prefix: string): string {
  return `${prefix}_${crypto.randomBytes(8).toString('hex')}`;
}

export class RoomManager {
  private rooms = new Map<string, RoomRecord>();
  private quantumRng = new QuantumRng();
  private tickInterval: NodeJS.Timeout;

  constructor(private storage: Storage) {
    for (const saved of this.storage.loadActiveRooms()) {
      for (const p of saved.state.players) p.connected = false;
      this.rooms.set(saved.code, {
        state: saved.state,
        tokens: saved.tokens,
        clients: new Set(),
        recordedWin: saved.recordedWin,
        lastActivity: Date.now(),
      });
    }
    this.tickInterval = setInterval(() => this.onTick(), 1000);
  }

  destroy(): void {
    clearInterval(this.tickInterval);
  }

  getRoomCount(): number {
    return this.rooms.size;
  }

  createRoom(
    hostName: string,
    config?: Partial<RoomConfig>,
  ): { roomCode: string; playerId: string; token: string } {
    let code = generateRoomCode();
    while (this.rooms.has(code)) code = generateRoomCode();

    const playerId = generateId('p');
    const token = generateId('tk');
    const state = createLobbyState(code, playerId, hostName, config);
    const record: RoomRecord = {
      state,
      tokens: { [token]: playerId },
      clients: new Set(),
      recordedWin: false,
      lastActivity: Date.now(),
    };
    this.rooms.set(code, record);
    this.persist(code, record);
    return { roomCode: code, playerId, token };
  }

  joinRoom(
    rawCode: string,
    playerName: string,
    existingToken?: string,
  ): { roomCode: string; playerId: string; token: string } {
    const code = rawCode.trim().toUpperCase();
    const record = this.rooms.get(code);
    if (!record) throw new EngineError('Комната не найдена');

    // Reconnect by token
    if (existingToken && record.tokens[existingToken]) {
      const playerId = record.tokens[existingToken];
      const player = record.state.players.find((p) => p.id === playerId);
      if (player) {
        return { roomCode: code, playerId, token: existingToken };
      }
    }

    const playerId = generateId('p');
    const token = generateId('tk');
    record.state = addPlayerToLobby(record.state, playerId, playerName);
    record.tokens[token] = playerId;
    record.lastActivity = Date.now();
    this.persist(code, record);
    this.broadcast(record);
    return { roomCode: code, playerId, token };
  }

  attachSocket(rawCode: string, token: string, ws: WebSocket): { roomCode: string; playerId: string } {
    const code = rawCode.trim().toUpperCase();
    const record = this.rooms.get(code);
    if (!record) throw new EngineError('Комната не найдена');
    const playerId = record.tokens[token];
    if (!playerId) throw new EngineError('Недействительный токен игрока');

    const conn: ClientConn = { ws, playerId };
    record.clients.add(conn);
    const player = record.state.players.find((p) => p.id === playerId);
    if (player) player.connected = true;
    record.lastActivity = Date.now();

    this.broadcast(record);
    return { roomCode: code, playerId };
  }

  detachSocket(roomCode: string, ws: WebSocket): void {
    const record = this.rooms.get(roomCode);
    if (!record) return;

    let detachedPlayerId: string | null = null;
    for (const c of record.clients) {
      if (c.ws === ws) {
        detachedPlayerId = c.playerId;
        record.clients.delete(c);
        break;
      }
    }
    if (!detachedPlayerId) return;

    const stillConnected = Array.from(record.clients).some((c) => c.playerId === detachedPlayerId);
    if (!stillConnected) {
      const player = record.state.players.find((p) => p.id === detachedPlayerId);
      if (player) player.connected = false;
      this.broadcast(record);
    }
  }

  leaveRoom(roomCode: string, playerId: string): void {
    const record = this.rooms.get(roomCode);
    if (!record) return;
    if (record.state.phase === 'LOBBY') {
      record.state = removePlayerFromLobby(record.state, playerId);
      if (record.state.players.length === 0) {
        this.rooms.delete(roomCode);
        return;
      }
      this.persist(roomCode, record);
      this.broadcast(record);
    }
  }

  handleAction(roomCode: string, playerId: string, action: GameAction): void {
    const record = this.rooms.get(roomCode);
    if (!record) throw new EngineError('Комната не найдена');

    const rng = record.state.config.diceMode === 'quantum' ? this.quantumRng : nodeCryptoRng;
    const prevPhase = record.state.phase;
    const prevActive = record.state.activePlayerIndex;
    const prevSpecial = record.state.specialBuildPlayerIndex;

    const nextState = applyAction(record.state, playerId, action, rng);

    // Refresh turn timer when turn/phase changes
    const turnChanged =
      nextState.phase !== prevPhase ||
      nextState.activePlayerIndex !== prevActive ||
      nextState.specialBuildPlayerIndex !== prevSpecial;

    if (turnChanged) {
      nextState.turnDeadline = this.computeDeadline(nextState);
    }

    record.state = nextState;
    record.lastActivity = Date.now();

    if (nextState.phase === 'GAME_OVER' && !record.recordedWin) {
      record.recordedWin = true;
      const winner = nextState.players.find((p) => p.id === nextState.winnerPlayerId);
      if (winner) {
        this.storage.recordMatch(
          roomCode,
          nextState.config.mode,
          winner.name,
          getTotalVP(nextState, winner),
          nextState.players.map((p) => ({
            name: p.name,
            color: p.color,
            vp: getTotalVP(nextState, p),
          })),
          nextState.turnNumber,
        );
      }
    }

    this.persist(roomCode, record);
    this.broadcast(record);
  }

  private computeDeadline(state: GameState): number | null {
    const sec = state.config.turnTimerSec;
    if (sec <= 0) return null;
    if (state.phase === 'LOBBY' || state.phase === 'GAME_OVER') return null;
    if (state.phase === 'SPECIAL_BUILD') {
      return Date.now() + Math.min(sec, 45) * 1000;
    }
    return Date.now() + sec * 1000;
  }

  private onTick(): void {
    const now = Date.now();
    for (const [code, record] of this.rooms.entries()) {
      const st = record.state;
      if (!st.turnDeadline || st.phase === 'LOBBY' || st.phase === 'GAME_OVER') continue;

      // Auto-pause turn timer while a P2P trade offer is open
      if (st.tradeOffer) {
        st.turnDeadline += 1000;
        continue;
      }

      if (now < st.turnDeadline) continue;

      try {
        if (st.phase === 'ROLL') {
          const active = st.players[st.activePlayerIndex];
          this.handleAction(code, active.id, { type: 'ROLL_DICE' });
        } else if (st.phase === 'MAIN') {
          const active = st.players[st.activePlayerIndex];
          this.handleAction(code, active.id, { type: 'END_TURN' });
        } else if (st.phase === 'SPECIAL_BUILD' && st.specialBuildPlayerIndex !== null) {
          const sb = st.players[st.specialBuildPlayerIndex];
          this.handleAction(code, sb.id, { type: 'END_SPECIAL_BUILD' });
        } else {
          // For setup/robber/discard give a gentle extension instead of random destructive moves
          st.turnDeadline = now + 30_000;
        }
      } catch {
        st.turnDeadline = now + 30_000;
      }
    }
  }

  private persist(code: string, record: RoomRecord): void {
    this.storage.saveRoom(code, record.state, record.tokens, record.recordedWin);
  }

  private broadcast(record: RoomRecord): void {
    for (const conn of record.clients) {
      if (conn.ws.readyState !== 1) continue;
      const payload = JSON.stringify({
        type: 'STATE',
        state: toPublicState(record.state, conn.playerId),
      });
      conn.ws.send(payload);
    }
  }
}
