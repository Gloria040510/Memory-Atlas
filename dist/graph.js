import { treePositions, treeLabels, letterFrame, treeArtwork, winterAtmosphere } from './tree-scene.js';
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
    this.nodeElements = new Map();
    this.edgeElements = [];
    this.frame = letterFrame(svg, star);
    this.illustration = treeArtwork(svg, star);
    this.atmosphere = winterAtmosphere(svg);
    this.motionControl = element.closest('.plot')?.querySelector('[data-motion-toggle]');
    this.motionPreference = matchMedia('(prefers-reduced-motion: reduce)');
    this.setMotion(!this.motionPreference.matches);
    this.motionPreference.addEventListener?.('change', () => this.setMotion(!this.motionPreference.matches));
    this.motionControl?.addEventListener('click', () => this.setMotion(!this.motion));
    this.compact = matchMedia('(max-width: 740px)');
    this.compact.addEventListener?.('change', () => {
      if (this.data) this.render(...this.data, this.selected, true);
    });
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
      if (event.button !== 0 || event.target.closest('.node')) return;
      this.drag = { id: event.pointerId, x: event.clientX, y: event.clientY };
      element.setPointerCapture(event.pointerId);
      element.classList.add('panning');
    });
    element.addEventListener('pointermove', (event) => {
      if (!this.drag) {
        if (this.motion && event.pointerType === 'mouse') this.shiftSnow(event);
        return;
      }
      if (event.pointerId !== this.drag.id) return;
      const scale = element.getScreenCTM()?.a || 1;
      this.x += (event.clientX - this.drag.x) / scale;
      this.y += (event.clientY - this.drag.y) / scale;
      this.drag.x = event.clientX;
      this.drag.y = event.clientY;
      this.transform();
    });
    function finish(event) {
      if (event.pointerId !== this.drag?.id) return;
      this.drag = null;
      element.classList.remove('panning');
    }
    element.addEventListener('pointerup', finish.bind(this));
    element.addEventListener('pointercancel', finish.bind(this));
    element.addEventListener('lostpointercapture', finish.bind(this));
    element.addEventListener('pointerleave', () => this.atmosphere.removeAttribute('transform'));
  }

  setMotion(enabled) {
    this.motion = enabled && !this.motionPreference.matches;
    this.element.classList.toggle('motion-paused', !this.motion);
    if (!this.motion) this.atmosphere.removeAttribute('transform');
    if (!this.motionControl) return;
    this.motionControl.disabled = this.motionPreference.matches;
    this.motionControl.setAttribute('aria-pressed', String(this.motion));
    this.motionControl.title = this.motion ? '暂停动效' : '播放动效';
    this.motionControl.querySelector('use').setAttribute('href', this.motion ? '#i-pause' : '#i-play');
  }

  shiftSnow(event) {
    const rect = this.element.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const x = ((event.clientX - rect.left) / rect.width - 0.5) * 18;
    const y = ((event.clientY - rect.top) / rect.height - 0.5) * 11;
    this.atmosphere.setAttribute('transform', `translate(${x} ${y})`);
  }

  transform() {
    this.layer?.setAttribute(
      'transform',
      'translate(' +
        (this.x + 450) +
        ' ' +
        (this.y + 257) +
        ') scale(' +
        this.zoom +
        ') translate(-450 -257)',
    );
  }

  moveZoom(action) {
    if (action === 'reset') {
      this.zoom = 1;
      this.x = 0;
      this.y = 0;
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
    this.selected = selected;
    if (reset) this.moveZoom('reset');
    this.data = [nodes, edges, themes];
    const points = treePositions(nodes, themes);
    const labels = treeLabels(nodes, points);
    this.element.classList.toggle('tree-compact', this.compact.matches);
    this.element.classList.toggle('tree-empty', nodes.length === 0);
    this.element.setAttribute('viewBox', this.compact.matches ? '115 2 670 512' : '0 0 900 514');
    this.layer = svg('g');
    this.layer.append(this.illustration);
    const camera = svg('g', { class: 'winter-camera' });
    camera.append(this.layer);
    this.element.replaceChildren(camera, this.atmosphere, this.frame);
    this.transform();
    const byId = new Map(nodes.map((node) => [node.id, node]));
    for (const edge of edges) {
      const a = points.get(edge.from),
        b = points.get(edge.to);
      if (!a || !b) continue;
      if (edge.type === 'related_to' && Math.hypot(a.x - b.x, a.y - b.y) > 230)
        continue;
      const cross = edge.type === 'leads_to' || a.color !== b.color;
      const secondary = edge.type === 'related_to' || edge.type === 'leads_to';
      const mx = (a.x + b.x) / 2,
        my = (a.y + b.y) / 2;
      const shape = svg('path', {
        class: 'edge' + (cross ? ' edge-cross' : '') + (secondary ? ' edge-secondary' : ''),
        d:
          'M' +
          a.x +
          ' ' +
          a.y +
          ' Q ' +
          (mx + (a.y - b.y) * 0.07) +
          ' ' +
          (my + (b.x - a.x) * 0.11) +
          ' ' +
          b.x +
          ' ' +
          b.y,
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
        ? 8.5 + Math.min(3.5, node.refs.length * 0.5)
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
      if (topic) {
        const label = labels.get(node.id);
        if (label) {
          const dx = label.x - point.x;
          const dy = label.y - point.y;
          const direction = label.direction;
          const elbow = dx - direction * 22;
          item.append(svg('path', {
            class: 'topic-leader',
            d: `M${direction * (radius + 4)} 0 L${elbow} ${dy} H${dx - direction * 8}`,
          }));
          const name = svg('text', {
            class: 'node-label label-topic',
            'text-anchor': direction < 0 ? 'end' : 'start',
            x: dx,
            y: dy + (label.lines.length === 1 ? 5 : -6),
          });
          label.lines.forEach((line, index) => {
            name.append(svg('tspan', { x: dx, dy: index === 0 ? 0 : 18 }, line));
          });
          item.append(name);
        }
        item.append(
          svg('circle', { r: radius + 5, class: 'node-halo' }),
          svg('path', { class: 'ornament-cap', d: `M-2.5 ${-radius} v-4.5 h5 v4.5` }),
          svg('circle', { r: radius, class: 'node-dot' }),
          svg('path', { class: 'ornament-shine', d: `M${-radius * 0.58} 0 Q0 ${radius * 0.24} ${radius * 0.58} 0` }),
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
          ' 段对话';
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
      this.nodeElements.set(node.id, { item, node });
      this.layer.append(item);
    }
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
    for (const [key, { item, node }] of this.nodeElements) {
      item.classList.toggle(
        'node-muted',
        Boolean(
          id &&
            !nearby.has(key) &&
            !(source?.type === 'topic' && node.topics.includes(id)),
        ),
      );
      item.classList.toggle('node-selected', key === this.selected);
    }
  }
}
