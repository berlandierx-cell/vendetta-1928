import { noirAudio } from '../audio/sfx';
import {
  BUILDING_KINDS,
  DAY_DURATION_SECONDS,
  FACTIONS,
  FIRST_NAMES,
  LAST_NAMES,
  NICKNAMES,
  RACKETS,
  SCENARIOS,
  SPECIALTIES,
  VEHICLES,
  WEAPONS,
} from './constants';
import { findRoadPath, generateCity, SeededRNG } from './mapGen';
import type {
  Building,
  FactionId,
  GameState,
  Gangster,
  GridPoint,
  OrderType,
  PolicePatrol,
  RacketType,
  RecruitCandidate,
  ScenarioId,
  SpecialtyId,
  VehicleId,
  WeaponId,
} from './types';

export const SAVE_STORAGE_KEY = 'vendetta_1928_save_v1';
const STATE_VERSION = 1;

export interface ActionResponse {
  ok: boolean;
  message: string;
}

export class GameEngine {
  public state: GameState;
  private rng: SeededRNG;
  private idCounter = 100;
  private onStateChange?: () => void;

  constructor(scenarioId: ScenarioId = 'verona', onStateChange?: () => void) {
    this.onStateChange = onStateChange;
    this.rng = new SeededRNG(SCENARIOS[scenarioId].seed + 77);
    this.state = this.createNewState(scenarioId);
  }

  private nextId(prefix: string): string {
    this.idCounter += 1;
    return `${prefix}_${this.idCounter}`;
  }

  public createNewState(scenarioId: ScenarioId): GameState {
    const scenario = SCENARIOS[scenarioId];
    this.rng = new SeededRNG(scenario.seed + 77);
    this.idCounter = 100;

    const { tiles, buildings } = generateCity(scenario);
    const playerHQ = buildings.find((b) => b.kind === 'hq' && b.owner === 'player')!;
    const policeHQ = buildings.find((b) => b.kind === 'police')!;

    const gangsters: Gangster[] = [];

    // Player starting crew (3 distinctive gangsters ready for action!)
    gangsters.push(
      this.makeGangster('player', 'capo', 'Joey', 'Borsalino', 'Bellini', 'revolver', 'sedan', playerHQ.streetTile),
      this.makeGangster('player', 'muscle', 'Sal', 'Marteau', 'Russo', 'revolver', 'foot', playerHQ.streetTile),
      this.makeGangster('player', 'hitman', 'Eddie', 'Six-Coups', 'Callahan', 'revolver', 'sedan', playerHQ.streetTile)
    );

    // Rival starting crews
    const rivals = scenario.rivals.map((faction) => {
      const hq = buildings.find((b) => b.kind === 'hq' && b.owner === faction);
      if (hq) {
        const g1 = this.makeRandomGangster(faction, 'muscle', 'revolver', 'foot', hq.streetTile);
        const g2 = this.makeRandomGangster(faction, 'hitman', 'revolver', 'sedan', hq.streetTile);
        gangsters.push(g1, g2);
        // Post one guard at rival HQ
        g1.status = 'guarding';
        g1.guardingBuildingId = hq.id;
        hq.guardIds.push(g1.id);
      }
      return {
        faction,
        cash: 1800,
        decisionTimer: 8 + this.rng.next() * 6,
        aggression: scenario.rivalAggression,
        eliminated: false,
      };
    });

    // Police patrols
    const patrolCount = scenario.policeIntensity >= 0.65 ? 3 : 2;
    const patrols: PolicePatrol[] = [];
    for (let i = 0; i < patrolCount; i++) {
      patrols.push({
        id: this.nextId('pol'),
        x: policeHQ.streetTile.x,
        y: policeHQ.streetTile.y,
        facing: 0,
        path: [],
        targetBuildingId: null,
        mode: 'patrol',
        sirenOn: false,
        raidTimer: 0,
      });
    }

    const state: GameState = {
      version: STATE_VERSION,
      scenarioId,
      seed: scenario.seed,
      gridSize: scenario.gridSize,
      tiles,
      buildings,
      gangsters,
      recruits: this.generateRecruitPool(),
      patrols,
      rivals,
      cash: scenario.startingCash,
      heat: 8,
      respect: 20,
      week: 1,
      dayOfWeek: 0,
      dayProgress: 0,
      totalDays: 1,
      speed: 1,
      selectedBuildingId: playerHQ.id,
      selectedGangsterId: gangsters[0].id,
      activeNews: {
        id: this.nextId('news'),
        headline: `LA VENDETTA DE ${scenario.title.toUpperCase()}`,
        subtext: scenario.description,
        day: 1,
      },
      logs: [
        {
          id: this.nextId('log'),
          day: 1,
          week: 1,
          text: `Bienvenue à ${scenario.title}. Touchez un commerce neutre pour lancer votre premier racket !`,
          tone: 'info',
          focusX: playerHQ.x,
          focusY: playerHQ.y,
        },
      ],
      effects: [],
      floatingTexts: [],
      status: 'playing',
      statusReason: '',
      stats: {
        buildingsTaken: 0,
        rivalsEliminated: 0,
        totalEarned: 0,
        raidsSurvived: 0,
      },
      weatherRain: true,
    };

    this.state = state;
    this.notify();
    return state;
  }

  private makeGangster(
    faction: FactionId,
    specialty: SpecialtyId,
    first: string,
    nick: string,
    last: string,
    weapon: WeaponId,
    vehicle: VehicleId,
    pos: GridPoint
  ): Gangster {
    const spec = SPECIALTIES[specialty];
    const maxHp = specialty === 'capo' ? 130 : specialty === 'muscle' ? 115 : 100;
    return {
      id: this.nextId('g'),
      name: `${first} ${last}`,
      nickname: nick,
      faction,
      specialty,
      stats: { ...spec.baseStats },
      hp: maxHp,
      maxHp,
      weapon,
      vehicle,
      salary: spec.salary,
      xp: 0,
      level: 1,
      status: 'idle',
      x: pos.x,
      y: pos.y,
      facing: 0,
      path: [],
      order: null,
      guardingBuildingId: null,
      jailDaysLeft: 0,
      combatCooldown: 0,
    };
  }

  private makeRandomGangster(
    faction: FactionId,
    specialty: SpecialtyId,
    weapon: WeaponId,
    vehicle: VehicleId,
    pos: GridPoint
  ): Gangster {
    const g = this.makeGangster(
      faction,
      specialty,
      this.rng.pick(FIRST_NAMES),
      this.rng.pick(NICKNAMES),
      this.rng.pick(LAST_NAMES),
      weapon,
      vehicle,
      pos
    );
    // Slight stat variation
    g.stats.combat = Math.max(2, Math.min(10, g.stats.combat + this.rng.int(-1, 1)));
    g.stats.intimidation = Math.max(2, Math.min(10, g.stats.intimidation + this.rng.int(-1, 1)));
    g.stats.stealth = Math.max(2, Math.min(10, g.stats.stealth + this.rng.int(-1, 1)));
    g.stats.driving = Math.max(2, Math.min(10, g.stats.driving + this.rng.int(-1, 1)));
    return g;
  }

