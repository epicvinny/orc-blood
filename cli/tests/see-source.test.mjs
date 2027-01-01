import test from 'node:test';
import assert from 'node:assert/strict';
import { pictureRenderer } from '../lib/see.mjs';

test('the picture reports the adapter that drew it, including a fallback', () => {
  assert.equal(pictureRenderer({ name: 'example device', fallback: true }), 'software');
  assert.equal(pictureRenderer({ name: 'SwiftShader', fallback: false }), 'software');
  assert.equal(pictureRenderer({ name: 'Mesa llvmpipe', fallback: false }), 'software');
  assert.equal(pictureRenderer({ name: 'example device', fallback: false }), 'card');
});
