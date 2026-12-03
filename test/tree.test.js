import test from 'node:test';
import assert from 'node:assert/strict';
import { treePositions, treeLabels, treeTransform } from '../dist/tree-scene.js';

test('rotation and zoom preserve the tree pivot before translation', () => {
  assert.deepEqual(treeTransform(0, 0, 1, 0), [1, 0, 0, 1, 0, 0]);
  const [a, b, c, d, e, f] = treeTransform(35, -20, 1.22, 36);
  assert.ok(Math.abs(a * 450 + c * 257 + e - 485) < 1e-9);
  assert.ok(Math.abs(b * 450 + d * 257 + f - 237) < 1e-9);
  assert.ok(a < d && b > 0 && c > 0);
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