  public generateRecruitPool(): RecruitCandidate[] {
    const pool: SpecialtyId[] = ['muscle', 'hitman', 'driver', 'bomber', 'fixer'];
    return pool.map((specId) => {
      const spec = SPECIALTIES[specId];
      const stats = {
        combat: Math.max(2, Math.min(10, spec.baseStats.combat + this.rng.int(-1, 1))),
        intimidation: Math.max(2, Math.min(10, spec.baseStats.intimidation + this.rng.int(-1, 1))),
        stealth: Math.max(2, Math.min(10, spec.baseStats.stealth + this.rng.int(-1, 1))),
        driving: Math.max(2, Math.min(10, spec.baseStats.driving + this.rng.int(-1, 1))),
      };
      return {
        id: this.nextId('rec'),
        name: `${this.rng.pick(FIRST_NAMES)} ${this.rng.pick(LAST_NAMES)}`,
        nickname: this.rng.pick(NICKNAMES),
        specialty: specId,
        stats,
        hireCost: spec.hireCost + this.rng.int(-40, 60),
        salary: spec.salary,
        weapon: specId === 'hitman' ? 'revolver' : 'fists',
      };
    });
  }

  public getBuilding(id: string | null): Building | undefined {
    if (!id) return undefined;
    return this.state.buildings.find((b) => b.id === id);
  }

  public getGangster(id: string | null): Gangster | undefined {
    if (!id) return undefined;
    return this.state.gangsters.find((g) => g.id === id);
  }

  public getPlayerGangsters(): Gangster[] {
    return this.state.gangsters.filter((g) => g.faction === 'player');
  }

  public getWeeklyIncomeProjection(): { gross: number; salaries: number; net: number; heatDelta: number } {
    let gross = 0;
    let heatDelta = -5; // natural weekly cool-down
    for (const b of this.state.buildings) {
      if (b.owner !== 'player') continue;
      if (b.raidedUntilDay > this.state.totalDays) continue;
      const racket = RACKETS[b.racket];
      gross += b.baseIncome + racket.weeklyIncome;
      heatDelta += racket.weeklyHeat;
    }
    const salaries = this.getPlayerGangsters().reduce((sum, g) => sum + g.salary, 0);
    return { gross, salaries, net: gross - salaries, heatDelta };
  }

  public getControlSummary(): { playerCount: number; totalCapturable: number; ratio: number; winRatio: number } {
    const capturable = this.state.buildings.filter((b) => b.kind !== 'police' && b.kind !== 'park');
    const playerCount = capturable.filter((b) => b.owner === 'player').length;
    const ratio = capturable.length > 0 ? playerCount / capturable.length : 0;
    return {
      playerCount,
      totalCapturable: capturable.length,
      ratio,
      winRatio: SCENARIOS[this.state.scenarioId].winControlRatio,
    };
  }

  public setSpeed(speed: 0 | 1 | 2): void {
    this.state.speed = speed;
    this.notify();
  }

  public togglePause(): void {
    this.state.speed = this.state.speed === 0 ? 1 : 0;
    this.notify();
  }

  public selectBuilding(id: string | null): void {
    this.state.selectedBuildingId = id;
    this.notify();
  }

  public selectGangster(id: string | null): void {
    this.state.selectedGangsterId = id;
    this.notify();
  }

  public dismissNews(): void {
    this.state.activeNews = null;
    this.notify();
  }

  /**
   * Smart mobile helper: picks the best available player gangster for a given order
   * if the user taps an action directly on a building.
   */
  public pickBestGangsterForOrder(orderType: OrderType): Gangster | undefined {
    const selected = this.getGangster(this.state.selectedGangsterId);
    const available = this.getPlayerGangsters().filter((g) => g.status !== 'jailed' && g.hp > 20);
    if (available.length === 0) return undefined;

    // Prefer already-selected gangster if valid and idle/guarding (and has vehicle for driveby)
    if (
      selected &&
      selected.faction === 'player' &&
      selected.status !== 'jailed' &&
      selected.hp > 20 &&
      (orderType !== 'driveby' || selected.vehicle !== 'foot')
    ) {
      return selected;
    }

    const candidates =
      orderType === 'driveby'
        ? available.filter((g) => g.vehicle !== 'foot')
        : available;
    if (candidates.length === 0) return undefined;

    const score = (g: Gangster): number => {
      let s = 0;
      if (g.status === 'idle') s += 40;
      else if (g.status === 'guarding') s += 15;
      else if (g.status === 'healing') s += 5;

      if (orderType === 'extort') s += g.stats.intimidation * 4 + (g.specialty === 'muscle' || g.specialty === 'fixer' ? 12 : 0);
      if (orderType === 'assault') s += g.stats.combat * 4 + WEAPONS[g.weapon].damageBonus * 2 + (g.specialty === 'hitman' ? 15 : 0);
      if (orderType === 'driveby') s += g.stats.driving * 4 + g.stats.combat * 2 + (g.specialty === 'driver' ? 18 : 0);
      if (orderType === 'bomb') s += (g.specialty === 'bomber' ? 35 : 0) + g.stats.stealth * 3;
      if (orderType === 'bribe') s += (g.specialty === 'fixer' ? 30 : 0) + g.stats.intimidation * 2 + g.stats.stealth * 2;
      if (orderType === 'guard') s += g.stats.combat * 3 + WEAPONS[g.weapon].damageBonus;
      if (orderType === 'heal') s += (g.maxHp - g.hp) * 2;
      return s;
    };

    return [...candidates].sort((a, b) => score(b) - score(a))[0];
  }

  public issueOrder(gangsterId: string | null, buildingId: string, orderType: OrderType): ActionResponse {
    const building = this.getBuilding(buildingId);
    if (!building) return { ok: false, message: 'Bâtiment introuvable.' };

    const gangster = gangsterId ? this.getGangster(gangsterId) : this.pickBestGangsterForOrder(orderType);
    if (!gangster || gangster.faction !== 'player') {
      if (orderType === 'driveby') {
        return { ok: false, message: 'Aucun gangster équipé d’une voiture n’est disponible !' };
      }
      return { ok: false, message: 'Aucun gangster disponible pour cette mission.' };
    }
    if (gangster.status === 'jailed') {
      return { ok: false, message: `${gangster.name} est en prison ! Payez sa caution.` };
    }
    if (orderType === 'driveby' && gangster.vehicle === 'foot') {
      return { ok: false, message: `${gangster.name} a besoin d’une voiture pour un drive-by !` };
    }
    if (orderType === 'bribe' && this.state.cash < 300) {
      return { ok: false, message: 'Il faut $300 pour soudoyer le commissariat.' };
    }
    if (orderType === 'bomb' && this.state.cash < 250) {
      return { ok: false, message: 'Il faut $250 d’explosifs pour un attentat.' };
    }

    // Clear previous guard assignment
    this.unassignGuard(gangster);

    const targetTile = building.streetTile;
    const path = findRoadPath(this.state.tiles, { x: gangster.x, y: gangster.y }, targetTile);
    const durationByType: Record<OrderType, number> = {
      move: 0.2,
      extort: Math.max(2.2, 5.2 - gangster.stats.intimidation * 0.28),
      assault: 1.5,
      driveby: 1.4,
      bomb: gangster.specialty === 'bomber' ? 2.2 : 4.2,
      guard: 0.4,
      bribe: gangster.specialty === 'fixer' ? 2.0 : 3.4,
      heal: 0.4,
    };

    gangster.path = path;
    gangster.status = 'moving';
    gangster.order = {
      type: orderType,
      targetBuildingId: building.id,
      targetTile,
      progress: 0,
      duration: durationByType[orderType],
    };
    this.state.selectedGangsterId = gangster.id;

    const labels: Record<OrderType, string> = {
      move: 'se déplace vers',
      extort: 'part racketer',
      assault: 'lance un assaut sur',
      driveby: 'prépare un drive-by sur',
      bomb: 'va plastiquer',
      guard: 'va monter la garde à',
      bribe: 'va soudoyer',
      heal: 'rentre se soigner à',
    };
    this.addLog(`${gangster.name} ${labels[orderType]} ${building.name}.`, 'info', building.x, building.y);
    noirAudio.playClick();
    this.notify();
    return { ok: true, message: `${gangster.name} en route !` };
  }

