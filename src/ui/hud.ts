import { noirAudio } from '../audio/sfx';
import {
  BUILDING_KINDS,
  DAY_NAMES,
  FACTIONS,
  RACKETS,
  SCENARIOS,
  SPECIALTIES,
  VEHICLES,
  WEAPONS,
} from '../game/constants';
import { GameEngine } from '../game/engine';
import type { Building, Gangster, OrderType, RacketType, ScenarioId, VehicleId, WeaponId } from '../game/types';

export type ActiveTab = 'map' | 'crew' | 'recruit' | 'log';

export interface HudCallbacks {
  onFocusGrid: (gx: number, gy: number) => void;
  onStartScenario: (scenarioId: ScenarioId) => void;
  onResumeSave: () => void;
  onZoomIn: () => void;
  onZoomOut: () => void;
  onCenterHQ: () => void;
}

const SCENARIO_ORDER: ScenarioId[] = ['verona', 'docks', 'midtown', 'sandbox'];

function fmtMoney(n: number): string {
  const sign = n < 0 ? '-' : '';
  return `${sign}$${Math.abs(Math.round(n)).toLocaleString('fr-FR')}`;
}

function escapeHtml(s: string): string {
  return s.replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!);
}

export class GameHUD {
  private engine: GameEngine;
  private cb: HudCallbacks;
  public activeTab: ActiveTab = 'map';
  private drawerOpen = false;
  private toastTimer: number | null = null;
  private lastDrawerKey = '';

  constructor(engine: GameEngine, cb: HudCallbacks) {
    this.engine = engine;
    this.cb = cb;
    this.bindStaticControls();
    this.renderScenarioCards();
  }

  public setEngine(engine: GameEngine): void {
    this.engine = engine;
    this.lastDrawerKey = '';
  }

  private el<T extends HTMLElement = HTMLElement>(id: string): T {
    return document.getElementById(id) as T;
  }

  private bindStaticControls(): void {
    this.el('btn-pause').addEventListener('click', () => {
      noirAudio.unlock();
      noirAudio.playClick();
      this.engine.setSpeed(0);
    });
    this.el('btn-speed-1').addEventListener('click', () => {
      noirAudio.unlock();
      noirAudio.playClick();
      this.engine.setSpeed(1);
    });
    this.el('btn-speed-2').addEventListener('click', () => {
      noirAudio.unlock();
      noirAudio.playClick();
      this.engine.setSpeed(2);
    });
    this.el('btn-menu').addEventListener('click', () => {
      noirAudio.playClick();
      this.engine.setSpeed(0);
      this.engine.saveToStorage();
      this.showTitleScreen(true);
    });
    this.el('btn-close-menu').addEventListener('click', () => {
      noirAudio.playClick();
      this.hideTitleScreen();
    });
    this.el('btn-resume-save').addEventListener('click', () => {
      noirAudio.unlock();
      noirAudio.playClick();
      this.cb.onResumeSave();
    });

    this.el('btn-zoom-in').addEventListener('click', () => this.cb.onZoomIn());
    this.el('btn-zoom-out').addEventListener('click', () => this.cb.onZoomOut());
    this.el('btn-center-hq').addEventListener('click', () => this.cb.onCenterHQ());
    this.el('btn-rain').addEventListener('click', () => {
      this.engine.state.weatherRain = !this.engine.state.weatherRain;
      this.el('btn-rain').classList.toggle('active', this.engine.state.weatherRain);
    });
    this.el('btn-mute').addEventListener('click', () => {
      const muted = noirAudio.toggleMute();
      this.el('btn-mute').textContent = muted ? '🔇' : '🔊';
    });

    this.el('event-ticker').addEventListener('click', () => {
      const latest = this.engine.state.logs[0];
      if (latest && latest.focusX !== undefined && latest.focusY !== undefined) {
        this.cb.onFocusGrid(latest.focusX, latest.focusY);
      }
    });

    this.el('btn-dismiss-news').addEventListener('click', () => {
      noirAudio.playClick();
      this.engine.dismissNews();
    });

    this.el('btn-end-menu').addEventListener('click', () => {
      noirAudio.playClick();
      this.el('end-modal').classList.add('hidden');
      this.showTitleScreen(false);
    });

    this.el('btn-end-next').addEventListener('click', () => {
      noirAudio.playClick();
      this.el('end-modal').classList.add('hidden');
      const curIdx = SCENARIO_ORDER.indexOf(this.engine.state.scenarioId);
      const nextId = SCENARIO_ORDER[(curIdx + 1) % SCENARIO_ORDER.length];
      this.cb.onStartScenario(nextId);
    });

    // Bottom Navigation Tabs
    document.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((btn) => {
      btn.addEventListener('click', () => {
        noirAudio.unlock();
        noirAudio.playClick();
        const tab = btn.dataset.tab as ActiveTab;
        if (this.activeTab === tab && tab !== 'map') {
          this.drawerOpen = !this.drawerOpen;
        } else {
          this.activeTab = tab;
          this.drawerOpen = tab !== 'map' || Boolean(this.engine.state.selectedBuildingId);
        }
        this.el('drawer').scrollTop = 0;
        this.lastDrawerKey = '';
        this.update(true);
      });
    });
  }

