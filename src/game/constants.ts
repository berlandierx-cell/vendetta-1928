import type {
  BuildingKind,
  FactionId,
  RacketType,
  ScenarioConfig,
  ScenarioId,
  SpecialtyId,
  VehicleId,
  WeaponId,
} from './types';

export const DAY_NAMES = ['Lun', 'Mar', 'Mer', 'Jeu', 'Ven', 'Sam', 'Dim'];
export const DAY_DURATION_SECONDS = 14; // 1 in-game day = 14s at 1x speed (~98s per week)

export interface FactionMeta {
  id: FactionId;
  name: string;
  shortName: string;
  color: string;
  roofColor: string;
  badgeText: string;
}

export const FACTIONS: Record<FactionId, FactionMeta> = {
  neutral: {
    id: 'neutral',
    name: 'Indépendant',
    shortName: 'Neutre',
    color: '#7a756c',
    roofColor: '#4a4640',
    badgeText: 'IND',
  },
  player: {
    id: 'player',
    name: 'Famille Bellini',
    shortName: 'Bellini',
    color: '#d9a84e',
    roofColor: '#b5842e',
    badgeText: 'VOUS',
  },
  moretti: {
    id: 'moretti',
    name: 'Clan Moretti',
    shortName: 'Moretti',
    color: '#c74040',
    roofColor: '#962b2b',
    badgeText: 'MOR',
  },
  omalley: {
    id: 'omalley',
    name: "Syndicat O'Malley",
    shortName: "O'Malley",
    color: '#3c8f7d',
    roofColor: '#28695b',
    badgeText: 'OMA',
  },
  kovacs: {
    id: 'kovacs',
    name: 'Cartel Kovacs',
    shortName: 'Kovacs',
    color: '#c96b30',
    roofColor: '#944a1c',
    badgeText: 'KOV',
  },
  police: {
    id: 'police',
    name: 'Police de Temperance',
    shortName: 'Police',
    color: '#467ab8',
    roofColor: '#2f5685',
    badgeText: 'POL',
  },
};

export interface SpecialtyMeta {
  id: SpecialtyId;
  name: string;
  icon: string;
  desc: string;
  hireCost: number;
  salary: number;
  baseStats: { combat: number; intimidation: number; stealth: number; driving: number };
}

export const SPECIALTIES: Record<SpecialtyId, SpecialtyMeta> = {
  capo: {
    id: 'capo',
    name: 'Capo',
    icon: '♛',
    desc: 'Chef tactique polyvalent, inspire le respect dans tout le quartier.',
    hireCost: 0,
    salary: 120,
    baseStats: { combat: 6, intimidation: 7, stealth: 6, driving: 6 },
  },
  muscle: {
    id: 'muscle',
    name: 'Homme de main',
    icon: '✊',
    desc: 'Idéal pour le racket, la prise de commerces et la garde.',
    hireCost: 420,
    salary: 95,
    baseStats: { combat: 5, intimidation: 7, stealth: 4, driving: 4 },
  },
  hitman: {
    id: 'hitman',
    name: 'Tueur',
    icon: '⌖',
    desc: 'Spécialiste des fusillades, assauts armés et éliminations.',
    hireCost: 720,
    salary: 165,
    baseStats: { combat: 9, intimidation: 6, stealth: 6, driving: 4 },
  },
  driver: {
    id: 'driver',
    name: 'Chauffeur',
    icon: '◉',
    desc: 'Ultra rapide en voiture, redoutable en drive-by et repli éclair.',
    hireCost: 560,
    salary: 125,
    baseStats: { combat: 5, intimidation: 4, stealth: 6, driving: 9 },
  },
  bomber: {
    id: 'bomber',
    name: 'Artificier',
    icon: '✹',
    desc: 'Dévaste les commerces rivaux par incendie criminel ou dynamite.',
    hireCost: 760,
    salary: 175,
    baseStats: { combat: 6, intimidation: 8, stealth: 5, driving: 4 },
  },
  fixer: {
    id: 'fixer',
    name: 'Intimidateur',
    icon: '❖',
    desc: 'Soudoie la police avec efficacité et retourne vite les commerçants.',
    hireCost: 600,
    salary: 140,
    baseStats: { combat: 4, intimidation: 8, stealth: 8, driving: 5 },
  },
};

