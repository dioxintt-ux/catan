import React, { Suspense, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  COSTS,
  emptyResources,
  getValidCityVertices,
  getValidRoadEdges,
  getValidRobberHexes,
  getValidSettlementVertices,
  getValidSetupRoadEdges,
  getValidSetupSettlementVertices,
  hasResources,
  RESOURCES,
  totalResources,
  type BoardMode,
  type GameAction,
  type GameState,
  type PlayerColor,
  type PublicGameState,
  type Resource,
} from '@catan/engine';
import { BoardSvg } from './components/BoardSvg';
import { HomeView, LobbyView } from './components/LobbyView';
import { DevActionModal, DiscardModal, GameOverModal, StealModal } from './components/Modals';
import { TradePanel } from './components/TradePanel';
import { DEV_CARD_META, DiceFace, PLAYER_COLOR_HEX, RESOURCE_META, ResourceIcon, SoundIcon } from './icons';
import { sound } from './sound';

const Dice3DOverlay = React.lazy(() =>
  import('./components/Dice3DOverlay').then((m) => ({ default: m.Dice3DOverlay })),
);

type BuildTool = 'none' | 'road' | 'settlement' | 'city';
type SideTab = 'players' | 'trade' | 'dev' | 'log';

interface SessionInfo {
  roomCode: string;
  token: string;
  playerId: string;
}

const REACTIONS: Array<{ id: string; label: string }> = [
  { id: 'nice', label: 'Красиво' },
  { id: 'lucky', label: 'Повезло' },
  { id: 'ouch', label: 'Больно' },
  { id: 'trade', label: 'Торг?' },
  { id: 'hurry', label: 'Ходи!' },
  { id: 'gg', label: 'ГГ' },
];

const SESSION_KEY = 'catan_session_v1';
const NAME_KEY = 'catan_player_name';

