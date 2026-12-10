import { generateBoard } from './board.js';
import { createInitialDiceState, defaultCryptoRng, RngProvider, rollDice, shuffleArray } from './dice.js';
import {
  addResources,
  getStealCandidatesOnHex,
  getTotalVP,
  getValidCityVertices,
  getValidRoadEdges,
  getValidRobberHexes,
  getValidSettlementVertices,
  getValidSetupRoadEdges,
  getValidSetupSettlementVertices,
  getPlayerTradeRatios,
  hasResources,
  subtractResources,
} from './helpers.js';
import { recalculateLongestRoad } from './longestRoad.js';
import {
  BoardMode,
  COSTS,
  DEFAULT_ROOM_CONFIG,
  DevCardType,
  emptyResources,
  GameAction,
  GameState,
  LogEntry,
  normalizePartialResources,
  PIECE_LIMITS,
  Player,
  PLAYER_COLORS,
  PlayerColor,
  Resource,
  ResourceMap,
  RESOURCES,
  RoomConfig,
  totalResources,
} from './types.js';

export class EngineError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'EngineError';
  }
}

function createDevDeck(mode: BoardMode, rng: RngProvider): DevCardType[] {
  const deck: DevCardType[] = [];
  const knights = mode === '6p' ? 20 : 14;
  const vps = 5;
  const roadBuilding = mode === '6p' ? 3 : 2;
  const yearOfPlenty = mode === '6p' ? 3 : 2;
  const monopoly = mode === '6p' ? 3 : 2;

  for (let i = 0; i < knights; i++) deck.push('knight');
  for (let i = 0; i < vps; i++) deck.push('victory_point');
  for (let i = 0; i < roadBuilding; i++) deck.push('road_building');
  for (let i = 0; i < yearOfPlenty; i++) deck.push('year_of_plenty');
  for (let i = 0; i < monopoly; i++) deck.push('monopoly');
  return shuffleArray(deck, rng);
}

function createBank(mode: BoardMode): ResourceMap {
  const perResource = mode === '6p' ? 24 : 19;
  return {
    wood: perResource,
    brick: perResource,
    sheep: perResource,
    wheat: perResource,
    ore: perResource,
  };
}

export function createLobbyState(
  roomCode: string,
  hostId: string,
  hostName: string,
  config: Partial<RoomConfig> = {},
): GameState {
  const mergedConfig: RoomConfig = { ...DEFAULT_ROOM_CONFIG, ...config };
  const host: Player = {
    id: hostId,
    name: hostName.trim().slice(0, 20) || 'Игрок 1',
    color: PLAYER_COLORS[0],
    connected: true,
    ready: true,
    resources: emptyResources(),
    devCards: [],
    knightsPlayed: 0,
    roadsRemaining: PIECE_LIMITS.roads,
    settlementsRemaining: PIECE_LIMITS.settlements,
    citiesRemaining: PIECE_LIMITS.cities,
  };

  return {
    roomCode,
    hostPlayerId: hostId,
    config: mergedConfig,
    phase: 'LOBBY',
    turnNumber: 0,
    activePlayerIndex: 0,
    specialBuildPlayerIndex: null,
    setupStep: 'settlement',
    lastPlacedSettlementVertexId: null,
    players: [host],
    board: null,
    bank: createBank(mergedConfig.mode),
    devDeck: [],
    dice: createInitialDiceState(mergedConfig.diceMode),
    pendingDiscardPlayerIds: [],
    stealCandidatePlayerIds: [],
    devCardPlayedThisTurn: false,
    roadBuildingRemaining: 0,
    roadBuildingReturnPhase: 'MAIN',
    longestRoadPlayerId: null,
    longestRoadLength: 0,
    largestArmyPlayerId: null,
    largestArmyCount: 0,
    tradeOffer: null,
    winnerPlayerId: null,
    turnDeadline: null,
    logs: [],
    nextLogId: 1,
  };
}

export function addPlayerToLobby(state: GameState, playerId: string, name: string): GameState {
  if (state.phase !== 'LOBBY') throw new EngineError('Игра уже началась');
  if (state.players.some((p) => p.id === playerId)) return state;
  if (state.players.length >= state.config.maxPlayers) {
    throw new EngineError('Комната заполнена');
  }
  const usedColors = new Set(state.players.map((p) => p.color));
  const color: PlayerColor = PLAYER_COLORS.find((c) => !usedColors.has(c)) ?? PLAYER_COLORS[0];

  const player: Player = {
    id: playerId,
    name: name.trim().slice(0, 20) || `Игрок ${state.players.length + 1}`,
    color,
    connected: true,
    ready: false,
    resources: emptyResources(),
    devCards: [],
    knightsPlayed: 0,
    roadsRemaining: PIECE_LIMITS.roads,
    settlementsRemaining: PIECE_LIMITS.settlements,
    citiesRemaining: PIECE_LIMITS.cities,
  };

  const next = structuredClone(state);
  next.players.push(player);
  pushLog(next, `${player.name} присоединился к комнате`, 'system', player.id);
  return next;
}

