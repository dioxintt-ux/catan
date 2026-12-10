import { Board, GameState } from './types.js';

/**
 * Computes the longest simple-edge path (no repeated edges) for a player.
 * Crucial official rule: an opponent's settlement/city on a vertex breaks
 * continuity through that vertex (a path can start/end there, but cannot pass through it).
 */
export function computePlayerLongestRoad(board: Board, playerId: string): number {
  const playerEdges = board.edges.filter((e) => e.roadPlayerId === playerId);
  if (playerEdges.length === 0) return 0;

  // Map vertex -> player's incident edge IDs
  const adj = new Map<number, number[]>();
  for (const e of playerEdges) {
    const [a, b] = e.vertexIds;
    if (!adj.has(a)) adj.set(a, []);
    if (!adj.has(b)) adj.set(b, []);
    adj.get(a)!.push(e.id);
    adj.get(b)!.push(e.id);
  }

  let best = 0;
  const visitedEdges = new Set<number>();

  const dfs = (vertexId: number, length: number, isStart: boolean): void => {
    if (length > best) best = length;

    // Cannot pass THROUGH an opponent's building (only start/end at it)
    if (!isStart) {
      const building = board.vertices[vertexId].building;
      if (building && building.playerId !== playerId) {
        return;
      }
    }

    const incident = adj.get(vertexId);
    if (!incident) return;

    for (const edgeId of incident) {
      if (visitedEdges.has(edgeId)) continue;
      visitedEdges.add(edgeId);
      const edge = board.edges[edgeId];
      const nextVertex = edge.vertexIds[0] === vertexId ? edge.vertexIds[1] : edge.vertexIds[0];
      dfs(nextVertex, length + 1, false);
      visitedEdges.delete(edgeId);
    }
  };

  for (const startVertex of adj.keys()) {
    dfs(startVertex, 0, true);
  }

  return best;
}

/**
 * Updates longestRoadPlayerId and longestRoadLength according to official Catan rules:
 * - Minimum 5 roads to claim.
 * - New claimant must strictly beat current holder's length.
 * - If current holder's road is broken by an opponent's settlement:
 *   - If another single player has strictly the longest road >= 5, they take it.
 *   - If tied among multiple players >= 5 (and previous holder is not one of the tied leaders), nobody holds it.
 *   - If previous holder still has >= 5 and is tied for max, previous holder keeps it.
 */
export function recalculateLongestRoad(state: GameState): void {
  if (!state.board) return;

  const lengths = new Map<string, number>();
  let maxLen = 0;
  for (const p of state.players) {
    const len = computePlayerLongestRoad(state.board, p.id);
    lengths.set(p.id, len);
    if (len > maxLen) maxLen = len;
  }

  if (maxLen < 5) {
    state.longestRoadPlayerId = null;
    state.longestRoadLength = 0;
    return;
  }

  const leaders = state.players.filter((p) => (lengths.get(p.id) ?? 0) === maxLen);

  if (state.longestRoadPlayerId) {
    const prevLen = lengths.get(state.longestRoadPlayerId) ?? 0;
    if (prevLen >= 5 && prevLen === maxLen) {
      // Current holder still has max (or tied for max) -> keeps it
      state.longestRoadLength = prevLen;
      return;
    }
    if (leaders.length === 1) {
      state.longestRoadPlayerId = leaders[0].id;
      state.longestRoadLength = maxLen;
    } else {
      // Road was broken and now 2+ other players tie for max -> nobody holds it
      state.longestRoadPlayerId = null;
      state.longestRoadLength = 0;
    }
    return;
  }

  // Nobody currently holds it
  if (leaders.length === 1) {
    state.longestRoadPlayerId = leaders[0].id;
    state.longestRoadLength = maxLen;
  }
}
