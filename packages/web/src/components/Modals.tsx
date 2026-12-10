import React, { useState } from 'react';
import {
  emptyResources,
  RESOURCES,
  totalResources,
  type GameAction,
  type PublicGameState,
  type Resource,
  type ResourceMap,
} from '@catan/engine';
import { PLAYER_COLOR_HEX, RESOURCE_META, ResourceIcon } from '../icons';

interface DiscardModalProps {
  hand: ResourceMap;
  onConfirm: (discard: ResourceMap) => void;
}

export const DiscardModal: React.FC<DiscardModalProps> = ({ hand, onConfirm }) => {
  const required = Math.floor(totalResources(hand) / 2);
  const [selected, setSelected] = useState<ResourceMap>(emptyResources());
  const picked = totalResources(selected);

  const change = (r: Resource, delta: number) => {
    setSelected((prev) => {
      const next = Math.max(0, Math.min(hand[r], prev[r] + delta));
      return { ...prev, [r]: next };
    });
  };

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="surface-card rounded-2xl p-5 w-full max-w-md flex flex-col gap-4">
        <div>
          <h3 className="text-lg font-bold text-white">Выпала 7 — сбросьте карты</h3>
          <p className="text-sm text-slate-300 mt-1 tabular-nums">
            Нужно сбросить ровно <strong>{required}</strong> карт (выбрано: {picked})
          </p>
        </div>
        <div className="grid grid-cols-5 gap-2">
          {RESOURCES.map((r) => (
            <div key={r} className="flex flex-col items-center gap-1.5 p-2 rounded-xl bg-slate-900/80 border border-white/10">
              <span style={{ color: RESOURCE_META[r].color }}>
                <ResourceIcon resource={r} className="w-5 h-5" />
              </span>
              <span className="text-[11px] text-slate-400 tabular-nums">есть {hand[r]}</span>
              <div className="flex items-center gap-1">
                <button
                  onClick={() => change(r, -1)}
                  disabled={selected[r] <= 0}
                  className="w-6 h-6 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-30 font-bold"
                >
                  -
                </button>
                <span className="w-5 text-center font-bold tabular-nums">{selected[r]}</span>
                <button
                  onClick={() => change(r, 1)}
                  disabled={selected[r] >= hand[r] || picked >= required}
                  className="w-6 h-6 rounded bg-slate-800 hover:bg-slate-700 disabled:opacity-30 font-bold"
                >
                  +
                </button>
              </div>
            </div>
          ))}
        </div>
        <button
          disabled={picked !== required}
          onClick={() => onConfirm(selected)}
          className="w-full py-2.5 rounded-xl bg-rose-600 hover:bg-rose-500 disabled:opacity-40 text-white font-semibold btn-tactile"
        >
          Сбросить {picked} / {required}
        </button>
      </div>
    </div>
  );
};

interface StealModalProps {
  state: PublicGameState;
  onSelect: (targetPlayerId: string) => void;
}

export const StealModal: React.FC<StealModalProps> = ({ state, onSelect }) => {
  const targets = state.players.filter((p) => state.stealCandidatePlayerIds.includes(p.id));
  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="surface-card rounded-2xl p-5 w-full max-w-sm flex flex-col gap-3">
        <h3 className="text-lg font-bold text-white">У кого украсть карту?</h3>
        <div className="flex flex-col gap-2">
          {targets.map((t) => (
            <button
              key={t.id}
              onClick={() => onSelect(t.id)}
              className="flex items-center justify-between px-4 py-3 rounded-xl bg-slate-800/90 hover:bg-slate-700 border border-white/10 btn-tactile"
            >
              <span className="flex items-center gap-2.5 font-semibold">
                <span className="w-3.5 h-3.5 rounded-full" style={{ backgroundColor: PLAYER_COLOR_HEX[t.color].fill }} />
                {t.name}
              </span>
              <span className="text-xs text-slate-300 tabular-nums">{t.resourceCount} карт</span>
            </button>
          ))}
        </div>
      </div>
    </div>
  );
};

interface DevActionModalProps {
  kind: 'year_of_plenty' | 'monopoly';
  cardId: string;
  onAction: (action: GameAction) => void;
  onClose: () => void;
}

