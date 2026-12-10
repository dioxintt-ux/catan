import { getTotalVP, getVisibleVP } from './helpers.js';
import { computePlayerLongestRoad } from './longestRoad.js';
import { GameState, PublicGameState, PublicPlayer, totalResources } from './types.js';

export function toPublicState(state: GameState, viewerId: string): PublicGameState {
  const revealAll = state.phase === 'GAME_OVER';

  const players: PublicPlayer[] = state.players.map((p) => {
    const isSelf = p.id === viewerId;
    const visibleVP = getVisibleVP(state, p.id);
    return {
      id: p.id,
      name: p.name,
      color: p.color,
      connected: p.connected,
      ready: p.ready,
      resourceCount: totalResources(p.resources),
      resources: isSelf || revealAll ? { ...p.resources } : null,
      devCardCount: p.devCards.filter((c) => !c.played).length,
      devCards: isSelf || revealAll ? p.devCards.map((c) => ({ ...c })) : null,
      knightsPlayed: p.knightsPlayed,
      roadsRemaining: p.roadsRemaining,
      settlementsRemaining: p.settlementsRemaining,
      citiesRemaining: p.citiesRemaining,
      visibleVP,
      totalVP: isSelf || revealAll ? getTotalVP(state, p) : null,
      hasLongestRoad: state.longestRoadPlayerId === p.id,
      hasLargestArmy: state.largestArmyPlayerId === p.id,
      longestRoadLength: state.board ? computePlayerLongestRoad(state.board, p.id) : 0,
    };
  });

  return {
    roomCode: state.roomCode,
    hostPlayerId: state.hostPlayerId,
    config: { ...state.config },
    phase: state.phase,
    turnNumber: state.turnNumber,
    activePlayerIndex: state.activePlayerIndex,
    specialBuildPlayerIndex: state.specialBuildPlayerIndex,
    setupStep: state.setupStep,
    lastPlacedSettlementVertexId: state.lastPlacedSettlementVertexId,
    players,
    board: state.board,
    bank: { ...state.bank },
    devDeckCount: state.devDeck.length,
    dice: {
      mode: state.dice.mode,
      lastRoll: state.dice.lastRoll,
      histogram: { ...state.dice.histogram },
      totalRolls: state.dice.totalRolls,
    },
    pendingDiscardPlayerIds: [...state.pendingDiscardPlayerIds],
    stealCandidatePlayerIds: [...state.stealCandidatePlayerIds],
    devCardPlayedThisTurn: state.devCardPlayedThisTurn,
    roadBuildingRemaining: state.roadBuildingRemaining,
    longestRoadPlayerId: state.longestRoadPlayerId,
    longestRoadLength: state.longestRoadLength,
    largestArmyPlayerId: state.largestArmyPlayerId,
    largestArmyCount: state.largestArmyCount,
    tradeOffer: state.tradeOffer ? structuredClone(state.tradeOffer) : null,
    winnerPlayerId: state.winnerPlayerId,
    turnDeadline: state.turnDeadline,
    logs: state.logs,
    viewerId,
  };
}
