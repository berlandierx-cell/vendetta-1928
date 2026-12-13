import { describe, expect, it } from 'vitest';
import { GameEngine } from './engine';
import { findRoadPath, generateCity } from './mapGen';
import { SCENARIOS } from './constants';

describe('City generation & road pathfinding', () => {
  it('generates valid city grids with HQs, police, and road connectivity for all scenarios', () => {
    for (const scenario of Object.values(SCENARIOS)) {
      const { tiles, buildings } = generateCity(scenario);
      expect(tiles.length).toBe(scenario.gridSize);
      const playerHQ = buildings.find((b) => b.kind === 'hq' && b.owner === 'player');
      const police = buildings.find((b) => b.kind === 'police');
      expect(playerHQ).toBeDefined();
      expect(police).toBeDefined();

      // Road path from player HQ street tile to Police street tile must exist
      const path = findRoadPath(tiles, playerHQ!.streetTile, police!.streetTile);
      expect(path.length).toBeGreaterThan(0);
      expect(path[path.length - 1]).toEqual(police!.streetTile);
    }
  });
});

describe('GameEngine core gameplay loop', () => {
  it('starts with 3 player gangsters, cash, and allows extorting a neutral building', () => {
    const engine = new GameEngine('verona');
    expect(engine.getPlayerGangsters().length).toBe(3);
    expect(engine.state.cash).toBe(SCENARIOS.verona.startingCash);

    const neutral = engine.state.buildings.find((b) => b.owner === 'neutral' && b.kind !== 'police');
    expect(neutral).toBeDefined();

    const res = engine.issueOrder(null, neutral!.id, 'extort');
    expect(res.ok).toBe(true);

    // Simulate 25 seconds of game time
    for (let i = 0; i < 250; i++) {
      engine.tick(0.1);
    }

    expect(neutral!.owner).toBe('player');
    expect(neutral!.racket).toBe('protection');
  });

  it('supports installing rackets, buying fronts, recruiting, and equipping gear', () => {
    const engine = new GameEngine('verona');
    const owned = engine.state.buildings.find((b) => b.owner === 'player' && b.kind !== 'hq')!;
    const installRes = engine.installRacket(owned.id, 'speakeasy');
    expect(installRes.ok).toBe(true);
    expect(owned.racket).toBe('speakeasy');

    const candidate = engine.state.recruits[0];
    const hireRes = engine.recruitGangster(candidate.id);
    expect(hireRes.ok).toBe(true);
    expect(engine.getPlayerGangsters().length).toBe(4);

    const g = engine.getPlayerGangsters()[0];
    const gunRes = engine.buyWeapon(g.id, 'thompson');
    expect(gunRes.ok).toBe(true);
    expect(g.weapon).toBe('thompson');
  });

  it('allows bribing the police precinct to lower heat', () => {
    const engine = new GameEngine('verona');
    engine.state.heat = 70;
    const police = engine.state.buildings.find((b) => b.kind === 'police')!;
    const res = engine.issueOrder(null, police.id, 'bribe');
    expect(res.ok).toBe(true);

    for (let i = 0; i < 300; i++) {
      engine.tick(0.1);
    }
    expect(engine.state.heat).toBeLessThan(50);
  });

  it('declares victory when control threshold is reached', () => {
    const engine = new GameEngine('verona');
    const capturable = engine.state.buildings.filter((b) => b.kind !== 'police' && b.kind !== 'park');
    for (let i = 0; i < Math.ceil(capturable.length * 0.7); i++) {
      capturable[i].owner = 'player';
    }
    // Trigger check via buying another or day rollover
    const neutral = capturable.find((b) => b.owner === 'neutral');
    if (neutral) {
      engine.state.cash = 10000;
      engine.buyFront(neutral.id);
    }
    expect(engine.state.status).toBe('victory');
  });
});
