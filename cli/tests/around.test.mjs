import assert from 'node:assert/strict';
import { test } from 'node:test';
import { around, aroundOptions, obstruction, skeleton, spot, turntable } from '../lib/around.mjs';

const at = (x, y, z) => [1, 0, 0, x, 0, 1, 0, y, 0, 0, 1, z];
const actor = { yaw: 0, world: at(4, 2, 0), place: [4, 2, 0], tall: 2, size: 1,
  joints: [{ name: 'root', parent: -1, pose: at(0, 0, 0) }, { name: 'arm.L.hand', parent: 0, pose: at(0.4, 1, 0) }] };

test('ten different eyes follow one joint through a turn', () => {
  const views = around(actor, 'hand.L');
  assert.equal(new Set(views.map((v) => v.eye.join())).size, 10);
  for (const v of views) assert.deepEqual(v.aim, [4.4, 3, 0]);
  assert.deepEqual(spot(actor, actor.joints[0]), actor.place);
  assert.ok(around({ ...actor, yaw: Math.PI })[0].eye[2] > 0);
  assert.throws(() => around(actor, 'missing'), /no joint/);
  const front = around(actor)[0];
  const ahead = front.aim.map((v, i) => v - front.eye[i]);
  assert.equal(skeleton(actor, { ...front, ahead }, 400, 400).segments.length, 2);
});

test('a long stride has as much room across a portrait as a square, even as the feet trade places', () => {
  const distance = (v) => Math.hypot(...v.aim.map((p, i) => p - v.eye[i]));
  const aspect = 376 / 424;
  const portrait = around(actor, null, aspect), square = around(actor);
  const stretched = around({ ...actor, joints: [...actor.joints, { name: 'toe', parent: 0, pose: at(1.15, 0.03, 0) }] }, null, aspect);
  for (let i = 0; i < 10; i++) {
    assert.ok(Math.abs(distance(portrait[i]) * aspect - distance(square[i])) < 1e-6);
    assert.deepEqual(stretched[i].eye, portrait[i].eye);
  }
  assert.deepEqual(around(actor, 'hand.L', aspect), around(actor, 'hand.L'));
});

test('a close look allows the skin at the joint but reports a nearer object or an unavailable depth', () => {
  const camera = { eye: [2, 1, 0], ahead: [-1, 0, 0], near: 0.05 };
  const look = (depth) => obstruction({ depth, camera }, [1.4, 1, 0], 2, 'hand.L');
  assert.equal(look(0.05 / 0.54), '');
  assert.equal(look(0.05 / 0.30), 'blocked');
  assert.equal(look(0), '');
  assert.equal(look(null), 'depth unavailable');
});

test('a reused game cannot label an old pose as the beginning of a play', async () => {
  const stage = { do: async (what) => what === 'draw' ? { step: 12 } : true };
  const play = { seed: 1n, orders: [] };
  const layout = aroundOptions({}, play, 320, 360);
  await assert.rejects(turntable(stage, { game: '.', play, moments: [0], named: {}, layout }), /step 12/);
});

test('size is per eye, the film and the sheet have the same bounds', () => {
  const sheet = aroundOptions({ beside: 'Walk' }, {}, 300, 350);
  assert.deepEqual(sheet.frame, { width: 1204, height: 1766 });
  assert.deepEqual(aroundOptions({ film: true, beside: 'Walk' }, {}, 300, 350), sheet);
  for (const bad of [{ actor: -1 }, { out: 'a.webm' }, { debug: true }]) assert.throws(() => aroundOptions(bad, {}, 100, 100));
  assert.throws(() => aroundOptions({}, {}, 3000, 3000), /too large/);
  assert.throws(() => aroundOptions({ words: true, 'no-words': true }, {}, 320, 360), /both/);
});

test('the recording shows the links to the hands and head without the loose clothing', () => {
  const joints = [...actor.joints, { name: 'coat', parent: 0, pose: at(0, 1, 0) }].map((j) => ({ ...j, raw: j.pose }));
  const lens = { eye: [4, 3, -5], ahead: [0, 0, 1] };
  assert.equal(skeleton({ ...actor, joints }, lens, 320, 360).segments.length, 4);
  assert.equal(skeleton({ ...actor, joints }, lens, 320, 360, 'raw').segments.length, 2);
});