  private renderScenarioCards(): void {
    const grid = this.el('scenario-grid');
    grid.innerHTML = SCENARIO_ORDER.map((id) => {
      const sc = SCENARIOS[id];
      const rivalNames = sc.rivals.map((f) => FACTIONS[f].shortName).join(' · ');
      return `
        <button class="scenario-card" data-scenario="${sc.id}" type="button">
          <span class="scenario-chap">${escapeHtml(sc.chapter)}</span>
          <h3>${escapeHtml(sc.title)}</h3>
          <p>${escapeHtml(sc.description)}</p>
          <div class="scenario-meta">
            <span>Rivaux : ${escapeHtml(rivalNames)}</span>
            <span>Caisse : ${fmtMoney(sc.startingCash)}</span>
          </div>
        </button>
      `;
    }).join('');

    grid.querySelectorAll<HTMLButtonElement>('.scenario-card').forEach((card) => {
      card.addEventListener('click', () => {
        noirAudio.unlock();
        noirAudio.playClick();
        const sid = card.dataset.scenario as ScenarioId;
        this.cb.onStartScenario(sid);
      });
    });
  }

  public showTitleScreen(canReturn: boolean): void {
    this.el('title-screen').classList.remove('hidden');
    this.el('top-hud').classList.add('hidden');
    this.el('bottom-dock').classList.add('hidden');
    this.el('map-controls').classList.add('hidden');

    this.el('resume-box').classList.toggle('hidden', !GameEngine.hasSavedGame() || canReturn);
    this.el('btn-close-menu').classList.toggle('hidden', !canReturn);
  }

  public hideTitleScreen(): void {
    this.el('title-screen').classList.add('hidden');
    this.el('top-hud').classList.remove('hidden');
    this.el('bottom-dock').classList.remove('hidden');
    this.el('map-controls').classList.remove('hidden');
    this.lastDrawerKey = '';
    this.update(true);
  }

  public showToast(msg: string): void {
    const t = this.el('toast');
    t.textContent = msg;
    t.classList.remove('hidden');
    if (this.toastTimer) window.clearTimeout(this.toastTimer);
    this.toastTimer = window.setTimeout(() => t.classList.add('hidden'), 2400);
  }

  public openBuildingSheet(): void {
    this.activeTab = 'map';
    this.drawerOpen = true;
    this.el('drawer').scrollTop = 0;
    this.lastDrawerKey = '';
    this.update(true);
  }

  public closeDrawer(): void {
    this.drawerOpen = false;
    this.el('drawer').classList.add('hidden');
  }

