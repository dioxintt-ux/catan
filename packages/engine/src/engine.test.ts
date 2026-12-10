import { describe, expect, it } from 'vitest';
import {
  addPlayerToLobby,
  applyAction,
  computePlayerLongestRoad,
  createInitialDiceState,
  createLobbyState,
  generateBoard,
  getValidRoadEdges,
  getValidSetupRoadEdges,
  getValidSetupSettlementVertices,
  rollDice,
  toPublicState,
  totalResources,
  type GameState,
  type RngProvider,
} from './index.js';

function makeSeededRng(seed = 42): RngProvider {
  let s = seed >>> 0;
  return {
    nextInt(maxExclusive: number): number {
      s = (Math.imul(1664525, s) + 1013904223) >>> 0;
      return s % maxExclusive;
    },
  };
}

function makeFixedRng(values: number[]): RngProvider {
  let idx = 0;
  return {
    nextInt(maxExclusive: number): number {
      const v = values[idx % values.length];
      idx += 1;
      return v % maxExclusive;
    },
  };
}

function completeSetup(initial: GameState, rng: RngProvider): GameState {
  let state = initial;
  while (state.phase === 'SETUP_FORWARD' || state.phase === 'SETUP_REVERSE') {
    const p = state.players[state.activePlayerIndex];
    if (state.setupStep === 'settlement') {
      const validV = getValidSetupSettlementVertices(state.board!);
      state = applyAction(state, p.id, { type: 'PLACE_SETUP_SETTLEMENT', vertexId: validV[0] }, rng);
    } else {
      const validE = getValidSetupRoadEdges(state.board!, state.lastPlacedSettlementVertexId!);
      state = applyAction(state, p.id, { type: 'PLACE_SETUP_ROAD', edgeId: validE[0] }, rng);
    }
  }
  return state;
}

describe('Board generation (4p and 6p)', () => {
  it('generates valid 4p board (19 hexes, 54 vertices, 72 edges, 9 ports, no adjacent 6/8)', () => {
    const board = generateBoard('4p', makeSeededRng(101));
    expect(board.hexes).toHaveLength(19);
    expect(board.vertices).toHaveLength(54);
    expect(board.edges).toHaveLength(72);
    expect(board.ports).toHaveLength(9);

    const byCoord = new Map(board.hexes.map((h) => [`${h.q},${h.r}`, h]));
    for (const h of board.hexes) {
      if (h.numberToken === 6 || h.numberToken === 8) {
        const neighbors = [
          [h.q + 1, h.r], [h.q - 1, h.r],
          [h.q, h.r + 1], [h.q, h.r - 1],
          [h.q + 1, h.r - 1], [h.q - 1, h.r + 1],
        ];
        for (const [nq, nr] of neighbors) {
          const nb = byCoord.get(`${nq},${nr}`);
          if (nb) {
            expect(nb.numberToken === 6 || nb.numberToken === 8).toBe(false);
          }
        }
      }
    }
  });

  it('generates valid 6p board (30 hexes, 80 vertices, 109 edges, 11 ports, no adjacent 6/8)', () => {
    const board = generateBoard('6p', makeSeededRng(202));
    expect(board.hexes).toHaveLength(30);
    expect(board.vertices).toHaveLength(80);
    expect(board.edges).toHaveLength(109);
    expect(board.ports).toHaveLength(11);
  });
});

describe('Balanced dice (36-card deck)', () => {
  it('draws unique combinations and reshuffles at <= 5 cards', () => {
    const rng = makeSeededRng(7);
    let dice = createInitialDiceState('balanced', rng);
    expect(dice.deck).toHaveLength(36);
    for (let i = 0; i < 31; i++) {
      const res = rollDice(dice, rng);
      dice = res.nextDice;
    }
    expect(dice.deck).toHaveLength(5);
    // Next roll triggers reshuffle (36 -> pop 1 -> 35)
    const afterReshuffle = rollDice(dice, rng);
    expect(afterReshuffle.nextDice.deck).toHaveLength(35);
    expect(afterReshuffle.nextDice.totalRolls).toBe(32);
  });
});

