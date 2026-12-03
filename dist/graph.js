import { copy } from './language.js';
import { treePositions, treeLabels, letterFrame, treeArtwork, treeTopper, winterHall, winterAtmosphere } from './tree-scene.js';
import { TreeVolume, treeProjector, treeTop, restView, treeOutline, ornamentPosition } from './tree-volume.js';
import { typeLabels } from './analysis.js';

const namespace = 'http://www.w3.org/2000/svg';
function svg(tag, attributes = {}, value) {
  const item = document.createElementNS(namespace, tag);
  for (const [name, data] of Object.entries(attributes))
    item.setAttribute(name, data);
  if (value) item.textContent = value;
  return item;
}

function star(radius, className) {
  const inset = radius * 0.23;
  return svg('path', {
    d: [
      'M',
      0,
      -radius,
      'L',
      inset,
      -inset,
      radius,
      0,
      inset,
      inset,
      0,
      radius,
      -inset,
      inset,
      -radius,
      0,
      -inset,
      -inset,
      'Z',
    ].join(' '),
    class: className,
  });
}

export class AtlasGraph {
  constructor(element, tooltip, onSelect) {
    this.element = element;
    this.tooltip = tooltip;
    this.onSelect = onSelect;
    this.zoom = 1;
    this.x = 0;
    this.y = 0;
    this.yaw = restView.yaw;
    this.pitch = restView.pitch;
    this.nodeElements = new Map();
    this.edgeElements = [];
    this.frame = letterFrame(svg, star);
    this.hall = winterHall(svg);
    this.topper = treeTopper(svg);
    const canvas = document.createElement('canvas');
    this.volume = new TreeVolume(canvas);
    if (this.volume.context) {
      this.illustration = svg('foreignObject', {
        class: 'tree-artwork tree-volume', x: 0, y: 0, width: 900, height: 514, 'aria-hidden': 'true',
      });
      this.illustration.append(canvas);
    } else this.illustration = treeArtwork(svg);
    this.grip = svg('polygon', { class: 'tree-grip', fill: 'transparent', 'aria-hidden': 'true' });
    const glass = svg('radialGradient', { id: 'atlas-ornament-glass', cx: '30%', cy: '22%', r: '83%' });
    for (const [offset, color, opacity] of [['0%', '#fff4cf', 0.9], ['29%', '#edd4b1', 0.15], ['65%', '#10211d', 0.03], ['100%', '#081510', 0.75]])
      glass.append(svg('stop', { offset, 'stop-color': color, 'stop-opacity': opacity }));
    this.materials = svg('defs');
    this.materials.append(glass);
    this.atmosphere = winterAtmosphere(svg);
    this.motionControl = element.closest('.plot')?.querySelector('[data-motion-toggle]');
    element.addEventListener('keydown', (event) => {
      const steps = { ArrowLeft: [-15, 0], ArrowRight: [15, 0], ArrowUp: [0, -4], ArrowDown: [0, 4] };
      const step = steps[event.key];
      if (!step || event.target !== element) return;
      event.preventDefault();
      this.rotate(...step);
      this.transform();
    });
    this.motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
    this.setMotion(!this.motionPreference.matches);
    this.motionPreference.addEventListener?.('change', () => this.setMotion(!this.motionPreference.matches));
    this.motionControl?.addEventListener('click', () => this.setMotion(!this.motion));
    this.viewport = new ResizeObserver(([entry]) => this.frameScene(entry.contentRect));
    this.viewport.observe(element.parentElement);
    element.addEventListener(
      'wheel',
      (event) => {
        if (!(event.ctrlKey || event.metaKey)) return;
        event.preventDefault();
        this.moveZoom(event.deltaY < 0 ? 'plus' : 'minus');
      },
      { passive: false },
    );
    element.addEventListener('pointerdown', (event) => {
      if (event.button !== 0 || this.drag || (event.target !== this.grip && !event.target.closest('.node'))) return;
      this.drag = {
        id: event.pointerId, x: event.clientX, y: event.clientY, started: false,
        translate: event.shiftKey,
      };
    });
    element.addEventListener('pointermove', (event) => {
      if (event.pointerId !== this.drag?.id) return;
      if (!this.drag.started) {
        if (Math.hypot(event.clientX - this.drag.x, event.clientY - this.drag.y) < 5) return;
        element.setPointerCapture(event.pointerId);
        element.classList.add('panning');
        this.drag.started = true;
        this.tooltip.hidden = true;
      }
      const scale = element.getScreenCTM?.()?.a || 1;
      const dx = (event.clientX - this.drag.x) / scale;
      const dy = (event.clientY - this.drag.y) / scale;
      if (this.drag.translate) {
        this.x = Math.max(-285, Math.min(285, this.x + dx));
        this.y = Math.max(-175, Math.min(175, this.y + dy));
      } else this.rotate(dx * 0.66, dy * 0.18);
      this.drag.x = event.clientX;
      this.drag.y = event.clientY;
      if (!this.cameraFrame) this.cameraFrame = requestAnimationFrame(() => {
        this.cameraFrame = 0;
        this.transform();
      });
    });
    function finish(event) {
      if (event.pointerId !== this.drag?.id) return;
      this.drag = null;
      element.classList.remove('panning');
    }
    element.addEventListener('pointerup', finish.bind(this));
    element.addEventListener('pointercancel', finish.bind(this));
    element.addEventListener('lostpointercapture', finish.bind(this));
    element.addEventListener('pointerleave', (event) => {
      if (!this.drag?.started) finish.call(this, event);
    });
    if ('IntersectionObserver' in window) {
      new IntersectionObserver(([entry]) => {
        this.visible = entry.isIntersecting;
        element.classList.toggle('scene-outside', !this.visible);
        this.volume.animate(this.motion && this.visible);
      }).observe(element);
    }
  }

