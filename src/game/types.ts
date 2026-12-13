export type FactionId = 'neutral' | 'player' | 'moretti' | 'omalley' | 'kovacs' | 'police';

export type SpecialtyId = 'capo' | 'muscle' | 'hitman' | 'driver' | 'bomber' | 'fixer';

export type WeaponId = 'fists' | 'revolver' | 'shotgun' | 'thompson';

export type VehicleId = 'foot' | 'sedan' | 'armored';

export type RacketType =
  | 'none'
  | 'protection'
  | 'speakeasy'
  | 'gambling'
  | 'distillery'
  | 'safehouse';

export type BuildingKind =
  | 'hq'
  | 'police'
  | 'grocery'
  | 'butcher'
  | 'laundry'
  | 'barber'
  | 'cafe'
  | 'garage'
  | 'warehouse'
  | 'hotel'
  | 'theater'
  | 'bank'
  | 'tailor'
  | 'park';

export type OrderType =
  | 'move'
  | 'extort'
  | 'assault'
  | 'driveby'
  | 'bomb'
  | 'guard'
  | 'bribe'
  | 'heal';

export type GangsterStatus =
  | 'idle'
  | 'moving'
  | 'working'
  | 'fighting'
  | 'guarding'
  | 'healing'
  | 'jailed';

export type ScenarioId = 'verona' | 'docks' | 'midtown' | 'sandbox';

export interface GridPoint {
  x: number;
  y: number;
}

export interface Tile {
  x: number;
  y: number;
  kind: 'road' | 'building' | 'park';
  buildingId?: string;
  roadMask: number; // bitmask: 1=N, 2=E, 4=S, 8=W
}

export interface Building {
  id: string;
  name: string;
  kind: BuildingKind;
  x: number;
  y: number;
  owner: FactionId;
  racket: RacketType;
  hp: number;
  maxHp: number;
  securityLevel: number; // 0..3
  baseIncome: number;
  height: number; // visual isometric extrusion height (1..3.2)
  styleVariant: number; // 0..3 brick/limestone palette
  raidedUntilDay: number; // if > totalDays, shut down temporarily by police
  burningTimer: number; // seconds left of burning visual
  guardIds: string[];
  streetTile: GridPoint; // adjacent street tile for units to approach
}

export interface GangsterStats {
  combat: number; // 1..10
  intimidation: number; // 1..10
  stealth: number; // 1..10
  driving: number; // 1..10
}

export interface GangsterOrder {
  type: OrderType;
  targetBuildingId: string;
  targetTile: GridPoint;
  progress: number; // 0..1 when working on site
  duration: number; // seconds to complete once arrived
}

export interface Gangster {
  id: string;
  name: string;
  nickname: string;
  faction: FactionId;
  specialty: SpecialtyId;
  stats: GangsterStats;
  hp: number;
  maxHp: number;
  weapon: WeaponId;
  vehicle: VehicleId;
  salary: number;
  xp: number;
  level: number;
  status: GangsterStatus;
  x: number; // continuous grid coords
  y: number;
  facing: number; // radians
  path: GridPoint[];
  order: GangsterOrder | null;
  guardingBuildingId: string | null;
  jailDaysLeft: number;
  combatCooldown: number;
}

export interface RecruitCandidate {
  id: string;
  name: string;
  nickname: string;
  specialty: SpecialtyId;
  stats: GangsterStats;
  hireCost: number;
  salary: number;
  weapon: WeaponId;
}

export interface PolicePatrol {
  id: string;
  x: number;
  y: number;
  facing: number;
  path: GridPoint[];
  targetBuildingId: string | null;
  mode: 'patrol' | 'raid';
  sirenOn: boolean;
  raidTimer: number;
}

export interface RivalAIState {
  faction: FactionId;
  cash: number;
  decisionTimer: number;
  aggression: number; // 0.3..1.0
  eliminated: boolean;
}

export interface VisualEffect {
  id: string;
  kind: 'muzzle' | 'explosion' | 'smoke' | 'spark' | 'siren_ring' | 'takeover';
  x: number;
  y: number;
  tx?: number;
  ty?: number;
  age: number;
  duration: number;
  color: string;
}

export interface FloatingText {
  id: string;
  x: number;
  y: number;
  text: string;
  color: string;
  age: number;
  duration: number;
}

export interface LogEntry {
  id: string;
  day: number;
  week: number;
  text: string;
  tone: 'info' | 'good' | 'warn' | 'danger';
  focusX?: number;
  focusY?: number;
}

export interface NewsBanner {
  id: string;
  headline: string;
  subtext: string;
  day: number;
}

export interface ScenarioConfig {
  id: ScenarioId;
  chapter: string;
  title: string;
  subtitle: string;
  description: string;
  gridSize: number;
  startingCash: number;
  rivals: FactionId[];
  rivalAggression: number;
  policeIntensity: number;
  winControlRatio: number; // e.g. 0.55 of non-police/non-park buildings
  seed: number;
}

export interface GameState {
  version: number;
  scenarioId: ScenarioId;
  seed: number;
  gridSize: number;
  tiles: Tile[][];
  buildings: Building[];
  gangsters: Gangster[];
  recruits: RecruitCandidate[];
  patrols: PolicePatrol[];
  rivals: RivalAIState[];
  cash: number;
  heat: number; // 0..100
  respect: number; // 0..100
  week: number;
  dayOfWeek: number; // 0 (Lun) .. 6 (Dim)
  dayProgress: number; // 0..1
  totalDays: number;
  speed: 0 | 1 | 2;
  selectedBuildingId: string | null;
  selectedGangsterId: string | null;
  activeNews: NewsBanner | null;
  logs: LogEntry[];
  effects: VisualEffect[];
  floatingTexts: FloatingText[];
  status: 'playing' | 'victory' | 'defeat';
  statusReason: string;
  stats: {
    buildingsTaken: number;
    rivalsEliminated: number;
    totalEarned: number;
    raidsSurvived: number;
  };
  weatherRain: boolean;
}
