export type Resource = 'wood' | 'brick' | 'sheep' | 'wheat' | 'ore';
export const RESOURCES: readonly Resource[] = ['wood', 'brick', 'sheep', 'wheat', 'ore'] as const;

export type Terrain = Resource | 'desert';

export type DevCardType = 'knight' | 'victory_point' | 'road_building' | 'year_of_plenty' | 'monopoly';

export type PlayerColor = 'red' | 'blue' | 'orange' | 'white' | 'green' | 'brown';
export const PLAYER_COLORS: readonly PlayerColor[] = ['red', 'blue', 'orange', 'white', 'green', 'brown'] as const;

export type BoardMode = '4p' | '6p';
export type DiceMode = 'crypto' | 'balanced' | 'quantum';

export type GamePhase =
  | 'LOBBY'
  | 'SETUP_FORWARD'
  | 'SETUP_REVERSE'
  | 'ROLL'
  | 'DISCARD'
  | 'ROBBER_MOVE'
  | 'ROBBER_STEAL'
  | 'MAIN'
  | 'ROAD_BUILDING_PLACE'
  | 'SPECIAL_BUILD'
  | 'GAME_OVER';

export type ResourceMap = Record<Resource, number>;

export interface RoomConfig {
  mode: BoardMode;
  maxPlayers: number;
  diceMode: DiceMode;
  turnTimerSec: number; // 0 = off, 60, 90, 120
  friendlyRobber: boolean;
  vpToWin: number; // default 10
  discardLimit: number; // default 7 (can be 9 for 6p)
}

export const DEFAULT_ROOM_CONFIG: RoomConfig = {
  mode: '4p',
  maxPlayers: 4,
  diceMode: 'balanced',
  turnTimerSec: 90,
  friendlyRobber: true,
  vpToWin: 10,
  discardLimit: 7,
};

export interface Hex {
  id: number;
  q: number;
  r: number;
  x: number;
  y: number;
  terrain: Terrain;
  numberToken: number | null; // null for desert
  vertexIds: number[];
  edgeIds: number[];
}

export interface Port {
  id: number;
  edgeId: number;
  vertexIds: [number, number];
  kind: Resource | 'any'; // 'any' = 3:1, resource = 2:1
  x: number;
  y: number;
  angle: number;
}

export interface Building {
  playerId: string;
  kind: 'settlement' | 'city';
}

export interface Vertex {
  id: number;
  x: number;
  y: number;
  hexIds: number[];
  edgeIds: number[];
  adjacentVertexIds: number[];
  portId: number | null;
  building: Building | null;
}

export interface Edge {
  id: number;
  vertexIds: [number, number];
  hexIds: number[];
  roadPlayerId: string | null;
}

export interface Board {
  mode: BoardMode;
  hexes: Hex[];
  vertices: Vertex[];
  edges: Edge[];
  ports: Port[];
  robberHexId: number;
  bounds: { minX: number; maxX: number; minY: number; maxY: number };
}

export interface DevCardInstance {
  id: string;
  type: DevCardType;
  boughtTurn: number;
  played: boolean;
}

export interface Player {
  id: string;
  name: string;
  color: PlayerColor;
  connected: boolean;
  ready: boolean;
  resources: ResourceMap;
  devCards: DevCardInstance[];
  knightsPlayed: number;
  roadsRemaining: number;
  settlementsRemaining: number;
  citiesRemaining: number;
}

export interface PublicPlayer {
  id: string;
  name: string;
  color: PlayerColor;
  connected: boolean;
  ready: boolean;
  resourceCount: number;
  resources: ResourceMap | null; // only populated for the viewer
  devCardCount: number;
  devCards: DevCardInstance[] | null; // only populated for the viewer
  knightsPlayed: number;
  roadsRemaining: number;
  settlementsRemaining: number;
  citiesRemaining: number;
  visibleVP: number;
  totalVP: number | null; // only populated for viewer or when GAME_OVER
  hasLongestRoad: boolean;
  hasLargestArmy: boolean;
  longestRoadLength: number;
}

export interface TradeOffer {
  id: string;
  fromPlayerId: string;
  give: ResourceMap;
  want: ResourceMap;
  responses: Record<string, 'pending' | 'accepted' | 'declined'>;
  createdAt: number;
}

export interface LogEntry {
  id: number;
  turn: number;
  timestamp: number;
  playerId?: string;
  text: string;
  kind: 'roll' | 'build' | 'trade' | 'robber' | 'dev' | 'system' | 'win';
}

export interface DiceState {
  mode: DiceMode;
  lastRoll: [number, number] | null;
  deck: Array<[number, number]>; // for balanced mode
  histogram: Record<number, number>; // 2..12 counts
  totalRolls: number;
}