  frameScene({ width, height }) {
    if (!width || !height) return;
    const ratio = width / height;
    const h = Math.max(482, 382 / ratio), w = h * ratio;
    this.element.setAttribute('viewBox', `${450 - w / 2} ${265 - h / 2} ${w} ${h}`);
    this.element.classList.toggle('tree-compact', w < 860);
    const sceneryScale = Math.max(1, w / 900, h / 494);
    const framing = `translate(450 265) scale(${sceneryScale}) translate(-450 -265)`;
    this.hall.setAttribute('transform', framing);
    this.atmosphere.setAttribute('transform', framing);
  }

  setMotion(enabled) {
    this.motion = enabled && !this.motionPreference.matches;
    document.body.classList.toggle('world-paused', !this.motion);
    this.element.classList.toggle('motion-paused', !this.motion);
    this.volume.animate(this.motion && this.visible !== false);
    if (!this.motionControl) return;
    this.motionControl.disabled = this.motionPreference.matches;
    this.motionControl.setAttribute('aria-pressed', String(this.motion));
    this.motionControl.title = this.motion ? copy("Pause animation", '暂停动效') : copy("Play animation", '播放动效');
    this.motionControl.querySelector('use').setAttribute('href', this.motion ? '#i-pause' : '#i-play');
  }

  rotate(yaw, pitch) {
    this.yaw = (this.yaw + yaw) % 360;
    this.pitch = Math.max(-32, Math.min(24, this.pitch + pitch));
  }