export interface WeaponMeta {
  id: WeaponId;
  name: string;
  shortName: string;
  cost: number;
  damageBonus: number;
  heatBonus: number;
  desc: string;
}

export const WEAPONS: Record<WeaponId, WeaponMeta> = {
  fists: {
    id: 'fists',
    name: 'Poing américain',
    shortName: 'Poings',
    cost: 0,
    damageBonus: 0,
    heatBonus: 0,
    desc: 'Discret mais faible en fusillade.',
  },
  revolver: {
    id: 'revolver',
    name: 'Revolver .38',
    shortName: '.38',
    cost: 220,
    damageBonus: 4,
    heatBonus: 3,
    desc: 'Arme de poing fiable et peu encombrante.',
  },
  shotgun: {
    id: 'shotgun',
    name: 'Fusil à pompe',
    shortName: 'Pompe',
    cost: 460,
    damageBonus: 8,
    heatBonus: 6,
    desc: 'Dévastateur en assaut rapproché et défense.',
  },
  thompson: {
    id: 'thompson',
    name: 'Mitraillette Thompson',
    shortName: 'Thompson',
    cost: 820,
    damageBonus: 13,
    heatBonus: 10,
    desc: 'La reine des rues de 1928. Feu nourri dévastateur.',
  },
};

export interface VehicleMeta {
  id: VehicleId;
  name: string;
  shortName: string;
  cost: number;
  speedMult: number;
  armorBonus: number;
  desc: string;
}

export const VEHICLES: Record<VehicleId, VehicleMeta> = {
  foot: {
    id: 'foot',
    name: 'À pied',
    shortName: 'À pied',
    cost: 0,
    speedMult: 1.0,
    armorBonus: 0,
    desc: 'Lent mais discret dans les ruelles.',
  },
  sedan: {
    id: 'sedan',
    name: 'Berline 1926',
    shortName: 'Berline',
    cost: 520,
    speedMult: 1.85,
    armorBonus: 15,
    desc: 'Rapide sur avenue, autorise les drive-bys.',
  },
  armored: {
    id: 'armored',
    name: 'Coupé Blindé',
    shortName: 'Blindé',
    cost: 1050,
    speedMult: 1.65,
    armorBonus: 40,
    desc: 'Carrosserie renforcée pour assauts et drive-bys lourds.',
  },
};

export interface RacketMeta {
  id: RacketType;
  name: string;
  shortName: string;
  icon: string;
  cost: number;
  weeklyIncome: number;
  weeklyHeat: number;
  defenseBonus: number;
  desc: string;
}

export const RACKETS: Record<RacketType, RacketMeta> = {
  none: {
    id: 'none',
    name: 'Aucun',
    shortName: 'Façade',
    icon: '—',
    cost: 0,
    weeklyIncome: 0,
    weeklyHeat: 0,
    defenseBonus: 0,
    desc: 'Commerce sans activité clandestine.',
  },
  protection: {
    id: 'protection',
    name: 'Racket de protection',
    shortName: 'Racket',
    icon: '$',
    cost: 150,
    weeklyIncome: 190,
    weeklyHeat: 1,
    defenseBonus: 4,
    desc: 'Revenu modeste mais très discret face à la police.',
  },
  speakeasy: {
    id: 'speakeasy',
    name: 'Speakeasy clandestin',
    shortName: 'Speakeasy',
    icon: '🍸',
    cost: 480,
    weeklyIncome: 420,
    weeklyHeat: 4,
    defenseBonus: 6,
    desc: 'Bar secret très rentable derrière la façade légale.',
  },
  gambling: {
    id: 'gambling',
    name: 'Tripot & Paris',
    shortName: 'Tripot',
    icon: '♠',
    cost: 760,
    weeklyIncome: 640,
    weeklyHeat: 6,
    defenseBonus: 8,
    desc: 'Gros profits hebdomadaires, convoité par les rivaux.',
  },
  distillery: {
    id: 'distillery',
    name: 'Distillerie illégale',
    shortName: 'Distillerie',
    icon: '⚗',
    cost: 1080,
    weeklyIncome: 920,
    weeklyHeat: 10,
    defenseBonus: 10,
    desc: 'Or liquide de la Prohibition. Forte pression policière.',
  },
  safehouse: {
    id: 'safehouse',
    name: 'Planque fortifiée',
    shortName: 'Planque',
    icon: '⛨',
    cost: 520,
    weeklyIncome: 60,
    weeklyHeat: -3,
    defenseBonus: 26,
    desc: 'Soigne vite vos hommes, réduit le Heat et blinde le bloc.',
  },
};

