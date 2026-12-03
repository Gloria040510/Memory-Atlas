import test from 'node:test';
import assert from 'node:assert/strict';
import { treePositions, treeLabels } from '../dist/tree-scene.js';
import { treeProjector, treeParticles, ornamentPosition, treeWood } from '../dist/tree-volume.js';

test('turning the tree moves an ornament from the near side to the far side', () => {
  const view = { x: 35, y: -20, zoom: 1.22, yaw: 0, pitch: 0 };
  const front = treeProjector(view);
  const reverse = treeProjector({ ...view, yaw: 180 });
  assert.deepEqual(front({ x: 0, y: 257, z: 0 }), { x: 485, y: 237, depth: 0, scale: 1.22 });
  const ornament = ornamentPosition({ x: 515, y: 353 }, 'topic-1', true);
  assert.ok(front(ornament).depth > 0);
  assert.ok(reverse(ornament).depth < 0);
  assert.ok(front(ornament).scale > reverse(ornament).scale);
  assert.ok(Math.abs(treeProjector({ ...view, yaw: 360 })(ornament).x - front(ornament).x) < 1e-9);
});

test('fir geometry has particles on all sides and along the full crown', () => {
  const particles = treeParticles();
  assert.ok(particles.length > 5000);
  for (const sign of [-1, 1]) {
    assert.ok(particles.some(point => point.z * sign > 150 && point.y > 350));
    assert.ok(particles.some(point => point.x * sign > 15 && point.y < 150));
  }
});

test('the trunk reaches the floor and roots extend around it', () => {
  const vertices = treeWood().surfaces.flatMap(face => face.vertices);
  assert.ok(vertices.some(point => point.y < 380));
  assert.ok(vertices.some(point => point.y > 443 && point.x > 350));
  assert.ok(vertices.some(point => point.y > 443 && point.x < -330));
  assert.ok(vertices.some(point => point.y > 443 && point.z > 250));
  assert.ok(vertices.some(point => point.y > 443 && point.z < -180));
});

test('the Christmas tree gives every visible node a stable spot at full density', () => {
  const themes = Array.from({ length: 18 }, (_, index) => ({
    id: 'topic-' + index,
    type: 'topic',
    label: '主题 ' + index,
    color: '#7c806a',
  }));
  const nodes = [
    ...themes,
    ...Array.from({ length: 58 }, (_, index) => ({
      id: 'note-' + index,
      type: 'memory',
      topics: [themes[index % themes.length].id],
    })),
  ];
  const layout = treePositions(nodes, themes);
  assert.deepEqual(layout, treePositions(nodes, themes));
  assert.equal(layout.size, nodes.length);
  const coordinates = [...layout.values()];
  assert.equal(new Set(coordinates.map(({ x, y }) => x + ':' + y)).size, nodes.length);
  assert.ok(coordinates.every(({ x, y }) => x > 174 && x < 726 && y >= 100 && y <= 430));
});

test('topic labels keep their two margins clear when titles are long', () => {
  const topics = Array.from({ length: 18 }, (_, index) => ({
    id: 'topic-' + index,
    type: 'topic',
    label: '一场说了很久而且后来还想继续的对话' + index,
  }));
  const labels = treeLabels(topics, treePositions(topics, topics));
  for (const direction of [-1, 1]) {
    const side = [...labels.values()].filter((label) => label.direction === direction);
    assert.ok(side.length > 0);
    for (const [index, label] of side.entries()) {
      assert.ok(label.lines.length <= 2);
      if (index) assert.ok(label.y - side[index - 1].y >= 39);
    }
  }
});
