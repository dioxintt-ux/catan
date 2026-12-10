import { Board, BoardMode, Edge, Hex, Port, Resource, Terrain, Vertex } from './types.js';
import { defaultCryptoRng, RngProvider, shuffleArray } from './dice.js';

const HEX_SIZE = 60;
const SQRT3 = Math.sqrt(3);

/** Pointy-top axial (q, r) to pixel (x, y) */
function axialToPixel(q: number, r: number): { x: number; y: number } {
  const x = HEX_SIZE * (SQRT3 * q + (SQRT3 / 2) * r);
  const y = HEX_SIZE * (1.5 * r);
  return { x, y };
}

/** Generate standard 19-hex (4p) axial coordinates: radius 2 */
function get4pCoords(): Array<[number, number]> {
  const coords: Array<[number, number]> = [];
  for (let r = -2; r <= 2; r++) {
    const q1 = Math.max(-2, -r - 2);
    const q2 = Math.min(2, -r + 2);
    for (let q = q1; q <= q2; q++) {
      coords.push([q, r]);
    }
  }
  return coords; // 19 hexes
}

/**
 * Standard Catan 5-6 player extension board: 30 hexes
 * Rows from r=-3 to r=3 with widths: 3, 4, 5, 6, 5, 4, 3
 */
function get6pCoords(): Array<[number, number]> {
  const rows: Array<{ r: number; qStart: number; count: number }> = [
    { r: -3, qStart: 0, count: 3 },
    { r: -2, qStart: -1, count: 4 },
    { r: -1, qStart: -2, count: 5 },
    { r: 0, qStart: -3, count: 6 },
    { r: 1, qStart: -3, count: 5 },
    { r: 2, qStart: -3, count: 4 },
    { r: 3, qStart: -3, count: 3 },
  ];
  const coords: Array<[number, number]> = [];
  for (const row of rows) {
    for (let i = 0; i < row.count; i++) {
      coords.push([row.qStart + i, row.r]);
    }
  }
  return coords; // 30 hexes
}

const TERRAINS_4P: Terrain[] = [
  'wood', 'wood', 'wood', 'wood',
  'sheep', 'sheep', 'sheep', 'sheep',
  'wheat', 'wheat', 'wheat', 'wheat',
  'brick', 'brick', 'brick',
  'ore', 'ore', 'ore',
  'desert',
];

const NUMBERS_4P: number[] = [
  2, 3, 3, 4, 4, 5, 5, 6, 6, 8, 8, 9, 9, 10, 10, 11, 11, 12,
];

const PORTS_4P: Array<Resource | 'any'> = [
  'any', 'any', 'any', 'any',
  'wood', 'brick', 'sheep', 'wheat', 'ore',
];

const TERRAINS_6P: Terrain[] = [
  'wood', 'wood', 'wood', 'wood', 'wood', 'wood',
  'sheep', 'sheep', 'sheep', 'sheep', 'sheep', 'sheep',
  'wheat', 'wheat', 'wheat', 'wheat', 'wheat', 'wheat',
  'brick', 'brick', 'brick', 'brick', 'brick',
  'ore', 'ore', 'ore', 'ore', 'ore',
  'desert', 'desert',
];

const NUMBERS_6P: number[] = [
  2, 2, 3, 3, 3, 4, 4, 4, 5, 5, 5, 6, 6, 6,
  8, 8, 8, 9, 9, 9, 10, 10, 10, 11, 11, 11, 12, 12,
];

const PORTS_6P: Array<Resource | 'any'> = [
  'any', 'any', 'any', 'any', 'any',
  'wood', 'brick', 'sheep', 'sheep', 'wheat', 'ore',
];

function hexNeighbors(q: number, r: number): Array<[number, number]> {
  return [
    [q + 1, r],
    [q - 1, r],
    [q, r + 1],
    [q, r - 1],
    [q + 1, r - 1],
    [q - 1, r + 1],
  ];
}