export interface BuildingKindMeta {
  kind: BuildingKind;
  label: string;
  baseIncome: number;
  maxHp: number;
  buyCost: number;
  heightRange: [number, number];
}

export const BUILDING_KINDS: Record<BuildingKind, BuildingKindMeta> = {
  hq: { kind: 'hq', label: 'Quartier Général', baseIncome: 220, maxHp: 240, buyCost: 0, heightRange: [2.4, 2.8] },
  police: { kind: 'police', label: 'Commissariat', baseIncome: 0, maxHp: 300, buyCost: 0, heightRange: [2.2, 2.5] },
  grocery: { kind: 'grocery', label: 'Épicerie', baseIncome: 95, maxHp: 90, buyCost: 680, heightRange: [1.1, 1.4] },
  butcher: { kind: 'butcher', label: 'Boucherie', baseIncome: 105, maxHp: 95, buyCost: 740, heightRange: [1.1, 1.4] },
  laundry: { kind: 'laundry', label: 'Blanchisserie', baseIncome: 115, maxHp: 90, buyCost: 780, heightRange: [1.2, 1.5] },
  barber: { kind: 'barber', label: 'Salon de coiffure', baseIncome: 100, maxHp: 85, buyCost: 700, heightRange: [1.1, 1.4] },
  cafe: { kind: 'cafe', label: 'Café de quartier', baseIncome: 130, maxHp: 100, buyCost: 860, heightRange: [1.3, 1.6] },
  tailor: { kind: 'tailor', label: 'Tailleur', baseIncome: 120, maxHp: 95, buyCost: 820, heightRange: [1.2, 1.6] },
  garage: { kind: 'garage', label: 'Garage auto', baseIncome: 145, maxHp: 115, buyCost: 960, heightRange: [1.1, 1.3] },
  warehouse: { kind: 'warehouse', label: 'Entrepôt', baseIncome: 165, maxHp: 130, buyCost: 1120, heightRange: [1.5, 1.9] },
  hotel: { kind: 'hotel', label: 'Hôtel Art Déco', baseIncome: 195, maxHp: 145, buyCost: 1380, heightRange: [2.2, 2.9] },
  theater: { kind: 'theater', label: 'Théâtre & Jazz', baseIncome: 185, maxHp: 135, buyCost: 1280, heightRange: [1.8, 2.3] },
  bank: { kind: 'bank', label: 'Banque locale', baseIncome: 240, maxHp: 170, buyCost: 1750, heightRange: [2.0, 2.5] },
  park: { kind: 'park', label: 'Square municipal', baseIncome: 0, maxHp: 999, buyCost: 0, heightRange: [0.2, 0.2] },
};

