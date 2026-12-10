import {
  Board,
  COSTS,
  GameState,
  Player,
  Resource,
  ResourceMap,
  RESOURCES,
} from './types.js';

export function hasResources(hand: ResourceMap, cost: ResourceMap): boolean {
  for (const r of RESOURCES) {
    if (hand[r] < cost[r]) return false;
  }
  return true;
}

export function subtractResources(hand: ResourceMap, cost: ResourceMap): void {
  for (const r of RESOURCES) {
    hand[r] -= cost[r];
  }
}

export function addResources(target: ResourceMap, delta: ResourceMap): void {
  for (const r of RESOURCES) {
    target[r] += delta[r];
  }
}

export function getVisibleVP(state: GameState, playerId: string): number {
  if (!state.board) return 0;
  let vp = 0;
  for (const v of state.board.vertices) {
    if (v.building?.playerId === playerId) {
      vp += v.building.kind === 'city' ? 2 : 1;
    }
  }
  if (state.longestRoadPlayerId === playerId) vp += 2;
  if (state.largestArmyPlayerId === playerId) vp += 2;
  return vp;
}

export function getTotalVP(state: GameState, player: Player): number {
  const hiddenVP = player.devCards.filter((c) => c.type === 'victory_point').length;
  return getVisibleVP(state, player.id) + hiddenVP;
}

export function getPlayerTradeRatios(board: Board, playerId: string): Record<Resource, number> {
  const ratios: Record<Resource, number> = {
    wood: 4,
    brick: 4,
    sheep: 4,
    wheat: 4,
    ore: 4,
  };
  for (const v of board.vertices) {
    if (v.building?.playerId !== playerId || v.portId === null) continue;
    const port = board.ports[v.portId];
    if (!port) continue;
    if (port.kind === 'any') {
      for (const r of RESOURCES) {
        if (ratios[r] > 3) ratios[r] = 3;
      }
    } else {
      ratios[port.kind] = 2;
    }
  }
  return ratios;
}

/** Distance rule: vertex is empty and no adjacent vertex has any building */
export function isVertexOpenByDistanceRule(board: Board, vertexId: number): boolean {
  const v = board.vertices[vertexId];
  if (!v || v.building !== null) return false;
  for (const adjId of v.adjacentVertexIds) {
    if (board.vertices[adjId].building !== null) return false;
  }
  return true;
}

export function getValidSetupSettlementVertices(board: Board): number[] {
  const res: number[] = [];
  for (const v of board.vertices) {
    if (isVertexOpenByDistanceRule(board, v.id)) res.push(v.id);
  }
  return res;
}

export function getValidSetupRoadEdges(board: Board, settlementVertexId: number): number[] {
  const v = board.vertices[settlementVertexId];
  if (!v) return [];
  return v.edgeIds.filter((eid) => board.edges[eid].roadPlayerId === null);
}

export function getValidSettlementVertices(board: Board, playerId: string): number[] {
  const res: number[] = [];
  for (const v of board.vertices) {
    if (!isVertexOpenByDistanceRule(board, v.id)) continue;
    // Must connect to at least one of player's roads
    const connected = v.edgeIds.some((eid) => board.edges[eid].roadPlayerId === playerId);
    if (connected) res.push(v.id);
  }
  return res;
}

export function getValidCityVertices(board: Board, playerId: string): number[] {
  const res: number[] = [];
  for (const v of board.vertices) {
    if (v.building?.playerId === playerId && v.building.kind === 'settlement') {
      res.push(v.id);
    }
  }
  return res;
}

/**
 * Valid road edges during main/special/road-building phases:
 * Edge must be empty and at least one endpoint must either:
 * - hold the player's own building, OR
 * - NOT hold an opponent's building AND have at least one incident road owned by the player.
 */
export function getValidRoadEdges(board: Board, playerId: string): number[] {
  const res: number[] = [];
  for (const e of board.edges) {
    if (e.roadPlayerId !== null) continue;
    let valid = false;
    for (const vid of e.vertexIds) {
      const v = board.vertices[vid];
      if (v.building) {
        if (v.building.playerId === playerId) {
          valid = true;
          break;
        }
        // Opponent building blocks road extension through this vertex
        continue;
      }
      const hasOwnRoad = v.edgeIds.some((eid) => eid !== e.id && board.edges[eid].roadPlayerId === playerId);
      if (hasOwnRoad) {
        valid = true;
        break;
      }
    }
    if (valid) res.push(e.id);
  }
  return res;
}

export function getValidRobberHexes(state: GameState, moverPlayerId: string): number[] {
  if (!state.board) return [];
  const candidates = state.board.hexes.filter((h) => h.id !== state.board!.robberHexId);
  if (!state.config.friendlyRobber) {
    return candidates.map((h) => h.id);
  }

  // Friendly robber: cannot place on a hex that touches an opponent with <= 2 visible VP
  const friendlyAllowed = candidates.filter((h) => {
    const oppIds = new Set<string>();
    for (const vid of h.vertexIds) {
      const b = state.board!.vertices[vid].building;
      if (b && b.playerId !== moverPlayerId) oppIds.add(b.playerId);
    }
    for (const oid of oppIds) {
      if (getVisibleVP(state, oid) <= 2) return false;
    }
    return true;
  });

  // Fallback to all other hexes if every hex is blocked by friendly robber rule
  return (friendlyAllowed.length > 0 ? friendlyAllowed : candidates).map((h) => h.id);
}

export function getStealCandidatesOnHex(state: GameState, hexId: number, stealerId: string): string[] {
  if (!state.board) return [];
  const hex = state.board.hexes[hexId];
  if (!hex) return [];
  const ids = new Set<string>();
  for (const vid of hex.vertexIds) {
    const b = state.board.vertices[vid].building;
    if (!b || b.playerId === stealerId) continue;
    const p = state.players.find((pl) => pl.id === b.playerId);
    if (!p) continue;
    const cardCount = p.resources.wood + p.resources.brick + p.resources.sheep + p.resources.wheat + p.resources.ore;
    if (cardCount <= 0) continue;
    if (state.config.friendlyRobber && getVisibleVP(state, p.id) <= 2) continue;
    ids.add(p.id);
  }
  return Array.from(ids);
}

export function canBuild(state: GameState, player: Player, what: 'road' | 'settlement' | 'city' | 'dev_card'): boolean {
  if (!state.board) return false;
  if (!hasResources(player.resources, COSTS[what])) return false;
  if (what === 'road') return player.roadsRemaining > 0 && getValidRoadEdges(state.board, player.id).length > 0;
  if (what === 'settlement') return player.settlementsRemaining > 0 && getValidSettlementVertices(state.board, player.id).length > 0;
  if (what === 'city') return player.citiesRemaining > 0 && getValidCityVertices(state.board, player.id).length > 0;
  return state.devDeck.length > 0;
}
