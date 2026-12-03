const width = 900;
const height = 514;
const centerX = width / 2;
const centerY = height / 2;
const eye = 1000;
const tau = Math.PI * 2;
const radians = Math.PI / 180;

export const restView = Object.freeze({ yaw: -12, pitch: -9 });

export function treeProjector({ x, y, zoom, yaw, pitch }) {
  const sy = Math.sin(yaw * radians), cy = Math.cos(yaw * radians);
  const sp = Math.sin(pitch * radians), cp = Math.cos(pitch * radians);
  return (point) => {
    const turnedX = point.x * cy + point.z * sy;
    const turnedZ = point.z * cy - point.x * sy;
    const raisedY = (point.y - centerY) * cp - turnedZ * sp;
    const depth = (point.y - centerY) * sp + turnedZ * cp;
    const scale = zoom * eye / (eye - depth);
    return { x: centerX + x + turnedX * scale, y: centerY + y + raisedY * scale, depth, scale };
  };
}

function seeded(seed) {
  return () => {
    seed = (Math.imul(1664525, seed) + 1013904223) >>> 0;
    return seed / 4294967296;
  };
}

function crown(y) {
  return 8 + 207 * Math.max(0, (y - 75) / 360) ** 0.91;
}

export const treeTop = { x: 0, y: 57, z: 0 };

export function ornamentPosition(point, id, important) {
  let hash = 0;
  for (const char of id) hash = (Math.imul(31, hash) + char.codePointAt(0)) >>> 0;
  const ring = crown(point.y) * 0.9;
  const x = Math.max(-ring * 0.97, Math.min(ring * 0.97, point.x - centerX));
  const y = point.y - 6 + hash % 12;
  const sign = important || hash % 4 !== 0 ? 1 : -1;
  return { x, y, z: sign * Math.sqrt(ring * ring - x * x) };
}

export function treeParticles() {
  const rand = seeded(27093);
  const points = [];
  const add = (x, y, z, size, tone, alpha) => points.push({ x, y, z, size, tone, alpha, phase: rand() * tau });
  for (let tier = 0; tier < 16; tier++) {
    const y = 91 + tier * 21.6;
    const length = crown(y);
    const branches = 7 + Math.floor(tier * 0.71);
    for (let branch = 0; branch < branches; branch++) {
      const angle = tau * branch / branches + tier * 1.83 + (rand() - 0.5) * 0.31;
      const extent = length * (0.81 + rand() * 0.24);
      const droop = 10 + rand() * 19;
      for (let i = 0; i < 25; i++) {
        const t = 0.16 + rand() * 0.89;
        const twig = (rand() - 0.5) * (2 + 32 * Math.sin(t * Math.PI));
        const tipAngle = angle + 0.14 * t + twig / Math.max(19, extent);
        const radius = extent * t + (rand() - 0.5) * 8;
        const py = y - droop * (1 - t) + Math.sin(Math.PI * t) * 8 + (rand() - 0.5) * (4 + 11 * (1 - t));
        const glitter = rand();
        const tone = glitter > 0.95 ? 3 : glitter > 0.77 ? 2 : glitter > 0.36 ? 1 : 0;
        add(Math.cos(tipAngle) * radius, py, Math.sin(tipAngle) * radius, 0.72 + rand() * 1.59, tone, 0.3 + rand() * 0.6);
      }
    }
  }
  for (let i = 0; i < 1200; i++) {
    const t = i / 1199;
    const y = 83 + t * 340;
    const angle = tau * (t * 5.4 + 0.07 * Math.sin(t * 10)) + (rand() - 0.5) * 0.16;
    const radius = crown(y) * (0.93 + rand() * 0.11);
    const spark = rand();
    add(Math.cos(angle) * radius, y + (rand() - 0.5) * (4 + 11 * t), Math.sin(angle) * radius,
      0.7 + rand() * 1.78, spark > 0.98 ? 4 : spark > 0.52 ? 3 : 2, 0.43 + rand() * 0.46);
  }
  for (let i = 0; i < 125; i++) {
    const y = 387 + rand() * 58;
    const angle = rand() * tau;
    const radius = 2 + rand() * (y > 436 ? 20 : 7);
    add(Math.cos(angle) * radius, y, Math.sin(angle) * radius, 1.0 + rand() * 1.5, 1, 0.32 + rand() * 0.37);
  }
  return points;
}