export const SCENARIOS: Record<ScenarioId, ScenarioConfig> = {
  verona: {
    id: 'verona',
    chapter: 'Chapitre I',
    title: 'Little Verona',
    subtitle: 'La Vendetta commence',
    description:
      'Votre père a été abattu par le Clan Moretti. Reprenez les commerces de Little Verona, montez votre équipe et écrasez leur QG.',
    gridSize: 10,
    startingCash: 2400,
    rivals: ['moretti'],
    rivalAggression: 0.42,
    policeIntensity: 0.45,
    winControlRatio: 0.58,
    seed: 192801,
  },
  docks: {
    id: 'docks',
    chapter: 'Chapitre II',
    title: 'Docks de Temperance',
    subtitle: 'Alcool & Contrebande',
    description:
      "Le Syndicat O'Malley contrôle le port tandis que les Moretti tiennent les entrepôts. Prenez le contrôle du trafic de whisky.",
    gridSize: 11,
    startingCash: 2900,
    rivals: ['moretti', 'omalley'],
    rivalAggression: 0.58,
    policeIntensity: 0.58,
    winControlRatio: 0.55,
    seed: 192802,
  },
  midtown: {
    id: 'midtown',
    chapter: 'Chapitre III',
    title: 'Midtown & Broadway',
    subtitle: 'Jeux, Jazz & Corruption',
    description:
      'Hôtels luxueux, tripots clandestins et police omniprésente. Combinez pots-de-vin, tueurs et artificiers pour dominer le centre-ville.',
    gridSize: 12,
    startingCash: 3400,
    rivals: ['moretti', 'omalley'],
    rivalAggression: 0.72,
    policeIntensity: 0.75,
    winControlRatio: 0.55,
    seed: 192803,
  },
  sandbox: {
    id: 'sandbox',
    chapter: 'Mode Libre',
    title: 'Temperance City',
    subtitle: 'Guerre totale à 4 familles',
    description:
      'Grande métropole de la Prohibition disputée par 3 syndicats rivaux. Bâtissez un empire mafieux sans aucune limite.',
    gridSize: 13,
    startingCash: 3800,
    rivals: ['moretti', 'omalley', 'kovacs'],
    rivalAggression: 0.65,
    policeIntensity: 0.65,
    winControlRatio: 0.6,
    seed: 192899,
  },
};

export const FIRST_NAMES = [
  'Marco', 'Sal', 'Eddie', 'Vito', 'Johnny', 'Frankie', 'Louie', 'Rocco',
  'Tommy', 'Alfonso', 'Danny', 'Bruno', 'Carlo', 'Pietro', 'Mickey', 'Tony',
  'Gino', 'Vincenzo', 'Sammy', 'Joey', 'Nicky', 'Artie', 'Leo', 'Matteo',
];

export const NICKNAMES = [
  'Rasoir', 'Piston', 'Allumette', 'Main-Froide', 'Borsalino', 'Six-Coups',
  'Sourire', 'Lame-Douce', 'Tromblon', 'Marteau', 'As-de-Pique', 'Fumée',
  'Casse-Dents', 'Velours', 'Chiffre', 'Éclair', 'Faucon', 'Plomb',
  'Cigare', 'Tête-Dure', 'Ombre', 'Boulon',
];

export const LAST_NAMES = [
  'Bellini', 'Russo', 'Callahan', 'Conti', 'Delgado', 'Sposito', 'Mancini',
  'Doyle', 'Ferraro', 'Lombardi', 'Costello', 'Rinaldi', 'Gallagher', 'Greco',
  'Santoro', 'Marchetti', 'Kowalski', 'De Luca', 'Valenti', 'Bianchi',
];

export const BUILDING_STREET_NAMES = [
  'Chez Luigi', 'Maison Rossi', 'Au Lion Doré', 'Comptoir Central', 'Maison Astor',
  'Chez Donato', 'Établ. Mercer', 'Palace Étoile', 'Atelier Vivaldi', 'Halle Saint-Luc',
  'Comptoir du Port', 'Club Éclipse', 'Maison Delacroix', 'Au Trèfle Noir', 'Galerie Rex',
  'Comptoir Lincoln', 'Chez Caruso', 'Maison Sterling', 'Café Monarque', 'Dépôt Nord',
  'Chez Antonelli', 'Hôtel Savoye', 'Maison Vermeer', 'Au Roi de Cœur', 'Entrepôt 14',
];