  transform() {
    if (!this.layer) return;
    const project = treeProjector(this);
    if (this.volume.context) this.volume.setView(project);
    else this.illustration.setAttribute('transform', `translate(${450 + this.x} ${257 + this.y}) scale(${this.zoom}) translate(-450 -257)`);
    this.grip.setAttribute('points', treeOutline(project));
    const top = project(treeTop);
    this.topper.setAttribute('transform', `translate(${top.x} ${top.y}) scale(${top.scale})`);
    const projected = new Map();
    for (const [id, { item, world }] of this.nodeElements) {
      const { x, y, depth, scale } = project(world);
      projected.set(id, { x, y, depth, scale });
      item.setAttribute('transform', `translate(${x} ${y}) scale(${scale})`);
      item.classList.toggle('node-far', depth < -20);
    }
    for (const { shape, from, to } of this.edgeElements) {
      const a = projected.get(from), b = projected.get(to);
      const mx = (a.x + b.x) / 2 + (a.y - b.y) * 0.07;
      const my = (a.y + b.y) / 2 + (b.x - a.x) * 0.09;
      shape.setAttribute('d', `M${a.x} ${a.y} Q${mx} ${my} ${b.x} ${b.y}`);
    }
    for (const { leader, id, label, radius } of this.captions) {
      const { x, y, scale } = projected.get(id);
      leader.setAttribute('d', `M${x + label.direction * (radius + 4) * scale} ${y} L${label.x - label.direction * 22} ${label.y} H${label.x - label.direction * 8}`);
    }
  }

  moveZoom(action) {
    if (action === 'reset') {
      this.zoom = 1;
      this.x = 0;
      this.y = 0;
      this.yaw = restView.yaw;
      this.pitch = restView.pitch;
    } else
      this.zoom = Math.max(
        0.68,
        Math.min(3.5, this.zoom * (action === 'plus' ? 1.22 : 1 / 1.22)),
      );
    this.transform();
  }