  public update(forceDrawer = false): void {
    const s = this.engine.state;
    const proj = this.engine.getWeeklyIncomeProjection();
    const ctrl = this.engine.getControlSummary();

    // Top stats
    this.el('hud-cash').textContent = fmtMoney(s.cash);
    const netEl = this.el('hud-net');
    netEl.textContent = `${proj.net >= 0 ? '+' : ''}${fmtMoney(proj.net)}/sem`;
    netEl.className = `stat-sub mono ${proj.net >= 0 ? 'pos' : 'neg'}`;

    const pct = Math.round(ctrl.ratio * 100);
    const winPct = Math.round(ctrl.winRatio * 100);
    this.el('hud-control').textContent = `${pct}%`;
    this.el('hud-control-goal').textContent = `Obj. ${winPct}%`;

    const heatRounded = Math.round(s.heat);
    this.el('hud-heat').textContent = `${heatRounded}%`;
    const heatBar = this.el('hud-heat-bar');
    heatBar.style.width = `${heatRounded}%`;
    heatBar.style.background = heatRounded >= 65 ? '#d44949' : heatRounded >= 40 ? '#e69d42' : '#4f86c6';

    // Clock & Speed
    this.el('hud-clock').textContent = `S${s.week} · ${DAY_NAMES[s.dayOfWeek]}`;
    this.el('hud-day-bar').style.width = `${Math.round(s.dayProgress * 100)}%`;
    this.el('btn-pause').classList.toggle('active', s.speed === 0);
    this.el('btn-speed-1').classList.toggle('active', s.speed === 1);
    this.el('btn-speed-2').classList.toggle('active', s.speed === 2);

    // Event ticker
    const latest = s.logs[0];
    if (latest) {
      const ticker = this.el('event-ticker');
      ticker.className = `event-ticker ${latest.tone}`;
      this.el('ticker-text').textContent = latest.text;
    }

    // Active tab highlight
    document.querySelectorAll<HTMLButtonElement>('.tab-btn').forEach((btn) => {
      btn.classList.toggle('active', btn.dataset.tab === this.activeTab);
    });

    // Newspaper modal
    const newsModal = this.el('news-modal');
    if (s.activeNews && s.status === 'playing') {
      this.el('news-headline').textContent = s.activeNews.headline;
      this.el('news-subtext').textContent = s.activeNews.subtext;
      newsModal.classList.remove('hidden');
    } else {
      newsModal.classList.add('hidden');
    }

    // Victory / Defeat modal
    const endModal = this.el('end-modal');
    if (s.status !== 'playing') {
      this.el('end-kicker').textContent =
        s.status === 'victory' ? 'ÉDITION SPÉCIALE · EMPIRE DU CRIME' : 'ÉDITION SPÉCIALE · CHUTE DE LA FAMILLE';
      this.el('end-title').textContent = s.status === 'victory' ? 'PARRAIN DE LA VILLE' : 'VENDETTA PERDUE';
      this.el('end-reason').textContent = s.statusReason;
      this.el('end-stats').innerHTML = `
        <div class="end-stat"><strong>${s.stats.buildingsTaken}</strong><span>Commerces pris</span></div>
        <div class="end-stat"><strong>${s.stats.rivalsEliminated}</strong><span>Rivaux abattus</span></div>
        <div class="end-stat"><strong>${fmtMoney(s.stats.totalEarned)}</strong><span>Gains cumulés</span></div>
        <div class="end-stat"><strong>Sem. ${s.week}</strong><span>Durée</span></div>
      `;
      this.el('btn-end-next').textContent = s.status === 'victory' ? 'Territoire suivant' : 'Rejouer le chapitre';
      endModal.classList.remove('hidden');
    } else {
      endModal.classList.add('hidden');
    }

    // Crew quick-select strip
    this.renderCrewStrip();

    // Contextual Drawer (avoid thrashing DOM on every animation frame unless content changed)
    const drawerKey = this.computeDrawerKey();
    if (forceDrawer || drawerKey !== this.lastDrawerKey) {
      this.lastDrawerKey = drawerKey;
      this.renderDrawer();
    }
  }

  private computeDrawerKey(): string {
    const s = this.engine.state;
    const b = this.engine.getBuilding(s.selectedBuildingId);
    const gCount = this.engine.getPlayerGangsters().length;
    const gSig = this.engine
      .getPlayerGangsters()
      .map((g) => `${g.id}:${g.status}:${Math.round(g.hp)}:${g.weapon}:${g.vehicle}:${g.level}`)
      .join('|');
    const bSig = b
      ? `${b.id}:${b.owner}:${b.racket}:${Math.round(b.hp)}:${b.securityLevel}:${b.guardIds.length}:${b.raidedUntilDay}`
      : 'none';
    return `${this.activeTab}|${this.drawerOpen}|${Math.floor(s.cash / 10)}|${bSig}|${s.selectedGangsterId}|${gCount}|${gSig}|${s.recruits.length}|${s.logs[0]?.id ?? ''}`;
  }

