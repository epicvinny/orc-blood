// How many plays and browsers go on at once.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { fits, takes } from '../lib/room.mjs';
import { game } from './kit.mjs';

test('as many as fit into what is free, at least one, and an eighth stays for others', () => {
  const g = game(({ write }) => write('assets/big.glb', Buffer.alloc(8e6)));
  try {
    const each = takes(g.at);
    assert.ok(each > 195e6 && each < 210e6, `${each}`);
    assert.equal(fits(g.at, 5, { free: 8e9, all: 16e9 }), 5);
    assert.equal(fits(g.at, 5, { free: 2e9 + 3.5 * each, all: 16e9 }), 3);
    for (const free of [2.1e9, 1e9, 0]) assert.equal(fits(g.at, 5, { free, all: 16e9 }), 1);
    fs.rmSync(g.file('assets/big.glb'));
    assert.ok(takes(g.at) < 101e6);
  } finally { g.end(); }
});