export function removePlayerFromLobby(state: GameState, playerId: string): GameState {
  if (state.phase !== 'LOBBY') return state;
  const next = structuredClone(state);
  const idx = next.players.findIndex((p) => p.id === playerId);
  if (idx === -1) return state;
  const [removed] = next.players.splice(idx, 1);
  if (next.hostPlayerId === playerId && next.players.length > 0) {
    next.hostPlayerId = next.players[0].id;
    next.players[0].ready = true;
  }
  pushLog(next, `${removed.name} покинул комнату`, 'system');
  return next;
}

function pushLog(state: GameState, text: string, kind: LogEntry['kind'], playerId?: string): void {
  state.logs.push({
    id: state.nextLogId++,
    turn: state.turnNumber,
    timestamp: Date.now(),
    playerId,
    text,
    kind,
  });
  if (state.logs.length > 120) {
    state.logs.splice(0, state.logs.length - 120);
  }
}

function getActingPlayer(state: GameState): Player {
  if (state.phase === 'SPECIAL_BUILD' && state.specialBuildPlayerIndex !== null) {
    return state.players[state.specialBuildPlayerIndex];
  }
  return state.players[state.activePlayerIndex];
}

function assertActingPlayer(state: GameState, playerId: string): Player {
  const acting = getActingPlayer(state);
  if (!acting || acting.id !== playerId) {
    throw new EngineError('Сейчас не ваш ход');
  }
  return acting;
}

function checkWin(state: GameState, player: Player): boolean {
  if (getTotalVP(state, player) >= state.config.vpToWin) {
    state.phase = 'GAME_OVER';
    state.winnerPlayerId = player.id;
    state.tradeOffer = null;
    state.turnDeadline = null;
    pushLog(state, `${player.name} победил с ${getTotalVP(state, player)} ПО!`, 'win', player.id);
    return true;
  }
  return false;
}

function checkLargestArmy(state: GameState, player: Player): void {
  if (player.knightsPlayed < 3) return;
  if (state.largestArmyPlayerId === null || player.knightsPlayed > state.largestArmyCount) {
    state.largestArmyPlayerId = player.id;
    state.largestArmyCount = player.knightsPlayed;
    pushLog(state, `${player.name} получил «Самую большую армию» (${player.knightsPlayed})`, 'dev', player.id);
  }
}

function distributeResources(state: GameState, sum: number): void {
  if (!state.board) return;
  const demandByResource: Record<Resource, Map<string, number>> = {
    wood: new Map(),
    brick: new Map(),
    sheep: new Map(),
    wheat: new Map(),
    ore: new Map(),
  };

  for (const hex of state.board.hexes) {
    if (hex.numberToken !== sum) continue;
    if (hex.id === state.board.robberHexId) continue;
    if (hex.terrain === 'desert') continue;

    const res = hex.terrain;
    for (const vid of hex.vertexIds) {
      const b = state.board.vertices[vid].building;
      if (!b) continue;
      const qty = b.kind === 'city' ? 2 : 1;
      const prev = demandByResource[res].get(b.playerId) ?? 0;
      demandByResource[res].set(b.playerId, prev + qty);
    }
  }

  // Official Catan bank shortage rule:
  // If bank doesn't have enough of a resource for ALL demanding players:
  // - If only 1 player demands it, give them whatever remains in the bank.
  // - If 2+ players demand it, nobody receives that resource this roll.
  for (const res of RESOURCES) {
    const map = demandByResource[res];
    if (map.size === 0) continue;
    let totalNeeded = 0;
    for (const qty of map.values()) totalNeeded += qty;

    if (totalNeeded <= state.bank[res]) {
      for (const [pid, qty] of map.entries()) {
        const p = state.players.find((pl) => pl.id === pid);
        if (p) {
          p.resources[res] += qty;
          state.bank[res] -= qty;
        }
      }
    } else if (map.size === 1 && state.bank[res] > 0) {
      const [[pid]] = Array.from(map.entries());
      const p = state.players.find((pl) => pl.id === pid);
      if (p) {
        p.resources[res] += state.bank[res];
        state.bank[res] = 0;
      }
    }
  }
}

function stealRandomResource(state: GameState, stealer: Player, target: Player, rng: RngProvider): Resource | null {
  const pool: Resource[] = [];
  for (const r of RESOURCES) {
    for (let i = 0; i < target.resources[r]; i++) pool.push(r);
  }
  if (pool.length === 0) return null;
  const stolen = pool[rng.nextInt(pool.length)];
  target.resources[stolen] -= 1;
  stealer.resources[stolen] += 1;
  return stolen;
}