  private renderCrewStrip(): void {
    const strip = this.el('crew-strip');
    const crew = this.engine.getPlayerGangsters();
    const selId = this.engine.state.selectedGangsterId;

    const statusLabel: Record<Gangster['status'], string> = {
      idle: 'Prêt',
      moving: 'En route',
      working: 'En action',
      fighting: 'Combat !',
      guarding: 'Garde',
      healing: 'Soins',
      jailed: 'Prison',
    };

    strip.innerHTML = crew
      .map((g) => {
        const spec = SPECIALTIES[g.specialty];
        const hpPct = Math.round((g.hp / g.maxHp) * 100);
        const hpCol = hpPct > 55 ? '#4ea873' : hpPct > 28 ? '#e69d42' : '#d44949';
        return `
          <button class="crew-pill ${g.id === selId ? 'selected' : ''} ${g.status === 'jailed' ? 'jailed' : ''}" data-gid="${g.id}" type="button">
            <span class="crew-ico">${spec.icon}</span>
            <span class="crew-meta">
              <span class="crew-nick">${escapeHtml(g.nickname)}</span>
              <span class="crew-state">${statusLabel[g.status]}${g.vehicle !== 'foot' ? ' · 🚗' : ''}</span>
              <span class="mini-hp"><i style="width:${hpPct}%;background:${hpCol}"></i></span>
            </span>
          </button>
        `;
      })
      .join('');

    strip.querySelectorAll<HTMLButtonElement>('.crew-pill').forEach((pill) => {
      pill.addEventListener('click', () => {
        noirAudio.playClick();
        const gid = pill.dataset.gid!;
        this.engine.selectGangster(gid);
        const g = this.engine.getGangster(gid);
        if (g && g.status !== 'jailed') {
          this.cb.onFocusGrid(g.x, g.y);
        }
      });
    });
  }

  private renderDrawer(): void {
    const drawer = this.el('drawer');
    const content = this.el('drawer-content');

    if (!this.drawerOpen) {
      drawer.classList.add('hidden');
      return;
    }

    if (this.activeTab === 'map') {
      const b = this.engine.getBuilding(this.engine.state.selectedBuildingId);
      if (!b) {
        drawer.classList.add('hidden');
        return;
      }
      drawer.classList.remove('hidden');
      this.renderBuildingSheet(content, b);
      return;
    }

    drawer.classList.remove('hidden');
    if (this.activeTab === 'crew') {
      this.renderCrewTab(content);
    } else if (this.activeTab === 'recruit') {
      this.renderRecruitTab(content);
    } else if (this.activeTab === 'log') {
      this.renderLogTab(content);
    }
  }

