import { hash } from './importers.js';

const center = 450;
const canopy = [
  'M450 73',
  'C440 102 416 133 392 151 C404 153 417 150 428 144',
  'C406 170 379 186 350 199 C363 202 380 198 393 190',
  'C372 219 337 240 308 252 C325 258 348 252 366 242',
  'C339 273 303 295 269 307 C286 314 313 310 335 296',
  'C307 334 266 353 228 369 C246 378 277 371 295 362',
  'C267 392 221 414 181 429 C212 441 267 441 309 426',
  'C337 445 393 450 422 439 C447 450 484 451 513 439',
  'C549 450 581 441 610 428 C649 442 696 443 724 428',
  'C685 418 641 395 614 364 C637 373 657 371 674 366',
  'C635 353 598 331 574 299 C595 307 614 310 633 304',
  'C597 292 564 273 538 244 C556 252 577 255 590 249',
  'C557 235 526 217 505 192 C524 199 538 200 552 194',
  'C523 185 494 165 474 143 C487 149 501 151 510 146',
  'C483 127 459 103 450 73 Z',
].join(' ');

const anchors = [
  [448, 128], [475, 182], [391, 232], [532, 278],
  [355, 320], [551, 381], [428, 366], [477, 316],
  [304, 399], [489, 415], [583, 336], [373, 407],
  [411, 274], [472, 233], [620, 408], [429, 199],
  [519, 352], [432, 420],
];
const ornamentColors = ['#a8634e', '#bda072', '#64837a', '#bf8b5c', '#8c685d', '#899873'];

function random(key) {
  let value = 0;
  for (const ch of hash(key))
    value = (Math.imul(value, 31) + ch.charCodeAt(0)) >>> 0;
  return value / 4294967296;
}

function slots() {
  const result = [];
  for (let row = 0; row < 14; row++) {
    const y = 108 + row * 24;
    const width = Math.max(14, (y - 83) * 0.62);
    for (let x = center - width + 10 + (row % 2) * 8; x <= center + width - 5; x += 25) {
      const index = result.length;
      result.push({
        x: x + (random('needle-x-' + index) - 0.5) * 6,
        y: y + (random('needle-y-' + index) - 0.5) * 7,
      });
    }
  }
  return result;
}

export function treePositions(nodes, themes) {
  const points = new Map();
  const topics = nodes.filter((node) => node.type === 'topic');
  const themeColors = new Map(themes.map((theme) => [theme.id, theme.color]));
  const available = slots();
  const near = (a, b) => Math.hypot(a.x - b.x, a.y - b.y);

  function reserve(spot, minimum) {
    for (let i = available.length - 1; i >= 0; i--) {
      if (near(available[i], spot) < minimum) available.splice(i, 1);
    }
  }

  topics.forEach((topic, index) => {
    const loose = available[Math.floor(available.length / 2)];
    const anchor = topics.length === 1 ? [449, 256]
      : topics.length === 2 ? [[413, 204], [531, 316]][index]
      : anchors[index];
    const spot = anchor ? { x: anchor[0], y: anchor[1] } : (loose ?? { x: 450, y: 259 });
    const color = topic.color ?? ornamentColors[index % ornamentColors.length];
    points.set(topic.id, { ...spot, color });
    reserve(spot, 20);
  });

  for (const node of nodes) {
    if (points.has(node.id)) continue;
    const topic = node.topics.find((id) => points.has(id));
    const anchor = points.get(topic) ?? { x: center, y: 272 + random(node.id) * 117 };
    const preferred = {
      x: anchor.x + (random(node.id + '-x') - 0.5) * 126,
      y: anchor.y + (random(node.id + '-y') - 0.4) * 143,
    };
    let best = 0;
    let distance = Infinity;
    for (const [index, spot] of available.entries()) {
      const score = near(spot, preferred);
      if (score < distance) {
        best = index;
        distance = score;
      }
    }
    const [spot] = available.splice(best, 1);
    points.set(node.id, {
      ...(spot ?? anchor),
      color: points.get(topic)?.color ?? themeColors.get(node.topics[0]) ?? '#a9956f',
    });
  }
  return points;
}