// The shadow is rendered separately so the palace's artwork stays immobile.
export function treeFootprint(project) {
  const base = project({ x: 0, y: 445, z: 0 });
  return { ...base, radius: 211 * base.scale };
}

export function treeOutline(project) {
  const points = [project({ x: 0, y: 38, z: 0 })];
  for (const y of [85, 135, 185, 235, 285, 335, 385, 438]) {
    const radius = crown(y) + 16;
    for (let i = 0; i < 12; i++) {
      const angle = i * tau / 12;
      points.push(project({ x: Math.cos(angle) * radius, y, z: Math.sin(angle) * radius }));
    }
  }
  points.sort((a, b) => a.x - b.x || a.y - b.y);
  const cross = (a, b, c) => (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  const half = (ordered) => {
    const hull = [];
    for (const point of ordered) {
      while (hull.length > 1 && cross(hull.at(-2), hull.at(-1), point) <= 0) hull.pop();
      hull.push(point);
    }
    return hull.slice(0, -1);
  };
  return [...half(points), ...half(points.reverse())].map(({ x, y }) => `${x.toFixed(1)} ${y.toFixed(1)}`).join(' ');
}

const colors = ['82,124,104', '157,143,98', '236,176,100', '255,222,161', '255,244,208'];

function lightSprite(color, glow) {
  const sprite = document.createElement('canvas');
  sprite.width = sprite.height = 48;
  const ctx = sprite.getContext('2d');
  const fill = ctx.createRadialGradient(24, 24, 0, 24, 24, 24);
  fill.addColorStop(0, 'rgba(' + color + ',1)');
  fill.addColorStop(0.15, 'rgba(' + color + ',.94)');
  fill.addColorStop(0.36, 'rgba(' + color + ',' + (glow ? '.24' : '.09') + ')');
  fill.addColorStop(1, 'rgba(' + color + ',0)');
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, 48, 48);
  return sprite;
}

export class TreeVolume {
  constructor(canvas) {
    this.context = canvas.getContext('2d');
    if (!this.context) return;
    const density = Math.max(1.5, Math.min(2, window.devicePixelRatio || 1));
    canvas.width = width * density;
    canvas.height = height * density;
    this.context.scale(density, density);
    this.particles = treeParticles();
    this.sprites = colors.map((color, tone) => lightSprite(color, tone >= 2));
    this.last = 0;
  }

  setView(project) {
    if (!this.context) return;
    this.foot = treeFootprint(project);
    this.projected = this.particles.map(point => ({ ...project(point), point }));
    this.projected.sort((a, b) => a.depth - b.depth);
    this.paint();
  }

  animate(enabled) {
    this.running = enabled;
    cancelAnimationFrame(this.frame);
    if (!enabled || !this.context) return;
    const next = (time) => {
      if (time - this.last >= 40) {
        this.paint(time);
        this.last = time;
      }
      if (this.running) this.frame = requestAnimationFrame(next);
    };
    this.frame = requestAnimationFrame(next);
  }

  paint(time = this.last) {
    if (!this.projected) return;
    const ctx = this.context;
    const { x, y, radius, scale } = this.foot;
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.translate(x, y - 3 * scale);
    ctx.scale(radius, 13 * scale);
    const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    shadow.addColorStop(0, '#030706a6');
    shadow.addColorStop(1, '#03070600');
    ctx.fillStyle = shadow;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
    for (const { x, y, depth, scale, point } of this.projected) {
      const near = Math.max(0, Math.min(1, 0.52 + depth * 0.0027));
      const twinkle = point.tone >= 2 ? 0.79 + 0.21 * Math.sin(time * 0.00145 + point.phase) : 0.95;
      const diameter = point.size * scale * (point.tone === 4 ? 9 : point.tone >= 2 ? 5.5 : 3.5);
      ctx.globalAlpha = point.alpha * (0.29 + 0.71 * near) * twinkle;
      ctx.drawImage(this.sprites[point.tone], x - diameter / 2, y - diameter / 2, diameter, diameter);
    }
    ctx.globalAlpha = 1;
  }
}
