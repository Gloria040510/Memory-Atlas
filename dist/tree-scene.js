import { hash } from './importers.js';

const center = 450;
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

function hallLights(svg) {
  const lights = svg('g', { class: 'winter-hall-lights' });
  const candle = svg('radialGradient', { id: 'atlas-candle-glow' });
  const reflection = svg('radialGradient', { id: 'atlas-candle-reflection' });
  const moon = svg('radialGradient', { id: 'atlas-moon-air' });
  for (const [gradient, color, stops] of [
    [candle, '#f5a34a', [['0%', 0.7], ['24%', 0.37], ['62%', 0.09], ['100%', 0]]],
    [reflection, '#eaa34d', [['0%', 0.25], ['30%', 0.14], ['100%', 0]]],
    [moon, '#749bc9', [['0%', 0.22], ['32%', 0.14], ['100%', 0]]],
  ]) {
    for (const [offset, opacity] of stops)
      gradient.append(svg('stop', { offset, 'stop-color': color, 'stop-opacity': opacity }));
  }
  lights.append(candle, reflection, moon);
  lights.append(svg('ellipse', {
    class: 'winter-moon-air', cx: 581, cy: 113, rx: 65, ry: 42, fill: 'url(#atlas-moon-air)',
  }));

  // The larger glows sit over the foreground sconces in the palace plate.
  for (const [index, [x, y, size, floorY]] of [
    [20, 58, 15], [68, 300, 37, 438], [142, 325, 19, 409],
    [760, 325, 19, 410], [828, 300, 38, 440], [884, 57, 14],
  ].entries()) {
    const timing = `--flame-speed:${2.3 + index * 0.49}s;--flame-delay:-${index * 1.17 + 0.7}s`;
    lights.append(svg('ellipse', {
      class: 'winter-candle-aura', cx: x, cy: y + 2, rx: size, ry: size * 1.2,
      fill: 'url(#atlas-candle-glow)', style: timing,
    }));
    if (floorY) lights.append(svg('ellipse', {
      class: 'winter-candle-reflection', cx: x, cy: floorY, rx: size * 0.55, ry: size * 1.48,
      fill: 'url(#atlas-candle-reflection)', style: timing,
    }));
  }
  return lights;
}

export function winterHall(svg) {
  const hall = svg('g', { class: 'winter-hall', 'aria-hidden': 'true', 'clip-path': 'url(#atlas-hall-crop)' });
  const crop = svg('clipPath', { id: 'atlas-hall-crop' });
  crop.append(svg('rect', { width: 900, height: 514 }));
  const shade = svg('radialGradient', { id: 'atlas-hall-shade', cx: '50%', cy: '58%', r: '71%' });
  for (const [offset, opacity] of [['32%', 0.03], ['69%', 0.15], ['100%', 0.68]])
    shade.append(svg('stop', { offset, 'stop-color': '#080d1b', 'stop-opacity': opacity }));
  hall.append(
    crop,
    shade,
    svg('rect', { width: 900, height: 514, fill: '#080d1b' }),
    svg('image', {
      class: 'winter-hall-image', href: 'media/december-grand-hall.webp',
      y: -42, width: 900, height: 556, preserveAspectRatio: 'none',
    }),
    svg('rect', { width: 900, height: 514, fill: 'url(#atlas-hall-shade)' }),
    hallLights(svg),
  );
  for (let index = 0; index < 72; index++) {
    hall.append(svg('circle', {
      class: 'winter-sky-star',
      cx: 40 + random('hall-x-' + index) * 820,
      cy: 18 + random('hall-y-' + index) * 439,
      r: index % 13 === 0 ? 1.33 : 0.45 + random('hall-r-' + index) * 0.47,
      opacity: 0.16 + random('hall-a-' + index) * 0.54,
    }));
  }
  return hall;
}

