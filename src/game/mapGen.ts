import { BUILDING_KINDS, BUILDING_STREET_NAMES, FACTIONS } from './constants';
import type { Building, BuildingKind, FactionId, GridPoint, ScenarioConfig, Tile } from './types';

export class SeededRNG {
  private s: number;
  constructor(seed: number) {
    this.s = seed >>> 0 || 1;
  }
  next(): number {
    // Mulberry32
    this.s = (this.s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(this.s ^ (this.s >>> 15), 1 | this.s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  int(min: number, max: number): number {
    return Math.floor(this.next() * (max - min + 1)) + min;
  }
  pick<T>(arr: T[]): T {
    return arr[Math.floor(this.next() * arr.length)];
  }
}

export interface GeneratedCity {
  tiles: Tile[][];
  buildings: Building[];
}

export function generateCity(scenario: ScenarioConfig): GeneratedCity {
  const n = scenario.gridSize;
  const rng = new SeededRNG(scenario.seed);

  const tiles: Tile[][] = [];
  for (let y = 0; y < n; y++) {
    const row: Tile[] = [];
    for (let x = 0; x < n; x++) {
      // Every 3rd row/col + outer perimeter forms a realistic 1920s avenue grid
      // Guarantees every 2x2 city block is completely bordered by avenues!
      const isRoad = x === 0 || y === 0 || x === n - 1 || y === n - 1 || x % 3 === 0 || y % 3 === 0;
      row.push({
        x,
        y,
        kind: isRoad ? 'road' : 'building',
        roadMask: 0,
      });
    }
    tiles.push(row);
  }

  // Compute road connectivity bitmask for crisp crosswalks & lane markings
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (tiles[y][x].kind !== 'road') continue;
      let mask = 0;
      if (y > 0 && tiles[y - 1][x].kind === 'road') mask |= 1;
      if (x < n - 1 && tiles[y][x + 1].kind === 'road') mask |= 2;
      if (y < n - 1 && tiles[y + 1][x].kind === 'road') mask |= 4;
      if (x > 0 && tiles[y][x - 1].kind === 'road') mask |= 8;
      tiles[y][x].roadMask = mask;
    }
  }

  // Collect all candidate building lots
  const lotCoords: GridPoint[] = [];
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      if (tiles[y][x].kind === 'building') {
        lotCoords.push({ x, y });
      }
    }
  }

  const findAdjacentRoad = (x: number, y: number): GridPoint => {
    const dirs = [
      { x: 0, y: 1 },
      { x: 1, y: 0 },
      { x: 0, y: -1 },
      { x: -1, y: 0 },
    ];
    for (const d of dirs) {
      const nx = x + d.x;
      const ny = y + d.y;
      if (nx >= 0 && nx < n && ny >= 0 && ny < n && tiles[ny][nx].kind === 'road') {
        return { x: nx, y: ny };
      }
    }
    return { x: Math.max(0, x - 1), y };
  };

  // Pick corner-most lots for Player HQ and Rival HQs
  const distSq = (a: GridPoint, b: GridPoint) => (a.x - b.x) ** 2 + (a.y - b.y) ** 2;
  const closestLot = (target: GridPoint, exclude: Set<string>): GridPoint => {
    let best = lotCoords[0];
    let bestD = Infinity;
    for (const p of lotCoords) {
      const key = `${p.x},${p.y}`;
      if (exclude.has(key)) continue;
      const d = distSq(p, target);
      if (d < bestD) {
        bestD = d;
        best = p;
      }
    }
    return best;
  };

  const reserved = new Set<string>();
  const keyOf = (p: GridPoint) => `${p.x},${p.y}`;

  // Player HQ near bottom-left
  const playerHQPos = closestLot({ x: 1, y: n - 2 }, reserved);
  reserved.add(keyOf(playerHQPos));

  // Rival HQs in other corners
  const rivalCorners: GridPoint[] = [
    { x: n - 2, y: 1 },
    { x: 1, y: 1 },
    { x: n - 2, y: n - 2 },
  ];
  const rivalHQMap = new Map<string, FactionId>();
  const rivalHQCoords = new Map<FactionId, GridPoint>();
  scenario.rivals.forEach((faction, idx) => {
    const pos = closestLot(rivalCorners[idx % rivalCorners.length], reserved);
    reserved.add(keyOf(pos));
    rivalHQMap.set(keyOf(pos), faction);
    rivalHQCoords.set(faction, pos);
  });

  // Police Precinct near center
  const center = { x: Math.floor(n / 2), y: Math.floor(n / 2) };
  const policePos = closestLot(center, reserved);
  reserved.add(keyOf(policePos));

  // 1 or 2 Parks for breathing room & visual landmarks
  const parkKeys = new Set<string>();
  const parkCount = n >= 12 ? 2 : 1;
  for (let i = 0; i < parkCount; i++) {
    const target = i === 0 ? { x: Math.floor(n * 0.45), y: Math.floor(n * 0.65) } : { x: Math.floor(n * 0.65), y: Math.floor(n * 0.35) };
    const pp = closestLot(target, reserved);
    reserved.add(keyOf(pp));
    parkKeys.add(keyOf(pp));
    tiles[pp.y][pp.x].kind = 'park';
  }

  // Commercial building kind pool weighted by scenario flavor
  const commercialPool: BuildingKind[] =
    scenario.id === 'docks'
      ? ['warehouse', 'warehouse', 'garage', 'cafe', 'grocery', 'butcher', 'laundry', 'barber', 'hotel', 'bank']
      : scenario.id === 'midtown'
        ? ['hotel', 'theater', 'bank', 'cafe', 'tailor', 'laundry', 'barber', 'garage', 'grocery', 'warehouse']
        : ['grocery', 'butcher', 'laundry', 'barber', 'cafe', 'tailor', 'garage', 'warehouse', 'hotel', 'theater', 'bank'];

  const buildings: Building[] = [];
  let bIdx = 1;

  for (const p of lotCoords) {
    const k = keyOf(p);
    if (parkKeys.has(k)) continue;

    let kind: BuildingKind = rng.pick(commercialPool);
    let owner: FactionId = 'neutral';
    let name = '';
    let racket: Building['racket'] = 'none';

    if (k === keyOf(playerHQPos)) {
      kind = 'hq';
      owner = 'player';
      name = `QG ${FACTIONS.player.name}`;
      racket = 'safehouse';
    } else if (rivalHQMap.has(k)) {
      kind = 'hq';
      owner = rivalHQMap.get(k)!;
      name = `QG ${FACTIONS[owner].name}`;
      racket = 'safehouse';
    } else if (k === keyOf(policePos)) {
      kind = 'police';
      owner = 'police';
      name = 'Commissariat Central';
    } else {
      const meta = BUILDING_KINDS[kind];
      const baseName = BUILDING_STREET_NAMES[(bIdx * 7 + rng.int(0, 5)) % BUILDING_STREET_NAMES.length];
      name = `${meta.label} — ${baseName}`;

      // Give player 1 adjacent starting racket, and each rival 1–2 adjacent starting rackets
      if (distSq(p, playerHQPos) <= 2) {
        owner = 'player';
        racket = 'protection';
      } else {
        for (const [rf, rPos] of rivalHQCoords.entries()) {
          if (distSq(p, rPos) <= 3 && rng.next() < 0.72) {
            owner = rf;
            racket = rng.next() < 0.5 ? 'protection' : 'speakeasy';
            break;
          }
        }
      }
    }

    const meta = BUILDING_KINDS[kind];
    const [hMin, hMax] = meta.heightRange;
    const height = +(hMin + rng.next() * (hMax - hMin)).toFixed(2);
    const id = `b_${bIdx++}`;

    const building: Building = {
      id,
      name,
      kind,
      x: p.x,
      y: p.y,
      owner,
      racket,
      hp: meta.maxHp,
      maxHp: meta.maxHp,
      securityLevel: kind === 'hq' ? 2 : owner !== 'neutral' && owner !== 'police' ? 1 : 0,
      baseIncome: meta.baseIncome,
      height,
      styleVariant: rng.int(0, 3),
      raidedUntilDay: -1,
      burningTimer: 0,
      guardIds: [],
      streetTile: findAdjacentRoad(p.x, p.y),
    };

    buildings.push(building);
    tiles[p.y][p.x].buildingId = id;
  }

  return { tiles, buildings };
}

