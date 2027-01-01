// orc_inspect mode 3. Copy all numbers before the next call reuses the game's buffer.
import { GameError } from './game.js';

export function readPoses(bytes) {
  const bad = () => { throw new GameError('the list of poses is incomplete or has the wrong form', 'Use the same version of the engine and orc. See orc help upgrade.'); };
  let at = 0;
  const v = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength), decoder = new TextDecoder('utf-8', { fatal: true });
  const take = (n) => { const start = at; at += n; if (at > bytes.length) bad(); return start; };
  const count = () => v.getUint32(take(4), true);
  const text = () => { const n = count(), start = take(n); try { return decoder.decode(bytes.subarray(start, at)); } catch { bad(); } };
  const floats = (n) => {
    const numbers = [];
    for (let i = 0; i < n; i++) {
      const x = v.getFloat32(take(4), true);
      if (!Number.isFinite(x)) bad();
      numbers.push(x);
    }
    return numbers;
  };
  if (count() !== 1) bad();
  const crowds = count(), actors = [], many = count();
  for (let index = 0; index < many; index++) {
    const file = text(), n = count();
    if (!n) throw new GameError(`figure ${index} (${file}) has no pose`, 'Check that the file is a figure and has arrived.');
    const place = floats(3), [yaw, size, low, tall] = floats(4), world = floats(12);
    const legs = count() ? { ...Object.fromEntries(['shows', 'much', 'aloft'].map((k) => [k, floats(1)[0]])), left: floats(9), right: floats(9) } : null;
    const clip = text(), [second, length, share, still] = floats(4), joints = [], held = [];
    for (let i = 0; i < n; i++) {
      const name = text(), parent = count() - 1;
      if (parent >= i) bad();
      joints.push({ name, parent, pose: floats(12), raw: floats(12) });
    }
    while (count()) held.push({ joint: text(), file: text(), at: floats(3), turn: floats(4), size: floats(3) });
    actors.push({ index, file, place, yaw, size, low, tall, world, legs, clip, second, length, share, still, joints, held });
  }
  if (at !== bytes.length) bad();
  return { actors, crowds };
}

export function poses(game) {
  const bytes = game.hasInspect() && game.i.receive('orc_inspect', game.h, 3);
  if (bytes?.length) return readPoses(bytes);
  if (game.lacks()) return null;
  throw new GameError('this game does not show the poses of its actors', 'Run orc upgrade and check orc_inspect in game/web.blood.', 'silent');
}