  private renderBuildingSheet(container: HTMLElement, b: Building): void {
    const faction = FACTIONS[b.owner];
    const racket = RACKETS[b.racket];
    const weeklyRev = b.owner === 'police' ? 0 : b.baseIncome + racket.weeklyIncome;
    const isRaided = b.raidedUntilDay > this.engine.state.totalDays;
    const buyCost = BUILDING_KINDS[b.kind].buyCost;
    const secCost = 260 + b.securityLevel * 200;
    const repairCost = Math.max(80, Math.round((b.maxHp - b.hp) * 2.2));
    const jailed = this.engine.getPlayerGangsters().filter((g) => g.status === 'jailed');

    const bestFor = (type: OrderType) => {
      const g = this.engine.pickBestGangsterForOrder(type);
      return g ? g.nickname : 'Aucun dispo';
    };

    let actionsHtml = '';
    if (b.kind === 'police') {
      actionsHtml = `
        <div class="action-grid">
          <button class="action-btn police" data-order="bribe" type="button">
            <strong>Soudoyer la police ($300)</strong>
            <span>Envoie : ${escapeHtml(bestFor('bribe'))} · Réduit le Heat</span>
          </button>
          ${
            jailed.length > 0
              ? `<button class="action-btn primary" data-bail="${jailed[0].id}" type="button">
                  <strong>Caution : ${escapeHtml(jailed[0].nickname)} ($350)</strong>
                  <span>Libération immédiate</span>
                </button>`
              : ''
          }
        </div>
      `;
    } else if (b.owner === 'neutral') {
      actionsHtml = `
        <div class="action-grid">
          <button class="action-btn primary" data-order="extort" type="button">
            <strong>Racketter (Gratuit)</strong>
            <span>Envoie : ${escapeHtml(bestFor('extort'))} · +3% Heat</span>
          </button>
          <button class="action-btn" data-buy-front="1" type="button">
            <strong>Acheter façade (${fmtMoney(buyCost)})</strong>
            <span>Prise instantanée · 0% Heat</span>
          </button>
        </div>
      `;
    } else if (b.owner === 'player') {
      const racketTypes: RacketType[] = ['protection', 'speakeasy', 'gambling', 'distillery', 'safehouse'];
      const racketRow =
        b.kind !== 'hq'
          ? `
        <div class="racket-row">
          ${racketTypes
            .map((rt) => {
              const rm = RACKETS[rt];
              const isCur = b.racket === rt;
              return `
                <button class="racket-chip ${isCur ? 'active' : ''}" data-racket="${rt}" type="button">
                  <strong>${rm.icon} ${escapeHtml(rm.shortName)}</strong>
                  <small>${isCur ? 'Actif' : fmtMoney(rm.cost)} · +$${rm.weeklyIncome}/s</small>
                </button>
              `;
            })
            .join('')}
        </div>`
          : '';

      actionsHtml = `
        ${racketRow}
        <div class="action-grid">
          <button class="action-btn primary" data-order="guard" type="button">
            <strong>Poster un garde (${b.guardIds.length})</strong>
            <span>Envoie : ${escapeHtml(bestFor('guard'))}</span>
          </button>
          ${
            b.securityLevel < 3
              ? `<button class="action-btn" data-upgrade-sec="1" type="button">
                  <strong>Sécurité Niv.${b.securityLevel + 1} (${fmtMoney(secCost)})</strong>
                  <span>+35 PV & défense armée</span>
                </button>`
              : ''
          }
          ${
            b.hp < b.maxHp
              ? `<button class="action-btn" data-repair="1" type="button">
                  <strong>Réparer (${fmtMoney(repairCost)})</strong>
                  <span>Restaurer ${Math.round(b.hp)}/${b.maxHp} PV</span>
                </button>`
              : ''
          }
          ${
            b.kind === 'hq' || b.racket === 'safehouse'
              ? `<button class="action-btn" data-order="heal" type="button">
                  <strong>Envoyer se soigner</strong>
                  <span>Envoie : ${escapeHtml(bestFor('heal'))}</span>
                </button>`
              : ''
          }
        </div>
      `;
    } else {
      // Rival building!
      actionsHtml = `
        <div class="action-grid">
          <button class="action-btn danger" data-order="assault" type="button">
            <strong>Assaut armé</strong>
            <span>Envoie : ${escapeHtml(bestFor('assault'))} · Capture</span>
          </button>
          <button class="action-btn primary" data-order="driveby" type="button">
            <strong>Drive-by 🚗</strong>
            <span>Envoie : ${escapeHtml(bestFor('driveby'))} · Rapide</span>
          </button>
          <button class="action-btn danger" data-order="bomb" type="button">
            <strong>Attentat ✹ ($250)</strong>
            <span>Envoie : ${escapeHtml(bestFor('bomb'))} · Gros dégâts</span>
          </button>
        </div>
      `;
    }

    container.innerHTML = `
      <div class="sheet-header">
        <div>
          <h3 class="sheet-title">${escapeHtml(b.name)}</h3>
          <div class="sheet-sub">
            <span class="owner-badge" style="background:${faction.color}">${escapeHtml(faction.name)}</span>
            <span class="mono">PV ${Math.round(b.hp)}/${b.maxHp}</span>
            ${weeklyRev > 0 ? `<span class="mono">+${fmtMoney(weeklyRev)}/sem</span>` : ''}
            ${b.racket !== 'none' ? `<span>${racket.icon} ${escapeHtml(racket.shortName)}</span>` : ''}
            ${isRaided ? `<span style="color:#4f86c6;font-weight:700">FERMÉ PAR POLICE</span>` : ''}
          </div>
        </div>
        <button class="btn-close-sheet" id="btn-sheet-close" type="button" aria-label="Fermer">×</button>
      </div>
      ${actionsHtml}
    `;

    container.querySelector('#btn-sheet-close')?.addEventListener('click', () => this.closeDrawer());

    container.querySelectorAll<HTMLButtonElement>('[data-order]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const order = btn.dataset.order as OrderType;
        const res = this.engine.issueOrder(null, b.id, order);
        this.showToast(res.message);
      });
    });

    container.querySelector('[data-buy-front]')?.addEventListener('click', () => {
      const res = this.engine.buyFront(b.id);
      this.showToast(res.message);
    });

    container.querySelectorAll<HTMLButtonElement>('[data-racket]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.engine.installRacket(b.id, btn.dataset.racket as RacketType);
        this.showToast(res.message);
      });
    });

    container.querySelector('[data-upgrade-sec]')?.addEventListener('click', () => {
      const res = this.engine.upgradeSecurity(b.id);
      this.showToast(res.message);
    });

    container.querySelector('[data-repair]')?.addEventListener('click', () => {
      const res = this.engine.repairBuilding(b.id);
      this.showToast(res.message);
    });

    container.querySelectorAll<HTMLButtonElement>('[data-bail]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.engine.bailOutGangster(btn.dataset.bail!);
        this.showToast(res.message);
      });
    });
  }

  private renderCrewTab(container: HTMLElement): void {
    const crew = this.engine.getPlayerGangsters();
    const weaponIds: WeaponId[] = ['revolver', 'shotgun', 'thompson'];
    const vehicleIds: VehicleId[] = ['sedan', 'armored'];

    container.innerHTML = `
      <div class="sheet-header">
        <div>
          <h3 class="sheet-title">Votre Famille (${crew.length}/10)</h3>
          <div class="sheet-sub">Équipez vos hommes en armes & véhicules pour les assauts et drive-bys.</div>
        </div>
        <button class="btn-close-sheet" id="btn-sheet-close" type="button">×</button>
      </div>
      <div class="list-stack">
        ${crew
          .map((g) => {
            const spec = SPECIALTIES[g.specialty];
            return `
              <div class="item-card">
                <div class="item-top">
                  <div>
                    <div class="item-name">${spec.icon} ${escapeHtml(g.name)} « ${escapeHtml(g.nickname)} » · Niv.${g.level}★</div>
                    <div class="item-role">${escapeHtml(spec.name)} · Salaire ${fmtMoney(g.salary)}/sem · PV ${Math.round(g.hp)}/${g.maxHp}</div>
                  </div>
                  ${
                    g.status === 'jailed'
                      ? `<button class="mini-btn owned" data-bail="${g.id}" type="button">Caution $350</button>`
                      : `<button class="mini-btn" data-locate="${g.id}" type="button">Voir ⌖</button>`
                  }
                </div>
                <div class="stats-inline mono">
                  <span>Tir ${g.stats.combat}</span>
                  <span>Intim. ${g.stats.intimidation}</span>
                  <span>Discr. ${g.stats.stealth}</span>
                  <span>Cond. ${g.stats.driving}</span>
                </div>
                <div class="gear-row">
                  ${weaponIds
                    .map((wid) => {
                      const w = WEAPONS[wid];
                      const owned = g.weapon === wid;
                      return `<button class="mini-btn ${owned ? 'owned' : ''}" data-buy-w="${g.id}:${wid}" type="button">${escapeHtml(w.shortName)} ${owned ? '✓' : fmtMoney(w.cost)}</button>`;
                    })
                    .join('')}
                  ${vehicleIds
                    .map((vid) => {
                      const v = VEHICLES[vid];
                      const owned = g.vehicle === vid;
                      return `<button class="mini-btn ${owned ? 'owned' : ''}" data-buy-v="${g.id}:${vid}" type="button">🚗 ${escapeHtml(v.shortName)} ${owned ? '✓' : fmtMoney(v.cost)}</button>`;
                    })
                    .join('')}
                </div>
              </div>
            `;
          })
          .join('')}
      </div>
    `;

    container.querySelector('#btn-sheet-close')?.addEventListener('click', () => this.closeDrawer());

    container.querySelectorAll<HTMLButtonElement>('[data-locate]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const g = this.engine.getGangster(btn.dataset.locate!);
        if (g) {
          this.engine.selectGangster(g.id);
          this.cb.onFocusGrid(g.x, g.y);
          this.closeDrawer();
        }
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-bail]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.engine.bailOutGangster(btn.dataset.bail!);
        this.showToast(res.message);
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-buy-w]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [gid, wid] = btn.dataset.buyW!.split(':');
        const res = this.engine.buyWeapon(gid, wid as WeaponId);
        this.showToast(res.message);
      });
    });

    container.querySelectorAll<HTMLButtonElement>('[data-buy-v]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const [gid, vid] = btn.dataset.buyV!.split(':');
        const res = this.engine.buyVehicle(gid, vid as VehicleId);
        this.showToast(res.message);
      });
    });
  }

  private renderRecruitTab(container: HTMLElement): void {
    const recruits = this.engine.state.recruits;
    container.innerHTML = `
      <div class="sheet-header">
        <div>
          <h3 class="sheet-title">Recrutement Clandestin</h3>
          <div class="sheet-sub">Embauchez des spécialistes au QG (${this.engine.getPlayerGangsters().length}/10).</div>
        </div>
        <div style="display:flex;gap:6px">
          <button class="mini-btn" id="btn-refresh-rec" type="button">↻ $100</button>
          <button class="btn-close-sheet" id="btn-sheet-close" type="button">×</button>
        </div>
      </div>
      <div class="list-stack">
        ${
          recruits.length === 0
            ? `<div class="item-card">Aucun candidat en attente. Actualisez vos contacts pour $100 ou attendez lundi.</div>`
            : recruits
                .map((r) => {
                  const spec = SPECIALTIES[r.specialty];
                  return `
                    <div class="item-card">
                      <div class="item-top">
                        <div>
                          <div class="item-name">${spec.icon} ${escapeHtml(r.name)} « ${escapeHtml(r.nickname)} »</div>
                          <div class="item-role">${escapeHtml(spec.name)} — ${escapeHtml(spec.desc)}</div>
                        </div>
                        <button class="mini-btn owned" data-hire="${r.id}" type="button">${fmtMoney(r.hireCost)}</button>
                      </div>
                      <div class="stats-inline mono">
                        <span>Tir ${r.stats.combat}</span>
                        <span>Intim. ${r.stats.intimidation}</span>
                        <span>Discr. ${r.stats.stealth}</span>
                        <span>Cond. ${r.stats.driving}</span>
                        <span>Salaire ${fmtMoney(r.salary)}/s</span>
                      </div>
                    </div>
                  `;
                })
                .join('')
        }
      </div>
    `;

    container.querySelector('#btn-sheet-close')?.addEventListener('click', () => this.closeDrawer());
    container.querySelector('#btn-refresh-rec')?.addEventListener('click', () => {
      const res = this.engine.refreshRecruits();
      this.showToast(res.message);
    });
    container.querySelectorAll<HTMLButtonElement>('[data-hire]').forEach((btn) => {
      btn.addEventListener('click', () => {
        const res = this.engine.recruitGangster(btn.dataset.hire!);
        this.showToast(res.message);
      });
    });
  }

  private renderLogTab(container: HTMLElement): void {
    const s = this.engine.state;
    const ctrl = this.engine.getControlSummary();
    const sc = SCENARIOS[s.scenarioId];

    container.innerHTML = `
      <div class="sheet-header">
        <div>
          <h3 class="sheet-title">${escapeHtml(sc.title)} — Journal</h3>
          <div class="sheet-sub">Objectif : ${Math.round(ctrl.winRatio * 100)}% du quartier (${ctrl.playerCount}/${ctrl.totalCapturable}) ou détruire les QG rivaux.</div>
        </div>
        <button class="btn-close-sheet" id="btn-sheet-close" type="button">×</button>
      </div>
      <div class="list-stack">
        ${s.logs
          .slice(0, 14)
          .map(
            (l, i) => `
              <div class="log-row ${l.tone}" data-log-idx="${i}">
                <span class="log-day mono">S${l.week}·J${l.day}</span>
                <span>${escapeHtml(l.text)}</span>
              </div>
            `
          )
          .join('')}
      </div>
    `;

    container.querySelector('#btn-sheet-close')?.addEventListener('click', () => this.closeDrawer());
    container.querySelectorAll<HTMLElement>('[data-log-idx]').forEach((row) => {
      row.addEventListener('click', () => {
        const entry = s.logs[Number(row.dataset.logIdx)];
        if (entry && entry.focusX !== undefined && entry.focusY !== undefined) {
          this.cb.onFocusGrid(entry.focusX, entry.focusY);
          this.closeDrawer();
        }
      });
    });
  }
}