/**
 * Shortest path along road tiles using BFS (fast & exact on 10x10..14x14 grids).
 */
export function findRoadPath(
  tiles: Tile[][],
  start: GridPoint,
  goal: GridPoint
): GridPoint[] {
  const n = tiles.length;
  const sx = Math.max(0, Math.min(n - 1, Math.round(start.x)));
  const sy = Math.max(0, Math.min(n - 1, Math.round(start.y)));
  const gx = Math.max(0, Math.min(n - 1, Math.round(goal.x)));
  const gy = Math.max(0, Math.min(n - 1, Math.round(goal.y)));

  if (sx === gx && sy === gy) return [{ x: gx, y: gy }];

  const visited = new Uint8Array(n * n);
  const parent = new Int32Array(n * n).fill(-1);
  const queue: number[] = [];

  const idx = (x: number, y: number) => y * n + x;
  const startIdx = idx(sx, sy);
  const goalIdx = idx(gx, gy);

  visited[startIdx] = 1;
  queue.push(startIdx);

  const dirs = [
    [0, -1],
    [1, 0],
    [0, 1],
    [-1, 0],
  ];

  let head = 0;
  let found = false;
  while (head < queue.length) {
    const cur = queue[head++];
    if (cur === goalIdx) {
      found = true;
      break;
    }
    const cx = cur % n;
    const cy = (cur - cx) / n;

    for (const [dx, dy] of dirs) {
      const nx = cx + dx;
      const ny = cy + dy;
      if (nx < 0 || nx >= n || ny < 0 || ny >= n) continue;
      const nIdx = idx(nx, ny);
      if (visited[nIdx]) continue;
      if (nIdx !== goalIdx && tiles[ny][nx].kind !== 'road') continue;
      visited[nIdx] = 1;
      parent[nIdx] = cur;
      queue.push(nIdx);
    }
  }

  if (!found) return [{ x: gx, y: gy }];

  const path: GridPoint[] = [];
  let cur = goalIdx;
  while (cur !== -1 && cur !== startIdx) {
    const cx = cur % n;
    const cy = (cur - cx) / n;
    path.push({ x: cx, y: cy });
    cur = parent[cur];
  }
  path.reverse();
  return path;
}
