import React, { useMemo, useRef, useState } from 'react';
import type { Board, PlayerColor, Terrain } from '@catan/engine';
import { PLAYER_COLOR_HEX, RESOURCE_META } from '../icons';

const HEX_SIZE = 60;
const TERRAINS: Terrain[] = ['wood', 'brick', 'sheep', 'wheat', 'ore', 'desert'];

function hexPoints(cx: number, cy: number, radius: number): string {
  const pts: string[] = [];
  for (let i = 0; i < 6; i++) {
    const a = ((60 * i - 30) * Math.PI) / 180;
    pts.push(`${(cx + radius * Math.cos(a)).toFixed(1)},${(cy + radius * Math.sin(a)).toFixed(1)}`);
  }
  return pts.join(' ');
}

function pipCount(num: number): number {
  const map: Record<number, number> = { 2: 1, 3: 2, 4: 3, 5: 4, 6: 5, 8: 5, 9: 4, 10: 3, 11: 2, 12: 1 };
  return map[num] ?? 0;
}

interface StaticLayerProps {
  board: Board;
}

const StaticBoardLayer: React.FC<StaticLayerProps> = React.memo(({ board }) => {
  return (
    <g>
      <defs>
        {TERRAINS.map((t) => (
          <pattern
            key={t}
            id={`tile-${t}`}
            patternContentUnits="objectBoundingBox"
            width="1"
            height="1"
          >
            <image
              href={`/tiles/${t}.webp`}
              width="1"
              height="1"
              preserveAspectRatio="xMidYMid slice"
            />
          </pattern>
        ))}

        <filter id="island-shadow" x="-15%" y="-15%" width="130%" height="130%">
          <feDropShadow dx="0" dy="8" stdDeviation="9" floodColor="#030b14" floodOpacity="0.65" />
        </filter>

        <filter id="piece-shadow" x="-40%" y="-40%" width="180%" height="180%">
          <feDropShadow dx="0" dy="2.5" stdDeviation="2" floodColor="#000000" floodOpacity="0.55" />
        </filter>
      </defs>

      {/* Soft ocean foam halo under island */}
      <g opacity="0.28">
        {board.hexes.map((hex) => (
          <polygon
            key={`foam-${hex.id}`}
            points={hexPoints(hex.x, hex.y, HEX_SIZE + 9)}
            fill="#7dd3fc"
          />
        ))}
      </g>

      {/* Port piers */}
      {board.ports.map((port) => {
        const v1 = board.vertices[port.vertexIds[0]];
        const v2 = board.vertices[port.vertexIds[1]];
        return (
          <g key={`pier-${port.id}`}>
            <line x1={port.x} y1={port.y} x2={v1.x} y2={v1.y} stroke="#472d16" strokeWidth="6" strokeLinecap="round" />
            <line x1={port.x} y1={port.y} x2={v1.x} y2={v1.y} stroke="#d6b078" strokeWidth="3" strokeLinecap="round" />
            <line x1={port.x} y1={port.y} x2={v2.x} y2={v2.y} stroke="#472d16" strokeWidth="6" strokeLinecap="round" />
            <line x1={port.x} y1={port.y} x2={v2.x} y2={v2.y} stroke="#d6b078" strokeWidth="3" strokeLinecap="round" />
          </g>
        );
      })}

      {/* Illustrated hex tiles */}
      <g filter="url(#island-shadow)">
        {board.hexes.map((hex) => {
          const isRed = hex.numberToken === 6 || hex.numberToken === 8;
          const pips = hex.numberToken ? pipCount(hex.numberToken) : 0;
          return (
            <g key={`hex-${hex.id}`}>
              <polygon
                points={hexPoints(hex.x, hex.y, HEX_SIZE - 0.8)}
                fill={`url(#tile-${hex.terrain})`}
                stroke="#e8d2a6"
                strokeWidth="3.2"
                strokeLinejoin="round"
              />
              {/* Warm vignette bevel inside hex */}
              <polygon
                points={hexPoints(hex.x, hex.y, HEX_SIZE - 3.5)}
                fill="none"
                stroke="rgba(255,248,225,0.22)"
                strokeWidth="1.2"
                strokeLinejoin="round"
              />
              {hex.numberToken !== null && (
                <g transform={`translate(${hex.x}, ${hex.y})`} filter="url(#piece-shadow)">
                  <circle r="19" fill="#f7efdc" stroke="#b99c6b" strokeWidth="2" />
                  <circle r="16.5" fill="none" stroke="rgba(185,156,107,0.35)" strokeWidth="0.9" />
                  <text
                    y="3"
                    textAnchor="middle"
                    fontSize="16.5"
                    fontWeight="800"
                    fill={isRed ? '#c82828' : '#1e293b'}
                    style={{ fontVariantNumeric: 'tabular-nums', userSelect: 'none' }}
                  >
                    {hex.numberToken}
                  </text>
                  <g transform="translate(0, 11.5)">
                    {Array.from({ length: pips }).map((_, i) => {
                      const offset = (i - (pips - 1) / 2) * 4.3;
                      return (
                        <circle
                          key={i}
                          cx={offset}
                          cy="0"
                          r="1.45"
                          fill={isRed ? '#c82828' : '#475569'}
                        />
                      );
                    })}
                  </g>
                </g>
              )}
            </g>
          );
        })}
      </g>

      {/* Port badges */}
      {board.ports.map((port) => {
        const label = port.kind === 'any' ? '3:1' : '2:1';
        const sub = port.kind === 'any' ? 'Любой' : RESOURCE_META[port.kind].short;
        const accent = port.kind === 'any' ? '#f1f5f9' : RESOURCE_META[port.kind].color;
        return (
          <g key={`port-${port.id}`} transform={`translate(${port.x}, ${port.y})`} filter="url(#piece-shadow)">
            <circle r="19.5" fill="#102538" stroke={accent} strokeWidth="2.2" />
            <text y="-1" textAnchor="middle" fontSize="10.5" fontWeight="800" fill={accent} style={{ userSelect: 'none' }}>
              {label}
            </text>
            <text y="9.5" textAnchor="middle" fontSize="7.5" fontWeight="600" fill="#cbd5e1" style={{ userSelect: 'none' }}>
              {sub}
            </text>
          </g>
        );
      })}
    </g>
  );
});