  public buyFront(buildingId: string): ActionResponse {
    const b = this.getBuilding(buildingId);
    if (!b || b.owner !== 'neutral' || b.kind === 'police' || b.kind === 'park') {
      return { ok: false, message: 'Ce bâtiment ne peut pas être acheté.' };
    }
    const cost = BUILDING_KINDS[b.kind].buyCost;
    if (this.state.cash < cost) {
      return { ok: false, message: `Fonds insuffisants ($${cost} requis).` };
    }
    this.state.cash -= cost;
    b.owner = 'player';
    b.racket = 'protection';
    this.state.stats.buildingsTaken += 1;
    this.state.respect = Math.min(100, this.state.respect + 4);
    this.addFloatingText(b.x, b.y, `ACHETÉ -$${cost}`, '#d9a84e');
    this.addEffect('takeover', b.x, b.y, '#d9a84e');
    this.addLog(`Façade achetée légalement : ${b.name} (zéro Heat !).`, 'good', b.x, b.y);
    noirAudio.playCash();
    this.checkWinLose();
    this.notify();
    return { ok: true, message: `${b.name} acheté !` };
  }

  public installRacket(buildingId: string, racket: RacketType): ActionResponse {
    const b = this.getBuilding(buildingId);
    if (!b || b.owner !== 'player' || b.kind === 'hq') {
      return { ok: false, message: 'Impossible d’installer une activité ici.' };
    }
    if (b.racket === racket) {
      return { ok: false, message: 'Cette activité est déjà active.' };
    }
    const meta = RACKETS[racket];
    if (this.state.cash < meta.cost) {
      return { ok: false, message: `Il faut $${meta.cost} pour installer : ${meta.name}.` };
    }
    this.state.cash -= meta.cost;
    b.racket = racket;
    this.addFloatingText(b.x, b.y, `${meta.icon} ${meta.shortName}`, '#5ec285');
    this.addLog(`${meta.name} ouvert dans ${b.name} (+$${meta.weeklyIncome}/sem).`, 'good', b.x, b.y);
    noirAudio.playCash();
    this.notify();
    return { ok: true, message: `${meta.name} installé !` };
  }

  public upgradeSecurity(buildingId: string): ActionResponse {
    const b = this.getBuilding(buildingId);
    if (!b || b.owner !== 'player') return { ok: false, message: 'Bâtiment non contrôlé.' };
    if (b.securityLevel >= 3) return { ok: false, message: 'Sécurité déjà au maximum.' };
    const cost = 260 + b.securityLevel * 200;
    if (this.state.cash < cost) return { ok: false, message: `Il faut $${cost} pour renforcer la sécurité.` };
    this.state.cash -= cost;
    b.securityLevel += 1;
    b.maxHp += 35;
    b.hp = Math.min(b.maxHp, b.hp + 55);
    this.addFloatingText(b.x, b.y, `SÉCURITÉ NIV.${b.securityLevel}`, '#d9a84e');
    this.addLog(`Portes blindées & guetteurs installés à ${b.name}.`, 'good', b.x, b.y);
    noirAudio.playCash();
    this.notify();
    return { ok: true, message: `Sécurité niveau ${b.securityLevel} !` };
  }

  public repairBuilding(buildingId: string): ActionResponse {
    const b = this.getBuilding(buildingId);
    if (!b || b.owner !== 'player') return { ok: false, message: 'Bâtiment non contrôlé.' };
    if (b.hp >= b.maxHp) return { ok: false, message: 'Bâtiment déjà en parfait état.' };
    const cost = Math.max(80, Math.round((b.maxHp - b.hp) * 2.2));
    if (this.state.cash < cost) return { ok: false, message: `Il faut $${cost} pour réparer.` };
    this.state.cash -= cost;
    b.hp = b.maxHp;
    b.burningTimer = 0;
    this.addFloatingText(b.x, b.y, 'RÉPARÉ', '#5ec285');
    noirAudio.playCash();
    this.notify();
    return { ok: true, message: 'Bâtiment réparé !' };
  }

  public recruitGangster(candidateId: string): ActionResponse {
    const idx = this.state.recruits.findIndex((r) => r.id === candidateId);
    if (idx === -1) return { ok: false, message: 'Candidat introuvable.' };
    if (this.getPlayerGangsters().length >= 10) {
      return { ok: false, message: 'Équipe au complet (10 gangsters max).' };
    }
    const cand = this.state.recruits[idx];
    if (this.state.cash < cand.hireCost) {
      return { ok: false, message: `Il faut $${cand.hireCost} pour recruter ${cand.name}.` };
    }
    const hq = this.state.buildings.find((b) => b.kind === 'hq' && b.owner === 'player');
    if (!hq) return { ok: false, message: 'QG introuvable.' };

    this.state.cash -= cand.hireCost;
    const [first, ...rest] = cand.name.split(' ');
    const g = this.makeGangster(
      'player',
      cand.specialty,
      first,
      cand.nickname,
      rest.join(' '),
      cand.weapon,
      cand.specialty === 'driver' ? 'sedan' : 'foot',
      hq.streetTile
    );
    g.stats = { ...cand.stats };
    g.salary = cand.salary;

    this.state.gangsters.push(g);
    this.state.recruits.splice(idx, 1);
    this.state.selectedGangsterId = g.id;
    this.addFloatingText(hq.x, hq.y, `+ ${g.nickname}`, '#d9a84e');
    this.addLog(`${g.name} "${g.nickname}" (${SPECIALTIES[g.specialty].name}) rejoint la famille.`, 'good', hq.x, hq.y);
    noirAudio.playCash();
    this.notify();
    return { ok: true, message: `${g.name} recruté !` };
  }

  public refreshRecruits(): ActionResponse {
    if (this.state.cash < 100) return { ok: false, message: 'Il faut $100 pour activer vos contacts.' };
    this.state.cash -= 100;
    this.state.recruits = this.generateRecruitPool();
    noirAudio.playClick();
    this.notify();
    return { ok: true, message: 'Nouveaux candidats disponibles !' };
  }