  render(nodes, edges, themes, selected, reset) {
    this.tooltip.hidden = true;
    this.nodeElements.clear();
    this.edgeElements = [];
    this.captions = [];
    this.selected = selected;
    this.layer = null;
    if (reset) this.moveZoom('reset');
    this.data = [nodes, edges, themes];
    const points = treePositions(nodes, themes);
    const labels = treeLabels(nodes, points);
    this.element.classList.toggle('tree-empty', nodes.length === 0);
    this.layer = svg('g', { class: 'tree-layer' });
    this.layer.append(this.illustration, this.topper, this.grip, this.materials);
    const captions = svg('g', { class: 'tree-captions', 'aria-hidden': 'true' });
    this.element.replaceChildren(this.hall, this.layer, this.atmosphere, this.frame, captions);
    const byId = new Map(nodes.map((node) => [node.id, node]));
    for (const edge of edges) {
      const a = points.get(edge.from),
        b = points.get(edge.to);
      if (!a || !b) continue;
      if (edge.type === 'related_to' && Math.hypot(a.x - b.x, a.y - b.y) > 230)
        continue;
      const cross = edge.type === 'leads_to' || a.color !== b.color;
      const secondary = edge.type === 'related_to' || edge.type === 'leads_to';
      const shape = svg('path', {
        class: 'edge' + (cross ? ' edge-cross' : '') + (secondary ? ' edge-secondary' : ''),
        style: '--edge:' + a.color,
        'aria-hidden': 'true',
      });
      this.edgeElements.push({ shape, ...edge });
      this.layer.append(shape);
    }
    const ordered = [...nodes].sort(
      (a, b) =>
        Number(b.type === 'topic') - Number(a.type === 'topic') ||
        b.weight - a.weight,
    );
    for (const node of ordered) {
      const point = points.get(node.id);
      const topic = node.type === 'topic';
      const memory = node.type === 'memory';
      const question = node.type === 'question' || node.type === 'loop';
      const radius = topic
        ? 5.8 + Math.min(1.7, node.refs.length * 0.22)
        : memory ? 3.2 : question ? 4.2 : 4.4 + Math.min(1.8, node.weight * 0.28);
      const item = svg('g', {
        transform: 'translate(' + point.x + ' ' + point.y + ')',
        role: 'button',
        tabindex: '0',
        'aria-label': (typeLabels[node.type] ?? node.type) + ' · ' + node.label,
        class:
          'node' +
          (topic ? ' node-topic' : memory ? ' node-memory' : question ? ' node-question' : '') +
          (node.id === selected ? ' node-selected' : ''),
        style: `--node: ${point.color}; --light-delay: ${-point.y / 57}s`,
      });
      item.append(
        svg('circle', { r: topic ? radius + 8 : 11, fill: 'transparent' }),
      );
      let caption;
      if (topic) {
        const label = labels.get(node.id);
        if (label) {
          const direction = label.direction;
          const leader = svg('path', { class: 'topic-leader' });
          const name = svg('text', {
            class: 'node-label label-topic',
            'text-anchor': direction < 0 ? 'end' : 'start',
            x: label.x,
            y: label.y + (label.lines.length === 1 ? 5 : -6),
          });
          label.lines.forEach((line, index) => {
            name.append(svg('tspan', { x: label.x, dy: index === 0 ? 0 : 18 }, line));
          });
          name.addEventListener('click', () => this.onSelect(node.id));
          caption = svg('g');
          caption.append(leader, name);
          captions.append(caption);
          this.captions.push({ leader, id: node.id, label, radius });
        }
        item.append(
          svg('circle', { r: radius + 5, class: 'node-halo' }),
          svg('path', { class: 'ornament-cap', d: `M-2.5 ${-radius} v-4.5 h5 v4.5` }),
          svg('circle', { r: radius, class: 'node-dot' }),
          svg('circle', { r: radius - 0.6, fill: 'url(#atlas-ornament-glass)', 'pointer-events': 'none' }),
        );
      } else if (question) {
        item.append(
          svg('rect', {
            x: -radius,
            y: -radius,
            width: radius * 2,
            height: radius * 2,
            rx: node.type === 'loop' ? 0 : 1.5,
            transform: 'rotate(45)',
            class: 'node-dot',
          }),
        );
      } else {
        const dot = svg('circle', {
          r: radius,
          class: memory ? 'node-ring' : 'node-dot',
        });
        item.append(dot);
      }
      const select = () => this.onSelect(node.id);
      item.addEventListener('click', select);
      item.addEventListener('keydown', (event) => {
        if (event.key === 'Enter' || event.key === ' ') {
          event.preventDefault();
          select();
        }
      });
      item.addEventListener('pointerenter', (event) => {
        const rect = this.element.getBoundingClientRect();
        const title = document.createElement('strong');
        const info = document.createElement('span');
        title.textContent = node.label;
        info.textContent =
          (typeLabels[node.type] ?? node.type) +
          ' · ' +
          node.refs.length +
          copy(" conversations", ' 段对话');
        this.tooltip.replaceChildren(title, info);
        this.tooltip.style.left =
          Math.max(
            8,
            Math.min(rect.width - 253, event.clientX - rect.left + 12),
          ) + 'px';
        this.tooltip.style.top =
          Math.max(
            8,
            Math.min(rect.height - 95, event.clientY - rect.top + 12),
          ) + 'px';
        this.tooltip.hidden = false;
        this.highlight(node.id);
      });
      item.addEventListener('pointerleave', () => {
        this.tooltip.hidden = true;
        this.highlight(null);
      });
      item.addEventListener('focus', () => this.highlight(node.id));
      item.addEventListener('blur', () => this.highlight(null));
      this.nodeElements.set(node.id, { item, node, caption, world: ornamentPosition(point, node.id, topic) });
      this.layer.append(item);
    }
    this.transform();
    this.highlight(null);
    return byId;
  }

  highlight(id) {
    const selected = this.nodeElements.get(this.selected)?.node;
    if (id == null && selected?.type === 'topic') id = selected.id;
    const nearby = new Set(id ? [id] : []);
    const source = this.nodeElements.get(id)?.node;
    for (const { shape, from, to } of this.edgeElements) {
      const current = from === id || to === id;
      if (current) {
        nearby.add(from);
        nearby.add(to);
      }
      shape.classList.toggle('edge-muted', Boolean(id && !current));
      shape.classList.toggle('edge-active', current);
    }
    for (const [key, { item, node, caption }] of this.nodeElements) {
      const muted = Boolean(id && !nearby.has(key) && !(source?.type === 'topic' && node.topics.includes(id)));
      item.classList.toggle('node-muted', muted);
      caption?.classList.toggle('node-muted', muted);
      caption?.classList.toggle('node-selected', key === this.selected);
      item.classList.toggle('node-selected', key === this.selected);
    }
  }
}