function advanceTurn(state: GameState): void {
  state.tradeOffer = null;
  state.devCardPlayedThisTurn = false;
  state.specialBuildPlayerIndex = null;
  state.activePlayerIndex = (state.activePlayerIndex + 1) % state.players.length;
  state.turnNumber += 1;
  state.phase = 'ROLL';
}

function refreshLongestRoadAndLog(state: GameState): void {
  const prevHolder = state.longestRoadPlayerId;
  recalculateLongestRoad(state);
  if (state.longestRoadPlayerId && state.longestRoadPlayerId !== prevHolder) {
    const holder = state.players.find((p) => p.id === state.longestRoadPlayerId);
    if (holder) {
      pushLog(
        state,
        `${holder.name} получил «Самый длинный тракт» (${state.longestRoadLength})`,
        'build',
        holder.id,
      );
    }
  } else if (prevHolder && !state.longestRoadPlayerId) {
    pushLog(state, '«Самый длинный тракт» временно ничей', 'system');
  }
}

export function applyAction(
  prevState: GameState,
  playerId: string,
  action: GameAction,
  rng: RngProvider = defaultCryptoRng,
): GameState {
  const state = structuredClone(prevState);

  if (state.phase === 'GAME_OVER') {
    throw new EngineError('Партия уже завершена');
  }

  switch (action.type) {
    case 'UPDATE_CONFIG': {
      if (state.phase !== 'LOBBY') throw new EngineError('Настройки можно менять только в лобби');
      if (playerId !== state.hostPlayerId) throw new EngineError('Только хост может менять настройки');
      const cfg = action.config;
      if (cfg.mode) {
        state.config.mode = cfg.mode;
        state.config.maxPlayers = cfg.mode === '6p' ? 6 : 4;
        if (state.config.mode === '4p' && state.players.length > 4) {
          throw new EngineError('В комнате уже больше 4 игроков');
        }
        state.bank = createBank(cfg.mode);
      }
      if (cfg.diceMode) {
        state.config.diceMode = cfg.diceMode;
        state.dice = createInitialDiceState(cfg.diceMode, rng);
      }
      if (typeof cfg.turnTimerSec === 'number') {
        state.config.turnTimerSec = Math.max(0, Math.min(300, Math.floor(cfg.turnTimerSec)));
      }
      if (typeof cfg.friendlyRobber === 'boolean') {
        state.config.friendlyRobber = cfg.friendlyRobber;
      }
      if (typeof cfg.vpToWin === 'number') {
        state.config.vpToWin = Math.max(6, Math.min(16, Math.floor(cfg.vpToWin)));
      }
      if (typeof cfg.discardLimit === 'number') {
        state.config.discardLimit = Math.max(5, Math.min(12, Math.floor(cfg.discardLimit)));
      }
      return state;
    }

    case 'SET_READY': {
      if (state.phase !== 'LOBBY') throw new EngineError('Недоступно во время игры');
      const p = state.players.find((pl) => pl.id === playerId);
      if (!p) throw new EngineError('Игрок не найден');
      p.ready = action.ready;
      return state;
    }

    case 'SET_COLOR': {
      if (state.phase !== 'LOBBY') throw new EngineError('Недоступно во время игры');
      if (!PLAYER_COLORS.includes(action.color)) throw new EngineError('Недопустимый цвет');
      const p = state.players.find((pl) => pl.id === playerId);
      if (!p) throw new EngineError('Игрок не найден');
      if (state.players.some((pl) => pl.id !== playerId && pl.color === action.color)) {
        throw new EngineError('Этот цвет уже занят');
      }
      p.color = action.color;
      return state;
    }

    case 'START_GAME': {
      if (state.phase !== 'LOBBY') throw new EngineError('Игра уже идёт');
      if (playerId !== state.hostPlayerId) throw new EngineError('Только хост может начать игру');
      if (state.players.length < 2) throw new EngineError('Нужно минимум 2 игрока');
      const allReady = state.players.every((p) => p.ready || p.id === state.hostPlayerId);
      if (!allReady) throw new EngineError('Не все игроки готовы');

      // Auto-upgrade board to 6p if 5-6 players joined
      const boardMode: BoardMode = state.players.length > 4 ? '6p' : state.config.mode;
      state.config.mode = boardMode;
      state.board = generateBoard(boardMode, rng);
      state.bank = createBank(boardMode);
      state.devDeck = createDevDeck(boardMode, rng);
      state.dice = createInitialDiceState(state.config.diceMode, rng);
      state.players = shuffleArray(state.players, rng);
      state.phase = 'SETUP_FORWARD';
      state.setupStep = 'settlement';
      state.activePlayerIndex = 0;
      state.turnNumber = 1;
      pushLog(
        state,
        `Партия началась (${boardMode === '6p' ? '5–6 игроков' : '3–4 игрока'}). Первым ставит ${state.players[0].name}`,
        'system',
      );
      return state;
    }

    case 'PLACE_SETUP_SETTLEMENT': {
      if (state.phase !== 'SETUP_FORWARD' && state.phase !== 'SETUP_REVERSE') {
        throw new EngineError('Сейчас не фаза расстановки');
      }
      if (state.setupStep !== 'settlement') throw new EngineError('Сначала поставьте дорогу');
      const player = assertActingPlayer(state, playerId);
      if (!state.board) throw new EngineError('Поле не создано');

      const valid = getValidSetupSettlementVertices(state.board);
      if (!valid.includes(action.vertexId)) {
        throw new EngineError('Нельзя поставить поселение на эту вершину');
      }

      const vertex = state.board.vertices[action.vertexId];
      vertex.building = { playerId: player.id, kind: 'settlement' };
      player.settlementsRemaining -= 1;
      state.lastPlacedSettlementVertexId = action.vertexId;
      state.setupStep = 'road';

      // Second settlement grants starting resources from adjacent non-desert hexes
      if (state.phase === 'SETUP_REVERSE') {
        for (const hexId of vertex.hexIds) {
          const hex = state.board.hexes[hexId];
          if (hex.terrain !== 'desert' && state.bank[hex.terrain] > 0) {
            player.resources[hex.terrain] += 1;
            state.bank[hex.terrain] -= 1;
          }
        }
      }

      pushLog(state, `${player.name} поставил стартовое поселение`, 'build', player.id);
      return state;
    }

    case 'PLACE_SETUP_ROAD': {
      if (state.phase !== 'SETUP_FORWARD' && state.phase !== 'SETUP_REVERSE') {
        throw new EngineError('Сейчас не фаза расстановки');
      }
      if (state.setupStep !== 'road' || state.lastPlacedSettlementVertexId === null) {
        throw new EngineError('Сначала поставьте поселение');
      }
      const player = assertActingPlayer(state, playerId);
      if (!state.board) throw new EngineError('Поле не создано');

      const valid = getValidSetupRoadEdges(state.board, state.lastPlacedSettlementVertexId);
      if (!valid.includes(action.edgeId)) {
        throw new EngineError('Дорога должна примыкать к только что поставленному поселению');
      }

      state.board.edges[action.edgeId].roadPlayerId = player.id;
      player.roadsRemaining -= 1;
      state.setupStep = 'settlement';
      state.lastPlacedSettlementVertexId = null;

      if (state.phase === 'SETUP_FORWARD') {
        if (state.activePlayerIndex < state.players.length - 1) {
          state.activePlayerIndex += 1;
        } else {
          state.phase = 'SETUP_REVERSE';
        }
      } else {
        if (state.activePlayerIndex > 0) {
          state.activePlayerIndex -= 1;
        } else {
          state.phase = 'ROLL';
          pushLog(state, `Расстановка завершена. Ход игрока ${state.players[0].name}`, 'system', state.players[0].id);
        }
      }
      return state;
    }

    case 'ROLL_DICE': {
      if (state.phase !== 'ROLL') throw new EngineError('Сейчас нельзя бросать кубики');
      const player = assertActingPlayer(state, playerId);
      const { roll, nextDice } = rollDice(state.dice, rng);
      state.dice = nextDice;
      const sum = roll[0] + roll[1];

      pushLog(state, `${player.name} выбросил ${roll[0]} + ${roll[1]} = ${sum}`, 'roll', player.id);

      if (sum === 7) {
        const mustDiscard = state.players
          .filter((p) => totalResources(p.resources) > state.config.discardLimit)
          .map((p) => p.id);

        if (mustDiscard.length > 0) {
          state.pendingDiscardPlayerIds = mustDiscard;
          state.phase = 'DISCARD';
          pushLog(state, `Выпала 7! Сброс карт у ${mustDiscard.length} игр.`, 'robber');
        } else {
          state.phase = 'ROBBER_MOVE';
        }
      } else {
        distributeResources(state, sum);
        state.phase = 'MAIN';
      }
      return state;
    }

    case 'DISCARD_RESOURCES': {
      if (state.phase !== 'DISCARD') throw new EngineError('Сейчас не фаза сброса');
      if (!state.pendingDiscardPlayerIds.includes(playerId)) {
        throw new EngineError('Вам не нужно сбрасывать карты');
      }
      const player = state.players.find((p) => p.id === playerId)!;
      const handTotal = totalResources(player.resources);
      const required = Math.floor(handTotal / 2);
      const toDiscard = normalizePartialResources(action.resources);

      if (totalResources(toDiscard) !== required) {
        throw new EngineError(`Нужно сбросить ровно ${required} карт`);
      }
      if (!hasResources(player.resources, toDiscard)) {
        throw new EngineError('Недостаточно выбранных ресурсов');
      }

      subtractResources(player.resources, toDiscard);
      addResources(state.bank, toDiscard);
      state.pendingDiscardPlayerIds = state.pendingDiscardPlayerIds.filter((id) => id !== playerId);
      pushLog(state, `${player.name} сбросил ${required} карт`, 'robber', player.id);

      if (state.pendingDiscardPlayerIds.length === 0) {
        state.phase = 'ROBBER_MOVE';
      }
      return state;
    }

    case 'MOVE_ROBBER': {
      if (state.phase !== 'ROBBER_MOVE') throw new EngineError('Сейчас нельзя двигать разбойника');
      const player = assertActingPlayer(state, playerId);
      if (!state.board) throw new EngineError('Поле не создано');

      const validHexes = getValidRobberHexes(state, player.id);
      if (!validHexes.includes(action.hexId)) {
        throw new EngineError('Нельзя поставить разбойника на этот гекс');
      }

      state.board.robberHexId = action.hexId;
      pushLog(state, `${player.name} переставил разбойника`, 'robber', player.id);

      const candidates = getStealCandidatesOnHex(state, action.hexId, player.id);
      if (candidates.length === 0) {
        state.stealCandidatePlayerIds = [];
        state.phase = state.roadBuildingReturnPhase === 'ROLL' ? 'ROLL' : 'MAIN';
        state.roadBuildingReturnPhase = 'MAIN';
      } else if (candidates.length === 1) {
        const victim = state.players.find((p) => p.id === candidates[0])!;
        stealRandomResource(state, player, victim, rng);
        pushLog(state, `${player.name} украл карту у ${victim.name}`, 'robber', player.id);
        state.stealCandidatePlayerIds = [];
        state.phase = state.roadBuildingReturnPhase === 'ROLL' ? 'ROLL' : 'MAIN';
        state.roadBuildingReturnPhase = 'MAIN';
      } else {
        state.stealCandidatePlayerIds = candidates;
        state.phase = 'ROBBER_STEAL';
      }
      return state;
    }

    case 'STEAL_RESOURCE': {
      if (state.phase !== 'ROBBER_STEAL') throw new EngineError('Сейчас не фаза кражи');
      const player = assertActingPlayer(state, playerId);
      if (!state.stealCandidatePlayerIds.includes(action.targetPlayerId)) {
        throw new EngineError('У этого игрока нельзя украсть карту');
      }
      const victim = state.players.find((p) => p.id === action.targetPlayerId)!;
      stealRandomResource(state, player, victim, rng);
      pushLog(state, `${player.name} украл карту у ${victim.name}`, 'robber', player.id);
      state.stealCandidatePlayerIds = [];
      state.phase = state.roadBuildingReturnPhase === 'ROLL' ? 'ROLL' : 'MAIN';
      state.roadBuildingReturnPhase = 'MAIN';
      return state;
    }

    case 'BUILD_ROAD': {
      if (state.phase !== 'MAIN' && state.phase !== 'SPECIAL_BUILD') {
        throw new EngineError('Сейчас нельзя строить дорогу');
      }
      const player = assertActingPlayer(state, playerId);
      if (!state.board) throw new EngineError('Поле не создано');
      if (player.roadsRemaining <= 0) throw new EngineError('Закончились фишки дорог');
      if (!hasResources(player.resources, COSTS.road)) throw new EngineError('Недостаточно ресурсов для дороги');

      const valid = getValidRoadEdges(state.board, player.id);
      if (!valid.includes(action.edgeId)) throw new EngineError('Нельзя построить дорогу здесь');

      subtractResources(player.resources, COSTS.road);
      addResources(state.bank, COSTS.road);
      state.board.edges[action.edgeId].roadPlayerId = player.id;
      player.roadsRemaining -= 1;
      pushLog(state, `${player.name} построил дорогу`, 'build', player.id);
      refreshLongestRoadAndLog(state);
      checkWin(state, player);
      return state;
    }

    case 'BUILD_SETTLEMENT': {
      if (state.phase !== 'MAIN' && state.phase !== 'SPECIAL_BUILD') {
        throw new EngineError('Сейчас нельзя строить поселение');
      }
      const player = assertActingPlayer(state, playerId);
      if (!state.board) throw new EngineError('Поле не создано');
      if (player.settlementsRemaining <= 0) throw new EngineError('Закончились фишки поселений');
      if (!hasResources(player.resources, COSTS.settlement)) {
        throw new EngineError('Недостаточно ресурсов для поселения');
      }

      const valid = getValidSettlementVertices(state.board, player.id);
      if (!valid.includes(action.vertexId)) throw new EngineError('Нельзя построить поселение здесь');

      subtractResources(player.resources, COSTS.settlement);
      addResources(state.bank, COSTS.settlement);
      state.board.vertices[action.vertexId].building = { playerId: player.id, kind: 'settlement' };
      player.settlementsRemaining -= 1;
      pushLog(state, `${player.name} построил поселение`, 'build', player.id);

      // Placing a settlement can break an opponent's longest road!
      refreshLongestRoadAndLog(state);
      checkWin(state, player);
      return state;
    }

    case 'BUILD_CITY': {
      if (state.phase !== 'MAIN' && state.phase !== 'SPECIAL_BUILD') {
        throw new EngineError('Сейчас нельзя строить город');
      }
      const player = assertActingPlayer(state, playerId);
      if (!state.board) throw new EngineError('Поле не создано');
      if (player.citiesRemaining <= 0) throw new EngineError('Закончились фишки городов');
      if (!hasResources(player.resources, COSTS.city)) throw new EngineError('Недостаточно ресурсов для города');

      const valid = getValidCityVertices(state.board, player.id);
      if (!valid.includes(action.vertexId)) throw new EngineError('Выберите своё поселение для улучшения');

      subtractResources(player.resources, COSTS.city);
      addResources(state.bank, COSTS.city);
      state.board.vertices[action.vertexId].building = { playerId: player.id, kind: 'city' };
      player.citiesRemaining -= 1;
      player.settlementsRemaining += 1;
      pushLog(state, `${player.name} улучшил поселение до города`, 'build', player.id);
      checkWin(state, player);
      return state;
    }

    case 'BUY_DEV_CARD': {
      if (state.phase !== 'MAIN' && state.phase !== 'SPECIAL_BUILD') {
        throw new EngineError('Сейчас нельзя покупать карту развития');
      }
      const player = assertActingPlayer(state, playerId);
      if (state.devDeck.length === 0) throw new EngineError('Колода карт развития пуста');
      if (!hasResources(player.resources, COSTS.dev_card)) {
        throw new EngineError('Недостаточно ресурсов для карты развития');
      }

      subtractResources(player.resources, COSTS.dev_card);
      addResources(state.bank, COSTS.dev_card);
      const cardType = state.devDeck.pop()!;
      player.devCards.push({
        id: `dc_${state.turnNumber}_${player.devCards.length}_${rng.nextInt(100000)}`,
        type: cardType,
        boughtTurn: state.turnNumber,
        played: false,
      });
      pushLog(state, `${player.name} купил карту развития`, 'dev', player.id);
      checkWin(state, player);
      return state;
    }

    case 'PLAY_KNIGHT': {
      if (state.phase !== 'MAIN' && state.phase !== 'ROLL') {
        throw new EngineError('Рыцаря можно играть только в свой ход до или после броска');
      }
      const player = assertActingPlayer(state, playerId);
      const card = validatePlayableDevCard(state, player, action.cardId, 'knight');
      card.played = true;
      state.devCardPlayedThisTurn = true;
      player.knightsPlayed += 1;
      pushLog(state, `${player.name} сыграл Рыцаря (${player.knightsPlayed})`, 'dev', player.id);
      checkLargestArmy(state, player);
      if (checkWin(state, player)) return state;

      // Remember whether we need to return to ROLL or MAIN after robber finishes
      state.roadBuildingReturnPhase = state.phase === 'ROLL' ? 'ROLL' : 'MAIN';
      state.phase = 'ROBBER_MOVE';
      return state;
    }

    case 'PLAY_ROAD_BUILDING': {
      if (state.phase !== 'MAIN') throw new EngineError('Эту карту можно играть только после броска');
      const player = assertActingPlayer(state, playerId);
      if (!state.board) throw new EngineError('Поле не создано');
      const card = validatePlayableDevCard(state, player, action.cardId, 'road_building');

      const validEdges = getValidRoadEdges(state.board, player.id);
      if (player.roadsRemaining <= 0 || validEdges.length === 0) {
        throw new EngineError('Нет доступных мест или фишек для строительства дорог');
      }

      card.played = true;
      state.devCardPlayedThisTurn = true;
      state.roadBuildingRemaining = Math.min(2, player.roadsRemaining);
      state.phase = 'ROAD_BUILDING_PLACE';
      pushLog(state, `${player.name} сыграл «Строительство дорог»`, 'dev', player.id);
      return state;
    }

    case 'PLACE_FREE_ROAD': {
      if (state.phase !== 'ROAD_BUILDING_PLACE') throw new EngineError('Не активна карта «Строительство дорог»');
      const player = assertActingPlayer(state, playerId);
      if (!state.board) throw new EngineError('Поле не создано');

      const valid = getValidRoadEdges(state.board, player.id);
      if (!valid.includes(action.edgeId)) throw new EngineError('Нельзя построить дорогу здесь');

      state.board.edges[action.edgeId].roadPlayerId = player.id;
      player.roadsRemaining -= 1;
      state.roadBuildingRemaining -= 1;
      pushLog(state, `${player.name} построил бесплатную дорогу`, 'build', player.id);
      refreshLongestRoadAndLog(state);
      if (checkWin(state, player)) return state;

      const nextValid = getValidRoadEdges(state.board, player.id);
      if (state.roadBuildingRemaining <= 0 || player.roadsRemaining <= 0 || nextValid.length === 0) {
        state.roadBuildingRemaining = 0;
        state.phase = 'MAIN';
      }
      return state;
    }

    case 'PLAY_YEAR_OF_PLENTY': {
      if (state.phase !== 'MAIN') throw new EngineError('Эту карту можно играть только после броска');
      const player = assertActingPlayer(state, playerId);
      const card = validatePlayableDevCard(state, player, action.cardId, 'year_of_plenty');

      const need = emptyResources();
      need[action.resourceA] += 1;
      need[action.resourceB] += 1;
      if (!hasResources(state.bank, need)) {
        throw new EngineError('В банке недостаточно выбранных ресурсов');
      }

      card.played = true;
      state.devCardPlayedThisTurn = true;
      subtractResources(state.bank, need);
      addResources(player.resources, need);
      pushLog(state, `${player.name} сыграл «Изобретение»`, 'dev', player.id);
      return state;
    }

    case 'PLAY_MONOPOLY': {
      if (state.phase !== 'MAIN') throw new EngineError('Эту карту можно играть только после броска');
      const player = assertActingPlayer(state, playerId);
      const card = validatePlayableDevCard(state, player, action.cardId, 'monopoly');

      card.played = true;
      state.devCardPlayedThisTurn = true;
      let totalTaken = 0;
      for (const other of state.players) {
        if (other.id === player.id) continue;
        const amt = other.resources[action.resource];
        if (amt > 0) {
          other.resources[action.resource] = 0;
          player.resources[action.resource] += amt;
          totalTaken += amt;
        }
      }
      pushLog(state, `${player.name} сыграл «Монополию» и забрал ${totalTaken} шт.`, 'dev', player.id);
      return state;
    }

    case 'BANK_TRADE': {
      if (state.phase !== 'MAIN') throw new EngineError('Обмен с банком доступен только в основную фазу');
      const player = assertActingPlayer(state, playerId);
      if (!state.board) throw new EngineError('Поле не создано');
      if (action.give === action.want) throw new EngineError('Выберите разные ресурсы');

      const ratios = getPlayerTradeRatios(state.board, player.id);
      const ratio = ratios[action.give];
      if (action.giveAmount < ratio || action.giveAmount % ratio !== 0) {
        throw new EngineError(`Курс обмена для этого ресурса: ${ratio}:1`);
      }
      const receiveCount = action.giveAmount / ratio;
      if (player.resources[action.give] < action.giveAmount) {
        throw new EngineError('Недостаточно ресурсов для обмена');
      }
      if (state.bank[action.want] < receiveCount) {
        throw new EngineError('В банке недостаточно этого ресурса');
      }

      player.resources[action.give] -= action.giveAmount;
      state.bank[action.give] += action.giveAmount;
      state.bank[action.want] -= receiveCount;
      player.resources[action.want] += receiveCount;
      pushLog(
        state,
        `${player.name} обменял в банке ${action.giveAmount} -> ${receiveCount}`,
        'trade',
        player.id,
      );
      return state;
    }

    case 'CREATE_TRADE': {
      if (state.phase !== 'MAIN') throw new EngineError('Торги доступны только в основную фазу');
      const player = assertActingPlayer(state, playerId);
      const give = normalizePartialResources(action.give);
      const want = normalizePartialResources(action.want);
      if (totalResources(give) === 0 || totalResources(want) === 0) {
        throw new EngineError('Укажите, что отдаёте и что хотите получить');
      }
      if (!hasResources(player.resources, give)) {
        throw new EngineError('У вас нет указанных ресурсов');
      }

      const responses: Record<string, 'pending' | 'accepted' | 'declined'> = {};
      for (const p of state.players) {
        if (p.id !== player.id) responses[p.id] = 'pending';
      }
      state.tradeOffer = {
        id: `tr_${state.turnNumber}_${Date.now()}`,
        fromPlayerId: player.id,
        give,
        want,
        responses,
        createdAt: Date.now(),
      };
      pushLog(state, `${player.name} предложил обмен`, 'trade', player.id);
      return state;
    }

    case 'RESPOND_TRADE': {
      if (state.phase !== 'MAIN' || !state.tradeOffer) throw new EngineError('Нет активного предложения');
      if (state.tradeOffer.id !== action.tradeId) throw new EngineError('Предложение устарело');
      if (state.tradeOffer.fromPlayerId === playerId) throw new EngineError('Нельзя отвечать на своё предложение');
      const responder = state.players.find((p) => p.id === playerId);
      if (!responder) throw new EngineError('Игрок не найден');

      if (action.accept && !hasResources(responder.resources, state.tradeOffer.want)) {
        throw new EngineError('У вас недостаточно ресурсов для этого обмена');
      }
      state.tradeOffer.responses[playerId] = action.accept ? 'accepted' : 'declined';
      return state;
    }

    case 'CONFIRM_TRADE': {
      if (state.phase !== 'MAIN' || !state.tradeOffer) throw new EngineError('Нет активного предложения');
      const player = assertActingPlayer(state, playerId);
      if (state.tradeOffer.id !== action.tradeId || state.tradeOffer.fromPlayerId !== player.id) {
        throw new EngineError('Предложение не принадлежит вам');
      }
      if (state.tradeOffer.responses[action.targetPlayerId] !== 'accepted') {
        throw new EngineError('Этот игрок не принял предложение');
      }
      const target = state.players.find((p) => p.id === action.targetPlayerId);
      if (!target) throw new EngineError('Игрок не найден');
      if (!hasResources(player.resources, state.tradeOffer.give) || !hasResources(target.resources, state.tradeOffer.want)) {
        throw new EngineError('У одного из игроков уже не хватает ресурсов');
      }

      subtractResources(player.resources, state.tradeOffer.give);
      addResources(target.resources, state.tradeOffer.give);
      subtractResources(target.resources, state.tradeOffer.want);
      addResources(player.resources, state.tradeOffer.want);
      pushLog(state, `${player.name} и ${target.name} совершили обмен`, 'trade', player.id);
      state.tradeOffer = null;
      return state;
    }

    case 'CANCEL_TRADE': {
      if (!state.tradeOffer) return state;
      if (state.tradeOffer.fromPlayerId !== playerId) throw new EngineError('Только автор может отменить торг');
      state.tradeOffer = null;
      return state;
    }

    case 'END_TURN': {
      if (state.phase !== 'MAIN') throw new EngineError('Завершить ход можно только в основной фазе');
      const player = assertActingPlayer(state, playerId);
      state.tradeOffer = null;
      state.devCardPlayedThisTurn = false;

      // In 5-6 player mode, trigger Special Building Phase for all other players clockwise
      if (state.config.mode === '6p' && state.players.length >= 5) {
        state.phase = 'SPECIAL_BUILD';
        state.specialBuildPlayerIndex = (state.activePlayerIndex + 1) % state.players.length;
        const nextSb = state.players[state.specialBuildPlayerIndex];
        pushLog(state, `Спецстроительство: очередь ${nextSb.name}`, 'system', nextSb.id);
        return state;
      }

      advanceTurn(state);
      pushLog(state, `Ход передан: ${state.players[state.activePlayerIndex].name}`, 'system', player.id);
      return state;
    }

    case 'END_SPECIAL_BUILD': {
      if (state.phase !== 'SPECIAL_BUILD' || state.specialBuildPlayerIndex === null) {
        throw new EngineError('Сейчас не фаза спецстроительства');
      }
      assertActingPlayer(state, playerId);
      const nextIdx = (state.specialBuildPlayerIndex + 1) % state.players.length;
      if (nextIdx === state.activePlayerIndex) {
        advanceTurn(state);
        pushLog(state, `Ход передан: ${state.players[state.activePlayerIndex].name}`, 'system');
      } else {
        state.specialBuildPlayerIndex = nextIdx;
        const nextSb = state.players[nextIdx];
        pushLog(state, `Спецстроительство: очередь ${nextSb.name}`, 'system', nextSb.id);
      }
      return state;
    }

    default:
      throw new EngineError('Неизвестное действие');
  }
}

function validatePlayableDevCard(
  state: GameState,
  player: Player,
  cardId: string,
  expectedType: DevCardType,
) {
  if (state.devCardPlayedThisTurn) {
    throw new EngineError('В один ход можно сыграть только одну карту развития');
  }
  const card = player.devCards.find((c) => c.id === cardId);
  if (!card || card.type !== expectedType) {
    throw new EngineError('Карта развития не найдена');
  }
  if (card.played) {
    throw new EngineError('Эта карта уже сыграна');
  }
  if (card.boughtTurn === state.turnNumber) {
    throw new EngineError('Нельзя играть карту, купленную в этот же ход');
  }
  return card;
}
