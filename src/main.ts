import './style.css';
import { noirAudio } from './audio/sfx';
import { GameEngine } from './game/engine';
import type { ScenarioId } from './game/types';
import { IsoRenderer } from './render/isoRenderer';
import { GameHUD } from './ui/hud';

function bootstrap(): void {
  const canvas = document.getElementById('game-canvas') as HTMLCanvasElement;
  if (!canvas) throw new Error('Canvas #game-canvas not found');

  let inGame = false;
  let hud: GameHUD;

  const engine = new GameEngine('verona', () => {
    if (inGame && hud) hud.update();
  });

  const renderer = new IsoRenderer(canvas, {
    onTapBuilding: (buildingId) => {
      noirAudio.unlock();
      noirAudio.playClick();
      engine.selectBuilding(buildingId);
      hud.openBuildingSheet();
    },
    onTapGangster: (gangsterId) => {
      noirAudio.unlock();
      noirAudio.playClick();
      engine.selectGangster(gangsterId);
      const g = engine.getGangster(gangsterId);
      if (g) {
        hud.showToast(`${g.name} « ${g.nickname} » sélectionné — touchez un bâtiment !`);
      }
    },
    onTapEmpty: () => {
      if (hud.activeTab === 'map') {
        hud.closeDrawer();
      }
    },
  });

  const centerOnPlayerHQ = (instant = false) => {
    const mid = (engine.state.gridSize - 1) / 2;
    const hq = engine.state.buildings.find((b) => b.kind === 'hq' && b.owner === 'player');
    if (hq) {
      // Frame player HQ plus adjacent city blocks rather than empty outer corner
      renderer.centerOnGrid(hq.x * 0.62 + mid * 0.38, hq.y * 0.62 + mid * 0.38, instant);
    } else {
      renderer.centerOnGrid(mid, mid, instant);
    }
  };

  hud = new GameHUD(engine, {
    onFocusGrid: (gx, gy) => renderer.centerOnGrid(gx, gy, false),
    onStartScenario: (scenarioId: ScenarioId) => {
      engine.createNewState(scenarioId);
      renderer.setDefaultZoomForViewport(engine.state.gridSize);
      centerOnPlayerHQ(true);
      inGame = true;
      hud.closeDrawer();
      hud.hideTitleScreen();
      engine.saveToStorage();
    },
    onResumeSave: () => {
      if (engine.loadFromStorage()) {
        renderer.setDefaultZoomForViewport(engine.state.gridSize);
        centerOnPlayerHQ(true);
        inGame = true;
        hud.hideTitleScreen();
      } else {
        hud.showToast('Aucune sauvegarde valide trouvée.');
      }
    },
    onZoomIn: () => renderer.adjustZoom(1.18),
    onZoomOut: () => renderer.adjustZoom(0.84),
    onCenterHQ: () => centerOnPlayerHQ(false),
  });

  // Initial background city render behind title screen
  renderer.setDefaultZoomForViewport(engine.state.gridSize);
  centerOnPlayerHQ(true);
  hud.showTitleScreen(false);

  window.addEventListener('resize', () => renderer.resize());

  // Keyboard shortcuts for desktop players (Space = Pause, 1/2 = Speed)
  window.addEventListener('keydown', (e) => {
    if (!inGame) return;
    if (e.code === 'Space') {
      e.preventDefault();
      engine.togglePause();
    } else if (e.key === '1') {
      engine.setSpeed(1);
    } else if (e.key === '2') {
      engine.setSpeed(2);
    }
  });

  // Auto-save every 25 seconds while playing
  window.setInterval(() => {
    if (inGame && engine.state.status === 'playing') {
      engine.saveToStorage();
    }
  }, 25000);

  // Main 60 FPS loop
  let lastTs = performance.now();
  let hudAccum = 0;

  const frame = (ts: number) => {
    const dt = Math.min(0.1, (ts - lastTs) / 1000);
    lastTs = ts;

    if (inGame) {
      engine.tick(dt);
      hudAccum += dt;
      if (hudAccum >= 0.2) {
        hudAccum = 0;
        hud.update();
      }
    }

    renderer.render(engine.state, dt);
    requestAnimationFrame(frame);
  };

  requestAnimationFrame(frame);
}

bootstrap();
