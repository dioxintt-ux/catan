import React, { useMemo, useState } from 'react';
import {
  emptyResources,
  getPlayerTradeRatios,
  RESOURCES,
  totalResources,
  type GameAction,
  type PublicGameState,
  type Resource,
  type ResourceMap,
} from '@catan/engine';
import { PLAYER_COLOR_HEX, RESOURCE_META, ResourceIcon } from '../icons';

interface TradePanelProps {
  state: PublicGameState;
  isMyMainTurn: boolean;
  onAction: (action: GameAction) => void;
}

export const TradePanel: React.FC<TradePanelProps> = ({ state, isMyMainTurn, onAction }) => {
  const [tab, setTab] = useState<'players' | 'bank'>('players');
  const [give, setGive] = useState<ResourceMap>(emptyResources());
  const [want, setWant] = useState<ResourceMap>(emptyResources());
  const [bankGive, setBankGive] = useState<Resource>('wood');
  const [bankWant, setBankWant] = useState<Resource>('brick');

  const me = state.players.find((p) => p.id === state.viewerId);
  const myHand = me?.resources ?? emptyResources();

  const ratios = useMemo(() => {
    if (!state.board || !me) return { wood: 4, brick: 4, sheep: 4, wheat: 4, ore: 4 };
    return getPlayerTradeRatios(state.board, me.id);
  }, [state.board, me]);

  const adjust = (setter: React.Dispatch<React.SetStateAction<ResourceMap>>, res: Resource, delta: number, max?: number) => {
    setter((prev) => {
      const next = Math.max(0, prev[res] + delta);
      return { ...prev, [res]: max !== undefined ? Math.min(max, next) : next };
    });
  };

  const offer = state.tradeOffer;
  const offerFrom = offer ? state.players.find((p) => p.id === offer.fromPlayerId) : null;

  const canSendOffer = isMyMainTurn && !offer && totalResources(give) > 0 && totalResources(want) > 0;

  const myRatio = ratios[bankGive];
  const canBankTrade =
    isMyMainTurn &&
    bankGive !== bankWant &&
    myHand[bankGive] >= myRatio &&
    state.bank[bankWant] >= 1;

  return (
    <div className="flex flex-col gap-3 text-sm">
      {/* Active P2P Trade Banner */}
      {offer && offerFrom && (
        <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-3 flex flex-col gap-2">
          <div className="flex items-center justify-between gap-2">
            <span className="font-semibold text-amber-200 text-xs">
              Торг от {offerFrom.name}
            </span>
            {offer.fromPlayerId === state.viewerId && (
              <button
                onClick={() => onAction({ type: 'CANCEL_TRADE' })}
                className="text-xs text-rose-300 hover:text-rose-200 btn-tactile"
              >
                Отменить
              </button>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <span className="text-slate-400">Отдаёт:</span>
            {RESOURCES.filter((r) => offer.give[r] > 0).map((r) => (
              <span key={r} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800/80 text-slate-100 tabular-nums">
                <ResourceIcon resource={r} className="w-3.5 h-3.5" />
                {offer.give[r]}
              </span>
            ))}
            <span className="text-slate-400">За:</span>
            {RESOURCES.filter((r) => offer.want[r] > 0).map((r) => (
              <span key={r} className="inline-flex items-center gap-1 px-2 py-0.5 rounded bg-slate-800/80 text-amber-200 tabular-nums">
                <ResourceIcon resource={r} className="w-3.5 h-3.5" />
                {offer.want[r]}
              </span>
            ))}
          </div>

          {offer.fromPlayerId === state.viewerId ? (
            <div className="flex flex-wrap gap-1.5 pt-1">
              {Object.entries(offer.responses).map(([pid, status]) => {
                const pl = state.players.find((p) => p.id === pid);
                if (!pl) return null;
                return (
                  <div key={pid} className="flex items-center gap-1 text-xs">
                    {status === 'accepted' ? (
                      <button
                        onClick={() => onAction({ type: 'CONFIRM_TRADE', tradeId: offer.id, targetPlayerId: pid })}
                        className="px-2.5 py-1 rounded-lg bg-emerald-600 hover:bg-emerald-500 text-white font-medium btn-tactile"
                      >
                        Обменять с {pl.name}
                      </button>
                    ) : (
                      <span
                        className={`px-2 py-0.5 rounded text-xs ${
                          status === 'declined' ? 'bg-slate-800 text-slate-500 line-through' : 'bg-slate-800/70 text-slate-300'
                        }`}
                      >
                        {pl.name}: {status === 'declined' ? 'нет' : 'ждём'}
                      </span>
                    )}
                  </div>
                );
              })}
            </div>
          ) : (
            <div className="flex items-center gap-2 pt-1">
              {offer.responses[state.viewerId] === 'pending' ? (
                <>
                  <button
                    onClick={() => onAction({ type: 'RESPOND_TRADE', tradeId: offer.id, accept: true })}
                    disabled={RESOURCES.some((r) => myHand[r] < offer.want[r])}
                    className="flex-1 py-1.5 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-medium text-xs btn-tactile"
                  >
                    Принять
                  </button>
                  <button
                    onClick={() => onAction({ type: 'RESPOND_TRADE', tradeId: offer.id, accept: false })}
                    className="flex-1 py-1.5 rounded-lg bg-slate-700 hover:bg-slate-600 text-slate-200 font-medium text-xs btn-tactile"
                  >
                    Отклонить
                  </button>
                </>
              ) : (
                <span className="text-xs text-slate-300">
                  Ваш ответ: {offer.responses[state.viewerId] === 'accepted' ? 'Принято (ждём подтверждения)' : 'Отклонено'}
                </span>
              )}
            </div>
          )}
        </div>
      )}

      {/* Mode Switch */}
      <div className="grid grid-cols-2 gap-1 p-1 rounded-lg bg-slate-900/70 border border-white/10">
        <button
          onClick={() => setTab('players')}
          className={`py-1.5 rounded-md text-xs font-semibold transition-colors ${
            tab === 'players' ? 'bg-amber-500/20 text-amber-200' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          С игроками
        </button>
        <button
          onClick={() => setTab('bank')}
          className={`py-1.5 rounded-md text-xs font-semibold transition-colors ${
            tab === 'bank' ? 'bg-amber-500/20 text-amber-200' : 'text-slate-400 hover:text-slate-200'
          }`}
        >
          С банком / портом
        </button>
      </div>

      {tab === 'players' ? (
        <div className="flex flex-col gap-2.5">
          <div>
            <div className="text-xs text-slate-400 mb-1.5">Отдаю</div>
            <div className="grid grid-cols-5 gap-1">
              {RESOURCES.map((r) => (
                <button
                  key={r}
                  disabled={!isMyMainTurn || myHand[r] === 0}
                  onClick={() => adjust(setGive, r, 1, myHand[r])}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    adjust(setGive, r, -1);
                  }}
                  className="flex flex-col items-center py-1.5 rounded-lg bg-slate-800/80 border border-white/10 hover:border-amber-400/50 disabled:opacity-35 btn-tactile"
                >
                  <span style={{ color: RESOURCE_META[r].color }}>
                    <ResourceIcon resource={r} className="w-4 h-4" />
                  </span>
                  <span className="text-xs font-bold tabular-nums mt-0.5">{give[r]}</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-400 mb-1.5">Хочу получить</div>
            <div className="grid grid-cols-5 gap-1">
              {RESOURCES.map((r) => (
                <button
                  key={r}
                  disabled={!isMyMainTurn}
                  onClick={() => adjust(setWant, r, 1, 9)}
                  onContextMenu={(e) => {
                    e.preventDefault();
                    adjust(setWant, r, -1);
                  }}
                  className="flex flex-col items-center py-1.5 rounded-lg bg-slate-800/80 border border-white/10 hover:border-emerald-400/50 disabled:opacity-35 btn-tactile"
                >
                  <span style={{ color: RESOURCE_META[r].color }}>
                    <ResourceIcon resource={r} className="w-4 h-4" />
                  </span>
                  <span className="text-xs font-bold tabular-nums mt-0.5">{want[r]}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="flex gap-2">
            <button
              onClick={() => {
                setGive(emptyResources());
                setWant(emptyResources());
              }}
              className="px-3 py-2 rounded-lg bg-slate-800 hover:bg-slate-700 text-slate-300 text-xs btn-tactile"
            >
              Сброс
            </button>
            <button
              disabled={!canSendOffer}
              onClick={() => {
                onAction({ type: 'CREATE_TRADE', give, want });
                setGive(emptyResources());
                setWant(emptyResources());
              }}
              className="flex-1 py-2 rounded-lg bg-amber-500 hover:bg-amber-400 disabled:opacity-40 text-slate-950 font-semibold text-xs btn-tactile"
            >
              Предложить обмен
            </button>
          </div>
        </div>
      ) : (
        <div className="flex flex-col gap-2.5">
          <div>
            <div className="text-xs text-slate-400 mb-1.5">Отдать банку (ваш курс по портам)</div>
            <div className="grid grid-cols-5 gap-1">
              {RESOURCES.map((r) => (
                <button
                  key={r}
                  onClick={() => setBankGive(r)}
                  className={`flex flex-col items-center py-1.5 rounded-lg border text-xs btn-tactile ${
                    bankGive === r
                      ? 'bg-amber-500/20 border-amber-400 text-amber-100'
                      : 'bg-slate-800/80 border-white/10 text-slate-300'
                  }`}
                >
                  <span style={{ color: RESOURCE_META[r].color }}>
                    <ResourceIcon resource={r} className="w-4 h-4" />
                  </span>
                  <span className="text-[10px] font-bold tabular-nums mt-0.5">{ratios[r]}:1</span>
                </button>
              ))}
            </div>
          </div>

          <div>
            <div className="text-xs text-slate-400 mb-1.5">Получить 1 карту из банка</div>
            <div className="grid grid-cols-5 gap-1">
              {RESOURCES.map((r) => (
                <button
                  key={r}
                  onClick={() => setBankWant(r)}
                  className={`flex flex-col items-center py-1.5 rounded-lg border text-xs btn-tactile ${
                    bankWant === r
                      ? 'bg-emerald-500/20 border-emerald-400 text-emerald-100'
                      : 'bg-slate-800/80 border-white/10 text-slate-300'
                  }`}
                >
                  <span style={{ color: RESOURCE_META[r].color }}>
                    <ResourceIcon resource={r} className="w-4 h-4" />
                  </span>
                  <span className="text-[10px] text-slate-400 tabular-nums mt-0.5">{state.bank[r]}</span>
                </button>
              ))}
            </div>
          </div>

          <button
            disabled={!canBankTrade}
            onClick={() =>
              onAction({
                type: 'BANK_TRADE',
                give: bankGive,
                giveAmount: myRatio,
                want: bankWant,
              })
            }
            className="w-full py-2 rounded-lg bg-emerald-600 hover:bg-emerald-500 disabled:opacity-40 text-white font-semibold text-xs btn-tactile"
          >
            Обменять {myRatio} {RESOURCE_META[bankGive].short} на 1 {RESOURCE_META[bankWant].short}
          </button>
        </div>
      )}

      {/* Suppress unused import warning */}
      <span className="hidden">{PLAYER_COLOR_HEX.red.fill}</span>
    </div>
  );
};