export function treeLabels(nodes, points) {
  const sides = [[], []];
  for (const [index, node] of nodes.filter((item) => item.type === 'topic').entries()) {
    const point = points.get(node.id);
    const side = Math.abs(point.x - center) < 20 ? index % 2 : Number(point.x > center);
    if (sides[side].length < 8) sides[side].push({ node, point });
  }
  const result = new Map();
  sides.forEach((list, side) => {
    list.sort((a, b) => a.point.y - b.point.y);
    const direction = side === 0 ? -1 : 1;
    let previous = 48;
    list.forEach(({ node, point }, index) => {
      const x = side === 0 ? 169 : 731;
      const y = Math.min(453 - (list.length - index - 1) * 39, Math.max(previous + 39, point.y));
      previous = y;
      const lines = [''];
      let width = 0;
      for (const char of node.label.trim()) {
        const unit = /[^\u0000-\u00ff]/.test(char) ? 1 : 0.55;
        if (width + unit > 9) {
          if (lines.length === 2) {
            lines[1] = lines[1].trimEnd() + '…';
            break;
          }
          lines.push('');
          width = 0;
        }
        lines[lines.length - 1] += char;
        width += unit;
      }
      result.set(node.id, { x, y, direction, lines: lines.map((line) => line.trim()) });
    });
  });
  return result;
}

export function letterFrame(svg, star) {
  const frame = svg('g', { class: 'letter-frame', 'aria-hidden': 'true' });
  frame.append(svg('path', { d: 'M43 76V38h38m738 0h38v38M43 442v35h38m738 0h38v-35' }));
  for (const [x, y, r] of [[133, 130, 4], [212, 241, 4], [268, 139, 3], [640, 138, 3], [699, 214, 4], [788, 153, 4], [741, 350, 3], [111, 388, 3]]) {
    const spark = star(r, 'paper-spark');
    spark.setAttribute('transform', `translate(${x} ${y})`);
    frame.append(spark);
  }
  return frame;
}