function loadSession(urlRoom: string): SessionInfo | null {
  try {
    const raw = localStorage.getItem(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as SessionInfo;
    if (urlRoom && parsed.roomCode !== urlRoom) return null;
    return parsed;
  } catch {
    return null;
  }
}

const CostPips: React.FC<{ cost: Partial<Record<Resource, number>> }> = ({ cost }) => (
  <span className="flex items-center gap-0.5 mt-0.5">
    {RESOURCES.flatMap((r) =>
      Array.from({ length: cost[r] ?? 0 }).map((_, idx) => (
        <span
          key={`${r}-${idx}`}
          className="w-2 h-2 rounded-full border border-black/40"
          style={{ backgroundColor: RESOURCE_META[r].color }}
          title={RESOURCE_META[r].label}
        />
      )),
    )}
  </span>
);

export const App: React.FC = () => {
  const urlRoom = useMemo(() => {
    const p = new URLSearchParams(window.location.search);
    return (p.get('room') || '').trim().toUpperCase();
  }, []);

  const [session, setSession] = useState<SessionInfo | null>(() => loadSession(urlRoom));
  const [state, setState] = useState<PublicGameState | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [toast, setToast] = useState<string | null>(null);
  const [buildTool, setBuildTool] = useState<BuildTool>('none');
  const [sideTab, setSideTab] = useState<SideTab>('players');
  const [devModal, setDevModal] = useState<{ kind: 'year_of_plenty' | 'monopoly'; cardId: string } | null>(null);
  const [muted, setMuted] = useState(() => sound.isMuted());
  const [nowMs, setNowMs] = useState(() => Date.now());
  const [reactions, setReactions] = useState<Record<string, { label: string; ts: number }>>({});

  const wsRef = useRef<WebSocket | null>(null);
  const prevStateRef = useRef<PublicGameState | null>(null);

  const showToast = useCallback((msg: string) => {
    setToast(msg);
    setTimeout(() => setToast((curr) => (curr === msg ? null : curr)), 3200);
  }, []);

  useEffect(() => {
    const id = setInterval(() => setNowMs(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!session) return;
    let disposed = false;
    let retryMs = 800;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;

    const connect = () => {
      if (disposed) return;
      const proto = window.location.protocol === 'https:' ? 'wss:' : 'ws:';
      const ws = new WebSocket(`${proto}//${window.location.host}/ws`);
      wsRef.current = ws;

      ws.onopen = () => {
        retryMs = 800;
        ws.send(JSON.stringify({ type: 'AUTH', roomCode: session.roomCode, token: session.token }));
      };

      ws.onmessage = (ev) => {
        try {
          const msg = JSON.parse(ev.data as string) as
            | { type: 'STATE'; state: PublicGameState }
            | { type: 'REACTION'; playerId: string; reaction: string; ts: number }
            | { type: 'ERROR'; message: string };
          if (msg.type === 'STATE') {
            setState(msg.state);
            setError(null);
          } else if (msg.type === 'REACTION') {
            const label = REACTIONS.find((r) => r.id === msg.reaction)?.label ?? msg.reaction;
            sound.playReaction();
            setReactions((prev) => ({ ...prev, [msg.playerId]: { label, ts: msg.ts } }));
            setTimeout(() => {
              setReactions((prev) => {
                if (prev[msg.playerId]?.ts !== msg.ts) return prev;
                const copy = { ...prev };
                delete copy[msg.playerId];
                return copy;
              });
            }, 2600);
          } else if (msg.type === 'ERROR') {
            showToast(msg.message);
            if (msg.message.includes('не найдена') || msg.message.includes('токен')) {
              localStorage.removeItem(SESSION_KEY);
              setSession(null);
              setState(null);
            }
          }
        } catch {
          // ignore
        }
      };

      ws.onclose = () => {
        if (!disposed) {
          retryTimer = setTimeout(connect, retryMs);
          retryMs = Math.min(5000, Math.round(retryMs * 1.5));
        }
      };
    };

    connect();
    return () => {
      disposed = true;
      if (retryTimer) clearTimeout(retryTimer);
      wsRef.current?.close();
      wsRef.current = null;
    };
  }, [session, showToast]);

  // Studio sound cues on state transitions
  useEffect(() => {
    if (!state) return;
    const prev = prevStateRef.current;
    prevStateRef.current = state;
    if (!prev) return;

    if (state.phase === 'GAME_OVER' && prev.phase !== 'GAME_OVER') {
      sound.playWin();
      return;
    }
    if (state.dice.totalRolls > prev.dice.totalRolls) {
      sound.playDiceRoll();
      if (state.dice.lastRoll && state.dice.lastRoll[0] + state.dice.lastRoll[1] === 7) {
        setTimeout(() => sound.playRobber(), 850);
      }
    }
    const prevMe = prev.players.find((p) => p.id === state.viewerId);
    const currMe = state.players.find((p) => p.id === state.viewerId);
    if (prevMe?.resources && currMe?.resources && totalResources(currMe.resources) > totalResources(prevMe.resources)) {
      setTimeout(() => sound.playCardDeal(), 450);
    }
    if (state.tradeOffer && !prev.tradeOffer) {
      sound.playTrade();
    }
    if (state.activePlayerIndex !== prev.activePlayerIndex || state.specialBuildPlayerIndex !== prev.specialBuildPlayerIndex) {
      const actingIdx =
        state.phase === 'SPECIAL_BUILD' && state.specialBuildPlayerIndex !== null
          ? state.specialBuildPlayerIndex
          : state.activePlayerIndex;
      if (state.players[actingIdx]?.id === state.viewerId) {
        sound.playTurnStart();
      }
      setBuildTool('none');
    }
  }, [state]);

  const sendAction = useCallback(
    (action: GameAction) => {
      const ws = wsRef.current;
      if (!ws || ws.readyState !== WebSocket.OPEN) {
        showToast('Переподключение к серверу...');
        return;
      }
      ws.send(JSON.stringify({ type: 'ACTION', action }));
    },
    [showToast],
  );

  const handleAddBot = useCallback(() => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'ADD_BOT' }));
    }
  }, []);

  const sendReaction = useCallback((reaction: string) => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'REACTION', reaction }));
    }
  }, []);

  const handleCreate = async (name: string, mode: BoardMode) => {
    setLoading(true);
    setError(null);
    localStorage.setItem(NAME_KEY, name);
    try {
      const res = await fetch('/api/rooms', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, config: { mode, maxPlayers: mode === '6p' ? 6 : 4 } }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Ошибка');
      const sess: SessionInfo = { roomCode: data.roomCode, token: data.token, playerId: data.playerId };
      localStorage.setItem(SESSION_KEY, JSON.stringify(sess));
      window.history.replaceState(null, '', `/?room=${sess.roomCode}`);
      setSession(sess);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Ошибка подключения');
    } finally {
      setLoading(false);
    }
  };

  const handleJoin = async (code: string, name: string) => {
    setLoading(true);
    setError(null);
    localStorage.setItem(NAME_KEY, name);
    try {
      const existing = loadSession(code);
      const res = await fetch(`/api/rooms/${encodeURIComponent(code)}/join`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, token: existing?.token }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Ошибка');
      const sess: SessionInfo = { roomCode: data.roomCode, token: data.token, playerId: data.playerId };
      localStorage.setItem(SESSION_KEY, JSON.stringify(sess));
      window.history.replaceState(null, '', `/?room=${sess.roomCode}`);
      setSession(sess);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось войти');
    } finally {
      setLoading(false);
    }
  };

  const handleLeave = () => {
    if (wsRef.current?.readyState === WebSocket.OPEN) {
      wsRef.current.send(JSON.stringify({ type: 'LEAVE' }));
    }
    localStorage.removeItem(SESSION_KEY);
    window.history.replaceState(null, '', '/');
    setSession(null);
    setState(null);
  };

  const actingIndex =
    state?.phase === 'SPECIAL_BUILD' && state.specialBuildPlayerIndex !== null
      ? state.specialBuildPlayerIndex
      : (state?.activePlayerIndex ?? 0);
  const actingPlayer = state?.players[actingIndex] ?? null;
  const isMyTurn = Boolean(state && actingPlayer && actingPlayer.id === state.viewerId);
  const me = state?.players.find((p) => p.id === state.viewerId) ?? null;
  const myHand = me?.resources ?? emptyResources();

  const playerColors = useMemo(() => {
    const map: Record<string, PlayerColor> = {};
    if (state) {
      for (const p of state.players) map[p.id] = p.color;
    }
    return map;
  }, [state]);

  const canBuildNow = isMyTurn && Boolean(state && (state.phase === 'MAIN' || state.phase === 'SPECIAL_BUILD'));

  const { highlightVertices, highlightEdges, highlightHexes, quickRoadEdges, quickSettlementVertices, quickCityVertices } =
    useMemo(() => {
      const empty = {
        highlightVertices: [] as number[],
        highlightEdges: [] as number[],
        highlightHexes: [] as number[],
        quickRoadEdges: [] as number[],
        quickSettlementVertices: [] as number[],
        quickCityVertices: [] as number[],
      };
      if (!state || !state.board || !isMyTurn || !me) return empty;

      if (state.phase === 'SETUP_FORWARD' || state.phase === 'SETUP_REVERSE') {
        if (state.setupStep === 'settlement') {
          return { ...empty, highlightVertices: getValidSetupSettlementVertices(state.board) };
        }
        return {
          ...empty,
          highlightEdges:
            state.lastPlacedSettlementVertexId !== null
              ? getValidSetupRoadEdges(state.board, state.lastPlacedSettlementVertexId)
              : [],
        };
      }
      if (state.phase === 'ROBBER_MOVE') {
        return { ...empty, highlightHexes: getValidRobberHexes(state as unknown as GameState, me.id) };
      }
      if (state.phase === 'ROAD_BUILDING_PLACE') {
        return { ...empty, highlightEdges: getValidRoadEdges(state.board, me.id) };
      }
      if (state.phase === 'MAIN' || state.phase === 'SPECIAL_BUILD') {
        if (buildTool === 'road') return { ...empty, highlightEdges: getValidRoadEdges(state.board, me.id) };
        if (buildTool === 'settlement') return { ...empty, highlightVertices: getValidSettlementVertices(state.board, me.id) };
        if (buildTool === 'city') return { ...empty, highlightVertices: getValidCityVertices(state.board, me.id) };

        // 1-click hover ghost building when no explicit tool is active
        return {
          ...empty,
          quickRoadEdges:
            me.roadsRemaining > 0 && hasResources(myHand, COSTS.road) ? getValidRoadEdges(state.board, me.id) : [],
          quickSettlementVertices:
            me.settlementsRemaining > 0 && hasResources(myHand, COSTS.settlement)
              ? getValidSettlementVertices(state.board, me.id)
              : [],
          quickCityVertices:
            me.citiesRemaining > 0 && hasResources(myHand, COSTS.city) ? getValidCityVertices(state.board, me.id) : [],
        };
      }
      return empty;
    }, [state, isMyTurn, me, buildTool, myHand]);

  const handleVertexClick = useCallback(
    (vertexId: number) => {
      if (!state) return;
      sound.playWoodPlace();
      if (state.phase === 'SETUP_FORWARD' || state.phase === 'SETUP_REVERSE') {
        sendAction({ type: 'PLACE_SETUP_SETTLEMENT', vertexId });
      } else if (buildTool === 'settlement') {
        sendAction({ type: 'BUILD_SETTLEMENT', vertexId });
        setBuildTool('none');
      } else if (buildTool === 'city') {
        sendAction({ type: 'BUILD_CITY', vertexId });
        setBuildTool('none');
      }
    },
    [state, buildTool, sendAction],
  );

  const handleEdgeClick = useCallback(
    (edgeId: number) => {
      if (!state) return;
      sound.playWoodPlace();
      if (state.phase === 'SETUP_FORWARD' || state.phase === 'SETUP_REVERSE') {
        sendAction({ type: 'PLACE_SETUP_ROAD', edgeId });
      } else if (state.phase === 'ROAD_BUILDING_PLACE') {
        sendAction({ type: 'PLACE_FREE_ROAD', edgeId });
      } else if (buildTool === 'road') {
        sendAction({ type: 'BUILD_ROAD', edgeId });
        setBuildTool('none');
      }
    },
    [state, buildTool, sendAction],
  );

  const handleQuickBuild = useCallback(
    (kind: 'road' | 'settlement' | 'city', id: number) => {
      sound.playWoodPlace();
      if (kind === 'road') sendAction({ type: 'BUILD_ROAD', edgeId: id });
      else if (kind === 'settlement') sendAction({ type: 'BUILD_SETTLEMENT', vertexId: id });
      else sendAction({ type: 'BUILD_CITY', vertexId: id });
    },
    [sendAction],
  );

  const handleHexClick = useCallback(
    (hexId: number) => {
      sound.playRobber();
      sendAction({ type: 'MOVE_ROBBER', hexId });
    },
    [sendAction],
  );

  if (!session || !state) {
    return (
      <HomeView
        initialRoomCode={urlRoom}
        defaultName={localStorage.getItem(NAME_KEY) || ''}
        loading={loading || Boolean(session && !state)}
        error={error}
        onCreate={handleCreate}
        onJoin={handleJoin}
      />
    );
  }

  if (state.phase === 'LOBBY') {
    return <LobbyView state={state} onAction={sendAction} onAddBot={handleAddBot} onLeave={handleLeave} />;
  }

  const secondsLeft = state.turnDeadline ? Math.max(0, Math.ceil((state.turnDeadline - nowMs) / 1000)) : null;
  const lastRollSum = state.dice.lastRoll ? state.dice.lastRoll[0] + state.dice.lastRoll[1] : null;
  const mustDiscard = state.phase === 'DISCARD' && state.pendingDiscardPlayerIds.includes(state.viewerId);
  const mustSteal = state.phase === 'ROBBER_STEAL' && isMyTurn;

  const phaseBanner = (() => {
    if (state.phase === 'SETUP_FORWARD' || state.phase === 'SETUP_REVERSE') {
      return isMyTurn
        ? state.setupStep === 'settlement'
          ? 'Ваш ход: поставьте стартовое поселение'
          : 'Ваш ход: поставьте стартовую дорогу'
        : `Расстановка: ходит ${actingPlayer?.name}`;
    }
    if (state.phase === 'ROLL') return isMyTurn ? 'Ваш ход: бросьте кубики (или сыграйте Рыцаря)' : `Ходит ${actingPlayer?.name}: бросок кубиков`;
    if (state.phase === 'DISCARD') return 'Выпала 7: игроки с перебором сбрасывают карты';
    if (state.phase === 'ROBBER_MOVE') return isMyTurn ? 'Переставьте разбойника на другой гекс' : `${actingPlayer?.name} двигает разбойника`;
    if (state.phase === 'ROBBER_STEAL') return isMyTurn ? 'Выберите игрока для кражи карты' : `${actingPlayer?.name} выбирает цель`;
    if (state.phase === 'ROAD_BUILDING_PLACE') return isMyTurn ? `Поставьте бесплатную дорогу (осталось ${state.roadBuildingRemaining})` : `${actingPlayer?.name} строит дороги`;
    if (state.phase === 'SPECIAL_BUILD') return isMyTurn ? 'Спецстроительство: стройте или жмите Готово' : `Спецстроительство: ${actingPlayer?.name}`;
    return isMyTurn ? 'Ваш ход: наводите прямо на поле или выберите действие' : `Ходит ${actingPlayer?.name}`;
  })();

  const myDevCards = (me?.devCards ?? []).filter((c) => !c.played);

  return (
    <div className="h-full flex flex-col overflow-hidden">
      {/* 3D Rolling Dice Overlay (lazy loaded) */}
      <Suspense fallback={null}>
        <Dice3DOverlay roll={state.dice.lastRoll} rollCount={state.dice.totalRolls} />
      </Suspense>

      {/* Top Bar */}
      <header className="shrink-0 h-12 px-3 sm:px-4 border-b border-white/10 bg-slate-950/65 backdrop-blur-md flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="font-mono text-xs font-bold px-2 py-0.5 rounded bg-slate-800 text-amber-300 border border-white/10">
            {state.roomCode}
          </span>
          <span className="text-xs sm:text-sm font-medium text-slate-100 truncate">{phaseBanner}</span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {secondsLeft !== null && (
            <span
              className={`px-2 py-0.5 rounded-md text-xs font-bold tabular-nums border ${
                state.tradeOffer
                  ? 'bg-sky-500/15 border-sky-400/40 text-sky-200'
                  : secondsLeft <= 15
                    ? 'bg-rose-500/20 border-rose-400/50 text-rose-200'
                    : 'bg-slate-800 border-white/10 text-slate-200'
              }`}
            >
              {state.tradeOffer ? `Пауза ${secondsLeft}с` : `${secondsLeft}с`}
            </span>
          )}
          <button
            onClick={() => setMuted(sound.toggleMute())}
            className="p-1.5 rounded-lg bg-slate-800/80 hover:bg-slate-700 border border-white/10 text-slate-300 btn-tactile"
            title={muted ? 'Включить звук' : 'Выключить звук'}
          >
            <SoundIcon muted={muted} className="w-4 h-4" />
          </button>
          <button
            onClick={() => {
              if (window.confirm('Выйти из текущей партии?')) handleLeave();
            }}
            className="px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 border border-white/10 text-slate-300 hover:text-white text-xs font-medium btn-tactile"
            title="Выйти в главное меню"
          >
            Выйти
          </button>
        </div>
      </header>

      {/* Main Content */}
      <div className="flex-1 min-h-0 flex flex-col lg:flex-row">
        {/* Board Canvas */}
        <main className="flex-1 min-h-0 relative flex items-center justify-center p-1 sm:p-3 overflow-hidden">
          {state.board && (
            <BoardSvg
              board={state.board}
              playerColors={playerColors}
              myColor={me?.color ?? 'red'}
              lastRollSum={lastRollSum}
              rollCount={state.dice.totalRolls}
              highlightVertices={highlightVertices}
              highlightEdges={highlightEdges}
              highlightHexes={highlightHexes}
              quickRoadEdges={quickRoadEdges}
              quickSettlementVertices={quickSettlementVertices}
              quickCityVertices={quickCityVertices}
              onVertexClick={handleVertexClick}
              onEdgeClick={handleEdgeClick}
              onHexClick={handleHexClick}
              onQuickBuild={handleQuickBuild}
            />
          )}

          {/* Last Dice Widget */}
          {state.dice.lastRoll && (
            <div className="absolute top-3 left-3 flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl bg-slate-950/75 border border-white/10 backdrop-blur-sm">
              <DiceFace value={state.dice.lastRoll[0]} className="w-7 h-7" />
              <DiceFace value={state.dice.lastRoll[1]} className="w-7 h-7" />
              <span className="ml-1 text-sm font-extrabold text-amber-300 tabular-nums">{lastRollSum}</span>
            </div>
          )}

          {/* Toast */}
          {toast && (
            <div className="absolute top-3 right-3 px-3.5 py-2 rounded-xl bg-rose-600/95 text-white text-xs font-semibold shadow-lg">
              {toast}
            </div>
          )}
        </main>

        {/* Side Panel */}
        <aside className="lg:w-84 xl:w-92 shrink-0 border-t lg:border-t-0 lg:border-l border-white/10 bg-slate-950/60 flex flex-col max-h-[36vh] lg:max-h-none">
          <div className="grid grid-cols-4 gap-1 p-1.5 border-b border-white/10 shrink-0">
            {([
              ['players', 'Игроки'],
              ['trade', state.tradeOffer ? 'Торг!' : 'Торг'],
              ['dev', `Карты (${myDevCards.length})`],
              ['log', 'Лог'],
            ] as Array<[SideTab, string]>).map(([k, lbl]) => (
              <button
                key={k}
                onClick={() => setSideTab(k)}
                className={`py-1.5 rounded-lg text-xs font-semibold transition-colors ${
                  sideTab === k
                    ? 'bg-amber-500/20 text-amber-200'
                    : k === 'trade' && state.tradeOffer
                      ? 'bg-emerald-500/20 text-emerald-200'
                      : 'text-slate-400 hover:text-slate-200'
                }`}
              >
                {lbl}
              </button>
            ))}
          </div>

          <div className="flex-1 min-h-0 overflow-y-auto p-3">
            {sideTab === 'players' && (
              <div className="flex flex-col gap-2">
                {state.players.map((p, idx) => {
                  const isActing = idx === actingIndex;
                  const c = PLAYER_COLOR_HEX[p.color];
                  const react = reactions[p.id];
                  return (
                    <div
                      key={p.id}
                      className={`relative p-2.5 rounded-xl border transition-colors ${
                        isActing ? 'bg-amber-500/12 border-amber-400/50' : 'bg-slate-900/65 border-white/10'
                      }`}
                    >
                      {react && (
                        <div
                          key={react.ts}
                          className="reaction-pop absolute -top-2.5 right-3 px-2.5 py-0.5 rounded-full bg-amber-400 text-slate-950 font-extrabold text-[11px] shadow-md"
                        >
                          {react.label}
                        </div>
                      )}
                      <div className="flex items-center justify-between gap-2">
                        <div className="flex items-center gap-2 min-w-0">
                          <span className="w-3 h-3 rounded-full shrink-0" style={{ backgroundColor: c.fill }} />
                          <span className="font-semibold text-sm truncate">
                            {p.name}
                            {p.id === state.viewerId && <span className="text-xs text-slate-400 ml-1">(вы)</span>}
                          </span>
                          {!p.connected && <span className="text-[10px] text-rose-400">оффлайн</span>}
                        </div>
                        <span className="font-extrabold text-amber-300 text-sm tabular-nums">
                          {p.totalVP ?? p.visibleVP} ПО
                        </span>
                      </div>
                      <div className="flex flex-wrap items-center gap-x-3 gap-y-1 mt-1.5 text-[11px] text-slate-400 tabular-nums">
                        <span>Карт: <strong className="text-slate-200">{p.resourceCount}</strong></span>
                        <span>Разв.: <strong className="text-slate-200">{p.devCardCount}</strong></span>
                        <span>Рыцари: <strong className="text-slate-200">{p.knightsPlayed}</strong></span>
                        <span>Тракт: <strong className="text-slate-200">{p.longestRoadLength}</strong></span>
                        {p.hasLongestRoad && (
                          <span className="px-1.5 rounded bg-amber-500/20 text-amber-200 font-semibold">Тракт +2</span>
                        )}
                        {p.hasLargestArmy && (
                          <span className="px-1.5 rounded bg-sky-500/20 text-sky-200 font-semibold">Армия +2</span>
                        )}
                      </div>
                    </div>
                  );
                })}

                {/* Quick Table Reactions */}
                <div className="pt-2 border-t border-white/10">
                  <div className="text-[11px] text-slate-400 mb-1.5">Быстрые реакции</div>
                  <div className="flex flex-wrap gap-1.5">
                    {REACTIONS.map((r) => (
                      <button
                        key={r.id}
                        onClick={() => sendReaction(r.id)}
                        className="px-2.5 py-1 rounded-lg bg-slate-800/80 hover:bg-slate-700 border border-white/10 text-[11px] font-medium text-slate-200 btn-tactile"
                      >
                        {r.label}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            )}

            {sideTab === 'trade' && (
              <TradePanel state={state} isMyMainTurn={isMyTurn && state.phase === 'MAIN'} onAction={sendAction} />
            )}

            {sideTab === 'dev' && (
              <div className="flex flex-col gap-2">
                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>В колоде: {state.devDeckCount}</span>
                  <span>1 карта в ход</span>
                </div>
                {myDevCards.length === 0 ? (
                  <div className="text-xs text-slate-500 py-4 text-center">У вас пока нет карт развития</div>
                ) : (
                  myDevCards.map((card) => {
                    const meta = DEV_CARD_META[card.type];
                    const canPlay =
                      isMyTurn &&
                      !state.devCardPlayedThisTurn &&
                      card.boughtTurn < state.turnNumber &&
                      card.type !== 'victory_point' &&
                      (card.type === 'knight'
                        ? state.phase === 'ROLL' || state.phase === 'MAIN'
                        : state.phase === 'MAIN');

                    return (
                      <div
                        key={card.id}
                        className="p-2.5 rounded-xl bg-slate-900/75 border border-white/10 flex items-center justify-between gap-2"
                      >
                        <div className="min-w-0">
                          <div className="text-xs font-bold text-slate-100">{meta.label}</div>
                          <div className="text-[11px] text-slate-400">{meta.desc}</div>
                        </div>
                        {card.type !== 'victory_point' && (
                          <button
                            disabled={!canPlay}
                            onClick={() => {
                              if (card.type === 'knight') sendAction({ type: 'PLAY_KNIGHT', cardId: card.id });
                              else if (card.type === 'road_building') sendAction({ type: 'PLAY_ROAD_BUILDING', cardId: card.id });
                              else if (card.type === 'year_of_plenty' || card.type === 'monopoly') {
                                setDevModal({ kind: card.type, cardId: card.id });
                              }
                            }}
                            className="shrink-0 px-2.5 py-1.5 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-30 text-slate-950 font-bold text-xs btn-tactile"
                          >
                            Сыграть
                          </button>
                        )}
                      </div>
                    );
                  })
                )}
              </div>
            )}

            {sideTab === 'log' && (
              <div className="flex flex-col-reverse gap-1.5 text-xs">
                {state.logs.slice(-40).map((entry) => (
                  <div key={entry.id} className="px-2.5 py-1.5 rounded-lg bg-slate-900/60 border border-white/5 text-slate-300">
                    <span className="text-slate-500 mr-1.5 tabular-nums">#{entry.turn}</span>
                    {entry.text}
                  </div>
                ))}
              </div>
            )}
          </div>
        </aside>
      </div>

      {/* Bottom Dock: Illustrated Resource Cards + Visual Build Buttons */}
      <footer className="shrink-0 border-t border-white/10 bg-slate-950/85 backdrop-blur-md px-3 py-2 flex flex-wrap items-center justify-between gap-2">
        {/* Illustrated Hand Cards */}
        <div className="flex items-center gap-1.5">
          {RESOURCES.map((r) => {
            const qty = myHand[r];
            return (
              <div
                key={r}
                className={`hand-card relative w-12 h-15 sm:w-14 sm:h-16 rounded-xl overflow-hidden border flex flex-col items-center justify-between p-1.5 select-none ${
                  qty > 0 ? 'border-amber-200/40 shadow-md' : 'border-white/10 opacity-45'
                }`}
                style={{
                  backgroundImage: `linear-gradient(180deg, rgba(10,20,30,0.25) 0%, rgba(10,20,30,0.82) 100%), url(/tiles/${r}.webp)`,
                  backgroundSize: 'cover',
                  backgroundPosition: 'center',
                }}
                title={RESOURCE_META[r].label}
              >
                <span style={{ color: RESOURCE_META[r].color }}>
                  <ResourceIcon resource={r} className="w-4 h-4 drop-shadow" />
                </span>
                <span className="text-base font-black text-white leading-none tabular-nums drop-shadow">{qty}</span>
              </div>
            );
          })}
        </div>

        {/* Visual Build & Turn Controls */}
        <div className="flex flex-wrap items-center gap-1.5">
          {isMyTurn && state.phase === 'ROLL' && (
            <button
              onClick={() => sendAction({ type: 'ROLL_DICE' })}
              className="px-5 py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-extrabold text-sm shadow-lg btn-tactile"
            >
              Бросить кубики
            </button>
          )}

          {canBuildNow && (
            <>
              <button
                disabled={!hasResources(myHand, COSTS.road) || (me?.roadsRemaining ?? 0) <= 0}
                onClick={() => setBuildTool((t) => (t === 'road' ? 'none' : 'road'))}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex flex-col items-center btn-tactile disabled:opacity-35 ${
                  buildTool === 'road'
                    ? 'bg-amber-500 text-slate-950 border-amber-300'
                    : 'bg-slate-800/90 hover:bg-slate-700 text-slate-100 border-white/10'
                }`}
                title="Дорога: 1 Лес + 1 Глина"
              >
                <svg viewBox="0 0 24 14" className="w-6 h-3.5">
                  <line x1="3" y1="11" x2="21" y2="3" stroke="currentColor" strokeWidth="3.5" strokeLinecap="round" />
                </svg>
                <CostPips cost={COSTS.road} />
              </button>

              <button
                disabled={!hasResources(myHand, COSTS.settlement) || (me?.settlementsRemaining ?? 0) <= 0}
                onClick={() => setBuildTool((t) => (t === 'settlement' ? 'none' : 'settlement'))}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex flex-col items-center btn-tactile disabled:opacity-35 ${
                  buildTool === 'settlement'
                    ? 'bg-amber-500 text-slate-950 border-amber-300'
                    : 'bg-slate-800/90 hover:bg-slate-700 text-slate-100 border-white/10'
                }`}
                title="Поселение: 1 Лес + 1 Глина + 1 Овца + 1 Зерно"
              >
                <svg viewBox="0 0 20 16" className="w-5 h-3.5">
                  <polygon points="10,1 18,7 18,15 2,15 2,7" fill="currentColor" />
                </svg>
                <CostPips cost={COSTS.settlement} />
              </button>

              <button
                disabled={!hasResources(myHand, COSTS.city) || (me?.citiesRemaining ?? 0) <= 0}
                onClick={() => setBuildTool((t) => (t === 'city' ? 'none' : 'city'))}
                className={`px-3 py-1.5 rounded-xl text-xs font-bold border flex flex-col items-center btn-tactile disabled:opacity-35 ${
                  buildTool === 'city'
                    ? 'bg-amber-500 text-slate-950 border-amber-300'
                    : 'bg-slate-800/90 hover:bg-slate-700 text-slate-100 border-white/10'
                }`}
                title="Город: 2 Зерна + 3 Руды"
              >
                <svg viewBox="0 0 22 18" className="w-5 h-3.5">
                  <polygon points="2,17 2,7 8,7 8,3 14,0 20,5 20,17" fill="currentColor" />
                </svg>
                <CostPips cost={COSTS.city} />
              </button>

              <button
                disabled={!hasResources(myHand, COSTS.dev_card) || state.devDeckCount <= 0}
                onClick={() => {
                  setBuildTool('none');
                  sendAction({ type: 'BUY_DEV_CARD' });
                }}
                className="px-3 py-1.5 rounded-xl text-xs font-bold bg-slate-800/90 hover:bg-slate-700 text-slate-100 border border-white/10 flex flex-col items-center disabled:opacity-35 btn-tactile"
                title="Карта развития: 1 Овца + 1 Зерно + 1 Руда"
              >
                <svg viewBox="0 0 18 16" className="w-4.5 h-3.5" fill="none" stroke="currentColor" strokeWidth="1.8">
                  <rect x="3" y="1.5" width="12" height="13" rx="2" />
                  <path d="M9 5v6M6 8h6" />
                </svg>
                <CostPips cost={COSTS.dev_card} />
              </button>
            </>
          )}

          {isMyTurn && state.phase === 'MAIN' && (
            <button
              onClick={() => {
                setBuildTool('none');
                sendAction({ type: 'END_TURN' });
              }}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm btn-tactile"
            >
              Конец хода
            </button>
          )}

          {isMyTurn && state.phase === 'SPECIAL_BUILD' && (
            <button
              onClick={() => {
                setBuildTool('none');
                sendAction({ type: 'END_SPECIAL_BUILD' });
              }}
              className="px-4 py-2.5 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs sm:text-sm btn-tactile"
            >
              Готово
            </button>
          )}
        </div>
      </footer>

      {/* Modals */}
      {mustDiscard && (
        <DiscardModal
          hand={myHand}
          onConfirm={(resources) => sendAction({ type: 'DISCARD_RESOURCES', resources })}
        />
      )}
      {mustSteal && (
        <StealModal
          state={state}
          onSelect={(targetPlayerId) => sendAction({ type: 'STEAL_RESOURCE', targetPlayerId })}
        />
      )}
      {devModal && (
        <DevActionModal
          kind={devModal.kind}
          cardId={devModal.cardId}
          onAction={sendAction}
          onClose={() => setDevModal(null)}
        />
      )}
      {state.phase === 'GAME_OVER' && <GameOverModal state={state} onBackToHome={handleLeave} />}
    </div>
  );
};