  public buyWeapon(gangsterId: string, weaponId: WeaponId): ActionResponse {
    const g = this.getGangster(gangsterId);
    if (!g || g.faction !== 'player') return { ok: false, message: 'Gangster introuvable.' };
    if (g.weapon === weaponId) return { ok: false, message: 'Déjà équipé de cette arme.' };
    const w = WEAPONS[weaponId];
    if (this.state.cash < w.cost) return { ok: false, message: `Il faut $${w.cost} pour ${w.name}.` };
    this.state.cash -= w.cost;
    g.weapon = weaponId;
    this.addFloatingText(g.x, g.y, w.shortName, '#d9a84e');
    this.addLog(`${g.name} s’équipe : ${w.name}.`, 'info', g.x, g.y);
    noirAudio.playCash();
    this.notify();
    return { ok: true, message: `${w.name} équipé !` };
  }

  public buyVehicle(gangsterId: string, vehicleId: VehicleId): ActionResponse {
    const g = this.getGangster(gangsterId);
    if (!g || g.faction !== 'player') return { ok: false, message: 'Gangster introuvable.' };
    if (g.vehicle === vehicleId) return { ok: false, message: 'Déjà équipé de ce véhicule.' };
    const v = VEHICLES[vehicleId];
    if (this.state.cash < v.cost) return { ok: false, message: `Il faut $${v.cost} pour ${v.name}.` };
    this.state.cash -= v.cost;
    g.vehicle = vehicleId;
    this.addFloatingText(g.x, g.y, v.shortName, '#d9a84e');
    this.addLog(`${g.name} reçoit : ${v.name}.`, 'info', g.x, g.y);
    noirAudio.playCash();
    this.notify();
    return { ok: true, message: `${v.name} livré !` };
  }

  public bailOutGangster(gangsterId: string): ActionResponse {
    const g = this.getGangster(gangsterId);
    if (!g || g.faction !== 'player' || g.status !== 'jailed') {
      return { ok: false, message: 'Ce gangster n’est pas en prison.' };
    }
    const bailCost = 350;
    if (this.state.cash < bailCost) return { ok: false, message: `Il faut $${bailCost} pour la caution.` };
    this.state.cash -= bailCost;
    const hq = this.state.buildings.find((b) => b.kind === 'hq' && b.owner === 'player');
    g.status = 'idle';
    g.jailDaysLeft = 0;
    g.hp = Math.max(g.hp, Math.round(g.maxHp * 0.7));
    if (hq) {
      g.x = hq.streetTile.x;
      g.y = hq.streetTile.y;
    }
    this.addLog(`${g.name} libéré sous caution (-$${bailCost}).`, 'good', g.x, g.y);
    noirAudio.playCash();
    this.notify();
    return { ok: true, message: `${g.name} est libre !` };
  }

  private unassignGuard(g: Gangster): void {
    if (!g.guardingBuildingId) return;
    const prev = this.getBuilding(g.guardingBuildingId);
    if (prev) {
      prev.guardIds = prev.guardIds.filter((id) => id !== g.id);
    }
    g.guardingBuildingId = null;
  }

  /**
   * Main simulation step. Call every frame with elapsed real seconds.
   */
  public tick(realDt: number): void {
    const dtClamped = Math.min(realDt, 0.1);

    // Visual effects always decay smoothly even when paused (at reduced rate if paused)
    const fxDt = this.state.speed === 0 ? dtClamped * 0.25 : dtClamped;
    this.updateEffects(fxDt);

    if (this.state.status !== 'playing' || this.state.speed === 0) return;

    const dt = dtClamped * this.state.speed;

    // 1. Advance clock
    this.state.dayProgress += dt / DAY_DURATION_SECONDS;
    if (this.state.dayProgress >= 1) {
      this.state.dayProgress -= 1;
      this.onNewDay();
    }

    // 2. Update buildings (burning decay)
    for (const b of this.state.buildings) {
      if (b.burningTimer > 0) {
        b.burningTimer = Math.max(0, b.burningTimer - dt);
      }
    }

    // 3. Update gangsters
    this.updateGangsters(dt);

    // 4. Update police patrols
    this.updatePolice(dt);

    // 5. Update rival AI
    this.updateRivals(dt);

    // 6. Natural heat slow decay
    if (this.state.heat > 0) {
      this.state.heat = Math.max(0, this.state.heat - dt * 0.18);
    }
  }

  private onNewDay(): void {
    this.state.totalDays += 1;
    this.state.dayOfWeek = (this.state.dayOfWeek + 1) % 7;

    // Daily trickle income (1/7th of weekly gross) so cash flow feels alive
    const proj = this.getWeeklyIncomeProjection();
    const dailyCash = Math.round(proj.gross / 7);
    if (dailyCash > 0) {
      this.state.cash += dailyCash;
      this.state.stats.totalEarned += dailyCash;
      const hq = this.state.buildings.find((b) => b.kind === 'hq' && b.owner === 'player');
      if (hq) this.addFloatingText(hq.x, hq.y, `+$${dailyCash}`, '#5ec285');
    }

    // Jail countdown
    for (const g of this.state.gangsters) {
      if (g.status === 'jailed') {
        g.jailDaysLeft -= 1;
        if (g.jailDaysLeft <= 0) {
          g.status = 'idle';
          g.hp = Math.round(g.maxHp * 0.8);
          const hq = this.state.buildings.find((b) => b.kind === 'hq' && b.owner === g.faction);
          if (hq) {
            g.x = hq.streetTile.x;
            g.y = hq.streetTile.y;
          }
          if (g.faction === 'player') {
            this.addLog(`${g.name} sort de prison et reprend du service.`, 'good', g.x, g.y);
          }
        }
      }
    }

    // Weekly settlement every Monday (dayOfWeek === 0)
    if (this.state.dayOfWeek === 0) {
      this.state.week += 1;
      const salaries = proj.salaries;
      this.state.cash -= salaries;
      this.state.heat = Math.max(0, Math.min(100, this.state.heat + Math.max(0, proj.heatDelta)));
      this.state.recruits = this.generateRecruitPool();

      this.addLog(
        `Semaine ${this.state.week} : salaires payés (-$${salaries}). Revenu hebdo estimé : +$${proj.gross}.`,
        salaries > proj.gross ? 'warn' : 'info'
      );

      // Rival weekly income
      for (const r of this.state.rivals) {
        if (r.eliminated) continue;
        const rBuildings = this.state.buildings.filter((b) => b.owner === r.faction);
        r.cash += rBuildings.reduce((s, b) => s + b.baseIncome + RACKETS[b.racket].weeklyIncome, 200);
      }

      this.triggerWeeklyNewspaperEvent();
      this.checkWinLose();
    }

    this.notify();
  }