function hasAdjacentRedNumbers(hexes: Hex[]): boolean {
  const byCoord = new Map<string, Hex>();
  for (const h of hexes) byCoord.set(`${h.q},${h.r}`, h);
  for (const h of hexes) {
    if (h.numberToken !== 6 && h.numberToken !== 8) continue;
    for (const [nq, nr] of hexNeighbors(h.q, h.r)) {
      const nb = byCoord.get(`${nq},${nr}`);
      if (nb && (nb.numberToken === 6 || nb.numberToken === 8)) {
        return true;
      }
    }
  }
  return false;
}

export function generateBoard(mode: BoardMode, rng: RngProvider = defaultCryptoRng): Board {
  const coords = mode === '6p' ? get6pCoords() : get4pCoords();
  const terrainPool = mode === '6p' ? TERRAINS_6P : TERRAINS_4P;
  const numberPool = mode === '6p' ? NUMBERS_6P : NUMBERS_4P;
  const portPool = mode === '6p' ? PORTS_6P : PORTS_4P;

  const terrains = shuffleArray(terrainPool, rng);

  // Build hexes and assign number tokens without adjacent 6/8
  let hexes: Hex[] = [];
  for (let attempt = 0; attempt < 200; attempt++) {
    const shuffledNums = shuffleArray(numberPool, rng);
    let numIdx = 0;
    hexes = coords.map(([q, r], id) => {
      const { x, y } = axialToPixel(q, r);
      const terrain = terrains[id];
      const numberToken = terrain === 'desert' ? null : shuffledNums[numIdx++];
      return {
        id,
        q,
        r,
        x,
        y,
        terrain,
        numberToken,
        vertexIds: [],
        edgeIds: [],
      };
    });
    if (!hasAdjacentRedNumbers(hexes)) break;
  }

  // Deduplicate vertices & edges from pointy-top hex corners
  const vertexByKey = new Map<string, Vertex>();
  const vertices: Vertex[] = [];
  const edgeByKey = new Map<string, Edge>();
  const edges: Edge[] = [];

  const getOrCreateVertex = (x: number, y: number): Vertex => {
    const key = `${Math.round(x * 10)},${Math.round(y * 10)}`;
    const existing = vertexByKey.get(key);
    if (existing) return existing;
    const v: Vertex = {
      id: vertices.length,
      x: Math.round(x * 100) / 100,
      y: Math.round(y * 100) / 100,
      hexIds: [],
      edgeIds: [],
      adjacentVertexIds: [],
      portId: null,
      building: null,
    };
    vertices.push(v);
    vertexByKey.set(key, v);
    return v;
  };

  const getOrCreateEdge = (vA: Vertex, vB: Vertex): Edge => {
    const a = Math.min(vA.id, vB.id);
    const b = Math.max(vA.id, vB.id);
    const key = `${a}-${b}`;
    const existing = edgeByKey.get(key);
    if (existing) return existing;
    const e: Edge = {
      id: edges.length,
      vertexIds: [a, b],
      hexIds: [],
      roadPlayerId: null,
    };
    edges.push(e);
    edgeByKey.set(key, e);
    vA.edgeIds.push(e.id);
    vB.edgeIds.push(e.id);
    if (!vA.adjacentVertexIds.includes(vB.id)) vA.adjacentVertexIds.push(vB.id);
    if (!vB.adjacentVertexIds.includes(vA.id)) vB.adjacentVertexIds.push(vA.id);
    return e;
  };

  for (const hex of hexes) {
    const corners: Vertex[] = [];
    for (let i = 0; i < 6; i++) {
      // Pointy-top corners start at -30 deg (or +30 deg); 60*i - 30 puts top vertex at -90 deg
      const angleRad = ((60 * i - 30) * Math.PI) / 180;
      const cx = hex.x + HEX_SIZE * Math.cos(angleRad);
      const cy = hex.y + HEX_SIZE * Math.sin(angleRad);
      const v = getOrCreateVertex(cx, cy);
      if (!v.hexIds.includes(hex.id)) v.hexIds.push(hex.id);
      corners.push(v);
    }
    hex.vertexIds = corners.map((v) => v.id);
    for (let i = 0; i < 6; i++) {
      const e = getOrCreateEdge(corners[i], corners[(i + 1) % 6]);
      if (!e.hexIds.includes(hex.id)) e.hexIds.push(hex.id);
      hex.edgeIds.push(e.id);
    }
  }

  // Place ports evenly around the outer coastal perimeter
  const centerX = hexes.reduce((s, h) => s + h.x, 0) / hexes.length;
  const centerY = hexes.reduce((s, h) => s + h.y, 0) / hexes.length;

  const coastalEdges = edges
    .filter((e) => e.hexIds.length === 1)
    .map((e) => {
      const v1 = vertices[e.vertexIds[0]];
      const v2 = vertices[e.vertexIds[1]];
      const mx = (v1.x + v2.x) / 2;
      const my = (v1.y + v2.y) / 2;
      const angle = Math.atan2(my - centerY, mx - centerX);
      return { edge: e, mx, my, angle };
    })
    .sort((a, b) => a.angle - b.angle);

  const shuffledPorts = shuffleArray(portPool, rng);
  const ports: Port[] = [];
  const step = coastalEdges.length / shuffledPorts.length;
  const usedVertices = new Set<number>();

  for (let i = 0; i < shuffledPorts.length; i++) {
    let idx = Math.floor(i * step) % coastalEdges.length;
    // Avoid sharing a vertex with an already placed port
    for (let shift = 0; shift < coastalEdges.length; shift++) {
      const candidate = coastalEdges[(idx + shift) % coastalEdges.length];
      const [va, vb] = candidate.edge.vertexIds;
      if (!usedVertices.has(va) && !usedVertices.has(vb)) {
        idx = (idx + shift) % coastalEdges.length;
        break;
      }
    }
    const chosen = coastalEdges[idx];
    const [va, vb] = chosen.edge.vertexIds;
    usedVertices.add(va);
    usedVertices.add(vb);

    // Push port badge outward from the hex center
    const ownerHex = hexes[chosen.edge.hexIds[0]];
    const dx = chosen.mx - ownerHex.x;
    const dy = chosen.my - ownerHex.y;
    const len = Math.hypot(dx, dy) || 1;
    const px = Math.round((chosen.mx + (dx / len) * 34) * 100) / 100;
    const py = Math.round((chosen.my + (dy / len) * 34) * 100) / 100;

    const port: Port = {
      id: ports.length,
      edgeId: chosen.edge.id,
      vertexIds: [va, vb],
      kind: shuffledPorts[i],
      x: px,
      y: py,
      angle: Math.atan2(dy, dx),
    };
    ports.push(port);
    vertices[va].portId = port.id;
    vertices[vb].portId = port.id;
  }

  const desertHex = hexes.find((h) => h.terrain === 'desert') ?? hexes[0];

  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const v of vertices) {
    if (v.x < minX) minX = v.x;
    if (v.x > maxX) maxX = v.x;
    if (v.y < minY) minY = v.y;
    if (v.y > maxY) maxY = v.y;
  }
  for (const p of ports) {
    if (p.x - 24 < minX) minX = p.x - 24;
    if (p.x + 24 > maxX) maxX = p.x + 24;
    if (p.y - 24 < minY) minY = p.y - 24;
    if (p.y + 24 > maxY) maxY = p.y + 24;
  }

  return {
    mode,
    hexes,
    vertices,
    edges,
    ports,
    robberHexId: desertHex.id,
    bounds: {
      minX: Math.floor(minX - 24),
      maxX: Math.ceil(maxX + 24),
      minY: Math.floor(minY - 24),
      maxY: Math.ceil(maxY + 24),
    },
  };
}