export interface BoardSvgProps {
  board: Board;
  playerColors: Record<string, PlayerColor>;
  myColor: PlayerColor;
  lastRollSum: number | null;
  rollCount: number;
  highlightVertices: number[];
  highlightEdges: number[];
  highlightHexes: number[];
  quickRoadEdges: number[];
  quickSettlementVertices: number[];
  quickCityVertices: number[];
  onVertexClick: (vertexId: number) => void;
  onEdgeClick: (edgeId: number) => void;
  onHexClick: (hexId: number) => void;
  onQuickBuild: (kind: 'road' | 'settlement' | 'city', id: number) => void;
}

export const BoardSvg: React.FC<BoardSvgProps> = React.memo(
  ({
    board,
    playerColors,
    myColor,
    lastRollSum,
    rollCount,
    highlightVertices,
    highlightEdges,
    highlightHexes,
    quickRoadEdges,
    quickSettlementVertices,
    quickCityVertices,
    onVertexClick,
    onEdgeClick,
    onHexClick,
    onQuickBuild,
  }) => {
    const [zoom, setZoom] = useState(1);
    const [pan, setPan] = useState({ x: 0, y: 0 });
    const dragRef = useRef<{ active: boolean; sx: number; sy: number; px: number; py: number; moved: boolean }>({
      active: false,
      sx: 0,
      sy: 0,
      px: 0,
      py: 0,
      moved: false,
    });

    const viewBox = useMemo(() => {
      const { minX, maxX, minY, maxY } = board.bounds;
      return `${minX} ${minY} ${maxX - minX} ${maxY - minY}`;
    }, [board.bounds]);

    const robberHex = board.hexes[board.robberHexId];
    const highlightHexSet = useMemo(() => new Set(highlightHexes), [highlightHexes]);
    const myColorHex = PLAYER_COLOR_HEX[myColor];

    const handleWheel = (e: React.WheelEvent) => {
      const delta = e.deltaY < 0 ? 0.14 : -0.14;
      setZoom((z) => {
        const next = Math.max(1, Math.min(2.6, Math.round((z + delta) * 100) / 100));
        if (next === 1) setPan({ x: 0, y: 0 });
        return next;
      });
    };

    const handlePointerDown = (e: React.PointerEvent) => {
      if (zoom <= 1) return;
      dragRef.current = { active: true, sx: e.clientX, sy: e.clientY, px: pan.x, py: pan.y, moved: false };
    };

    const handlePointerMove = (e: React.PointerEvent) => {
      if (!dragRef.current.active) return;
      const dx = e.clientX - dragRef.current.sx;
      const dy = e.clientY - dragRef.current.sy;
      if (Math.abs(dx) > 4 || Math.abs(dy) > 4) dragRef.current.moved = true;
      const limit = 240 * (zoom - 1);
      setPan({
        x: Math.max(-limit, Math.min(limit, dragRef.current.px + dx)),
        y: Math.max(-limit, Math.min(limit, dragRef.current.py + dy)),
      });
    };

    const handlePointerUp = () => {
      dragRef.current.active = false;
    };

    return (
      <div
        className="relative w-full h-full flex items-center justify-center overflow-hidden"
        onWheel={handleWheel}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerUp}
        onPointerLeave={handlePointerUp}
      >
        <div
          className="w-full h-full flex items-center justify-center"
          style={{
            transform: `translate3d(${pan.x}px, ${pan.y}px, 0) scale(${zoom})`,
            transition: dragRef.current.active ? 'none' : 'transform 180ms var(--ease-out-expo)',
          }}
        >
          <svg
            viewBox={viewBox}
            className="w-full h-full max-h-full select-none touch-manipulation"
            preserveAspectRatio="xMidYMid meet"
          >
            <StaticBoardLayer board={board} />

            {/* Golden pulse + floating yield badge on hexes matching the last roll */}
            {lastRollSum !== null &&
              lastRollSum !== 7 &&
              board.hexes.map((hex) =>
                hex.numberToken === lastRollSum && hex.id !== board.robberHexId && hex.terrain !== 'desert' ? (
                  <g key={`roll-hi-${rollCount}-${hex.id}`} pointerEvents="none">
                    <polygon
                      points={hexPoints(hex.x, hex.y, HEX_SIZE - 3)}
                      fill="rgba(251, 191, 36, 0.22)"
                      stroke="#fde047"
                      strokeWidth="3.5"
                    />
                    <g transform={`translate(${hex.x}, ${hex.y - 24})`}>
                      <g className="float-yield">
                        <rect x="-26" y="-12" width="52" height="22" rx="11" fill="#0f172a" stroke="#fbbf24" strokeWidth="1.5" />
                        <text
                          y="3"
                          textAnchor="middle"
                          fontSize="10.5"
                          fontWeight="800"
                          fill={RESOURCE_META[hex.terrain].color}
                        >
                          +{RESOURCE_META[hex.terrain].short}
                        </text>
                      </g>
                    </g>
                  </g>
                ) : null,
              )}

            {/* Robber target hexes */}
            {highlightHexes.length > 0 &&
              board.hexes.map((hex) =>
                highlightHexSet.has(hex.id) ? (
                  <polygon
                    key={`rob-target-${hex.id}`}
                    points={hexPoints(hex.x, hex.y, HEX_SIZE - 2.5)}
                    fill="rgba(248, 113, 113, 0.25)"
                    stroke="#f87171"
                    strokeWidth="3"
                    strokeDasharray="6 4"
                    className="cursor-pointer hex-interactive"
                    onClick={() => onHexClick(hex.id)}
                  />
                ) : null,
              )}

            {/* Placed roads with 3D bevel (no objectBoundingBox filter so vertical roads never clip!) */}
            {board.edges.map((edge) => {
              if (!edge.roadPlayerId) return null;
              const v1 = board.vertices[edge.vertexIds[0]];
              const v2 = board.vertices[edge.vertexIds[1]];
              const c = PLAYER_COLOR_HEX[playerColors[edge.roadPlayerId] ?? 'white'];
              return (
                <g key={`road-${edge.id}`} pointerEvents="none">
                  <line x1={v1.x} y1={v1.y + 2.5} x2={v2.x} y2={v2.y + 2.5} stroke="rgba(0,0,0,0.45)" strokeWidth="11.5" strokeLinecap="round" />
                  <line x1={v1.x} y1={v1.y} x2={v2.x} y2={v2.y} stroke={c.stroke} strokeWidth="11" strokeLinecap="round" />
                  <line x1={v1.x} y1={v1.y} x2={v2.x} y2={v2.y} stroke={c.fill} strokeWidth="7" strokeLinecap="round" />
                  <line
                    x1={v1.x}
                    y1={v1.y - 1}
                    x2={v2.x}
                    y2={v2.y - 1}
                    stroke="rgba(255,255,255,0.35)"
                    strokeWidth="1.6"
                    strokeLinecap="round"
                  />
                </g>
              );
            })}

            {/* Quick 1-click road hover ghosts */}
            {highlightEdges.length === 0 &&
              quickRoadEdges.map((edgeId) => {
                const edge = board.edges[edgeId];
                const v1 = board.vertices[edge.vertexIds[0]];
                const v2 = board.vertices[edge.vertexIds[1]];
                return (
                  <g
                    key={`q-road-${edgeId}`}
                    className="cursor-pointer quick-slot"
                    onClick={() => onQuickBuild('road', edgeId)}
                  >
                    <line x1={v1.x} y1={v1.y} x2={v2.x} y2={v2.y} stroke="transparent" strokeWidth="18" />
                    <line
                      x1={v1.x}
                      y1={v1.y}
                      x2={v2.x}
                      y2={v2.y}
                      stroke={myColorHex.fill}
                      strokeWidth="7"
                      strokeLinecap="round"
                    />
                  </g>
                );
              })}

            {/* Explicit highlighted edge targets */}
            {highlightEdges.map((edgeId) => {
              const edge = board.edges[edgeId];
              const v1 = board.vertices[edge.vertexIds[0]];
              const v2 = board.vertices[edge.vertexIds[1]];
              return (
                <g key={`edge-hi-${edgeId}`} className="cursor-pointer" onClick={() => onEdgeClick(edgeId)}>
                  <line x1={v1.x} y1={v1.y} x2={v2.x} y2={v2.y} stroke="transparent" strokeWidth="22" />
                  <line
                    x1={v1.x}
                    y1={v1.y}
                    x2={v2.x}
                    y2={v2.y}
                    stroke="#fbbf24"
                    strokeWidth="6.5"
                    strokeLinecap="round"
                    className="pulse-target"
                  />
                </g>
              );
            })}

            {/* Placed settlements & cities with volume & highlight */}
            {board.vertices.map((v) => {
              if (!v.building) return null;
              const c = PLAYER_COLOR_HEX[playerColors[v.building.playerId] ?? 'white'];
              if (v.building.kind === 'settlement') {
                return (
                  <g key={`b-${v.id}`} transform={`translate(${v.x}, ${v.y})`} pointerEvents="none" filter="url(#piece-shadow)">
                    <polygon
                      points="0,-14 12,-5 12,11 -12,11 -12,-5"
                      fill={c.fill}
                      stroke={c.stroke}
                      strokeWidth="2.4"
                      strokeLinejoin="round"
                    />
                    <polygon points="0,-12 9,-5 -9,-5" fill="rgba(255,255,255,0.28)" />
                    <rect x="-3" y="2" width="6" height="8" rx="1" fill={c.stroke} opacity="0.55" />
                  </g>
                );
              }
              return (
                <g key={`b-${v.id}`} transform={`translate(${v.x}, ${v.y})`} pointerEvents="none" filter="url(#piece-shadow)">
                  <polygon
                    points="-14,12 -14,-4 -4,-4 -4,-14 5,-19 14,-12 14,12"
                    fill={c.fill}
                    stroke={c.stroke}
                    strokeWidth="2.5"
                    strokeLinejoin="round"
                  />
                  <polygon points="5,-17 12,-12 -2,-12" fill="rgba(255,255,255,0.3)" />
                  <rect x="-10" y="1" width="5" height="6" rx="1" fill={c.stroke} opacity="0.55" />
                  <rect x="3" y="-6" width="5" height="6" rx="1" fill={c.stroke} opacity="0.55" />
                </g>
              );
            })}

            {/* Quick 1-click settlement & city hover ghosts */}
            {highlightVertices.length === 0 &&
              quickSettlementVertices.map((vid) => {
                const v = board.vertices[vid];
                return (
                  <g
                    key={`q-set-${vid}`}
                    transform={`translate(${v.x}, ${v.y})`}
                    className="cursor-pointer quick-slot"
                    onClick={() => onQuickBuild('settlement', vid)}
                  >
                    <circle r="18" fill="transparent" />
                    <polygon
                      points="0,-13 11,-4 11,10 -11,10 -11,-4"
                      fill={myColorHex.fill}
                      stroke="#fbbf24"
                      strokeWidth="2.2"
                    />
                  </g>
                );
              })}

            {highlightVertices.length === 0 &&
              quickCityVertices.map((vid) => {
                const v = board.vertices[vid];
                return (
                  <g
                    key={`q-city-${vid}`}
                    transform={`translate(${v.x}, ${v.y})`}
                    className="cursor-pointer quick-slot"
                    onClick={() => onQuickBuild('city', vid)}
                  >
                    <circle r="18" fill="transparent" />
                    <circle r="14" fill="rgba(251, 191, 36, 0.25)" stroke="#fbbf24" strokeWidth="2.4" strokeDasharray="4 3" />
                  </g>
                );
              })}

            {/* Explicit highlighted vertex targets */}
            {highlightVertices.map((vid) => {
              const v = board.vertices[vid];
              return (
                <g key={`v-hi-${vid}`} transform={`translate(${v.x}, ${v.y})`} className="cursor-pointer" onClick={() => onVertexClick(vid)}>
                  <circle r="19" fill="transparent" />
                  <circle
                    r="11"
                    fill="rgba(251, 191, 36, 0.4)"
                    stroke="#fde047"
                    strokeWidth="2.8"
                    className="pulse-target"
                  />
                </g>
              );
            })}

            {/* Robber pawn */}
            {robberHex && (
              <g
                transform={`translate(${robberHex.x + (robberHex.numberToken ? 25 : 0)}, ${robberHex.y - (robberHex.numberToken ? 17 : 0)})`}
                pointerEvents="none"
                filter="url(#piece-shadow)"
              >
                <ellipse cx="0" cy="14" rx="11.5" ry="4.5" fill="rgba(0,0,0,0.5)" />
                <path d="M-9.5,13 C-9.5,1 -6,-4 0,-4 C6,-4 9.5,1 9.5,13 Z" fill="#0f172a" stroke="#f8fafc" strokeWidth="2" />
                <circle cx="0" cy="-10" r="6.8" fill="#0f172a" stroke="#f8fafc" strokeWidth="2" />
              </g>
            )}
          </svg>
        </div>

        {/* Zoom Controls */}
        <div className="absolute bottom-3 right-3 flex items-center gap-1 p-1 rounded-xl bg-slate-950/75 border border-white/10 backdrop-blur-sm">
          <button
            onClick={() =>
              setZoom((z) => {
                const next = Math.max(1, Math.round((z - 0.25) * 100) / 100);
                if (next === 1) setPan({ x: 0, y: 0 });
                return next;
              })
            }
            className="w-7 h-7 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-200 font-bold text-sm btn-tactile"
            title="Отдалить"
          >
            -
          </button>
          <button
            onClick={() => {
              setZoom(1);
              setPan({ x: 0, y: 0 });
            }}
            className="px-2 h-7 rounded-lg text-[11px] font-semibold text-slate-300 hover:text-white tabular-nums"
            title="Сбросить масштаб"
          >
            {Math.round(zoom * 100)}%
          </button>
          <button
            onClick={() => setZoom((z) => Math.min(2.6, Math.round((z + 0.25) * 100) / 100))}
            className="w-7 h-7 rounded-lg bg-slate-800/80 hover:bg-slate-700 text-slate-200 font-bold text-sm btn-tactile"
            title="Приблизить"
          >
            +
          </button>
        </div>
      </div>
    );
  },
);