  private triggerWeeklyNewspaperEvent(): void {
    const roll = this.rng.next();
    if (roll < 0.25) {
      const bonus = 320 + this.state.week * 55;
      this.state.cash += bonus;
      this.state.stats.totalEarned += bonus;
      this.state.activeNews = {
        id: this.nextId('news'),
        headline: 'CARGAISON DE WHISKY CANADIEN !',
        subtext: `Vos contacts du port ont livré des caisses de scotch premium. Bonus immédiat : +$${bonus}.`,
        day: this.state.totalDays,
      };
      noirAudio.playCash();
    } else if (roll < 0.5) {
      this.state.heat = Math.min(100, this.state.heat + 14);
      this.state.activeNews = {
        id: this.nextId('news'),
        headline: 'CAMPAGNE ANTI-PROHIBITION DU MAIRE',
        subtext: 'La police redouble de patrouilles dans tout le district. Pression policière +14%.',
        day: this.state.totalDays,
      };
      noirAudio.playSiren();
    } else if (roll < 0.75) {
      this.state.heat = Math.max(0, this.state.heat - 15);
      this.state.activeNews = {
        id: this.nextId('news'),
        headline: 'SCANDALE AU CONSEIL MUNICIPAL',
        subtext: 'Les médias détournent leur attention de vos affaires. Pression policière -15%.',
        day: this.state.totalDays,
      };
    } else {
      const bonus = 180 + this.state.respect * 4;
      this.state.cash += bonus;
      this.state.activeNews = {
        id: this.nextId('news'),
        headline: 'SOIRÉE JAZZ AU SOMMET',
        subtext: `Votre réputation attire les notables dans vos établissements clandestins. +$${bonus}.`,
        day: this.state.totalDays,
      };
      noirAudio.playCash();
    }
  }

  private updateGangsters(dt: number): void {
    for (const g of this.state.gangsters) {
      if (g.status === 'jailed') continue;
      if (g.combatCooldown > 0) g.combatCooldown = Math.max(0, g.combatCooldown - dt);

      // Passive healing at HQ or safehouse
      if (g.status === 'healing' || g.status === 'idle' || g.status === 'guarding') {
        const nearSafe = this.state.buildings.some(
          (b) =>
            b.owner === g.faction &&
            (b.kind === 'hq' || b.racket === 'safehouse') &&
            Math.hypot(b.streetTile.x - g.x, b.streetTile.y - g.y) < 1.3
        );
        if (nearSafe && g.hp < g.maxHp) {
          g.hp = Math.min(g.maxHp, g.hp + dt * (g.status === 'healing' ? 14 : 6));
          if (g.status === 'healing' && g.hp >= g.maxHp) {
            g.status = 'idle';
          }
        }
      }

      // Movement along path
      if (g.status === 'moving' && g.path.length > 0) {
        const nextPt = g.path[0];
        const dx = nextPt.x - g.x;
        const dy = nextPt.y - g.y;
        const dist = Math.hypot(dx, dy);
        const vehicleMult = VEHICLES[g.vehicle].speedMult;
        const driverMult = g.vehicle !== 'foot' ? 1 + g.stats.driving * 0.045 : 1 + g.stats.stealth * 0.015;
        const speed = 1.95 * vehicleMult * driverMult;
        const step = speed * dt;

        if (dist <= step) {
          g.x = nextPt.x;
          g.y = nextPt.y;
          g.path.shift();
        } else {
          g.x += (dx / dist) * step;
          g.y += (dy / dist) * step;
          g.facing = Math.atan2(dy, dx);
        }

        // Arrived at destination
        if (g.path.length === 0) {
          if (g.order) {
            if (g.order.type === 'move') {
              g.order = null;
              g.status = 'idle';
            } else if (g.order.type === 'guard') {
              const target = this.getBuilding(g.order.targetBuildingId);
              if (target && target.owner === g.faction) {
                g.status = 'guarding';
                g.guardingBuildingId = target.id;
                if (!target.guardIds.includes(g.id)) target.guardIds.push(g.id);
              } else {
                g.status = 'idle';
              }
              g.order = null;
            } else if (g.order.type === 'heal') {
              g.status = 'healing';
              g.order = null;
            } else {
              g.status = g.order.type === 'assault' || g.order.type === 'driveby' ? 'fighting' : 'working';
            }
          } else {
            g.status = 'idle';
          }
        }
        continue;
      }

      // Execute arrived order
      if ((g.status === 'working' || g.status === 'fighting') && g.order) {
        this.processActiveOrder(g, dt);
      }

      // Guard auto-defense against nearby hostile gangsters
      if (g.status === 'guarding' && g.combatCooldown <= 0) {
        const enemy = this.state.gangsters.find(
          (o) =>
            o.faction !== g.faction &&
            o.faction !== 'neutral' &&
            o.status !== 'jailed' &&
            o.hp > 0 &&
            Math.hypot(o.x - g.x, o.y - g.y) < 1.35
        );
        if (enemy) {
          this.fireWeapon(g, enemy);
        }
      }
    }

    // Remove dead rival gangsters
    this.state.gangsters = this.state.gangsters.filter((g) => g.faction === 'player' || g.hp > 0);
  }