export function treeArtwork(svg, star) {
  const scene = svg('g', { class: 'tree-artwork', 'aria-hidden': 'true' });
  const defs = svg('defs');
  const gradient = svg('linearGradient', { id: 'atlas-pine', x1: '18%', x2: '80%', y1: '12%', y2: '100%' });
  for (const [offset, color] of [['0%', '#476557'], ['48%', '#294a3d'], ['100%', '#142f26']])
    gradient.append(svg('stop', { offset, 'stop-color': color }));
  const clip = svg('clipPath', { id: 'atlas-tree-clip' });
  clip.append(svg('path', { d: canopy }));
  const vignette = svg('linearGradient', { id: 'atlas-winter-vignette' });
  for (const [offset, opacity] of [['0%', 0.55], ['19%', 0.24], ['35%', 0], ['65%', 0], ['81%', 0.24], ['100%', 0.55]])
    vignette.append(svg('stop', { offset, 'stop-color': '#071512', 'stop-opacity': opacity }));
  const light = svg('radialGradient', { id: 'atlas-winter-light' });
  light.append(
    svg('stop', { offset: '0%', 'stop-color': '#ffd592', 'stop-opacity': 0.58 }),
    svg('stop', { offset: '100%', 'stop-color': '#e8a85a', 'stop-opacity': 0 }),
  );
  const imageFade = svg('linearGradient', { id: 'atlas-winter-fade', x2: '0%', y2: '100%' });
  imageFade.append(
    svg('stop', { offset: '0%', 'stop-color': 'black' }),
    svg('stop', { offset: '5.5%', 'stop-color': 'white' }),
    svg('stop', { offset: '100%', 'stop-color': 'white' }),
  );
  const mask = svg('mask', { id: 'atlas-winter-mask', maskUnits: 'userSpaceOnUse', x: 0, y: 45, width: 900, height: 478 });
  mask.append(svg('rect', { x: 0, y: 45, width: 900, height: 478, fill: 'url(#atlas-winter-fade)' }));
  defs.append(gradient, clip, vignette, light, imageFade, mask);
  scene.append(
    defs,
    svg('ellipse', { class: 'tree-ground', cx: 451, cy: 475, rx: 127, ry: 5 }),
    svg('path', { class: 'tree-trunk', d: 'M443 400L457 399L465 473Q451 477 436 472Z' }),
    svg('path', { class: 'tree-canopy', d: canopy, fill: 'url(#atlas-pine)' }),
  );
  const clipped = svg('g', { 'clip-path': 'url(#atlas-tree-clip)' });
  const woodcut = svg('g', { class: 'pine-lines' });
  for (let row = 0; row < 12; row++) {
    const y = 107 + row * 29;
    const spread = (y - 67) * 0.74;
    for (const side of [-1, 1]) {
      const tip = center + side * spread;
      woodcut.append(svg('path', {
        d: `M450 ${y - 8} Q${450 + side * spread * 0.42} ${y + 26} ${tip} ${y + 41}`,
      }));
      for (let needle = 1; needle < 9; needle++) {
        const n = needle / 9;
        const x = 450 + side * spread * n;
        const start = y - 5 + n * 40;
        const length = 12 + n * 16 + random(row + ':' + side + ':' + needle) * 10;
        woodcut.append(svg('path', {
          d: `M${x} ${start} q${side * (length / 2)} -6 ${side * length} -${12 + n * 8}`,
        }));
      }
    }
  }
  const garlands = svg('g', { class: 'tree-garlands' });
  for (const d of [
    'M412 149 Q461 184 508 156',
    'M377 208 Q453 253 550 211',
    'M323 266 Q444 323 591 260',
    'M271 322 Q461 387 642 317',
    'M221 385 Q455 455 696 381',
  ]) garlands.append(svg('path', { d }));
  clipped.append(woodcut, garlands);
  for (let i = 0; i < 58; i++) {
    const x = 204 + random('grain-x-' + i) * 495;
    const y = 101 + random('grain-y-' + i) * 332;
    clipped.append(svg('circle', { class: 'pine-grain', cx: x, cy: y, r: i % 5 === 0 ? 1.25 : 0.65 }));
  }
  scene.append(clipped);
  scene.append(
    svg('image', {
      class: 'winter-tree-image',
      href: 'media/december-night-tree.webp',
      y: 45,
      width: 900,
      height: 478,
      preserveAspectRatio: 'none',
      mask: 'url(#atlas-winter-mask)',
    }),
    svg('rect', { width: 900, height: 514, fill: 'url(#atlas-winter-vignette)' }),
  );
  const lights = svg('g', { class: 'winter-lights' });
  for (const [index, [x, y]] of [[450, 49], [430, 139], [482, 173], [395, 216], [503, 225], [355, 277], [445, 307], [539, 284], [321, 352], [394, 376], [526, 364], [568, 389]].entries()) {
    lights.append(svg('circle', {
      cx: x,
      cy: y,
      r: index === 0 ? 57 : 15,
      fill: 'url(#atlas-winter-light)',
      style: `--light-delay: ${-index * 0.83}s`,
    }));
  }
  scene.append(lights);
  const topper = svg('g', { class: 'tree-topper', transform: 'translate(450 43)' });
  topper.append(svg('circle', { r: 25 }), star(20, 'tree-star'), star(8, 'tree-star-center'));
  scene.append(topper);
  return scene;
}

export function winterAtmosphere(svg) {
  const air = svg('g', { class: 'winter-atmosphere', 'aria-hidden': 'true' });
  for (let index = 0; index < 36; index++) {
    const near = index % 6 === 0;
    const x = 19 + random('winter-x-' + index) * 862;
    const y = 18 + random('winter-y-' + index) * 473;
    const duration = 11 + random('winter-speed-' + index) * 15;
    const drift = 15 + random('winter-drift-' + index) * 31;
    air.append(svg('circle', {
      class: near ? 'snow-particle snow-near' : 'snow-particle',
      cx: x,
      cy: y,
      r: near ? 2.5 : 0.8 + random('winter-size-' + index) * 0.8,
      style: `--snow-duration: ${duration}s; --snow-delay: ${-duration * random('winter-phase-' + index)}s; --snow-drift: ${drift}px`,
    }));
  }
  return air;
}