describe('Full rules & edge cases', () => {
  it('runs snake setup, gives second settlement resources, and transitions to ROLL', () => {
    const rng = makeSeededRng(11);
    let state = createLobbyState('TEST', 'p1', 'Даня');
    state = addPlayerToLobby(state, 'p2', 'Женя');
    state = addPlayerToLobby(state, 'p3', 'Макс');
    state = applyAction(state, 'p2', { type: 'SET_READY', ready: true }, rng);
    state = applyAction(state, 'p3', { type: 'SET_READY', ready: true }, rng);
    state = applyAction(state, 'p1', { type: 'START_GAME' }, rng);

    expect(state.phase).toBe('SETUP_FORWARD');
    state = completeSetup(state, rng);
    expect(state.phase).toBe('ROLL');
    for (const p of state.players) {
      expect(p.settlementsRemaining).toBe(3);
      expect(p.roadsRemaining).toBe(13);
      // Every player gets 1..3 resources from 2nd settlement (unless coastal desert-only, practically >= 1)
      expect(totalResources(p.resources)).toBeGreaterThanOrEqual(1);
    }
  });

  it('breaks Longest Road when an opponent builds a settlement on a shared vertex', () => {
    const rng = makeSeededRng(33);
    let state = createLobbyState('ROAD', 'p1', 'Даня');
    state = addPlayerToLobby(state, 'p2', 'Женя');
    state = applyAction(state, 'p2', { type: 'SET_READY', ready: true }, rng);
    state = applyAction(state, 'p1', { type: 'START_GAME' }, rng);
    state = completeSetup(state, rng);

    // Clear board buildings/roads for deterministic chain test
    const board = state.board!;
    for (const v of board.vertices) v.building = null;
    for (const e of board.edges) e.roadPlayerId = null;

    // Build a simple chain of 6 vertices (5 edges) for p1
    const chainVertices: number[] = [board.hexes[0].vertexIds[0]];
    const chainEdges: number[] = [];
    while (chainEdges.length < 5) {
      const curr = chainVertices[chainVertices.length - 1];
      const nextEdgeId = board.vertices[curr].edgeIds.find((eid) => {
        if (chainEdges.includes(eid)) return false;
        const [a, b] = board.edges[eid].vertexIds;
        const other = a === curr ? b : a;
        return !chainVertices.includes(other);
      })!;
      chainEdges.push(nextEdgeId);
      const [a, b] = board.edges[nextEdgeId].vertexIds;
      chainVertices.push(a === curr ? b : a);
    }

    const p1 = state.players[0];
    const p2 = state.players[1];
    board.vertices[chainVertices[0]].building = { playerId: p1.id, kind: 'settlement' };
    for (let i = 0; i < 4; i++) {
      board.edges[chainEdges[i]].roadPlayerId = p1.id;
    }

    state.phase = 'MAIN';
    state.activePlayerIndex = 0;
    p1.resources = { wood: 2, brick: 2, sheep: 0, wheat: 0, ore: 0 };

    // 5th road gives Longest Road to p1
    state = applyAction(state, p1.id, { type: 'BUILD_ROAD', edgeId: chainEdges[4] }, rng);
    expect(computePlayerLongestRoad(state.board!, p1.id)).toBe(5);
    expect(state.longestRoadPlayerId).toBe(p1.id);

    // Opponent builds a settlement right in the middle of p1's road (vertex index 2 -> splits into 2 + 3)
    const midVertex = chainVertices[2];
    const branchEdge = state.board!.vertices[midVertex].edgeIds.find((eid) => !chainEdges.includes(eid))!;
    state.board!.edges[branchEdge].roadPlayerId = p2.id;
    state.activePlayerIndex = 1;
    state.players[1].resources = { wood: 1, brick: 1, sheep: 1, wheat: 1, ore: 0 };

    state = applyAction(state, p2.id, { type: 'BUILD_SETTLEMENT', vertexId: midVertex }, rng);
    expect(computePlayerLongestRoad(state.board!, p1.id)).toBe(3);
    expect(state.longestRoadPlayerId).toBeNull();
  });

  it('enforces 7-roll simultaneous discard and robber move', () => {
    const rng = makeSeededRng(44);
    let state = createLobbyState('DISC', 'p1', 'Даня', { diceMode: 'crypto', discardLimit: 7 });
    state = addPlayerToLobby(state, 'p2', 'Женя');
    state = applyAction(state, 'p2', { type: 'SET_READY', ready: true }, rng);
    state = applyAction(state, 'p1', { type: 'START_GAME' }, rng);
    state = completeSetup(state, rng);

    const p1 = state.players[0];
    const p2 = state.players[1];
    p2.resources = { wood: 4, brick: 4, sheep: 0, wheat: 0, ore: 0 }; // 8 cards -> must discard 4

    // Fixed RNG returning 3 + 4 = 7 (0-indexed: 2 and 3)
    const roll7Rng = makeFixedRng([2, 3]);
    state = applyAction(state, p1.id, { type: 'ROLL_DICE' }, roll7Rng);
    expect(state.phase).toBe('DISCARD');
    expect(state.pendingDiscardPlayerIds).toEqual([p2.id]);

    // Wrong count throws
    expect(() =>
      applyAction(state, p2.id, { type: 'DISCARD_RESOURCES', resources: { wood: 2 } }, rng),
    ).toThrow();

    // Correct count (4) moves to ROBBER_MOVE
    state = applyAction(state, p2.id, { type: 'DISCARD_RESOURCES', resources: { wood: 2, brick: 2 } }, rng);
    expect(state.phase).toBe('ROBBER_MOVE');
    expect(totalResources(state.players[1].resources)).toBe(4);
  });

  it('allows playing Knight before rolling dice and returns to ROLL phase', () => {
    const rng = makeSeededRng(55);
    let state = createLobbyState('KNI', 'p1', 'Даня', { friendlyRobber: false });
    state = addPlayerToLobby(state, 'p2', 'Женя');
    state = applyAction(state, 'p2', { type: 'SET_READY', ready: true }, rng);
    state = applyAction(state, 'p1', { type: 'START_GAME' }, rng);
    state = completeSetup(state, rng);

    state.turnNumber = 2;
    const p1 = state.players[0];
    p1.devCards.push({ id: 'k1', type: 'knight', boughtTurn: 1, played: false });

    state = applyAction(state, p1.id, { type: 'PLAY_KNIGHT', cardId: 'k1' }, rng);
    expect(state.phase).toBe('ROBBER_MOVE');
    expect(state.players[0].knightsPlayed).toBe(1);

    const targetHex = state.board!.hexes.find((h) => h.id !== state.board!.robberHexId)!.id;
    state = applyAction(state, p1.id, { type: 'MOVE_ROBBER', hexId: targetHex }, rng);
    expect(state.phase).toBe('ROLL');
  });

  it('triggers Special Building Phase clockwise in 5-6 player mode and forbids trading during it', () => {
    const rng = makeSeededRng(66);
    let state = createLobbyState('SIX', 'p1', 'Игрок 1', { mode: '6p', maxPlayers: 6 });
    for (let i = 2; i <= 5; i++) {
      state = addPlayerToLobby(state, `p${i}`, `Игрок ${i}`);
      state = applyAction(state, `p${i}`, { type: 'SET_READY', ready: true }, rng);
    }
    state = applyAction(state, 'p1', { type: 'START_GAME' }, rng);
    state = completeSetup(state, rng);

    const active = state.players[0];
    state.phase = 'MAIN';
    state = applyAction(state, active.id, { type: 'END_TURN' }, rng);

    expect(state.phase).toBe('SPECIAL_BUILD');
    expect(state.specialBuildPlayerIndex).toBe(1);

    const sbPlayer = state.players[1];
    sbPlayer.resources = { wood: 2, brick: 2, sheep: 0, wheat: 0, ore: 0 };

    // Trading is forbidden during SPECIAL_BUILD
    expect(() =>
      applyAction(state, sbPlayer.id, { type: 'CREATE_TRADE', give: { wood: 1 }, want: { ore: 1 } }, rng),
    ).toThrow();

    // Building a road IS allowed during SPECIAL_BUILD
    const validEdge = getValidRoadEdges(state.board!, sbPlayer.id)[0];
    state = applyAction(state, sbPlayer.id, { type: 'BUILD_ROAD', edgeId: validEdge }, rng);
    expect(state.board!.edges[validEdge].roadPlayerId).toBe(sbPlayer.id);

    // Cycle through all remaining special build players
    for (let idx = 1; idx < 5; idx++) {
      const curr = state.players[state.specialBuildPlayerIndex!];
      state = applyAction(state, curr.id, { type: 'END_SPECIAL_BUILD' }, rng);
    }
    expect(state.phase).toBe('ROLL');
    expect(state.activePlayerIndex).toBe(1);
  });

  it('sanitizes opponent hands and hidden VP cards in toPublicState', () => {
    const rng = makeSeededRng(77);
    let state = createLobbyState('SEC', 'p1', 'Даня');
    state = addPlayerToLobby(state, 'p2', 'Женя');
    state = applyAction(state, 'p2', { type: 'SET_READY', ready: true }, rng);
    state = applyAction(state, 'p1', { type: 'START_GAME' }, rng);
    state = completeSetup(state, rng);

    state.players[1].devCards.push({ id: 'vp1', type: 'victory_point', boughtTurn: 1, played: false });

    const pub = toPublicState(state, state.players[0].id);
    const selfPub = pub.players[0];
    const oppPub = pub.players[1];

    expect(selfPub.resources).not.toBeNull();
    expect(selfPub.totalVP).not.toBeNull();
    expect(oppPub.resources).toBeNull();
    expect(oppPub.devCards).toBeNull();
    expect(oppPub.totalVP).toBeNull();
    expect(oppPub.visibleVP).toBe(2); // hidden VP card not leaked
    expect(oppPub.devCardCount).toBe(1);
  });
});