  private processActiveOrder(g: Gangster, dt: number): void {
    const order = g.order!;
    const target = this.getBuilding(order.targetBuildingId);
    if (!target) {
      g.order = null;
      g.status = 'idle';
      return;
    }

    if (order.type === 'extort') {
      if (target.owner === g.faction) {
        g.order = null;
        g.status = 'idle';
        return;
      }
      if (target.owner !== 'neutral') {
        // Rival took it first — switch to assault!
        order.type = 'assault';
        g.status = 'fighting';
        return;
      }
      order.progress += dt / order.duration;
      if (order.progress >= 1) {
        target.owner = g.faction;
        target.racket = 'protection';
        g.order = null;
        g.status = 'idle';
        this.grantXp(g, 25);
        this.addEffect('takeover', target.x, target.y, FACTIONS[g.faction].color);
        if (g.faction === 'player') {
          this.state.heat = Math.min(100, this.state.heat + 3);
          this.state.respect = Math.min(100, this.state.respect + 3);
          this.state.stats.buildingsTaken += 1;
          this.addFloatingText(target.x, target.y, 'RACKET OK !', '#d9a84e');
          this.addLog(`${g.name} a mis ${target.name} sous protection.`, 'good', target.x, target.y);
          noirAudio.playCash();
          this.checkWinLose();
        }
        this.notify();
      }
      return;
    }

    if (order.type === 'bribe') {
      order.progress += dt / order.duration;
      if (order.progress >= 1) {
        g.order = null;
        g.status = 'idle';
        if (g.faction === 'player') {
          if (this.state.cash >= 300) {
            this.state.cash -= 300;
            const reduction = g.specialty === 'fixer' ? 38 : 24 + g.stats.intimidation;
            this.state.heat = Math.max(0, this.state.heat - reduction);
            this.grantXp(g, 20);
            this.addFloatingText(target.x, target.y, `HEAT -${Math.round(reduction)}%`, '#467ab8');
            this.addLog(`${g.name} a soudoyé le commissariat (-$${300}, Heat -${Math.round(reduction)}%).`, 'good', target.x, target.y);
            noirAudio.playCash();
          } else {
            this.addLog('Fonds insuffisants pour conclure le pot-de-vin.', 'warn');
          }
        }
        this.notify();
      }
      return;
    }

    if (order.type === 'bomb') {
      order.progress += dt / order.duration;
      if (order.progress >= 1) {
        g.order = null;
        g.status = 'idle';
        if (g.faction === 'player') {
          if (this.state.cash < 250) {
            this.addLog('Fonds insuffisants pour les explosifs.', 'warn');
            return;
          }
          this.state.cash -= 250;
          this.state.heat = Math.min(100, this.state.heat + 16);
        }
        const dmg = g.specialty === 'bomber' ? 125 : 75;
        target.hp = Math.max(0, target.hp - dmg);
        target.burningTimer = 9;
        this.addEffect('explosion', target.x, target.y, '#ff7b29');
        this.addFloatingText(target.x, target.y, `BOOM -${dmg}`, '#ff6b35');
        noirAudio.playExplosion();

        // Damage guards stationed inside
        for (const gid of [...target.guardIds]) {
          const guard = this.getGangster(gid);
          if (guard) this.applyDamageToGangster(guard, 45, g.faction);
        }

        if (target.hp <= 0) {
          this.captureBuildingByForce(target, g);
        } else {
          this.addLog(`Attentat réussi sur ${target.name} ! (-${dmg} PV).`, 'warn', target.x, target.y);
        }
        this.grantXp(g, 35);
        // Bomber retreats to HQ automatically after planting bomb
        this.sendToHQ(g);
        this.notify();
      }
      return;
    }

    if (order.type === 'driveby') {
      // High-speed hit-and-run volley, minimal return damage
      if (g.combatCooldown <= 0) {
        const dmg = 26 + g.stats.combat * 3 + WEAPONS[g.weapon].damageBonus * 2 + (g.specialty === 'driver' ? 10 : 0);
        this.addEffect('muzzle', g.x, g.y, '#ffd27a', target.x, target.y);
        noirAudio.playGunshot(true);

        // Hit guards first, then building
        const activeGuards = target.guardIds
          .map((id) => this.getGangster(id))
          .filter((x): x is Gangster => Boolean(x && x.hp > 0 && x.status !== 'jailed'));

        if (activeGuards.length > 0) {
          this.applyDamageToGangster(activeGuards[0], dmg, g.faction);
        }
        target.hp = Math.max(0, target.hp - Math.round(dmg * 0.7));
        this.addFloatingText(target.x, target.y, `DRIVE-BY -${Math.round(dmg * 0.7)}`, '#ff9944');
        if (g.faction === 'player') {
          this.state.heat = Math.min(100, this.state.heat + 7 + WEAPONS[g.weapon].heatBonus * 0.35);
        }
        g.combatCooldown = 0.7;
        order.progress += 0.55;

        if (target.hp <= 0) {
          this.captureBuildingByForce(target, g);
          g.order = null;
          g.status = 'idle';
          this.grantXp(g, 30);
        } else if (order.progress >= 1) {
          // Peel out back to HQ!
          g.order = null;
          this.grantXp(g, 18);
          this.sendToHQ(g);
          if (g.faction === 'player') {
            this.addLog(`${g.name} a mitraillé ${target.name} en drive-by et décroche !`, 'info', target.x, target.y);
          }
        }
        this.notify();
      }
      return;
    }

    if (order.type === 'assault') {
      if (target.owner === g.faction) {
        g.order = null;
        g.status = 'idle';
        return;
      }
      if (g.combatCooldown > 0) return;

      const activeGuards = target.guardIds
        .map((id) => this.getGangster(id))
        .filter((x): x is Gangster => Boolean(x && x.hp > 0 && x.status !== 'jailed'));

      if (activeGuards.length > 0) {
        // Fight guard first
        this.fireWeapon(g, activeGuards[0]);
      } else {
        // Attack building defenses
        const dmg = 14 + g.stats.combat * 2 + WEAPONS[g.weapon].damageBonus * 1.6;
        const defenseFire = 5 + target.securityLevel * 5 + (target.kind === 'hq' ? 12 : 0);

        target.hp = Math.max(0, target.hp - Math.round(dmg));
        this.addEffect('muzzle', g.x, g.y, '#ffd27a', target.x, target.y);
        this.addFloatingText(target.x, target.y, `-${Math.round(dmg)}`, '#e85d5d');
        noirAudio.playGunshot(g.weapon === 'thompson');

        // Building shoots back
        this.applyDamageToGangster(g, defenseFire, target.owner);
        if (g.faction === 'player') {
          this.state.heat = Math.min(100, this.state.heat + 2.2 + WEAPONS[g.weapon].heatBonus * 0.2);
        }
        g.combatCooldown = 0.72;

        if (target.hp <= 0) {
          this.captureBuildingByForce(target, g);
          g.order = null;
          g.status = 'idle';
          this.grantXp(g, 40);
        }
      }
      this.notify();
    }
  }

  private fireWeapon(attacker: Gangster, defender: Gangster): void {
    const w = WEAPONS[attacker.weapon];
    const dmg = Math.round(10 + attacker.stats.combat * 2.1 + w.damageBonus * 1.4 + this.rng.int(-2, 4));
    this.addEffect('muzzle', attacker.x, attacker.y, '#ffe08a', defender.x, defender.y);
    noirAudio.playGunshot(attacker.weapon === 'thompson');
    this.applyDamageToGangster(defender, dmg, attacker.faction);
    attacker.combatCooldown = attacker.weapon === 'thompson' ? 0.55 : 0.78;
    if (attacker.faction === 'player') {
      this.state.heat = Math.min(100, this.state.heat + 2.5 + w.heatBonus * 0.2);
    }
  }

  private applyDamageToGangster(target: Gangster, rawDmg: number, attackerFaction: FactionId): void {
    const armor = VEHICLES[target.vehicle].armorBonus;
    const dmg = Math.max(4, Math.round(rawDmg * (1 - armor / 120)));
    target.hp = Math.max(0, target.hp - dmg);
    this.addFloatingText(target.x, target.y, `-${dmg} PV`, '#e05252');

    if (target.hp > 0) return;

    this.unassignGuard(target);
    target.order = null;
    target.path = [];

    if (target.faction === 'player') {
      // Player gangster gets either arrested (high heat) or evacuated wounded to HQ
      if (this.state.heat >= 55) {
        target.status = 'jailed';
        target.jailDaysLeft = 4;
        target.hp = 35;
        this.addLog(`${target.name} a été arrêté dans la fusillade ! Caution : $350.`, 'danger', target.x, target.y);
        noirAudio.playSiren();
      } else {
        const hq = this.state.buildings.find((b) => b.kind === 'hq' && b.owner === 'player');
        target.status = 'healing';
        target.hp = 20;
        if (hq) {
          target.x = hq.streetTile.x;
          target.y = hq.streetTile.y;
        }
        this.state.cash -= 160;
        this.addLog(`${target.name} grièvement blessé ! Évacué au QG (médecin -$160).`, 'danger', target.x, target.y);
        noirAudio.playAlert();
      }
    } else {
      // Rival gangster eliminated!
      if (attackerFaction === 'player') {
        this.state.stats.rivalsEliminated += 1;
        this.state.respect = Math.min(100, this.state.respect + 4);
        this.addFloatingText(target.x, target.y, 'ÉLIMINÉ !', '#d9a84e');
        this.addLog(`Homme de ${FACTIONS[target.faction].shortName} abattu !`, 'good', target.x, target.y);
      }
    }
  }

