import assert from 'node:assert/strict';
import { test } from 'node:test';
import { poses, readPoses } from '../web/poses.js';

test('an empty cast differs from a missing inspection or a late file', () => {
  const empty = new Uint8Array(12);
  empty[0] = 1;
  assert.deepEqual(readPoses(empty), { actors: [], crowds: 0 });
  const game = { hasInspect: () => false, lacks: () => 0 };
  assert.throws(() => poses(game), /does not show/);
  assert.equal(poses({ ...game, lacks: () => 1 }), null);
});

test('poses include held items and local joints before and after planting', () => {
  const b = Buffer.alloc(400), write = (n) => { at = b.writeUInt32LE(n, at); };
  const word = (s) => { write(Buffer.byteLength(s)); at += b.write(s, at); };
  let at = 0;
  write(1); write(0); write(1); word('body'); write(1);
  at += (7 + 12) * 4;
  write(0); word('Run'); at += 16;
  word('root'); write(0);
  b.writeFloatLE(0.5, at + 28); at += 48;
  b.writeFloatLE(1, at + 28); at += 48;
  write(1); word('root'); word('prop'); at += 40; write(0);
  const data = b.subarray(0, at), [actor] = readPoses(data).actors;
  assert.equal(actor.joints[0].pose[7], 0.5);
  assert.equal(actor.joints[0].raw[7], 1);
  assert.equal(actor.held[0].file, 'prop');
  assert.equal(actor.screen, undefined);
  const withSize = Buffer.concat([data.subarray(0, 52), Buffer.alloc(4), data.subarray(52)]);
  withSize[0] = 2;
  withSize.writeFloatLE(0.75, 52);
  assert.equal(readPoses(withSize).actors[0].screen, 0.75);
  withSize.writeFloatLE(2, 52);
  assert.throws(() => readPoses(withSize), /wrong form/);
  assert.throws(() => readPoses(data.subarray(0, -1)), /incomplete/);
  assert.throws(() => readPoses(b), /wrong form/);
  b.writeFloatLE(NaN, at - 12);
  assert.throws(() => readPoses(data), /wrong form/);
});