export const DevActionModal: React.FC<DevActionModalProps> = ({ kind, cardId, onAction, onClose }) => {
  const [resA, setResA] = useState<Resource>('wood');
  const [resB, setResB] = useState<Resource>('brick');

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/75 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="surface-card rounded-2xl p-5 w-full max-w-md flex flex-col gap-4">
        <div className="flex items-center justify-between">
          <h3 className="text-lg font-bold text-white">
            {kind === 'year_of_plenty' ? 'Изобретение: выберите 2 ресурса' : 'Монополия: выберите ресурс'}
          </h3>
          <button onClick={onClose} className="text-slate-400 hover:text-white text-sm">
            Закрыть
          </button>
        </div>

        <div>
          <div className="text-xs text-slate-400 mb-2">{kind === 'year_of_plenty' ? 'Ресурс 1' : 'Забрать у всех игроков'}</div>
          <div className="grid grid-cols-5 gap-2">
            {RESOURCES.map((r) => (
              <button
                key={r}
                onClick={() => setResA(r)}
                className={`flex flex-col items-center gap-1 py-2.5 rounded-xl border btn-tactile ${
                  resA === r ? 'bg-amber-500/20 border-amber-400' : 'bg-slate-800/80 border-white/10'
                }`}
              >
                <span style={{ color: RESOURCE_META[r].color }}>
                  <ResourceIcon resource={r} className="w-5 h-5" />
                </span>
                <span className="text-[11px]">{RESOURCE_META[r].short}</span>
              </button>
            ))}
          </div>
        </div>

        {kind === 'year_of_plenty' && (
          <div>
            <div className="text-xs text-slate-400 mb-2">Ресурс 2</div>
            <div className="grid grid-cols-5 gap-2">
              {RESOURCES.map((r) => (
                <button
                  key={r}
                  onClick={() => setResB(r)}
                  className={`flex flex-col items-center gap-1 py-2.5 rounded-xl border btn-tactile ${
                    resB === r ? 'bg-amber-500/20 border-amber-400' : 'bg-slate-800/80 border-white/10'
                  }`}
                >
                  <span style={{ color: RESOURCE_META[r].color }}>
                    <ResourceIcon resource={r} className="w-5 h-5" />
                  </span>
                  <span className="text-[11px]">{RESOURCE_META[r].short}</span>
                </button>
              ))}
            </div>
          </div>
        )}

        <button
          onClick={() => {
            if (kind === 'year_of_plenty') {
              onAction({ type: 'PLAY_YEAR_OF_PLENTY', cardId, resourceA: resA, resourceB: resB });
            } else {
              onAction({ type: 'PLAY_MONOPOLY', cardId, resource: resA });
            }
            onClose();
          }}
          className="w-full py-2.5 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-semibold btn-tactile"
        >
          Применить карту
        </button>
      </div>
    </div>
  );
};

interface GameOverModalProps {
  state: PublicGameState;
  onBackToHome: () => void;
}

export const GameOverModal: React.FC<GameOverModalProps> = ({ state, onBackToHome }) => {
  const winner = state.players.find((p) => p.id === state.winnerPlayerId);
  const sorted = [...state.players].sort((a, b) => (b.totalVP ?? b.visibleVP) - (a.totalVP ?? a.visibleVP));
  const maxHist = Math.max(1, ...Object.values(state.dice.histogram));

  return (
    <div className="fixed inset-0 z-50 bg-slate-950/80 backdrop-blur-sm flex items-center justify-center p-4">
      <div className="surface-card rounded-2xl p-6 w-full max-w-lg flex flex-col gap-5 max-h-[90vh] overflow-y-auto">
        <div className="text-center">
          <div className="text-xs uppercase tracking-wider text-amber-300 font-semibold">Партия завершена</div>
          <h2 className="text-2xl font-extrabold text-white mt-1">
            Победил {winner?.name ?? 'игрок'} ({winner?.totalVP ?? state.config.vpToWin} ПО)
          </h2>
          <p className="text-xs text-slate-400 mt-1 tabular-nums">
            Ходов: {state.turnNumber} · Бросков кубиков: {state.dice.totalRolls}
          </p>
        </div>

        <div className="flex flex-col gap-1.5">
          {sorted.map((p, idx) => (
            <div
              key={p.id}
              className="flex items-center justify-between px-3.5 py-2.5 rounded-xl bg-slate-900/70 border border-white/10"
            >
              <div className="flex items-center gap-2.5">
                <span className="text-xs text-slate-500 w-4 tabular-nums">#{idx + 1}</span>
                <span className="w-3 h-3 rounded-full" style={{ backgroundColor: PLAYER_COLOR_HEX[p.color].fill }} />
                <span className="font-semibold text-sm">{p.name}</span>
                {p.hasLongestRoad && <span className="text-[10px] px-1.5 py-0.5 rounded bg-amber-500/20 text-amber-200">Тракт</span>}
                {p.hasLargestArmy && <span className="text-[10px] px-1.5 py-0.5 rounded bg-sky-500/20 text-sky-200">Армия</span>}
              </div>
              <span className="font-bold text-amber-300 tabular-nums">{p.totalVP ?? p.visibleVP} ПО</span>
            </div>
          ))}
        </div>

        <div>
          <div className="text-xs text-slate-400 mb-2">Распределение кубиков за партию</div>
          <div className="grid grid-cols-11 gap-1 items-end h-20 pt-2">
            {[2, 3, 4, 5, 6, 7, 8, 9, 10, 11, 12].map((sum) => {
              const count = state.dice.histogram[sum] ?? 0;
              const hPct = Math.round((count / maxHist) * 100);
              return (
                <div key={sum} className="flex flex-col items-center gap-1 h-full justify-end">
                  <span className="text-[10px] text-slate-400 tabular-nums">{count || ''}</span>
                  <div
                    className={`w-full rounded-t ${sum === 6 || sum === 8 ? 'bg-rose-500/80' : sum === 7 ? 'bg-amber-400/80' : 'bg-sky-400/70'}`}
                    style={{ height: `${Math.max(4, hPct)}%` }}
                  />
                  <span className="text-[10px] text-slate-300 font-semibold tabular-nums">{sum}</span>
                </div>
              );
            })}
          </div>
        </div>

        <button
          onClick={onBackToHome}
          className="w-full py-3 rounded-xl bg-amber-500 hover:bg-amber-400 text-slate-950 font-bold btn-tactile"
        >
          Новая игра
        </button>
      </div>
    </div>
  );
};
