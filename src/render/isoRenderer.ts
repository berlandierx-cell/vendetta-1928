import { FACTIONS, RACKETS } from '../game/constants';
import type { Building, GameState, Gangster, PolicePatrol } from '../game/types';

const TILE_W = 92;
const TILE_H = 46;
const Z_UNIT = 34;

const BUILDING_PALETTES = [
  { left: '#5c4138', right: '#3d2a24', roof: '#4e3932', trim: '#7a5a4d' }, // Brick brownstone
  { left: '#58534a', right: '#3a3630', roof: '#4b473f', trim: '#787164' }, // Weathered limestone
  { left: '#474c54', right: '#2d3138', roof: '#3d424a', trim: '#636a75' }, // Art Deco slate
  { left: '#66533e', right: '#453728', roof: '#574634', trim: '#876f54' }, // Warm sandstone
];

export interface RendererCallbacks {
  onTapBuilding: (buildingId: string) => void;
  onTapGangster: (gangsterId: string) => void;
  onTapEmpty: () => void;
}

interface HitPoly {
  buildingId: string;
  depth: number;
  cx: number;
  topY: number;
  bottomY: number;
  halfW: number;
}

export class IsoRenderer {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: RendererCallbacks;

  // Camera state (world coords in unscaled iso pixels)
  public camX = 0;
  public camY = 220;
  public zoom = 1;
  private targetCamX: number | null = null;
  private targetCamY: number | null = null;

  private dpr = 1;
  private viewW = 800;
  private viewH = 600;
  private animTime = 0;

  // Rain streaks
  private rainDrops: { x: number; y: number; len: number; speed: number }[] = [];

  // Pointer / Touch gestures
  private pointers = new Map<number, { x: number; y: number }>();
  private downPos: { x: number; y: number } | null = null;
  private isDragging = false;
  private lastPinchDist = 0;

  // Latest frame hitboxes for accurate 3D building tapping
  private buildingHits: HitPoly[] = [];
  private gangsterHits: { id: string; sx: number; sy: number }[] = [];

  constructor(canvas: HTMLCanvasElement, callbacks: RendererCallbacks) {
    this.canvas = canvas;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('Canvas 2D context unavailable');
    this.ctx = ctx;
    this.callbacks = callbacks;

    for (let i = 0; i < 42; i++) {
      this.rainDrops.push({
        x: Math.random(),
        y: Math.random(),
        len: 10 + Math.random() * 14,
        speed: 0.45 + Math.random() * 0.45,
      });
    }

    this.resize();
    this.bindEvents();
  }

  public resize(): void {
    const rect = this.canvas.getBoundingClientRect();
    this.viewW = Math.max(1, rect.width);
    this.viewH = Math.max(1, rect.height);
    this.dpr = Math.min(window.devicePixelRatio || 1, 2);
    this.canvas.width = Math.round(this.viewW * this.dpr);
    this.canvas.height = Math.round(this.viewH * this.dpr);
  }

  public centerOnGrid(gx: number, gy: number, instant = false): void {
    const { x, y } = this.gridToWorld(gx, gy);
    if (instant) {
      this.camX = x;
      this.camY = y;
      this.targetCamX = null;
      this.targetCamY = null;
    } else {
      this.targetCamX = x;
      this.targetCamY = y;
    }
  }

  public setDefaultZoomForViewport(gridSize: number): void {
    // Fit comfortably on smartphones while keeping buildings readable and tappable
    const isMobile = this.viewW < 640;
    const base = isMobile ? 0.88 : 1.02;
    this.zoom = Math.max(0.62, Math.min(1.2, base * (10 / Math.max(9.5, gridSize * 0.92))));
  }

  public adjustZoom(factor: number): void {
    this.zoom = Math.max(0.45, Math.min(2.1, this.zoom * factor));
  }

  public gridToWorld(gx: number, gy: number): { x: number; y: number } {
    return {
      x: (gx - gy) * (TILE_W / 2),
      y: (gx + gy) * (TILE_H / 2),
    };
  }

  private worldToScreen(wx: number, wy: number): { sx: number; sy: number } {
    return {
      sx: (wx - this.camX) * this.zoom + this.viewW / 2,
      sy: (wy - this.camY) * this.zoom + this.viewH / 2,
    };
  }

