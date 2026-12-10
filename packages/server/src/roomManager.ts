import crypto from 'node:crypto';
import type { WebSocket } from 'ws';
import {
  addPlayerToLobby,
  applyAction,
  COSTS,
  createLobbyState,
  EngineError,
  getTotalVP,
  getValidCityVertices,
  getValidRoadEdges,
  getValidRobberHexes,
  getValidSettlementVertices,
  getValidSetupRoadEdges,
  getValidSetupSettlementVertices,
  hasResources,
  removePlayerFromLobby,
  RESOURCES,
  toPublicState,
  totalResources,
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
  botPlayerIds: Set<string>;
  clients: Set<ClientConn>;
  recordedWin: boolean;
  lastActivity: number;
  botTimer: NodeJS.Timeout | null;
}

const CODE_CHARS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const BOT_NAMES = ['Бот Артур', 'Бот Ева', 'Бот Марк', 'Бот Лиза', 'Бот Ник'];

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
      const botIds = new Set<string>();
      for (const p of saved.state.players) {
        if (p.id.startsWith('bot_')) {
          botIds.add(p.id);
          p.connected = true;
        } else {
          p.connected = false;
        }
      }
      this.rooms.set(saved.code, {
        state: saved.state,
        tokens: saved.tokens,
        botPlayerIds: botIds,
        clients: new Set(),
        recordedWin: saved.recordedWin,
        lastActivity: Date.now(),
        botTimer: null,
      });
    }
    this.tickInterval = setInterval(() => this.onTick(), 1000);
  }

  destroy(): void {
    clearInterval(this.tickInterval);
    for (const r of this.rooms.values()) {
      if (r.botTimer) clearTimeout(r.botTimer);
    }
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
      botPlayerIds: new Set(),
      clients: new Set(),
      recordedWin: false,
      lastActivity: Date.now(),
      botTimer: null,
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

  addBot(roomCode: string, requesterId: string): void {
    const record = this.rooms.get(roomCode);
    if (!record) throw new EngineError('Комната не найдена');
    if (record.state.phase !== 'LOBBY') throw new EngineError('Ботов можно добавлять только в лобби');
    if (record.state.hostPlayerId !== requesterId) throw new EngineError('Только хост может добавлять ботов');

    const usedNames = new Set(record.state.players.map((p) => p.name));
    const botName = BOT_NAMES.find((n) => !usedNames.has(n)) ?? `Бот ${record.state.players.length + 1}`;
    const botId = generateId('bot');

    let next = addPlayerToLobby(record.state, botId, botName);
    next = applyAction(next, botId, { type: 'SET_READY', ready: true }, nodeCryptoRng);
    record.state = next;
    record.botPlayerIds.add(botId);
    record.lastActivity = Date.now();
    this.persist(roomCode, record);
    this.broadcast(record);
  }

  sendReaction(roomCode: string, playerId: string, reaction: string): void {
    const record = this.rooms.get(roomCode);
    if (!record) return;
    const allowed = new Set(['gg', 'nice', 'ouch', 'hurry', 'trade', 'lucky']);
    if (!allowed.has(reaction)) return;
    const payload = JSON.stringify({
      type: 'REACTION',
      playerId,
      reaction,
      ts: Date.now(),
    });
    for (const conn of record.clients) {
      if (conn.ws.readyState === 1) conn.ws.send(payload);
    }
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
    this.scheduleBotTurn(code, record);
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
      const humansLeft = record.state.players.filter((p) => !record.botPlayerIds.has(p.id));
      if (humansLeft.length === 0) {
        if (record.botTimer) clearTimeout(record.botTimer);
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
    this.scheduleBotTurn(roomCode, record);
  }

  private scheduleBotTurn(code: string, record: RoomRecord): void {
    if (record.botPlayerIds.size === 0) return;
    if (record.botTimer) {
      clearTimeout(record.botTimer);
      record.botTimer = null;
    }

    const st = record.state;
    if (st.phase === 'LOBBY' || st.phase === 'GAME_OVER') return;

    // Bot responses to trade offers
    if (st.tradeOffer) {
      const pendingBot = Array.from(record.botPlayerIds).find(
        (bid) => bid !== st.tradeOffer!.fromPlayerId && st.tradeOffer!.responses[bid] === 'pending',
      );
      if (pendingBot) {
        record.botTimer = setTimeout(() => {
          record.botTimer = null;
          try {
            const bot = record.state.players.find((p) => p.id === pendingBot);
            const offer = record.state.tradeOffer;
            if (!bot || !offer) return;
            const accept = hasResources(bot.resources, offer.want);
            this.handleAction(code, pendingBot, { type: 'RESPOND_TRADE', tradeId: offer.id, accept });
          } catch {
            // ignore
          }
        }, 700);
        return;
      }
    }

    // Bot discards on 7
    if (st.phase === 'DISCARD') {
      const botToDiscard = st.pendingDiscardPlayerIds.find((id) => record.botPlayerIds.has(id));
      if (botToDiscard) {
        record.botTimer = setTimeout(() => {
          record.botTimer = null;
          try {
            const bot = record.state.players.find((p) => p.id === botToDiscard);
            if (!bot) return;
            let need = Math.floor(totalResources(bot.resources) / 2);
            const disc = { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 };
            for (const r of RESOURCES) {
              const take = Math.min(bot.resources[r], need);
              disc[r] = take;
              need -= take;
            }
            this.handleAction(code, botToDiscard, { type: 'DISCARD_RESOURCES', resources: disc });
          } catch {
            // ignore
          }
        }, 750);
        return;
      }
    }

    const actingIdx =
      st.phase === 'SPECIAL_BUILD' && st.specialBuildPlayerIndex !== null
        ? st.specialBuildPlayerIndex
        : st.activePlayerIndex;
    const acting = st.players[actingIdx];
    if (!acting || !record.botPlayerIds.has(acting.id)) return;

    record.botTimer = setTimeout(() => {
      record.botTimer = null;
      this.executeBotStep(code, record, acting.id);
    }, 950);
  }

  private executeBotStep(code: string, record: RoomRecord, botId: string): void {
    const st = record.state;
    const bot = st.players.find((p) => p.id === botId);
    if (!bot || !st.board) return;

    try {
      if (st.phase === 'SETUP_FORWARD' || st.phase === 'SETUP_REVERSE') {
        if (st.setupStep === 'settlement') {
          const valid = getValidSetupSettlementVertices(st.board);
          const pip = (n: number | null) =>
            ({ 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 }[n ?? 0] ?? 0);
          valid.sort((a, b) => {
            const sa = st.board!.vertices[a].hexIds.reduce(
              (acc, hid) => acc + pip(st.board!.hexes[hid].numberToken),
              0,
            );
            const sb = st.board!.vertices[b].hexIds.reduce(
              (acc, hid) => acc + pip(st.board!.hexes[hid].numberToken),
              0,
            );
            return sb - sa;
          });
          this.handleAction(code, botId, { type: 'PLACE_SETUP_SETTLEMENT', vertexId: valid[0] });
        } else if (st.lastPlacedSettlementVertexId !== null) {
          const edges = getValidSetupRoadEdges(st.board, st.lastPlacedSettlementVertexId);
          this.handleAction(code, botId, { type: 'PLACE_SETUP_ROAD', edgeId: edges[0] });
        }
        return;
      }

      if (st.phase === 'ROLL') {
        this.handleAction(code, botId, { type: 'ROLL_DICE' });
        return;
      }

      if (st.phase === 'ROBBER_MOVE') {
        const hexes = getValidRobberHexes(st, botId);
        // Prefer hex touching an opponent
        const hostile = hexes.find((hid) =>
          st.board!.hexes[hid].vertexIds.some((vid) => {
            const b = st.board!.vertices[vid].building;
            return b && b.playerId !== botId;
          }),
        );
        this.handleAction(code, botId, { type: 'MOVE_ROBBER', hexId: hostile ?? hexes[0] });
        return;
      }

      if (st.phase === 'ROBBER_STEAL') {
        this.handleAction(code, botId, {
          type: 'STEAL_RESOURCE',
          targetPlayerId: st.stealCandidatePlayerIds[0],
        });
        return;
      }

      if (st.phase === 'MAIN' || st.phase === 'SPECIAL_BUILD') {
        const cityV =
          bot.citiesRemaining > 0 && hasResources(bot.resources, COSTS.city)
            ? getValidCityVertices(st.board, botId)
            : [];
        const settV =
          bot.settlementsRemaining > 0 && hasResources(bot.resources, COSTS.settlement)
            ? getValidSettlementVertices(st.board, botId)
            : [];
        const roadE =
          bot.roadsRemaining > 0 && hasResources(bot.resources, COSTS.road)
            ? getValidRoadEdges(st.board, botId)
            : [];

        if (cityV.length > 0) {
          this.handleAction(code, botId, { type: 'BUILD_CITY', vertexId: cityV[0] });
        } else if (settV.length > 0) {
          this.handleAction(code, botId, { type: 'BUILD_SETTLEMENT', vertexId: settV[0] });
        } else if (roadE.length > 0) {
          this.handleAction(code, botId, { type: 'BUILD_ROAD', edgeId: roadE[0] });
        } else if (st.devDeck.length > 0 && hasResources(bot.resources, COSTS.dev_card)) {
          this.handleAction(code, botId, { type: 'BUY_DEV_CARD' });
        } else if (st.phase === 'SPECIAL_BUILD') {
          this.handleAction(code, botId, { type: 'END_SPECIAL_BUILD' });
        } else {
          this.handleAction(code, botId, { type: 'END_TURN' });
        }
      }
    } catch {
      // Fallback end turn if bot hits edge case
      try {
        if (st.phase === 'SPECIAL_BUILD') this.handleAction(code, botId, { type: 'END_SPECIAL_BUILD' });
        else if (st.phase === 'MAIN') this.handleAction(code, botId, { type: 'END_TURN' });
      } catch {
        // ignore
      }
    }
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
