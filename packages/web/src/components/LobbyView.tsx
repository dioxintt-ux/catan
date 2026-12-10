import React, { useEffect, useState } from 'react';
import {
  PLAYER_COLORS,
  type BoardMode,
  type DiceMode,
  type GameAction,
  type PublicGameState,
} from '@catan/engine';
import { PLAYER_COLOR_HEX } from '../icons';

interface StatsResponse {
  recentMatches: Array<{
    id: number;
    roomCode: string;
    mode: string;
    winnerName: string;
    winnerVp: number;
    totalTurns: number;
    finishedAt: number;
  }>;
  leaderboard: Array<{ name: string; wins: number; games: number }>;
}

interface HomeViewProps {
  initialRoomCode: string;
  defaultName: string;
  loading: boolean;
  error: string | null;
  onCreate: (name: string, mode: BoardMode) => void;
  onJoin: (code: string, name: string) => void;
}

export const HomeView: React.FC<HomeViewProps> = ({
  initialRoomCode,
  defaultName,
  loading,
  error,
  onCreate,
  onJoin,
}) => {
  const [name, setName] = useState(defaultName);
  const [roomCode, setRoomCode] = useState(initialRoomCode);
  const [mode, setMode] = useState<BoardMode>('4p');
  const [tab, setTab] = useState<'play' | 'stats'>('play');
  const [stats, setStats] = useState<StatsResponse | null>(null);

  useEffect(() => {
    if (tab === 'stats' && !stats) {
      fetch('/api/stats')
        .then((r) => (r.ok ? r.json() : null))
        .then((d) => setStats(d))
        .catch(() => {});
    }
  }, [tab, stats]);

  return (
    <div className="min-h-full flex items-center justify-center p-4">
      <div className="surface-card rounded-2xl p-6 sm:p-7 w-full max-w-md flex flex-col gap-5">
        <div className="flex items-center justify-between">
          <div>
            <h1 className="text-2xl font-extrabold tracking-tight text-white">Catan</h1>
            <p className="text-xs text-slate-400 mt-0.5">Настольная стратегия · 3–4 и 5–6 игроков</p>
          </div>
          <div className="flex gap-1 p-1 rounded-lg bg-slate-900/70 border border-white/10">
            <button
              onClick={() => setTab('play')}
              className={`px-3 py-1 rounded-md text-xs font-semibold ${
                tab === 'play' ? 'bg-amber-500/20 text-amber-200' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Играть
            </button>
            <button
              onClick={() => setTab('stats')}
              className={`px-3 py-1 rounded-md text-xs font-semibold ${
                tab === 'stats' ? 'bg-amber-500/20 text-amber-200' : 'text-slate-400 hover:text-slate-200'
              }`}
            >
              Статистика
            </button>
          </div>
        </div>

        {tab === 'play' ? (
          <div className="flex flex-col gap-4">
            <div>
              <label className="block text-xs text-slate-300 mb-1.5 font-medium">Ваше имя</label>
              <input
                type="text"
                maxLength={20}
                value={name}
                onChange={(e) => setName(e.target.value)}
                placeholder="Например, Даня"
                className="w-full px-3.5 py-2.5 rounded-xl bg-slate-900/80 border border-white/12 text-white placeholder-slate-500 focus:outline-none focus:border-amber-400 text-sm"
              />
            </div>

            {initialRoomCode ? (
              <div className="flex flex-col gap-3">
                <div className="px-3.5 py-2.5 rounded-xl bg-amber-500/10 border border-amber-400/30 text-xs text-amber-200">
                  Приглашение в комнату <strong className="font-mono text-sm">{initialRoomCode}</strong>
                </div>
                <button
                  disabled={loading || !name.trim()}
                  onClick={() => onJoin(initialRoomCode, name.trim())}
                  className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-bold text-sm btn-tactile"
                >
                  {loading ? 'Подключение...' : 'Войти в комнату'}
                </button>
              </div>
            ) : (
              <>
                <div className="flex flex-col gap-2.5">
                  <div className="text-xs text-slate-300 font-medium">Создать новую комнату</div>
                  <div className="grid grid-cols-2 gap-2">
                    <button
                      onClick={() => setMode('4p')}
                      className={`py-2.5 px-3 rounded-xl border text-left btn-tactile ${
                        mode === '4p'
                          ? 'bg-amber-500/15 border-amber-400 text-amber-100'
                          : 'bg-slate-900/60 border-white/10 text-slate-300'
                      }`}
                    >
                      <div className="text-sm font-bold">3–4 игрока</div>
                      <div className="text-[11px] text-slate-400">19 гексов · Классика</div>
                    </button>
                    <button
                      onClick={() => setMode('6p')}
                      className={`py-2.5 px-3 rounded-xl border text-left btn-tactile ${
                        mode === '6p'
                          ? 'bg-amber-500/15 border-amber-400 text-amber-100'
                          : 'bg-slate-900/60 border-white/10 text-slate-300'
                      }`}
                    >
                      <div className="text-sm font-bold">5–6 игроков</div>
                      <div className="text-[11px] text-slate-400">30 гексов · Спецстройка</div>
                    </button>
                  </div>
                  <button
                    disabled={loading || !name.trim()}
                    onClick={() => onCreate(name.trim(), mode)}
                    className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-bold text-sm btn-tactile"
                  >
                    {loading ? 'Создаём...' : 'Создать комнату'}
                  </button>
                </div>

                <div className="flex items-center gap-3 text-xs text-slate-500">
                  <div className="h-px flex-1 bg-white/10" />
                  <span>или войти по коду</span>
                  <div className="h-px flex-1 bg-white/10" />
                </div>

                <div className="flex gap-2">
                  <input
                    type="text"
                    maxLength={6}
                    value={roomCode}
                    onChange={(e) => setRoomCode(e.target.value.toUpperCase())}
                    placeholder="КОД"
                    className="w-32 px-3 py-2.5 rounded-xl bg-slate-900/80 border border-white/12 text-white font-mono tracking-widest uppercase text-center text-sm focus:outline-none focus:border-amber-400"
                  />
                  <button
                    disabled={loading || !name.trim() || roomCode.trim().length < 4}
                    onClick={() => onJoin(roomCode.trim(), name.trim())}
                    className="flex-1 py-2.5 rounded-xl bg-slate-800 hover:bg-slate-700 disabled:opacity-40 text-white font-semibold text-sm border border-white/10 btn-tactile"
                  >
                    Войти
                  </button>
                </div>
              </>
            )}

            {error && (
              <div className="px-3 py-2 rounded-lg bg-rose-500/15 border border-rose-500/30 text-rose-200 text-xs">
                {error}
              </div>
            )}
          </div>
        ) : (
          <div className="flex flex-col gap-3 max-h-80 overflow-y-auto">
            {!stats ? (
              <div className="text-xs text-slate-400 py-6 text-center">Загрузка статистики...</div>
            ) : stats.leaderboard.length === 0 ? (
              <div className="text-xs text-slate-400 py-6 text-center">Пока нет завершённых партий</div>
            ) : (
              <>
                <div className="text-xs text-slate-400 font-medium">Лидеры компании</div>
                <div className="flex flex-col gap-1.5">
                  {stats.leaderboard.map((row, i) => (
                    <div
                      key={row.name}
                      className="flex items-center justify-between px-3 py-2 rounded-lg bg-slate-900/70 border border-white/10 text-xs"
                    >
                      <span className="font-semibold text-slate-100">
                        {i + 1}. {row.name}
                      </span>
                      <span className="text-amber-300 tabular-nums font-bold">
                        {row.wins} поб. / {row.games} игр
                      </span>
                    </div>
                  ))}
                </div>
              </>
            )}
          </div>
        )}
      </div>
    </div>
  );
};

interface LobbyViewProps {
  state: PublicGameState;
  onAction: (action: GameAction) => void;
  onAddBot: () => void;
  onLeave: () => void;
}

export const LobbyView: React.FC<LobbyViewProps> = ({ state, onAction, onAddBot, onLeave }) => {
  const [copied, setCopied] = useState(false);
  const isHost = state.hostPlayerId === state.viewerId;
  const me = state.players.find((p) => p.id === state.viewerId);

  const shareUrl =
    typeof window !== 'undefined' ? `${window.location.origin}/?room=${state.roomCode}` : state.roomCode;

  const copyLink = () => {
    navigator.clipboard?.writeText(shareUrl).catch(() => {});
    setCopied(true);
    setTimeout(() => setCopied(false), 1800);
  };

  const allReady = state.players.length >= 2 && state.players.every((p) => p.ready || p.id === state.hostPlayerId);

  return (
    <div className="min-h-full flex items-center justify-center p-4">
      <div className="surface-card rounded-2xl p-6 w-full max-w-2xl flex flex-col gap-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <div className="text-xs text-slate-400">Комната</div>
            <div className="flex items-center gap-2.5 mt-0.5">
              <span className="font-mono text-2xl font-extrabold tracking-widest text-amber-300">
                {state.roomCode}
              </span>
              <button
                onClick={copyLink}
                className="px-3 py-1.5 rounded-lg bg-slate-800 hover:bg-slate-700 border border-white/10 text-xs font-medium text-slate-200 btn-tactile"
              >
                {copied ? 'Ссылка скопирована' : 'Скопировать ссылку'}
              </button>
            </div>
          </div>
          <button
            onClick={onLeave}
            className="px-3 py-1.5 rounded-lg bg-slate-900/80 hover:bg-slate-800 text-xs text-slate-400 hover:text-slate-200 border border-white/10 btn-tactile"
          >
            Выйти
          </button>
        </div>

        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          {/* Players list */}
          <div className="flex flex-col gap-2.5">
            <div className="flex items-center justify-between text-xs text-slate-400">
              <span>Игроки ({state.players.length} / {state.config.maxPlayers})</span>
              <span>Цвет</span>
            </div>
            <div className="flex flex-col gap-2">
              {state.players.map((p) => (
                <div
                  key={p.id}
                  className="flex items-center justify-between px-3 py-2.5 rounded-xl bg-slate-900/70 border border-white/10"
                >
                  <div className="flex items-center gap-2.5 min-w-0">
                    <span
                      className="w-3.5 h-3.5 rounded-full shrink-0"
                      style={{ backgroundColor: PLAYER_COLOR_HEX[p.color].fill }}
                    />
                    <span className="font-semibold text-sm truncate">
                      {p.name}
                      {p.id === state.hostPlayerId && (
                        <span className="ml-1.5 text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200">
                          Хост
                        </span>
                      )}
                    </span>
                  </div>
                  <span
                    className={`text-xs font-medium ${
                      p.ready || p.id === state.hostPlayerId ? 'text-emerald-400' : 'text-slate-500'
                    }`}
                  >
                    {p.ready || p.id === state.hostPlayerId ? 'Готов' : 'Ждём'}
                  </span>
                </div>
              ))}
            </div>

            {/* Color picker for current player */}
            {me && (
              <div className="pt-1">
                <div className="text-xs text-slate-400 mb-1.5">Ваш цвет фишек</div>
                <div className="flex gap-2">
                  {PLAYER_COLORS.map((col) => {
                    const taken = state.players.some((p) => p.id !== me.id && p.color === col);
                    const active = me.color === col;
                    return (
                      <button
                        key={col}
                        disabled={taken}
                        onClick={() => onAction({ type: 'SET_COLOR', color: col })}
                        title={PLAYER_COLOR_HEX[col].label}
                        className={`w-8 h-8 rounded-full border-2 transition-transform btn-tactile ${
                          active ? 'border-amber-300 scale-110' : 'border-white/20'
                        } ${taken ? 'opacity-20 cursor-not-allowed' : ''}`}
                        style={{ backgroundColor: PLAYER_COLOR_HEX[col].fill }}
                      />
                    );
                  })}
                </div>
              </div>
            )}
          </div>

          {/* Room settings */}
          <div className="flex flex-col gap-3 p-3.5 rounded-xl bg-slate-900/60 border border-white/10 text-xs">
            <div className="font-semibold text-slate-200">Настройки партии</div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">Поле</span>
              <div className="flex gap-1">
                {(['4p', '6p'] as BoardMode[]).map((m) => (
                  <button
                    key={m}
                    disabled={!isHost}
                    onClick={() => onAction({ type: 'UPDATE_CONFIG', config: { mode: m } })}
                    className={`px-2.5 py-1 rounded-md font-semibold ${
                      state.config.mode === m
                        ? 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {m === '4p' ? '3–4 игр.' : '5–6 игр.'}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">Кубики</span>
              <div className="flex gap-1">
                {([
                  ['balanced', 'Мешок 36'],
                  ['crypto', 'Рандом'],
                  ['quantum', 'Квант'],
                ] as Array<[DiceMode, string]>).map(([dm, lbl]) => (
                  <button
                    key={dm}
                    disabled={!isHost}
                    onClick={() => onAction({ type: 'UPDATE_CONFIG', config: { diceMode: dm } })}
                    className={`px-2 py-1 rounded-md font-medium ${
                      state.config.diceMode === dm
                        ? 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {lbl}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">Таймер хода</span>
              <div className="flex gap-1">
                {[0, 60, 90, 120].map((sec) => (
                  <button
                    key={sec}
                    disabled={!isHost}
                    onClick={() => onAction({ type: 'UPDATE_CONFIG', config: { turnTimerSec: sec } })}
                    className={`px-2 py-1 rounded-md font-medium tabular-nums ${
                      state.config.turnTimerSec === sec
                        ? 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {sec === 0 ? 'Выкл' : `${sec}с`}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">Цель (ПО)</span>
              <div className="flex gap-1">
                {[10, 12, 14].map((vp) => (
                  <button
                    key={vp}
                    disabled={!isHost}
                    onClick={() => onAction({ type: 'UPDATE_CONFIG', config: { vpToWin: vp } })}
                    className={`px-2.5 py-1 rounded-md font-medium tabular-nums ${
                      state.config.vpToWin === vp
                        ? 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {vp}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex items-center justify-between gap-2">
              <span className="text-slate-400">Лимит карт на 7</span>
              <div className="flex gap-1">
                {[7, 9].map((lim) => (
                  <button
                    key={lim}
                    disabled={!isHost}
                    onClick={() => onAction({ type: 'UPDATE_CONFIG', config: { discardLimit: lim } })}
                    className={`px-2.5 py-1 rounded-md font-medium tabular-nums ${
                      state.config.discardLimit === lim
                        ? 'bg-amber-500/25 text-amber-200 border border-amber-400/50'
                        : 'bg-slate-800 text-slate-400'
                    }`}
                  >
                    {lim}
                  </button>
                ))}
              </div>
            </div>

            <label className="flex items-center justify-between gap-2 cursor-pointer pt-1">
              <span className="text-slate-300">Дружелюбный разбойник (&le; 2 ПО)</span>
              <input
                type="checkbox"
                disabled={!isHost}
                checked={state.config.friendlyRobber}
                onChange={(e) => onAction({ type: 'UPDATE_CONFIG', config: { friendlyRobber: e.target.checked } })}
                className="accent-amber-400 w-4 h-4"
              />
            </label>
          </div>
        </div>

        {/* Footer CTA */}
        <div className="flex flex-wrap gap-2.5">
          {isHost && state.players.length < state.config.maxPlayers && (
            <button
              onClick={onAddBot}
              className="px-4 py-3 rounded-xl bg-slate-800 hover:bg-slate-700 border border-white/10 text-slate-100 font-semibold text-sm btn-tactile"
            >
              + Добавить бота
            </button>
          )}
          {isHost ? (
            <button
              disabled={!allReady}
              onClick={() => onAction({ type: 'START_GAME' })}
              className="flex-1 py-3 rounded-xl bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-bold text-sm btn-tactile"
            >
              {state.players.length < 2
                ? 'Ждём игроков (или добавьте бота)...'
                : allReady
                  ? 'Начать партию'
                  : 'Ждём готовности игроков...'}
            </button>
          ) : (
            <button
              onClick={() => onAction({ type: 'SET_READY', ready: !(me?.ready ?? false) })}
              className={`w-full py-3 rounded-xl font-bold text-sm btn-tactile ${
                me?.ready
                  ? 'bg-slate-700 hover:bg-slate-600 text-slate-200'
                  : 'bg-emerald-600 hover:bg-emerald-500 text-white'
              }`}
            >
              {me?.ready ? 'Отменить готовность' : 'Я готов'}
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
