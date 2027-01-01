import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hierarchy, separation } from '../lib/cluster.mjs';

function grid(n) {
  const points = [], faces = [];
  for (let z = 0; z <= n; z++) for (let x = 0; x <= n; x++) {
    const i = points.length;
    points.push([x, 0.3 * Math.sin(x / 5) * Math.cos(z / 3), z]);
    if (x && z) faces.push([i - n - 2, i - 1, i], [i - n - 2, i, i - n - 1]);
  }
  return { points, faces };
}

function boundary(faces) {
  const pairs = new Set();
  for (const face of faces) for (let j = 0; j < 3; j++) {
    const a = face[j], b = face[(j + 1) % 3];
    if (!pairs.delete(`${b},${a}`)) pairs.add(`${a},${b}`);
  }
  return pairs;
}

test('each cheaper pair keeps the very same oriented rim and contains both children', () => {
  const { points, faces } = grid(32);
  const nodes = hierarchy(points, faces);
  assert.deepEqual(nodes, hierarchy(points, faces));
  assert.ok(nodes.length > 8);
  let total = 0;
  for (const [i, node] of nodes.entries()) {
    if (node.parent < 0) total += node.faces.length;
    const children = nodes.filter((n) => n.parent === i);
    if (!children.length) continue;
    assert.equal(children.length, 2);
    assert.deepEqual(boundary(node.faces), boundary(children.flatMap((n) => n.faces)));
    for (const child of children) {
      assert.ok(node.error > child.error);
      assert.ok(node.radius >= child.radius + Math.hypot(...node.at.map((v, k) => v - child.at[k])) - 1e-6);
    }
  }
  assert.ok(total < faces.length * 0.65);
});

test('an open patch too small to pair stays exactly as given', () => {
  const { points, faces } = grid(5);
  const nodes = hierarchy(points, faces);
  assert.equal(nodes.length, 1);
  assert.equal(nodes[0].error, 0);
  assert.deepEqual(boundary(nodes[0].faces), boundary(faces));
  assert.throws(() => hierarchy(points, []), /triangles/);
});

test('on a flat sheet an interior edge can move without moving the surface', () => {
  const { points, faces } = grid(32);
  const nodes = hierarchy(points.map(([x,,z]) => [x, 0, z]), faces);
  const roots = nodes.filter((n) => n.parent < 0);
  assert.ok(roots.reduce((sum, n) => sum + n.faces.length, 0) < 0.65 * faces.length);
  assert.ok(roots.every((n) => n.error < 0.0001));
  assert.deepEqual(boundary(roots.flatMap((n) => n.faces)), boundary(faces));
});

test('the projection of a shallow sheet bounds the error across all its levels', () => {
  const { points, faces } = grid(64);
  for (const [i, axis] of [[0, 1], [1, 2], [2, 0]]) {
    const rotated = points.map((p) => p.map((_, k) => p[(k + 3 - i) % 3]));
    const nodes = hierarchy(rotated, faces);
    const roots = nodes.filter((n) => n.parent < 0);
    const cut = roots.flatMap((n) => n.faces);
    assert.ok(cut.length < faces.length / 4);
    assert.ok(roots.every((n) => n.error < 0.601));
    assert.deepEqual(boundary(cut), boundary(faces));
    const x = (axis + 1) % 3, y = (axis + 2) % 3;
    for (const face of cut) {
      const [a, b, c] = face.map((k) => rotated[k]);
      assert.ok((b[x] - a[x]) * (c[y] - a[y]) > (b[y] - a[y]) * (c[x] - a[x]));
    }
  }
});

test('the largest change may be between corners, where the two diagonals cross', () => {
  const old = [[0, 1, 2], [2, 3, 0]], replacement = [[0, 1, 3], [1, 2, 3]];
  const sheet = [[0, 0, 2], [1, 0, 0], [1, 1, 2], [0, 1, 0], [0.5, 0.5, 3]];
  assert.equal(separation(sheet, old, old, 2), 0);
  assert.equal(separation(sheet, old, replacement, 2), 2);
  const fan = [[0, 1, 4], [1, 2, 4], [2, 3, 4], [3, 0, 4]];
  assert.equal(separation(sheet, fan, old, 2), 1);
  assert.equal(separation(sheet, old, fan, 2), 1);
});

test('a shallow cut preserves the rim while fitting the measured height change', () => {
  const { points, faces } = grid(48);
  const nodes = hierarchy(points, faces);
  const selected = nodes.filter(n => n.error <= 0.1 && (n.parent < 0 || nodes[n.parent].error > 0.1));
  const cut = selected.flatMap(n => n.faces);
  assert.deepEqual(boundary(cut), boundary(faces));
  assert.ok(separation(points, faces, cut, 1) <= 0.1);
  assert.ok(cut.length < faces.length / 2);
});