export function treeArtwork(svg) {
  const scene = svg('g', { class: 'tree-artwork', 'aria-hidden': 'true' });
  const light = svg('radialGradient', { id: 'atlas-winter-light' });
  light.append(
    svg('stop', { offset: '0%', 'stop-color': '#ffd592', 'stop-opacity': 0.58 }),
    svg('stop', { offset: '100%', 'stop-color': '#e8a85a', 'stop-opacity': 0 }),
  );
  scene.append(light);
  // Project the cone and its winding ribbons into a small set of SVG draw groups.
  const dots = Array.from({ length: 12 }, () => []);
  for (let index = 0; index < 4000; index++) {
    const depth = Math.sqrt(random('fir-y-' + index));
    const angle = random('fir-a-' + index) * Math.PI * 2;
    const radius = depth * 227 * (0.69 + 0.31 * random('fir-r-' + index));
    const ribbon = index >= 3110;
    const turn = depth * 37.5 + (index % 2) * 1.17;
    const phase = ribbon ? turn + (angle - Math.PI) * 0.16 : angle;
    const z = Math.sin(phase);
    const x = center + Math.cos(phase) * (ribbon ? depth * 220 : radius);
    const y = 69 + depth * 357 + z * (ribbon ? 21 : 15) * depth;
    const group = ribbon ? 8 + index % 4 : (z > 0 ? 4 : 0) + Math.floor(random('fir-light-' + index) * 4);
    dots[group].push('M' + x.toFixed(1) + ' ' + y.toFixed(1) + 'h.02');
  }
  for (const [index, path] of dots.entries()) {
    scene.append(svg('path', {
      class: 'fir-particles' + (index >= 8 ? ' fir-ribbon' : ''),
      d: path.join(''), 'stroke-width': [0.65, 0.92, 1.23, 1.67][index % 4],
      opacity: index >= 8 ? 0.76 : index >= 4 ? 0.58 : 0.27,
      style: '--light-delay:' + (-index * 0.73) + 's',
    }));
  }
  const lights = svg('g', { class: 'winter-lights' });
  for (const [index, [x, y]] of [[450, 56], [430, 139], [482, 173], [395, 216], [503, 225], [355, 277], [445, 307], [539, 284], [321, 352], [394, 376], [526, 364], [568, 389]].entries()) {
    lights.append(svg('circle', {
      cx: x, cy: y, r: index === 0 ? 57 : 14,
      fill: 'url(#atlas-winter-light)', style: '--light-delay:' + (-index * 0.83) + 's',
    }));
  }
  scene.append(lights);
  return scene;
}

export function treeTopper(svg, star) {
  const topper = svg('g', { class: 'tree-topper', 'aria-hidden': 'true' });
  topper.append(svg('circle', { r: 25 }), star(21, 'tree-star'), star(8, 'tree-star-center'));
  return topper;
}


export function winterAtmosphere(svg) {
  const air = svg('g', { class: 'winter-atmosphere', 'aria-hidden': 'true', 'clip-path': 'url(#atlas-hall-crop)' });
  for (let index = 0; index < 53; index++) {
    const near = index % 7 === 0;
    const x = 19 + random('winter-x-' + index) * 862;
    const y = 8 + random('winter-y-' + index) * 458;
    const duration = (near ? 7 : 12) + random('winter-speed-' + index) * 15;
    const drift = 15 + random('winter-drift-' + index) * 31;
    air.append(svg('circle', {
      class: near ? 'snow-particle snow-near' : 'snow-particle',
      cx: x,
      cy: y,
      r: near ? 1.5 + random('winter-near-' + index) * 1.65 : 0.54 + random('winter-size-' + index) * 0.65,
      style: `--snow-duration: ${duration}s; --snow-delay: ${-duration * random('winter-phase-' + index)}s; --snow-drift: ${drift}px`,
    }));
  }
  const letter = svg('image', {
    id: 'atlas-winter-letter', class: 'winter-letter-image',
    href: 'media/december-wax-letter.webp', x: -25, y: -16, width: 50, height: 32,
  });
  const props = svg('defs');
  props.append(letter);
  air.append(props);
  for (const [x, y, kind] of [[682, 212, 'near'], [232, 145, 'far']]) {
    const anchor = svg('g', { transform: `translate(${x} ${y})` });
    const flight = svg('g', { class: `winter-letter winter-letter-${kind}` });
    for (const [cx, cy, r, opacity] of [[22, 6, 1.7, 0.8], [30, 8, 1.2, 0.56], [40, 15, 0.95, 0.39], [47, 15, 0.6, 0.27]]) {
      flight.append(svg('circle', { class: 'winter-letter-dust', cx, cy, r, opacity }));
    }
    flight.append(svg('use', { href: '#atlas-winter-letter' }));
    anchor.append(flight);
    air.append(anchor);
  }
  return air;
}