  private captureBuildingByForce(target: Building, conqueror: Gangster): void {
    const oldOwner = target.owner;
    const wasHQ = target.kind === 'hq';

    // Clear old guards
    for (const gid of target.guardIds) {
      const gg = this.getGangster(gid);
      if (gg) gg.guardingBuildingId = null;
    }
    target.guardIds = [];

    target.owner = conqueror.faction;
    target.hp = Math.round(target.maxHp * 0.65);
    target.securityLevel = Math.max(0, target.securityLevel - 1);
    if (target.racket === 'none') target.racket = 'protection';
    if (wasHQ) target.kind = 'warehouse'; // Destroyed rival HQ becomes captured warehouse

    this.addEffect('takeover', target.x, target.y, FACTIONS[conqueror.faction].color);

    if (conqueror.faction === 'player') {
      this.state.stats.buildingsTaken += 1;
      this.state.respect = Math.min(100, this.state.respect + (wasHQ ? 25 : 6));
      const loot = wasHQ ? 1200 : 180;
      this.state.cash += loot;
      this.state.stats.totalEarned += loot;
      this.addFloatingText(target.x, target.y, `CAPTURÉ +$${loot}`, '#d9a84e');
      this.addLog(
        wasHQ
          ? `QG de ${FACTIONS[oldOwner].name} tombé ! Butin : +$${loot} !`
          : `${target.name} pris à ${FACTIONS[oldOwner].shortName} (+$${loot}).`,
        'good',
        target.x,
        target.y
      );
      noirAudio.playCash();
    } else if (oldOwner === 'player') {
      this.addFloatingText(target.x, target.y, 'PERDU !', '#e05252');
      this.addLog(
        `ALERTE : ${FACTIONS[conqueror.faction].name} s’est emparé de ${target.name} !`,
        'danger',
        target.x,
        target.y
      );
      noirAudio.playAlert();
    }

    // If a rival lost their HQ, mark them eliminated and turn remaining buildings neutral
    if (wasHQ && oldOwner !== 'player' && oldOwner !== 'neutral') {
      const rival = this.state.rivals.find((r) => r.faction === oldOwner);
      if (rival) rival.eliminated = true;
      for (const b of this.state.buildings) {
        if (b.owner === oldOwner) {
          b.owner = 'neutral';
          b.racket = 'none';
          b.guardIds = [];
        }
      }
      this.state.gangsters = this.state.gangsters.filter((x) => x.faction !== oldOwner);
      this.state.activeNews = {
        id: this.nextId('news'),
        headline: `${FACTIONS[oldOwner].name.toUpperCase()} ANÉANTI !`,
        subtext: `Leur QG est tombé. Leurs anciens commerces sont désormais libres dans le quartier.`,
        day: this.state.totalDays,
      };
    }

    this.checkWinLose();
  }

  private sendToHQ(g: Gangster): void {
    const hq = this.state.buildings.find((b) => b.kind === 'hq' && b.owner === g.faction);
    if (!hq) {
      g.status = 'idle';
      return;
    }
    g.path = findRoadPath(this.state.tiles, { x: g.x, y: g.y }, hq.streetTile);
    g.status = 'moving';
    g.order = {
      type: 'move',
      targetBuildingId: hq.id,
      targetTile: hq.streetTile,
      progress: 0,
      duration: 0.2,
    };
  }

  private grantXp(g: Gangster, amount: number): void {
    g.xp += amount;
    const needed = g.level * 60;
    if (g.xp >= needed && g.level < 5) {
      g.xp -= needed;
      g.level += 1;
      g.maxHp += 15;
      g.hp = Math.min(g.maxHp, g.hp + 25);
      g.stats.combat = Math.min(10, g.stats.combat + 1);
      g.stats.intimidation = Math.min(10, g.stats.intimidation + 1);
      if (g.faction === 'player') {
        this.addFloatingText(g.x, g.y, `PROMU NIV.${g.level} ★`, '#f2c96b');
        this.addLog(`${g.name} monte au rang ${g.level} ★ !`, 'good', g.x, g.y);
      }
    }
  }

  private updatePolice(dt: number): void {
    const scenario = SCENARIOS[this.state.scenarioId];

    for (const p of this.state.patrols) {
      if (p.mode === 'raid' && p.raidTimer > 0) {
        p.raidTimer -= dt;
        if (p.raidTimer <= 0) {
          this.resolvePoliceRaid(p);
        }
        continue;
      }

      if (p.path.length === 0) {
        // Decide between raid (if player heat is high) or random street patrol
        const illegalBuildings = this.state.buildings.filter(
          (b) =>
            b.owner === 'player' &&
            b.kind !== 'hq' &&
            b.racket !== 'none' &&
            b.racket !== 'protection' &&
            b.racket !== 'safehouse' &&
            b.raidedUntilDay <= this.state.totalDays
        );

        const raidChance = ((this.state.heat - 42) / 100) * scenario.policeIntensity;
        if (this.state.heat >= 48 && illegalBuildings.length > 0 && this.rng.next() < raidChance) {
          const target = this.rng.pick(illegalBuildings);
          p.mode = 'raid';
          p.sirenOn = true;
          p.targetBuildingId = target.id;
          p.path = findRoadPath(this.state.tiles, { x: p.x, y: p.y }, target.streetTile);
          this.addLog(`DESCENTE DE POLICE en route vers ${target.name} !`, 'warn', target.x, target.y);
          noirAudio.playSiren();
        } else {
          p.mode = 'patrol';
          p.sirenOn = false;
          p.targetBuildingId = null;
          const randomB = this.rng.pick(this.state.buildings);
          p.path = findRoadPath(this.state.tiles, { x: p.x, y: p.y }, randomB.streetTile);
        }
        continue;
      }

      const nextPt = p.path[0];
      const dx = nextPt.x - p.x;
      const dy = nextPt.y - p.y;
      const dist = Math.hypot(dx, dy);
      const speed = p.mode === 'raid' ? 2.7 : 1.55;
      const step = speed * dt;
      if (dist <= step) {
        p.x = nextPt.x;
        p.y = nextPt.y;
        p.path.shift();
        if (p.path.length === 0 && p.mode === 'raid') {
          p.raidTimer = 2.6;
          this.addEffect('siren_ring', p.x, p.y, '#467ab8');
        }
      } else {
        p.x += (dx / dist) * step;
        p.y += (dy / dist) * step;
        p.facing = Math.atan2(dy, dx);
      }
    }
  }

  private resolvePoliceRaid(p: PolicePatrol): void {
    const b = this.getBuilding(p.targetBuildingId);
    p.mode = 'patrol';
    p.sirenOn = false;
    p.targetBuildingId = null;
    if (!b || b.owner !== 'player') return;

    const fine = 220 + RACKETS[b.racket].weeklyHeat * 20;
    this.state.cash -= fine;
    b.raidedUntilDay = this.state.totalDays + 3;
    this.state.heat = Math.max(15, this.state.heat - 18);
    this.state.stats.raidsSurvived += 1;

    this.addFloatingText(b.x, b.y, `RAID -$${fine}`, '#4e8cd9');
    this.addLog(
      `Descente de police à ${b.name} ! Fermé 3 jours et amende de $${fine}.`,
      'danger',
      b.x,
      b.y
    );

    // Chance to arrest an unguarded or stationed gangster there
    if (b.guardIds.length > 0 && this.rng.next() < 0.4) {
      const g = this.getGangster(b.guardIds[0]);
      if (g && g.faction === 'player') {
        this.unassignGuard(g);
        g.status = 'jailed';
        g.jailDaysLeft = 3;
        this.addLog(`${g.name} a été embarqué lors de la descente !`, 'danger', b.x, b.y);
      }
    }
    this.notify();
  }