  private bindEvents(): void {
    this.canvas.addEventListener('pointerdown', (e) => {
      this.canvas.setPointerCapture(e.pointerId);
      this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      this.targetCamX = null;
      this.targetCamY = null;

      if (this.pointers.size === 1) {
        this.downPos = { x: e.clientX, y: e.clientY };
        this.isDragging = false;
      } else if (this.pointers.size === 2) {
        this.isDragging = true;
        this.lastPinchDist = this.getPinchDistance();
      }
    });

    this.canvas.addEventListener('pointermove', (e) => {
      const prev = this.pointers.get(e.pointerId);
      if (!prev) return;

      const cur = { x: e.clientX, y: e.clientY };
      if (this.pointers.size === 1) {
        const dx = cur.x - prev.x;
        const dy = cur.y - prev.y;
        if (this.downPos && Math.hypot(cur.x - this.downPos.x, cur.y - this.downPos.y) > 9) {
          this.isDragging = true;
        }
        if (this.isDragging) {
          this.camX -= dx / this.zoom;
          this.camY -= dy / this.zoom;
        }
        this.pointers.set(e.pointerId, cur);
      } else if (this.pointers.size === 2) {
        this.pointers.set(e.pointerId, cur);
        const dist = this.getPinchDistance();
        if (this.lastPinchDist > 10 && dist > 10) {
          const scale = dist / this.lastPinchDist;
          this.adjustZoom(scale);
        }
        this.lastPinchDist = dist;
      }
    });

    const endPointer = (e: PointerEvent) => {
      const wasTap = this.pointers.size === 1 && !this.isDragging && this.downPos;
      this.pointers.delete(e.pointerId);
      if (this.pointers.size < 2) this.lastPinchDist = 0;

      if (wasTap) {
        const rect = this.canvas.getBoundingClientRect();
        this.handleTap(e.clientX - rect.left, e.clientY - rect.top);
      }
      if (this.pointers.size === 0) {
        this.downPos = null;
        this.isDragging = false;
      }
    };

    this.canvas.addEventListener('pointerup', endPointer);
    this.canvas.addEventListener('pointercancel', endPointer);

    this.canvas.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const factor = e.deltaY < 0 ? 1.12 : 0.89;
        this.adjustZoom(factor);
      },
      { passive: false }
    );
  }

  private getPinchDistance(): number {
    const pts = [...this.pointers.values()];
    if (pts.length < 2) return 0;
    return Math.hypot(pts[0].x - pts[1].x, pts[0].y - pts[1].y);
  }

  private handleTap(sx: number, sy: number): void {
    // 1. Prefer tapping a player gangster within generous touch radius
    let bestG: { id: string; d: number } | null = null;
    for (const g of this.gangsterHits) {
      const d = Math.hypot(g.sx - sx, g.sy - sy);
      if (d < 28 && (!bestG || d < bestG.d)) {
        bestG = { id: g.id, d };
      }
    }
    if (bestG) {
      this.callbacks.onTapGangster(bestG.id);
      return;
    }

    // 2. Check 3D buildings front-to-back
    const sorted = [...this.buildingHits].sort((a, b) => b.depth - a.depth);
    for (const h of sorted) {
      if (
        sx >= h.cx - h.halfW &&
        sx <= h.cx + h.halfW &&
        sy >= h.topY &&
        sy <= h.bottomY
      ) {
        this.callbacks.onTapBuilding(h.buildingId);
        return;
      }
    }

    this.callbacks.onTapEmpty();
  }

  public render(state: GameState, dt: number): void {
    this.animTime += dt;

    // Smooth camera pan lerp
    if (this.targetCamX !== null && this.targetCamY !== null) {
      const lerp = Math.min(1, dt * 7);
      this.camX += (this.targetCamX - this.camX) * lerp;
      this.camY += (this.targetCamY - this.camY) * lerp;
      if (Math.hypot(this.targetCamX - this.camX, this.targetCamY - this.camY) < 1.5) {
        this.camX = this.targetCamX;
        this.camY = this.targetCamY;
        this.targetCamX = null;
        this.targetCamY = null;
      }
    }

    const ctx = this.ctx;
    ctx.save();
    ctx.scale(this.dpr, this.dpr);

    // 1. Atmospheric 1920s midnight backdrop
    const bgGrad = ctx.createRadialGradient(
      this.viewW * 0.5,
      this.viewH * 0.42,
      40,
      this.viewW * 0.5,
      this.viewH * 0.5,
      Math.max(this.viewW, this.viewH) * 0.78
    );
    bgGrad.addColorStop(0, '#181c24');
    bgGrad.addColorStop(1, '#0b0d12');
    ctx.fillStyle = bgGrad;
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // World transform
    ctx.save();
    ctx.translate(this.viewW / 2, this.viewH / 2);
    ctx.scale(this.zoom, this.zoom);
    ctx.translate(-this.camX, -this.camY);

    // 2. Ground tiles (roads, parks, building lots)
    const n = state.gridSize;
    const buildingById = new Map<string, Building>();
    for (const b of state.buildings) buildingById.set(b.id, b);

    for (let y = 0; y < n; y++) {
      for (let x = 0; x < n; x++) {
        const tile = state.tiles[y][x];
        const { x: wx, y: wy } = this.gridToWorld(x, y);
        if (tile.kind === 'road') {
          this.drawRoadTile(ctx, wx, wy, tile.roadMask, x, y);
        } else if (tile.kind === 'park') {
          this.drawParkTile(ctx, wx, wy);
        } else {
          const b = tile.buildingId ? buildingById.get(tile.buildingId) : undefined;
          this.drawLotBase(ctx, wx, wy, b, state.selectedBuildingId === b?.id);
        }
      }
    }

    // 3. Selected gangster active route path on the road
    const selectedG = state.gangsters.find((g) => g.id === state.selectedGangsterId);
    if (selectedG && selectedG.path.length > 0 && selectedG.faction === 'player') {
      this.drawOrderPath(ctx, selectedG);
    }

    // 4. Depth-sorted renderables (buildings, gangsters, police cars)
    type RenderItem = { depth: number; draw: () => void };
    const items: RenderItem[] = [];
    this.buildingHits = [];
    this.gangsterHits = [];

    for (const b of state.buildings) {
      items.push({
        depth: b.x + b.y + 0.1,
        draw: () => this.drawBuilding(ctx, b, state),
      });
    }

    for (const g of state.gangsters) {
      if (g.status === 'jailed') continue;
      items.push({
        depth: g.x + g.y + 0.42,
        draw: () => this.drawGangster(ctx, g, state.selectedGangsterId === g.id),
      });
    }

    for (const p of state.patrols) {
      items.push({
        depth: p.x + p.y + 0.45,
        draw: () => this.drawPoliceCar(ctx, p),
      });
    }

    items.sort((a, b) => a.depth - b.depth);
    for (const item of items) item.draw();

    // 5. Visual effects (gunfire tracers, explosions, rings)
    this.drawEffects(ctx, state);

    // 6. Floating combat/income numbers
    this.drawFloatingTexts(ctx, state);

    ctx.restore();

    // 7. Screen-space subtle noir rain overlay
    if (state.weatherRain) {
      this.drawRain(ctx, dt);
    }

    ctx.restore();
  }

  private drawDiamond(ctx: CanvasRenderingContext2D, wx: number, wy: number, w = TILE_W, h = TILE_H): void {
    ctx.beginPath();
    ctx.moveTo(wx, wy - h / 2);
    ctx.lineTo(wx + w / 2, wy);
    ctx.lineTo(wx, wy + h / 2);
    ctx.lineTo(wx - w / 2, wy);
    ctx.closePath();
  }

  private drawRoadTile(ctx: CanvasRenderingContext2D, wx: number, wy: number, mask: number, gx: number, gy: number): void {
    // Wet 1920s asphalt
    this.drawDiamond(ctx, wx, wy, TILE_W + 1, TILE_H + 1);
    ctx.fillStyle = '#1c2028';
    ctx.fill();
    ctx.strokeStyle = 'rgba(255, 240, 200, 0.04)';
    ctx.lineWidth = 1;
    ctx.stroke();

    // Dashed amber road centerlines
    ctx.strokeStyle = 'rgba(217, 168, 78, 0.24)';
    ctx.lineWidth = 1.4;
    ctx.setLineDash([4, 5]);
    if (mask & 1) {
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx + TILE_W * 0.25, wy - TILE_H * 0.25);
      ctx.stroke();
    }
    if (mask & 4) {
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx - TILE_W * 0.25, wy + TILE_H * 0.25);
      ctx.stroke();
    }
    if (mask & 2) {
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx + TILE_W * 0.25, wy + TILE_H * 0.25);
      ctx.stroke();
    }
    if (mask & 8) {
      ctx.beginPath();
      ctx.moveTo(wx, wy);
      ctx.lineTo(wx - TILE_W * 0.25, wy - TILE_H * 0.25);
      ctx.stroke();
    }
    ctx.setLineDash([]);

    // Warm streetlamp glow at major intersections
    if (gx % 3 === 0 && gy % 3 === 0) {
      const glow = ctx.createRadialGradient(wx, wy - 4, 2, wx, wy - 4, 34);
      glow.addColorStop(0, 'rgba(245, 194, 96, 0.22)');
      glow.addColorStop(1, 'rgba(245, 194, 96, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(wx, wy - 4, 34, 0, Math.PI * 2);
      ctx.fill();

      // Tiny cast-iron lamppost
      ctx.strokeStyle = '#383d47';
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(wx - 22, wy - 2);
      ctx.lineTo(wx - 22, wy - 18);
      ctx.stroke();
      ctx.fillStyle = '#ffd98a';
      ctx.beginPath();
      ctx.arc(wx - 22, wy - 19, 2.3, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawParkTile(ctx: CanvasRenderingContext2D, wx: number, wy: number): void {
    // Sidewalk border
    this.drawDiamond(ctx, wx, wy, TILE_W, TILE_H);
    ctx.fillStyle = '#30343d';
    ctx.fill();

    // Dark noir emerald park grass
    this.drawDiamond(ctx, wx, wy, TILE_W * 0.86, TILE_H * 0.86);
    ctx.fillStyle = '#233b2e';
    ctx.fill();

    // Trees
    const trees = [
      { ox: -14, oy: -4, r: 9 },
      { ox: 12, oy: -2, r: 8 },
      { ox: 0, oy: 7, r: 7.5 },
    ];
    for (const t of trees) {
      ctx.fillStyle = 'rgba(0,0,0,0.35)';
      ctx.beginPath();
      ctx.ellipse(wx + t.ox + 2, wy + t.oy + 4, t.r, t.r * 0.55, 0, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#2f543f';
      ctx.beginPath();
      ctx.arc(wx + t.ox, wy + t.oy - 4, t.r, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = '#3e6b50';
      ctx.beginPath();
      ctx.arc(wx + t.ox - 2, wy + t.oy - 6, t.r * 0.55, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  private drawLotBase(
    ctx: CanvasRenderingContext2D,
    wx: number,
    wy: number,
    b: Building | undefined,
    selected: boolean
  ): void {
    // Concrete sidewalk slab
    this.drawDiamond(ctx, wx, wy, TILE_W, TILE_H);
    ctx.fillStyle = '#2c3038';
    ctx.fill();

    if (b && b.owner !== 'neutral') {
      const f = FACTIONS[b.owner];
      this.drawDiamond(ctx, wx, wy, TILE_W * 0.94, TILE_H * 0.94);
      ctx.strokeStyle = f.color;
      ctx.globalAlpha = selected ? 0.95 : 0.48;
      ctx.lineWidth = selected ? 2.6 : 1.6;
      ctx.stroke();
      ctx.globalAlpha = 1;
    } else if (selected) {
      this.drawDiamond(ctx, wx, wy, TILE_W * 0.94, TILE_H * 0.94);
      ctx.strokeStyle = '#f2e4c4';
      ctx.lineWidth = 2.4;
      ctx.stroke();
    }
  }

  private drawBuilding(ctx: CanvasRenderingContext2D, b: Building, state: GameState): void {
    const { x: wx, y: wy } = this.gridToWorld(b.x, b.y);
    const bw = TILE_W * 0.78;
    const bh = TILE_H * 0.78;
    const hPx = b.height * Z_UNIT;
    const selected = state.selectedBuildingId === b.id;
    const isRaided = b.raidedUntilDay > state.totalDays;

    // Record screen-space hitbox for crisp tapping
    const topScreen = this.worldToScreen(wx, wy - hPx - bh / 2);
    const botScreen = this.worldToScreen(wx, wy + bh / 2);
    this.buildingHits.push({
      buildingId: b.id,
      depth: b.x + b.y,
      cx: topScreen.sx,
      topY: topScreen.sy - 8,
      bottomY: botScreen.sy + 4,
      halfW: (bw / 2) * this.zoom,
    });

    const pal =
      b.kind === 'police'
        ? { left: '#3c526e', right: '#26364a', roof: '#33465e', trim: '#6389b8' }
        : b.kind === 'hq'
          ? { left: '#5e4b35', right: '#3d3021', roof: '#4d3d2a', trim: FACTIONS[b.owner].color }
          : BUILDING_PALETTES[b.styleVariant % BUILDING_PALETTES.length];

    // Drop shadow
    ctx.fillStyle = 'rgba(0, 0, 0, 0.36)';
    ctx.beginPath();
    ctx.moveTo(wx + bw / 2, wy);
    ctx.lineTo(wx + bw / 2 + 12, wy + 6);
    ctx.lineTo(wx + 10, wy + bh / 2 + 6);
    ctx.lineTo(wx, wy + bh / 2);
    ctx.closePath();
    ctx.fill();

    // Left facade
    ctx.beginPath();
    ctx.moveTo(wx - bw / 2, wy);
    ctx.lineTo(wx, wy + bh / 2);
    ctx.lineTo(wx, wy + bh / 2 - hPx);
    ctx.lineTo(wx - bw / 2, wy - hPx);
    ctx.closePath();
    ctx.fillStyle = pal.left;
    ctx.fill();

    // Right facade (shadowed)
    ctx.beginPath();
    ctx.moveTo(wx + bw / 2, wy);
    ctx.lineTo(wx, wy + bh / 2);
    ctx.lineTo(wx, wy + bh / 2 - hPx);
    ctx.lineTo(wx + bw / 2, wy - hPx);
    ctx.closePath();
    ctx.fillStyle = pal.right;
    ctx.fill();

    // Illuminated 1920s windows on both walls
    const floors = Math.max(1, Math.floor(hPx / 16));
    const cols = 3;
    for (let fl = 0; fl < floors; fl++) {
      const zOff = 10 + fl * 15;
      if (zOff > hPx - 7) break;
      for (let c = 0; c < cols; c++) {
        const t = (c + 0.5) / cols;
        const litHash = (b.x * 13 + b.y * 7 + fl * 5 + c * 11) % 5;
        const isLit = !isRaided && litHash !== 0;

        // Left wall window
        const lx = wx - bw / 2 + t * (bw / 2);
        const ly = wy + t * (bh / 2) - zOff;
        ctx.fillStyle = isLit ? 'rgba(247, 206, 118, 0.72)' : 'rgba(18, 22, 28, 0.72)';
        ctx.fillRect(lx - 2.4, ly - 3.2, 4.6, 5.2);

        // Right wall window
        const rx = wx + bw / 2 - t * (bw / 2);
        const ry = wy + t * (bh / 2) - zOff;
        ctx.fillStyle = isLit && litHash !== 2 ? 'rgba(222, 175, 89, 0.52)' : 'rgba(14, 17, 23, 0.75)';
        ctx.fillRect(rx - 2.4, ry - 3.2, 4.6, 5.2);
      }
    }

    // Roof polygon
    const roofY = wy - hPx;
    this.drawDiamond(ctx, wx, roofY, bw, bh);
    ctx.fillStyle = pal.roof;
    ctx.fill();

    // Parapet border (colored by owner faction!)
    ctx.strokeStyle =
      selected
        ? '#fff2cf'
        : b.owner !== 'neutral'
          ? FACTIONS[b.owner].color
          : pal.trim;
    ctx.lineWidth = selected ? 2.5 : b.owner !== 'neutral' ? 1.8 : 1;
    ctx.stroke();

    // Inner recessed roof terrace
    this.drawDiamond(ctx, wx, roofY, bw * 0.76, bh * 0.76);
    ctx.fillStyle = 'rgba(12, 14, 18, 0.34)';
    ctx.fill();

    // Faction roof banner / racket badge
    const badgeColor =
      b.kind === 'police' ? '#467ab8' : FACTIONS[b.owner].color;
    const badgeIcon =
      b.kind === 'hq'
        ? '♛'
        : b.kind === 'police'
          ? '★'
          : b.racket !== 'none'
            ? RACKETS[b.racket].icon
            : '';

    if (badgeIcon || b.owner !== 'neutral') {
      ctx.fillStyle = '#12151c';
      ctx.beginPath();
      ctx.arc(wx, roofY, 10.5, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = badgeColor;
      ctx.lineWidth = 2;
      ctx.stroke();

      ctx.fillStyle = b.owner === 'player' ? '#f7d88b' : '#f2ece1';
      ctx.font = 'bold 11px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(badgeIcon || '•', wx, roofY + 0.5);
    }

    // Guard indicator dots
    if (b.guardIds.length > 0) {
      for (let i = 0; i < b.guardIds.length; i++) {
        ctx.fillStyle = FACTIONS[b.owner].color;
        ctx.beginPath();
        ctx.arc(wx - 12 + i * 7, roofY + 13, 2.8, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Raided pulsing police badge
    if (isRaided) {
      const pulse = 0.55 + 0.45 * Math.sin(this.animTime * 8);
      ctx.fillStyle = `rgba(70, 122, 184, ${pulse})`;
      ctx.font = 'bold 9px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('FERMÉ', wx, roofY - 14);
    }

    // Burning flames if bombed
    if (b.burningTimer > 0) {
      for (let i = 0; i < 4; i++) {
        const fx = wx + Math.sin(this.animTime * 9 + i * 2) * 8;
        const fy = roofY - 4 - ((this.animTime * 22 + i * 7) % 16);
        ctx.fillStyle = i % 2 === 0 ? 'rgba(255, 130, 40, 0.85)' : 'rgba(255, 210, 75, 0.85)';
        ctx.beginPath();
        ctx.arc(fx, fy, 4.5 - i * 0.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }

    // Building HP bar (shown when damaged or selected)
    if (b.hp < b.maxHp || selected) {
      const barW = 34;
      const ratio = Math.max(0, b.hp / b.maxHp);
      ctx.fillStyle = 'rgba(10, 12, 16, 0.85)';
      ctx.fillRect(wx - barW / 2, roofY - 22, barW, 4.5);
      ctx.fillStyle = ratio > 0.5 ? '#5ec285' : ratio > 0.25 ? '#e0a538' : '#d94545';
      ctx.fillRect(wx - barW / 2 + 0.5, roofY - 21.5, (barW - 1) * ratio, 3.5);
    }
  }

  private drawOrderPath(ctx: CanvasRenderingContext2D, g: Gangster): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(232, 188, 96, 0.8)';
    ctx.lineWidth = 2.4;
    ctx.setLineDash([6, 5]);
    ctx.beginPath();
    const start = this.gridToWorld(g.x, g.y);
    ctx.moveTo(start.x, start.y);
    for (const pt of g.path) {
      const p = this.gridToWorld(pt.x, pt.y);
      ctx.lineTo(p.x, p.y);
    }
    ctx.stroke();
    ctx.setLineDash([]);

    const last = g.path[g.path.length - 1];
    const lp = this.gridToWorld(last.x, last.y);
    ctx.fillStyle = '#e8bc60';
    ctx.beginPath();
    ctx.arc(lp.x, lp.y, 4.2, 0, Math.PI * 2);
    ctx.fill();
    ctx.restore();
  }

  private drawGangster(ctx: CanvasRenderingContext2D, g: Gangster, selected: boolean): void {
    const { x: wx, y: wy } = this.gridToWorld(g.x, g.y);
    const factionColor = FACTIONS[g.faction].color;

    // Track screen coords for touch tapping
    if (g.faction === 'player') {
      const sp = this.worldToScreen(wx, wy - 8);
      this.gangsterHits.push({ id: g.id, sx: sp.sx, sy: sp.sy });
    }

    // Selection halo
    if (selected) {
      const pulse = 1 + Math.sin(this.animTime * 6) * 0.1;
      ctx.strokeStyle = '#f5d27a';
      ctx.lineWidth = 2.2;
      ctx.beginPath();
      ctx.ellipse(wx, wy, 15 * pulse, 8.5 * pulse, 0, 0, Math.PI * 2);
      ctx.stroke();
    }

    if (g.vehicle !== 'foot') {
      // Stylized 1920s Noir Sedan / Armored Coupe
      ctx.save();
      ctx.translate(wx, wy - 3);
      const isArmored = g.vehicle === 'armored';

      // Soft headlight cone
      const hlAngle = g.facing + Math.PI / 4;
      const hx = Math.cos(hlAngle) * 18;
      const hy = Math.sin(hlAngle) * 10;
      const hl = ctx.createRadialGradient(hx * 0.5, hy * 0.5, 1, hx, hy, 18);
      hl.addColorStop(0, 'rgba(255, 232, 165, 0.35)');
      hl.addColorStop(1, 'rgba(255, 232, 165, 0)');
      ctx.fillStyle = hl;
      ctx.beginPath();
      ctx.arc(hx, hy, 18, 0, Math.PI * 2);
      ctx.fill();

      // Car shadow
      ctx.fillStyle = 'rgba(0,0,0,0.45)';
      ctx.beginPath();
      ctx.ellipse(0, 4, 13, 6.5, 0, 0, Math.PI * 2);
      ctx.fill();

      // Car body
      ctx.fillStyle = isArmored ? '#2a3038' : '#1b1f26';
      ctx.strokeStyle = factionColor;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.roundRect(-11, -5, 22, 10, 4);
      ctx.fill();
      ctx.stroke();

      // Cabin roof
      ctx.fillStyle = factionColor;
      ctx.beginPath();
      ctx.roundRect(-6, -8, 12, 6, 2);
      ctx.fill();
      ctx.restore();
    } else {
      // Trenchcoat + Fedora silhouette
      ctx.fillStyle = 'rgba(0, 0, 0, 0.45)';
      ctx.beginPath();
      ctx.ellipse(wx, wy + 2, 7.5, 4, 0, 0, Math.PI * 2);
      ctx.fill();

      // Coat body
      ctx.fillStyle = '#20242c';
      ctx.strokeStyle = factionColor;
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(wx - 5.5, wy + 1);
      ctx.lineTo(wx - 4, wy - 12);
      ctx.lineTo(wx + 4, wy - 12);
      ctx.lineTo(wx + 5.5, wy + 1);
      ctx.closePath();
      ctx.fill();
      ctx.stroke();

      // Head + Fedora hat
      ctx.fillStyle = '#e5cfa8';
      ctx.beginPath();
      ctx.arc(wx, wy - 14.5, 3.3, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = '#15171c';
      ctx.beginPath();
      ctx.ellipse(wx, wy - 16.5, 6.2, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = factionColor;
      ctx.fillRect(wx - 3.3, wy - 19, 6.6, 2.4);
    }

    // Progress bar for active work (extort/bomb/bribe)
    if ((g.status === 'working' || g.status === 'fighting') && g.order && g.order.progress > 0) {
      const p = Math.min(1, g.order.progress);
      ctx.fillStyle = 'rgba(0,0,0,0.8)';
      ctx.fillRect(wx - 14, wy - 29, 28, 4);
      ctx.fillStyle = '#f2c96b';
      ctx.fillRect(wx - 13.5, wy - 28.5, 27 * p, 3);
    }

    // Health bar if damaged
    if (g.hp < g.maxHp) {
      const r = Math.max(0, g.hp / g.maxHp);
      ctx.fillStyle = 'rgba(0,0,0,0.8)';
      ctx.fillRect(wx - 12, wy - 24, 24, 3.5);
      ctx.fillStyle = r > 0.5 ? '#5ec285' : '#e05252';
      ctx.fillRect(wx - 11.5, wy - 23.5, 23 * r, 2.5);
    }
  }

  private drawPoliceCar(ctx: CanvasRenderingContext2D, p: PolicePatrol): void {
    const { x: wx, y: wy } = this.gridToWorld(p.x, p.y);
    ctx.save();
    ctx.translate(wx, wy - 3);

    // Shadow
    ctx.fillStyle = 'rgba(0,0,0,0.45)';
    ctx.beginPath();
    ctx.ellipse(0, 4, 13, 6.5, 0, 0, Math.PI * 2);
    ctx.fill();

    // Black & white cruiser
    ctx.fillStyle = '#161b24';
    ctx.strokeStyle = '#6da0e0';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(-11, -5, 22, 10, 4);
    ctx.fill();
    ctx.stroke();

    ctx.fillStyle = '#e8edf5';
    ctx.fillRect(-5, -7.5, 10, 5.5);

    // Flashing siren beacon
    const flash = Math.sin(this.animTime * 16) > 0;
    const beaconColor = p.sirenOn ? (flash ? '#ff3b3b' : '#3b8bff') : '#467ab8';
    ctx.fillStyle = beaconColor;
    ctx.beginPath();
    ctx.arc(0, -8.5, 2.5, 0, Math.PI * 2);
    ctx.fill();

    if (p.sirenOn) {
      const glow = ctx.createRadialGradient(0, -8.5, 1, 0, -8.5, 22);
      glow.addColorStop(0, flash ? 'rgba(255, 59, 59, 0.45)' : 'rgba(59, 139, 255, 0.45)');
      glow.addColorStop(1, 'rgba(0, 0, 0, 0)');
      ctx.fillStyle = glow;
      ctx.beginPath();
      ctx.arc(0, -8.5, 22, 0, Math.PI * 2);
      ctx.fill();
    }

    ctx.restore();
  }

  private drawEffects(ctx: CanvasRenderingContext2D, state: GameState): void {
    for (const fx of state.effects) {
      const t = fx.age / fx.duration;
      const alpha = Math.max(0, 1 - t);
      const p1 = this.gridToWorld(fx.x, fx.y);

      if (fx.kind === 'muzzle' && fx.tx !== undefined && fx.ty !== undefined) {
        const p2 = this.gridToWorld(fx.tx, fx.ty);
        ctx.strokeStyle = `rgba(255, 224, 138, ${alpha})`;
        ctx.lineWidth = 2;
        ctx.beginPath();
        ctx.moveTo(p1.x, p1.y - 10);
        ctx.lineTo(p2.x, p2.y - 16);
        ctx.stroke();

        ctx.fillStyle = `rgba(255, 240, 180, ${alpha})`;
        ctx.beginPath();
        ctx.arc(p1.x, p1.y - 10, 5 * alpha, 0, Math.PI * 2);
        ctx.fill();
      } else if (fx.kind === 'explosion') {
        const radius = 12 + t * 44;
        const grad = ctx.createRadialGradient(p1.x, p1.y - 18, 2, p1.x, p1.y - 18, radius);
        grad.addColorStop(0, `rgba(255, 240, 180, ${alpha})`);
        grad.addColorStop(0.5, `rgba(255, 115, 35, ${alpha * 0.85})`);
        grad.addColorStop(1, 'rgba(60, 20, 10, 0)');
        ctx.fillStyle = grad;
        ctx.beginPath();
        ctx.arc(p1.x, p1.y - 18, radius, 0, Math.PI * 2);
        ctx.fill();
      } else if (fx.kind === 'takeover' || fx.kind === 'siren_ring') {
        const r = 14 + t * 48;
        ctx.strokeStyle = fx.color;
        ctx.globalAlpha = alpha;
        ctx.lineWidth = 3 * alpha;
        ctx.beginPath();
        ctx.ellipse(p1.x, p1.y, r, r * 0.5, 0, 0, Math.PI * 2);
        ctx.stroke();
        ctx.globalAlpha = 1;
      }
    }
  }

  private drawFloatingTexts(ctx: CanvasRenderingContext2D, state: GameState): void {
    ctx.save();
    ctx.font = '700 12px "JetBrains Mono", monospace';
    ctx.textAlign = 'center';
    for (const ft of state.floatingTexts) {
      const t = ft.age / ft.duration;
      const alpha = Math.max(0, 1 - t * t);
      const p = this.gridToWorld(ft.x, ft.y);
      const y = p.y - 36 - t * 32;
      ctx.globalAlpha = alpha;
      ctx.fillStyle = 'rgba(0, 0, 0, 0.78)';
      ctx.fillText(ft.text, p.x + 1, y + 1);
      ctx.fillStyle = ft.color;
      ctx.fillText(ft.text, p.x, y);
    }
    ctx.restore();
  }

  private drawRain(ctx: CanvasRenderingContext2D, dt: number): void {
    ctx.save();
    ctx.strokeStyle = 'rgba(185, 205, 230, 0.13)';
    ctx.lineWidth = 1;
    ctx.beginPath();
    for (const d of this.rainDrops) {
      d.y += d.speed * dt;
      d.x -= d.speed * dt * 0.18;
      if (d.y > 1) {
        d.y = -0.05;
        d.x = Math.random() * 1.15;
      }
      const rx = d.x * this.viewW;
      const ry = d.y * this.viewH;
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - d.len * 0.22, ry + d.len);
    }
    ctx.stroke();
    ctx.restore();
  }
}
