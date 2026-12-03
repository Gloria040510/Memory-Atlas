import { silent, type AudioFeatures } from './audio';
import type { InstallationScene } from './scene';
import { palettes, type Hand, type Memory, type Stage, type Theme } from './types';

const turn = 2 * Math.PI;
const mix = (from: number, to: number, rate: number) => from + (to - from) * rate;
const markerLevels = [.64, .41, .54, .28, .78];

function pointCloud() {
  let seed = 47221;
  const random = () => {
    seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
  return Array.from({ length: 2300 }, (_, i) => {
    const h = random() ** 1.13;
    const strand = i % 4 === 0;
    return {
      h,
      angle: strand ? h * turn * 5.5 + (random() - .5) * .33 : random() * turn,
      radius: (1 - h) ** .89 * (strand ? .99 : .22 + random() ** .53 * .83),
      driftX: random() - .5,
      driftY: random() - .5,
      size: random() ** 3 * .86 + .47,
      light: .26 + random() * .55,
    };
  });
}

function framing(w: number, h: number, intro: boolean) {
  const rise = Math.min(h * (intro ? .61 : .65), w * 1.17);
  return { x: w / 2, y: h * (intro ? .53 : .48) + rise * .5, rise, width: rise * .38 };
}

export class CanvasDecemberScene implements InstallationScene {
  readonly canvas = document.createElement('canvas');
  private readonly ctx: CanvasRenderingContext2D;
  private readonly backdrop = new Image();
  private skyMotion = matchMedia('(prefers-reduced-motion: reduce)');
  private readonly points = pointCloud();
  private memories: Memory[] = [];
  private animation = 0;
  private previous = 0;
  private time = 0;
  private age = 0;
  private rotation = 0;
  private spin = 0;
  private scatter = 0;
  private breath = 1;
  private energy = 0;
  private focus = 0;
  private width = 1;
  private height = 1;
  private intro = true;
  private theme: Theme = 'Champagne';
  private dirty = true;
  private composite?: () => void;
  stage: Stage = 'beginning';
  selected: number | null = null;
  hands: Hand[] = [];
  audio: AudioFeatures = silent;
  onFrame?: (dt: number) => void;
  covered = false;

  constructor(host: HTMLDivElement, palaceUrl: string) {
    const ctx = this.canvas.getContext('2d', { alpha: true });
    if (!ctx) throw new Error('Canvas 2D is unavailable');
    this.ctx = ctx;
    this.canvas.setAttribute('aria-hidden', 'true');
    this.canvas.dataset.renderer = 'canvas-2d';
    this.backdrop.onload = () => { this.dirty = true; };
    this.backdrop.src = palaceUrl;
    host.appendChild(this.canvas);
    this.animation = requestAnimationFrame(this.frame);
  }

  layout(width: number, height: number, intro: boolean) {
    this.width = Math.max(1, width);
    this.height = Math.max(1, height);
    this.intro = intro;
    const ratio = Math.min(window.devicePixelRatio || 1, 1.35, 1600 / Math.max(this.width, this.height));
    this.canvas.width = Math.max(1, Math.round(this.width * ratio));
    this.canvas.height = Math.max(1, Math.round(this.height * ratio));
    this.dirty = true;
  }

  begin() {
    this.stage = 'formation';
    this.selected = null;
    this.time = this.age = this.rotation = this.spin = 0;
    this.breath = 1;
    this.scatter = .52;
    this.dirty = true;
  }

  setTheme(theme: Theme) { this.theme = theme; this.dirty = true; }
  setMemories(items: Memory[]) { this.memories = items; this.dirty = true; }
  setComposite(paint?: () => void) { this.composite = paint; }

  private starPositions(w: number, h: number, tree = framing(w, h, this.intro)) {
    return this.memories.map((item, i) => {
      const level = markerLevels[i % markerLevels.length];
      const offset = (i % 2 ? .74 : -.74) * Math.cos(this.rotation * .45);
      const x = tree.x + offset * tree.width * (1 - level) ** .89 * this.breath;
      const y = tree.y - tree.rise * level;
      return { item, x: x / w, y: y / h };
    });
  }

  markers() {
    return this.stage === 'memories' ? this.starPositions(this.width, this.height) : [];
  }

  nearest(x: number, y: number, radius = 72) {
    let match;
    for (const marker of this.markers()) {
      const distance = Math.hypot((marker.x - x) * this.width, (marker.y - y) * this.height);
      if (distance < radius) { radius = distance; match = marker.item; }
    }
    return match;
  }

  private frame = (now: number) => {
    this.animation = requestAnimationFrame(this.frame);
    const elapsed = this.previous ? Math.min(.18, (now - this.previous) / 1000) : .016;
    const dt = Math.min(elapsed, .05);
    this.previous = now;
    this.onFrame?.(elapsed);
    const active = this.stage === 'formation' || this.stage === 'memories';
    if (!this.dirty && !this.composite && (this.stage === 'beginning' || this.covered)) return;
    this.dirty = false;
    const hands = active ? this.hands : [];
    let sweep = 0;
    for (const hand of hands) if (hand.gesture === 'Swipe') sweep += Math.max(-2, Math.min(2, hand.vx));
    const separation = hands.length === 2 ? Math.hypot(hands[0].x - hands[1].x, hands[0].y - hands[1].y) : .45;
    this.spin = mix(this.spin, sweep, dt * 2);
    this.breath = mix(this.breath, 1 + (separation - .45) * .36 + (active ? .15 * this.audio.bass : 0), dt * 2.8);
    this.energy = mix(this.energy, active ? this.audio.rms * .63 + this.audio.treble * .22 : 0, dt * 2.6);
    this.focus = mix(this.focus, active && this.selected !== null ? 1 : 0, dt * 5);
    if (active) this.age += dt;
    this.scatter = mix(this.scatter, active ? Math.max(0, 1 - this.age / 5.6) * .57 : 0, dt * 2.2);
    this.time += active ? dt : 0;
    this.rotation += active ? dt * (.27 + this.spin * 1.5) : 0;
    this.draw(this.ctx, this.intro, hands);
    this.composite?.();
  };

  private draw(ctx: CanvasRenderingContext2D, intro: boolean, hands: Hand[]) {
    const { width: w, height: h } = ctx.canvas;
    const p = palettes[this.theme];
    const tree = framing(w, h, intro);
    const unit = Math.min(w, h);
    ctx.globalAlpha = 1;
    ctx.fillStyle = p.background;
    if (intro) ctx.clearRect(0, 0, w, h);
    else ctx.fillRect(0, 0, w, h);
    const { naturalWidth: iw, naturalHeight: ih } = this.backdrop;
    if (!intro && iw && ih) {
      const scale = Math.max(w / iw, h / ih);
      ctx.globalAlpha = .94;
      ctx.drawImage(this.backdrop, (w - iw * scale) / 2, (h - ih * scale) / 2, iw * scale, ih * scale);
      if (!this.skyMotion.matches) {
        const x = (w - iw * scale) / 2 + iw * scale * .11;
        const y = (h - ih * scale) / 2 + ih * scale * .80;
        const radius = unit * .11;
        const candle = ctx.createRadialGradient(x, y, 0, x, y, radius);
        candle.addColorStop(0, '#eaba69'); candle.addColorStop(1, '#eaba6900');
        ctx.globalAlpha = .10 + .045 * Math.sin(this.time * 1.3);
        ctx.fillStyle = candle; ctx.fillRect(x - radius, y - radius, radius * 2, radius * 2);
      }
      ctx.globalAlpha = 1;
    }
    const glow = ctx.createRadialGradient(tree.x, h * .49, 0, tree.x, h * .49, tree.rise * .72);
    glow.addColorStop(0, p.aura + '88');
    glow.addColorStop(1, p.background + '00');
    ctx.fillStyle = glow;
    ctx.fillRect(0, 0, w, h);

    const radius = unit * .18;
    const scale = Math.max(.75, Math.min(2.2, unit / 680));
    const forces = hands.map(hand => ({ x: hand.x * w, y: hand.y * h,
      strength: hand.gesture === 'Closed Fist' ? .48 : hand.gesture === 'Open Palm' ? -.44 : .10 }));
    const treeWidth = tree.width * this.breath;
    for (const dot of this.points) {
      const a = dot.angle + this.rotation;
      const depth = Math.sin(a);
      const r = dot.radius * treeWidth;
      let x = tree.x + Math.cos(a) * r + dot.driftX * tree.rise * this.scatter;
      let y = tree.y - tree.rise * dot.h + depth * r * .19 + dot.driftY * tree.rise * this.scatter;
      for (const hand of forces) {
        const dx = hand.x - x, dy = hand.y - y;
        const distance = Math.hypot(dx, dy) / radius;
        const pull = hand.strength * Math.max(0, 1 - distance) ** 2;
        x += dx * pull;
        y += dy * pull;
      }
      const shimmer = (Math.sin(this.time * .82 + dot.angle * 2) + 1) * .035;
      const size = dot.size * scale * (1 + this.energy * .48);
      ctx.globalAlpha = Math.min(1, dot.light * (.75 + depth * .22 + shimmer + this.energy) * (1 - this.focus * .44));
      ctx.fillStyle = dot.size > 1.07 ? p.white : dot.light < .44 ? p.ink : p.light;
      ctx.fillRect(x, y, size, size);
    }
    ctx.globalAlpha = 1;
    this.star(ctx, tree.x, tree.y - tree.rise, scale * 8, 1, p.white, p.light);
    if (this.stage === 'memories') {
      for (const marker of this.starPositions(w, h, tree)) {
        const selected = this.selected === marker.item.id;
        this.star(ctx, marker.x * w, marker.y * h, scale * (selected ? 12 : 6), selected ? 1 : .86 - this.focus * .34, p.white, p.light);
      }
    }
  }

  private star(ctx: CanvasRenderingContext2D, x: number, y: number, r: number, opacity: number, light: string, halo: string) {
    ctx.globalAlpha = opacity;
    const glow = ctx.createRadialGradient(x, y, 0, x, y, r * 4);
    glow.addColorStop(0, halo + 'a5');
    glow.addColorStop(1, halo + '00');
    ctx.fillStyle = glow;
    ctx.fillRect(x - 4 * r, y - 4 * r, 8 * r, 8 * r);
    ctx.fillStyle = light;
    ctx.beginPath();
    for (let i = 0; i < 8; i++) {
      const a = i * Math.PI / 4, reach = i % 2 ? r * .24 : r;
      ctx.lineTo(x + Math.cos(a) * reach, y + Math.sin(a) * reach);
    }
    ctx.closePath();
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  snapshot(width: number, height: number, paint: (canvas: HTMLCanvasElement) => void) {
    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d', { alpha: false });
    if (!ctx) throw new Error('Canvas 2D is unavailable');
    this.draw(ctx, false, []);
    paint(canvas);
  }

  dispose() {
    cancelAnimationFrame(this.animation);
    this.backdrop.onload = null;
    this.canvas.remove();
  }
}