  private updateRivals(dt: number): void {
    for (const rival of this.state.rivals) {
      if (rival.eliminated) continue;
      rival.decisionTimer -= dt;
      if (rival.decisionTimer > 0) continue;
      rival.decisionTimer = 11 + this.rng.next() * 9;

      const hq = this.state.buildings.find((b) => b.kind === 'hq' && b.owner === rival.faction);
      if (!hq) {
        rival.eliminated = true;
        continue;
      }

      const myGangsters = this.state.gangsters.filter((g) => g.faction === rival.faction && g.hp > 0);
      const idleGangsters = myGangsters.filter((g) => g.status === 'idle');

      // Recruit if low on manpower
      if (myGangsters.length < 4 && rival.cash >= 600) {
        rival.cash -= 550;
        const spec: SpecialtyId = this.rng.next() < 0.5 ? 'muscle' : 'hitman';
        const g = this.makeRandomGangster(
          rival.faction,
          spec,
          rival.cash > 900 ? 'shotgun' : 'revolver',
          this.rng.next() < 0.45 ? 'sedan' : 'foot',
          hq.streetTile
        );
        this.state.gangsters.push(g);
        continue;
      }

      // Upgrade a racket if rich
      const ownBasic = this.state.buildings.find(
        (b) => b.owner === rival.faction && b.kind !== 'hq' && (b.racket === 'none' || b.racket === 'protection')
      );
      if (ownBasic && rival.cash >= 650) {
        rival.cash -= 500;
        ownBasic.racket = this.rng.next() < 0.5 ? 'speakeasy' : 'gambling';
      }

      if (idleGangsters.length === 0) continue;
      const agent = idleGangsters[0];

      // Pick a neutral building near HQ, or occasionally attack an unguarded player shop
      const neutralBuildings = this.state.buildings
        .filter((b) => b.owner === 'neutral' && b.kind !== 'police' && b.kind !== 'park')
        .sort((a, b) => Math.hypot(a.x - hq.x, a.y - hq.y) - Math.hypot(b.x - hq.x, b.y - hq.y));

      const playerTargets = this.state.buildings.filter(
        (b) => b.owner === 'player' && b.kind !== 'hq'
      );

      if (playerTargets.length > 1 && this.state.totalDays >= 3 && this.rng.next() < rival.aggression * 0.42) {
        const target = this.rng.pick(playerTargets);
        const orderType: OrderType = agent.vehicle !== 'foot' && this.rng.next() < 0.5 ? 'driveby' : 'assault';
        agent.path = findRoadPath(this.state.tiles, { x: agent.x, y: agent.y }, target.streetTile);
        agent.status = 'moving';
        agent.order = {
          type: orderType,
          targetBuildingId: target.id,
          targetTile: target.streetTile,
          progress: 0,
          duration: 1.5,
        };
        this.addLog(
          `ALERTE : ${FACTIONS[rival.faction].name} envoie un commando vers ${target.name} !`,
          'warn',
          target.x,
          target.y
        );
        noirAudio.playAlert();
      } else if (neutralBuildings.length > 0) {
        const target = neutralBuildings[0];
        agent.path = findRoadPath(this.state.tiles, { x: agent.x, y: agent.y }, target.streetTile);
        agent.status = 'moving';
        agent.order = {
          type: 'extort',
          targetBuildingId: target.id,
          targetTile: target.streetTile,
          progress: 0,
          duration: 4.5,
        };
      }
    }
  }

  private checkWinLose(): void {
    if (this.state.status !== 'playing') return;

    const playerHQ = this.state.buildings.find((b) => b.kind === 'hq' && b.owner === 'player');
    if (!playerHQ) {
      this.state.status = 'defeat';
      this.state.statusReason = 'Votre Quartier Général a été pris par un syndicat rival.';
      this.state.speed = 0;
      noirAudio.playAlert();
      return;
    }

    const activeRivals = this.state.rivals.filter((r) => !r.eliminated);
    if (activeRivals.length === 0) {
      this.state.status = 'victory';
      this.state.statusReason = 'Tous les syndicats rivaux ont été éliminés ! Vous êtes le Parrain incontesté.';
      this.state.speed = 0;
      noirAudio.playVictory();
      return;
    }

    const ctrl = this.getControlSummary();
    if (ctrl.ratio >= ctrl.winRatio) {
      this.state.status = 'victory';
      this.state.statusReason = `Vous contrôlez ${Math.round(ctrl.ratio * 100)}% du territoire ! La ville est à vos pieds.`;
      this.state.speed = 0;
      noirAudio.playVictory();
    }
  }

  private updateEffects(dt: number): void {
    for (const fx of this.state.effects) {
      fx.age += dt;
    }
    this.state.effects = this.state.effects.filter((fx) => fx.age < fx.duration);

    for (const ft of this.state.floatingTexts) {
      ft.age += dt;
    }
    this.state.floatingTexts = this.state.floatingTexts.filter((ft) => ft.age < ft.duration);
  }

  public addEffect(
    kind: GameState['effects'][number]['kind'],
    x: number,
    y: number,
    color: string,
    tx?: number,
    ty?: number
  ): void {
    this.state.effects.push({
      id: this.nextId('fx'),
      kind,
      x,
      y,
      tx,
      ty,
      age: 0,
      duration: kind === 'explosion' ? 0.85 : kind === 'muzzle' ? 0.25 : 0.9,
      color,
    });
  }

  public addFloatingText(x: number, y: number, text: string, color: string): void {
    this.state.floatingTexts.push({
      id: this.nextId('ft'),
      x,
      y,
      text,
      color,
      age: 0,
      duration: 1.7,
    });
  }

  public addLog(text: string, tone: GameState['logs'][number]['tone'], focusX?: number, focusY?: number): void {
    this.state.logs.unshift({
      id: this.nextId('log'),
      day: this.state.totalDays,
      week: this.state.week,
      text,
      tone,
      focusX,
      focusY,
    });
    if (this.state.logs.length > 30) {
      this.state.logs.length = 30;
    }
  }

  public saveToStorage(): boolean {
    try {
      const payload = JSON.stringify(this.state);
      localStorage.setItem(SAVE_STORAGE_KEY, payload);
      return true;
    } catch {
      return false;
    }
  }

  public loadFromStorage(): boolean {
    try {
      const raw = localStorage.getItem(SAVE_STORAGE_KEY);
      if (!raw) return false;
      const parsed = JSON.parse(raw) as GameState;
      if (!parsed || parsed.version !== STATE_VERSION || !Array.isArray(parsed.buildings)) {
        return false;
      }
      this.state = parsed;
      this.notify();
      return true;
    } catch {
      return false;
    }
  }

  public static hasSavedGame(): boolean {
    try {
      return Boolean(localStorage.getItem(SAVE_STORAGE_KEY));
    } catch {
      return false;
    }
  }

  private notify(): void {
    if (this.onStateChange) this.onStateChange();
  }
}
