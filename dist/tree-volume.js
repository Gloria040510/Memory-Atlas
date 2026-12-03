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
  for (let i = 0; i < 175; i++) {
    const t = i / 174;
    const y = 83 + t * 340;
    const angle = tau * (t * 3.7 + 0.07 * Math.sin(t * 10)) + (rand() - 0.5) * 0.16;
    const radius = crown(y) * (0.87 + rand() * 0.065);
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

export function treeWood() {
  const surfaces = [];
  const contact = [];
  const floorLights = [];
  const rand = seeded(27421);
  const sides = 9;
  function tube(rings, rooted = false) {
    const grain = Array.from({ length: sides }, () => (rand() - 0.5) * 14);
    for (let row = 1; row < rings.length; row++) {
      for (let side = 0; side < sides; side++) {
        const next = (side + 1) % sides;
        const taper = row / (rings.length - 1);
        const vertices = [rings[row - 1][side], rings[row - 1][next], rings[row][next], rings[row][side]];
        const [a, b, , d] = vertices;
        const edge = { x: b.x - a.x, y: b.y - a.y, z: b.z - a.z };
        const along = { x: d.x - a.x, y: d.y - a.y, z: d.z - a.z };
        const nx = along.y * edge.z - along.z * edge.y;
        const ny = along.z * edge.x - along.x * edge.z;
        const nz = along.x * edge.y - along.y * edge.x;
        const length = Math.max(1e-8, Math.hypot(nx, ny, nz));
        const top = Math.max(0, -ny / length);
        const light = Math.max(0, (-nx * 0.33 - ny * 0.85 + nz * 0.41) / length);
        const distance = Math.hypot(a.x, a.z);
        const lit = (0.42 + 0.59 * light) * (0.55 + 0.45 * Math.exp(-distance / 186));
        const inShadow = rooted ? 0.78 + 0.22 * top : 1;
        const bump = (grain[side] + (rand() - 0.5) * 8) * inShadow;
        const color = `rgb(${Math.round(19 + 70 * lit * inShadow + bump)},${Math.round(23 + 48 * lit * inShadow + bump * 0.7)},${Math.round(21 + 29 * lit + bump * 0.48)})`;
        const opacity = rooted ? Math.min(1, 1.55 - taper * 1.08) : Math.min(1, 0.05 + taper * 1.7);
        const groove = 0.48 + 0.26 * Math.sin(side * 3.4 + row * 0.44);
        surfaces.push({ vertices, color, opacity, groove, light });
      }
    }
  }
  const ring = (position, cross, radius, yRadius, t) =>
    Array.from({ length: sides }, (_, side) => {
      const angle = side * tau / sides;
      const ridge = radius * (1 + 0.17 * Math.sin(side * 4.63 + t * 4.1));
      return {
        x: position.x + Math.cos(angle) * ridge * cross.x,
        y: position.y + Math.sin(angle) * yRadius,
        z: position.z + Math.cos(angle) * ridge * cross.z,
      };
    });

  // Vertical bark rings broaden where the trunk meets the floor.
  const centerline = [[-7, 287, -6, 1], [-4, 331, -1, 7], [-9, 354, 1, 9], [-5, 378, 0, 10], [0, 398, 2, 13], [5, 420, 4, 18], [1, 438, 1, 22], [0, 450, 0, 28]];
  tube(centerline.map(([x, y, z, radius]) =>
    Array.from({ length: sides }, (_, side) => {
      const angle = side * tau / sides;
      const ridge = radius * (1 + 0.27 * Math.sin(side * 4.63 + y * 0.035));
      return { x: x + Math.cos(angle) * ridge, y, z: z + Math.sin(angle) * ridge };
    }),
  ));

  const floor = 447;
  function curve(points, t) {
    const u = 1 - t;
    return [0, 1].map(axis =>
      u ** 3 * points[0][axis] + 3 * u * u * t * points[1][axis] +
      3 * u * t * t * points[2][axis] + t ** 3 * points[3][axis],
    );
  }
  function root(points, girth, lift, divisions) {
    const rings = [];
    const track = [];
    for (let step = 0; step <= divisions; step++) {
      const t = step / divisions;
      const [x, z] = curve(points, t);
      const [ax, az] = curve(points, Math.max(0, t - 0.01));
      const [bx, bz] = curve(points, Math.min(1, t + 0.01));
      const tangent = Math.atan2(bz - az, bx - ax);
      const radius = 0.28 + girth * (1 - t) ** 1.38 * (0.86 + 0.14 * Math.cos(t * 20.4));
      const h = radius * (0.44 + 0.34 * (1 - t));
      const y = floor - h * 0.76 - lift * (1 - t) ** 4.1 + 1.6 * Math.sin(t * 14.2);
      rings.push(ring({ x, y, z }, { x: -Math.sin(tangent), z: Math.cos(tangent) }, radius, h, t));
      track.push({ x, y: floor + 1, z });
      if (step !== 0 && girth > 8) {
        for (let i = 0; i < 4; i++) {
          const across = (rand() - 0.5) * (radius * 2.2 + 26);
          const along = (rand() - 0.5) * 43;
          floorLights.push({
            x: x - Math.sin(tangent) * across + Math.cos(tangent) * along,
            z: z + Math.cos(tangent) * across + Math.sin(tangent) * along,
            y: floor - 1 - rand() * 10 - h * 0.55,
            size: 0.5 + rand() * 1.4,
            tone: rand() < 0.18 ? 3 : 2,
            alpha: (0.17 + rand() * 0.45) * (1 - t * 0.62),
            phase: rand() * tau,
          });
        }
      }
    }
    tube(rings, true);
    contact.push({ track, girth });
  }

  // The large limbs cross the hall in unequal arcs. Smaller forks start on those limbs.
  const routes = [
    { width: 23, lift: 25, path: [[-13, 15], [-52, 85], [-228, 22], [-349, 117]], fork: [0.47, [-195, 144], [-272, 122], [-339, 198]] },
    { width: 21, lift: 22, path: [[13, 8], [60, 39], [169, 12], [375, 111]], fork: [0.52, [209, 61], [259, 145], [363, 174]] },
    { width: 21, lift: 18, path: [[-4, 15], [-80, 29], [-47, 145], [-159, 255]], fork: [0.57, [-52, 138], [-81, 201], [-71, 277]] },
    { width: 19, lift: 26, path: [[8, 11], [22, 75], [130, 112], [116, 277]], fork: [0.46, [64, 138], [102, 198], [78, 262]] },
    { width: 16, lift: 20, path: [[-10, -3], [-47, -2], [-74, -76], [-270, -134]], fork: [0.55, [-111, -75], [-183, -60], [-239, -20]] },
    { width: 16, lift: 24, path: [[11, -5], [57, -2], [69, -136], [216, -162]], fork: [0.55, [114, -76], [168, -71], [270, -19]] },
    { width: 12, lift: 20, path: [[5, -9], [-7, -29], [-33, -111], [-2, -211]] },
  ];
  for (const { width, lift, path, fork } of routes) {
    root(path, width, lift, 16);
    if (fork) root([curve(path, fork[0]), ...fork.slice(1)], width * 0.36, 2.6, 10);
  }
  return { surfaces, contact, floorLights };
}

// The shadow is rendered separately so the palace's artwork stays immobile.
export function treeFootprint(project) {
  const base = project({ x: 0, y: 447, z: 0 });
  return { ...base, radius: 318 * base.scale };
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
  for (let i = 0; i < 12; i++) {
    const angle = i * tau / 12;
    points.push(project({ x: Math.cos(angle) * 115, y: 451, z: Math.sin(angle) * 115 }));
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

const colors = ['96,116,143', '157,143,98', '236,176,100', '255,222,161', '255,244,208'];

// Boughs radiate from the trunk in irregular whorls, with a darker inner crown.
function firCrown() {
  const rand = seeded(61127);
  const faces = [], sprays = [];
  const polar = (a, r, y) => ({ x: Math.cos(a) * r, y, z: Math.sin(a) * r });
  for (let tier = 0; tier < 13; tier++) {
    const y = 83 + tier * 27.2;
    const r = crown(y);
    const count = 8 + Math.floor(tier * 0.65);
    const phase = tier * 2.4;
    for (let i = 0; i < count; i++) {
      const a = i * tau / count + phase;
      const b = a + tau / count;
      const rise = Math.min(41, 10 + tier * 3.3);
      const vertices = [polar(a, r * 0.17, y - rise), polar(b, r * 0.17, y - rise),
        polar(b, r * 0.47, y + 3), polar(a, r * 0.47, y + 3)];
      faces.push({ vertices, color: '#112620', opacity: 1 });
      for (let j = 0; j < 2; j++) {
        const angle = a + (j + rand() * 0.65) * Math.PI / count;
        const tip = r * (0.72 + rand() * 0.29) * (j ? 1 : 0.83);
        sprays.push({
          start: polar(angle - 0.05, r * 0.09, y - rise),
          end: polar(angle, tip, y + (rand() - 0.4) * 22),
          breadth: 3 + r * (0.058 + rand() * 0.046),
          light: (1 + Math.cos(angle + 1.1)) * 0.5,
        });
      }
    }
  }
  return { faces, sprays };
}

function branchMaterials(image) {
  return [0.48, 0.68, 0.86, 1.02].map(brightness => {
    const sprite = document.createElement('canvas');
    sprite.width = image.naturalWidth;
    sprite.height = image.naturalHeight;
    const ctx = sprite.getContext('2d');
    ctx.filter = `saturate(0.72) brightness(${brightness})`;
    ctx.drawImage(image, 0, 0);
    return sprite;
  });
}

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
    this.wood = treeWood();
    this.crown = firCrown();
    const branch = new Image();
    branch.onload = () => {
      this.needles = branchMaterials(branch);
      if (this.project) this.setView(this.project);
    };
    branch.src = new URL('./media/noble-fir-bough.webp', import.meta.url).href;
    this.still = document.createElement('canvas');
    this.still.width = canvas.width;
    this.still.height = canvas.height;
    this.particles = [...treeParticles(), ...this.wood.floorLights];
    this.embers = this.wood.floorLights
      .filter((point, index) => index % 6 === 0 && Math.hypot(point.x, point.z) < 268);
    this.sprites = colors.map((color, tone) => lightSprite(color, tone >= 2));
    this.elapsed = 0;
  }

  setView(project) {
    if (!this.context) return;
    this.project = project;
    this.foot = treeFootprint(project);
    this.projected = this.particles.map(point => ({ ...project(point), point }));
    this.projected.sort((a, b) => a.depth - b.depth);
    this.projectedWood = [...this.wood.surfaces, ...this.crown.faces].map(({ vertices, color, opacity, groove, light }) => {
      const points = vertices.map(project);
      const depth = points.reduce((sum, point) => sum + point.depth, 0) / points.length;
      return { points, color, opacity, groove, light, depth };
    });
    for (const spray of this.crown.sprays) {
      const start = project(spray.start), end = project(spray.end);
      this.projectedWood.push({ start, end, spray, depth: 0.33 * start.depth + 0.67 * end.depth });
    }
    this.projectedWood.sort((a, b) => a.depth - b.depth);
    this.fairyLights = this.projected.filter(({ point, depth }) => point.tone >= 3 && depth > 30 && point.phase < 1.6);
    this.projectedContact = this.wood.contact.map(({ track, girth }) => ({
      line: track.map(project), girth,
    }));
    this.paintStill();
    const buffer = this.still.getContext('2d');
    buffer.clearRect(0, 0, this.still.width, this.still.height);
    buffer.drawImage(this.context.canvas, 0, 0);
    this.paint();
  }

  animate(enabled) {
    this.running = enabled;
    cancelAnimationFrame(this.frame);
    if (!enabled || !this.context) return;
    let previous;
    const next = (time) => {
      previous ??= time;
      if (time - previous >= 40) {
        this.elapsed += Math.min(time - previous, 100);
        previous = time;
        this.paint();
      }
      if (this.running) this.frame = requestAnimationFrame(next);
    };
    this.frame = requestAnimationFrame(next);
  }

  paintStill() {
    if (!this.projected) return;
    const time = this.elapsed;
    const ctx = this.context;
    const { x, y, radius, scale } = this.foot;
    ctx.clearRect(0, 0, width, height);
    ctx.save();
    ctx.translate(x, y - 3 * scale);
    ctx.scale(radius, 34 * scale);
    const shadow = ctx.createRadialGradient(0, 0, 0, 0, 0, 1);
    shadow.addColorStop(0, '#050713db');
    shadow.addColorStop(0.52, '#06091456');
    shadow.addColorStop(1, '#05071300');
    ctx.fillStyle = shadow;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
    ctx.save();
    ctx.lineCap = ctx.lineJoin = 'round';
    for (const { line, girth } of this.projectedContact) {
      ctx.beginPath();
      ctx.moveTo(line[0].x + 2, line[0].y + 3);
      for (const point of line) ctx.lineTo(point.x + 2, point.y + 3);
      ctx.strokeStyle = '#03051038';
      ctx.lineWidth = girth * 0.8 * scale;
      ctx.stroke();
      ctx.strokeStyle = '#05081266';
      ctx.lineWidth = girth * 0.28 * scale;
      ctx.stroke();
    }
    ctx.restore();
    ctx.save();
    ctx.translate(x, y + 8 * scale);
    ctx.scale(radius * 0.76, 39 * scale);
    const pool = ctx.createRadialGradient(-0.01, -0.15, 0, 0, 0, 1);
    pool.addColorStop(0, '#d2813855');
    pool.addColorStop(0.35, '#98774931');
    pool.addColorStop(0.73, '#6e819321');
    pool.addColorStop(1, '#61769000');
    ctx.fillStyle = pool;
    ctx.fillRect(-1, -1, 2, 2);
    ctx.restore();
    let face = 0;
    const drawFace = ({ points, color, opacity, groove, light, spray, start, end }) => {
      if (spray) {
        const dx = end.x - start.x, dy = end.y - start.y;
        const breadth = spray.breadth * end.scale;
        if (!this.needles) return;
        ctx.save();
        ctx.globalAlpha = 1;
        ctx.translate(start.x, start.y);
        ctx.rotate(Math.atan2(dy, dx));
        if (dx < 0) ctx.scale(1, -1);
        const light = Math.max(0, Math.min(3, Math.round(spray.light * 1.45 + (end.depth / 220 + 1) * 0.88)));
        ctx.drawImage(this.needles[light], 0, -breadth, Math.max(breadth * 1.6, Math.hypot(dx, dy)), breadth * 2.5);
        ctx.restore();
        return;
      }
      ctx.globalAlpha = opacity;
      ctx.beginPath();
      ctx.moveTo(points[0].x, points[0].y);
      for (const point of points.slice(1)) ctx.lineTo(point.x, point.y);
      ctx.closePath();
      ctx.fillStyle = color;
      ctx.fill();
      if (groove === undefined) return;
      const [a, b, c, d] = points;
      if (Math.hypot(a.x - b.x, a.y - b.y) < 1.1) return;
      const tip = groove + 0.08;
      ctx.beginPath();
      ctx.moveTo(a.x + (b.x - a.x) * groove, a.y + (b.y - a.y) * groove);
      ctx.lineTo(d.x + (c.x - d.x) * tip, d.y + (c.y - d.y) * tip);
      ctx.strokeStyle = light > 0.6 ? '#cda16d29' : '#0709148a';
      ctx.lineWidth = light > 0.6 ? 0.48 : 0.63;
      ctx.stroke();
    };
    for (const { x, y, depth, scale, point } of this.projected) {
      while (face < this.projectedWood.length && this.projectedWood[face].depth < depth)
        drawFace(this.projectedWood[face++]);
      const near = Math.max(0, Math.min(1, 0.52 + depth * 0.0027));
      const twinkle = point.tone >= 2 ? 0.79 + 0.21 * Math.sin(time * 0.00145 + point.phase) : 0.95;
      const diameter = point.size * scale * (point.tone === 4 ? 9 : point.tone >= 2 ? 5.5 : 3.5);
      ctx.globalAlpha = point.alpha * (0.29 + 0.71 * near) * twinkle;
      ctx.drawImage(this.sprites[point.tone], x - diameter / 2, y - diameter / 2, diameter, diameter);
    }
    while (face < this.projectedWood.length) drawFace(this.projectedWood[face++]);
    ctx.globalAlpha = 1;
  }

  paint() {
    if (!this.projected) return;
    const ctx = this.context, time = this.elapsed;
    ctx.clearRect(0, 0, width, height);
    ctx.drawImage(this.still, 0, 0, width, height);
    for (const { point, x, y, scale } of this.fairyLights) {
      const glow = 0.5 + 0.5 * Math.sin(time * 0.0017 + point.phase * 7);
      const size = (5 + glow * 4) * scale;
      ctx.globalAlpha = 0.18 + glow * 0.45;
      ctx.drawImage(this.sprites[3], x - size / 2, y - size / 2, size, size);
    }
    for (const ember of this.embers) {
      const progress = (ember.phase / tau + time * (0.000057 + ember.size * 0.000036)) % 1;
      const curve = Math.sin(progress * Math.PI);
      const { x, y, scale } = this.project({
        x: ember.x + Math.sin(ember.phase + progress * 4.4) * progress * 34,
        y: ember.y - (52 + ember.size * 69) * progress,
        z: ember.z + Math.cos(ember.phase + progress * 3.2) * progress * 27,
      });
      const diameter = (4.2 + ember.size * 2.3) * scale;
      const shimmer = 0.76 + 0.24 * Math.sin(time * 0.004 + ember.phase * 2);
      ctx.globalAlpha = curve * curve * shimmer * (0.46 + ember.alpha * 0.53);
      ctx.drawImage(this.sprites[3], x - diameter / 2, y - diameter / 2, diameter, diameter);
    }
    ctx.globalAlpha = 1;
  }
}