export interface GameState {
  roomCode: string;
  hostPlayerId: string;
  config: RoomConfig;
  phase: GamePhase;
  turnNumber: number;
  activePlayerIndex: number;
  specialBuildPlayerIndex: number | null;
  setupStep: 'settlement' | 'road';
  lastPlacedSettlementVertexId: number | null;
  players: Player[];
  board: Board | null;
  bank: ResourceMap;
  devDeck: DevCardType[];
  dice: DiceState;
  pendingDiscardPlayerIds: string[];
  stealCandidatePlayerIds: string[];
  devCardPlayedThisTurn: boolean;
  roadBuildingRemaining: number;
  roadBuildingReturnPhase: 'MAIN' | 'ROLL';
  longestRoadPlayerId: string | null;
  longestRoadLength: number;
  largestArmyPlayerId: string | null;
  largestArmyCount: number;
  tradeOffer: TradeOffer | null;
  winnerPlayerId: string | null;
  turnDeadline: number | null; // epoch ms
  logs: LogEntry[];
  nextLogId: number;
}

export interface PublicGameState {
  roomCode: string;
  hostPlayerId: string;
  config: RoomConfig;
  phase: GamePhase;
  turnNumber: number;
  activePlayerIndex: number;
  specialBuildPlayerIndex: number | null;
  setupStep: 'settlement' | 'road';
  lastPlacedSettlementVertexId: number | null;
  players: PublicPlayer[];
  board: Board | null;
  bank: ResourceMap;
  devDeckCount: number;
  dice: {
    mode: DiceMode;
    lastRoll: [number, number] | null;
    histogram: Record<number, number>;
    totalRolls: number;
  };
  pendingDiscardPlayerIds: string[];
  stealCandidatePlayerIds: string[];
  devCardPlayedThisTurn: boolean;
  roadBuildingRemaining: number;
  longestRoadPlayerId: string | null;
  longestRoadLength: number;
  largestArmyPlayerId: string | null;
  largestArmyCount: number;
  tradeOffer: TradeOffer | null;
  winnerPlayerId: string | null;
  turnDeadline: number | null;
  logs: LogEntry[];
  viewerId: string;
}

export type GameAction =
  | { type: 'UPDATE_CONFIG'; config: Partial<RoomConfig> }
  | { type: 'SET_READY'; ready: boolean }
  | { type: 'SET_COLOR'; color: PlayerColor }
  | { type: 'START_GAME' }
  | { type: 'PLACE_SETUP_SETTLEMENT'; vertexId: number }
  | { type: 'PLACE_SETUP_ROAD'; edgeId: number }
  | { type: 'ROLL_DICE' }
  | { type: 'DISCARD_RESOURCES'; resources: Partial<ResourceMap> }
  | { type: 'MOVE_ROBBER'; hexId: number }
  | { type: 'STEAL_RESOURCE'; targetPlayerId: string }
  | { type: 'BUILD_ROAD'; edgeId: number }
  | { type: 'BUILD_SETTLEMENT'; vertexId: number }
  | { type: 'BUILD_CITY'; vertexId: number }
  | { type: 'BUY_DEV_CARD' }
  | { type: 'PLAY_KNIGHT'; cardId: string }
  | { type: 'PLAY_ROAD_BUILDING'; cardId: string }
  | { type: 'PLACE_FREE_ROAD'; edgeId: number }
  | { type: 'PLAY_YEAR_OF_PLENTY'; cardId: string; resourceA: Resource; resourceB: Resource }
  | { type: 'PLAY_MONOPOLY'; cardId: string; resource: Resource }
  | { type: 'BANK_TRADE'; give: Resource; giveAmount: number; want: Resource }
  | { type: 'CREATE_TRADE'; give: Partial<ResourceMap>; want: Partial<ResourceMap> }
  | { type: 'RESPOND_TRADE'; tradeId: string; accept: boolean }
  | { type: 'CONFIRM_TRADE'; tradeId: string; targetPlayerId: string }
  | { type: 'CANCEL_TRADE' }
  | { type: 'END_TURN' }
  | { type: 'END_SPECIAL_BUILD' };

export const COSTS: Record<'road' | 'settlement' | 'city' | 'dev_card', ResourceMap> = {
  road: { wood: 1, brick: 1, sheep: 0, wheat: 0, ore: 0 },
  settlement: { wood: 1, brick: 1, sheep: 1, wheat: 1, ore: 0 },
  city: { wood: 0, brick: 0, sheep: 0, wheat: 2, ore: 3 },
  dev_card: { wood: 0, brick: 0, sheep: 1, wheat: 1, ore: 1 },
};

export const PIECE_LIMITS = {
  roads: 15,
  settlements: 5,
  cities: 4,
} as const;

export function emptyResources(): ResourceMap {
  return { wood: 0, brick: 0, sheep: 0, wheat: 0, ore: 0 };
}

export function totalResources(map: ResourceMap): number {
  return map.wood + map.brick + map.sheep + map.wheat + map.ore;
}

export function normalizePartialResources(partial: Partial<ResourceMap>): ResourceMap {
  return {
    wood: Math.max(0, Math.floor(partial.wood ?? 0)),
    brick: Math.max(0, Math.floor(partial.brick ?? 0)),
    sheep: Math.max(0, Math.floor(partial.sheep ?? 0)),
    wheat: Math.max(0, Math.floor(partial.wheat ?? 0)),
    ore: Math.max(0, Math.floor(partial.ore ?? 0)),
  };
}
