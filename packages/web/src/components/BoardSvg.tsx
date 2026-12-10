import React, { useMemo } from 'react';
import type { Board, PlayerColor } from '@catan/engine';
import { PLAYER_COLOR_HEX, RESOURCE_META, TERRAIN_FILL } from '../icons';

const HEX_SIZE = 60;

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
      {/* Port piers connecting water badge to coastal vertices */}
      {board.ports.map((port) => {
        const v1 = board.vertices[port.vertexIds[0]];
        const v2 = board.vertices[port.vertexIds[1]];
        return (
          <g key={`pier-${port.id}`}>
            <line x1={port.x} y1={port.y} x2={v1.x} y2={v1.y} stroke="#d6b888" strokeWidth="3.5" strokeLinecap="round" opacity="0.7" />
            <line x1={port.x} y1={port.y} x2={v2.x} y2={v2.y} stroke="#d6b888" strokeWidth="3.5" strokeLinecap="round" opacity="0.7" />
          </g>
        );
      })}

      {/* Hex tiles */}
      {board.hexes.map((hex) => {
        const fill = TERRAIN_FILL[hex.terrain];
        const isRed = hex.numberToken === 6 || hex.numberToken === 8;
        const pips = hex.numberToken ? pipCount(hex.numberToken) : 0;
        return (
          <g key={`hex-${hex.id}`}>
            <polygon
              points={hexPoints(hex.x, hex.y, HEX_SIZE - 1.5)}
              fill={fill}
              stroke="#e9d8b4"
              strokeWidth="3"
              strokeLinejoin="round"
            />
            <polygon
              points={hexPoints(hex.x, hex.y, HEX_SIZE - 6.5)}
              fill="none"
              stroke="rgba(255,255,255,0.16)"
              strokeWidth="1.2"
              strokeLinejoin="round"
            />
            {hex.numberToken !== null && (
              <g transform={`translate(${hex.x}, ${hex.y})`}>
                <circle r="19" fill="#f7efde" stroke="#cbb892" strokeWidth="1.8" />
                <text
                  y="3"
                  textAnchor="middle"
                  fontSize="16"
                  fontWeight="800"
                  fill={isRed ? '#c82828' : '#1e293b'}
                  style={{ fontVariantNumeric: 'tabular-nums', userSelect: 'none' }}
                >
                  {hex.numberToken}
                </text>
                <g transform="translate(0, 11.5)">
                  {Array.from({ length: pips }).map((_, i) => {
                    const offset = (i - (pips - 1) / 2) * 4.4;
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

      {/* Port badges */}
      {board.ports.map((port) => {
        const label = port.kind === 'any' ? '3:1' : '2:1';
        const sub = port.kind === 'any' ? 'Любой' : RESOURCE_META[port.kind].short;
        const accent = port.kind === 'any' ? '#e2e8f0' : RESOURCE_META[port.kind].color;
        return (
          <g key={`port-${port.id}`} transform={`translate(${port.x}, ${port.y})`}>
            <circle r="19" fill="#13293d" stroke={accent} strokeWidth="2" />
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
  lastRollSum: number | null;
  highlightVertices: number[];
  highlightEdges: number[];
  highlightHexes: number[];
  onVertexClick: (vertexId: number) => void;
  onEdgeClick: (edgeId: number) => void;
  onHexClick: (hexId: number) => void;
}

export const BoardSvg: React.FC<BoardSvgProps> = React.memo(
  ({
    board,
    playerColors,
    lastRollSum,
    highlightVertices,
    highlightEdges,
    highlightHexes,
    onVertexClick,
    onEdgeClick,
    onHexClick,
  }) => {
    const viewBox = useMemo(() => {
      const { minX, maxX, minY, maxY } = board.bounds;
      return `${minX} ${minY} ${maxX - minX} ${maxY - minY}`;
    }, [board.bounds]);

    const robberHex = board.hexes[board.robberHexId];
    const highlightHexSet = useMemo(() => new Set(highlightHexes), [highlightHexes]);

    return (
      <svg
        viewBox={viewBox}
        className="w-full h-full max-h-full select-none touch-manipulation"
        preserveAspectRatio="xMidYMid meet"
      >
        <StaticBoardLayer board={board} />

        {/* Subtle ring on hexes matching the last dice roll */}
        {lastRollSum !== null &&
          lastRollSum !== 7 &&
          board.hexes.map((hex) =>
            hex.numberToken === lastRollSum && hex.id !== board.robberHexId ? (
              <polygon
                key={`roll-hi-${hex.id}`}
                points={hexPoints(hex.x, hex.y, HEX_SIZE - 4)}
                fill="rgba(251, 191, 36, 0.14)"
                stroke="#fbbf24"
                strokeWidth="3"
                pointerEvents="none"
              />
            ) : null,
          )}

        {/* Clickable hex targets for moving robber */}
        {highlightHexes.length > 0 &&
          board.hexes.map((hex) =>
            highlightHexSet.has(hex.id) ? (
              <polygon
                key={`rob-target-${hex.id}`}
                points={hexPoints(hex.x, hex.y, HEX_SIZE - 3)}
                fill="rgba(248, 113, 113, 0.18)"
                stroke="#f87171"
                strokeWidth="2.5"
                strokeDasharray="6 4"
                className="cursor-pointer hex-interactive"
                onClick={() => onHexClick(hex.id)}
              />
            ) : null,
          )}

        {/* Placed roads */}
        {board.edges.map((edge) => {
          if (!edge.roadPlayerId) return null;
          const v1 = board.vertices[edge.vertexIds[0]];
          const v2 = board.vertices[edge.vertexIds[1]];
          const c = PLAYER_COLOR_HEX[playerColors[edge.roadPlayerId] ?? 'white'];
          return (
            <g key={`road-${edge.id}`} pointerEvents="none">
              <line
                x1={v1.x}
                y1={v1.y}
                x2={v2.x}
                y2={v2.y}
                stroke={c.stroke}
                strokeWidth="10.5"
                strokeLinecap="round"
              />
              <line
                x1={v1.x}
                y1={v1.y}
                x2={v2.x}
                y2={v2.y}
                stroke={c.fill}
                strokeWidth="6.5"
                strokeLinecap="round"
              />
            </g>
          );
        })}

        {/* Clickable edge targets for road placement */}
        {highlightEdges.map((edgeId) => {
          const edge = board.edges[edgeId];
          const v1 = board.vertices[edge.vertexIds[0]];
          const v2 = board.vertices[edge.vertexIds[1]];
          return (
            <g
              key={`edge-hi-${edgeId}`}
              className="cursor-pointer"
              onClick={() => onEdgeClick(edgeId)}
            >
              <line
                x1={v1.x}
                y1={v1.y}
                x2={v2.x}
                y2={v2.y}
                stroke="transparent"
                strokeWidth="20"
              />
              <line
                x1={v1.x}
                y1={v1.y}
                x2={v2.x}
                y2={v2.y}
                stroke="#fbbf24"
                strokeWidth="6"
                strokeLinecap="round"
                className="pulse-target"
              />
            </g>
          );
        })}

        {/* Placed settlements & cities */}
        {board.vertices.map((v) => {
          if (!v.building) return null;
          const c = PLAYER_COLOR_HEX[playerColors[v.building.playerId] ?? 'white'];
          if (v.building.kind === 'settlement') {
            return (
              <g key={`b-${v.id}`} transform={`translate(${v.x}, ${v.y})`} pointerEvents="none">
                <polygon
                  points="0,-13 11,-4 11,10 -11,10 -11,-4"
                  fill={c.fill}
                  stroke={c.stroke}
                  strokeWidth="2.4"
                  strokeLinejoin="round"
                />
              </g>
            );
          }
          // City icon
          return (
            <g key={`b-${v.id}`} transform={`translate(${v.x}, ${v.y})`} pointerEvents="none">
              <polygon
                points="-13,11 -13,-4 -4,-4 -4,-13 4,-17 13,-11 13,11"
                fill={c.fill}
                stroke={c.stroke}
                strokeWidth="2.5"
                strokeLinejoin="round"
              />
              <circle cx="4" cy="-3" r="2.2" fill={c.stroke} />
            </g>
          );
        })}

        {/* Clickable vertex targets for settlement / city */}
        {highlightVertices.map((vid) => {
          const v = board.vertices[vid];
          return (
            <g
              key={`v-hi-${vid}`}
              transform={`translate(${v.x}, ${v.y})`}
              className="cursor-pointer"
              onClick={() => onVertexClick(vid)}
            >
              <circle r="18" fill="transparent" />
              <circle
                r="10.5"
                fill="rgba(251, 191, 36, 0.35)"
                stroke="#fbbf24"
                strokeWidth="2.8"
                className="pulse-target"
              />
            </g>
          );
        })}

        {/* Robber figure */}
        {robberHex && (
          <g
            transform={`translate(${robberHex.x + (robberHex.numberToken ? 24 : 0)}, ${robberHex.y - (robberHex.numberToken ? 16 : 0)})`}
            pointerEvents="none"
          >
            <ellipse cx="0" cy="14" rx="11" ry="4.5" fill="rgba(0,0,0,0.45)" />
            <path
              d="M-9,13 C-9,2 -6,-3 0,-3 C6,-3 9,2 9,13 Z"
              fill="#1e293b"
              stroke="#f8fafc"
              strokeWidth="1.8"
            />
            <circle cx="0" cy="-9" r="6.5" fill="#1e293b" stroke="#f8fafc" strokeWidth="1.8" />
          </g>
        )}
      </svg>
    );
  },
);
