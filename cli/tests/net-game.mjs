// For the tests: the example of the package `net` as a game of its own, with its server and this checkout's engine beside it.
import fs from 'node:fs';
import path from 'node:path';
import { kitGame } from './kit-game.mjs';

const REPO = path.join(import.meta.dirname, '../..');
/** Makes the folder `name` in `at`. */
export const netGame = (at, name) => kitGame(at, name, (engine, game) => {
  const take = (from, to) => { fs.mkdirSync(to, { recursive: true }); for (const f of fs.readdirSync(from)) if (/\.(blood|play)$/.test(f) && !f.endsWith('_tests.blood')) fs.copyFileSync(path.join(from, f), path.join(to, f)); };
  for (const p of ['net', 'serve']) take(path.join(REPO, p), path.join(engine, p));
  for (const p of ['game', 'server', 'plays']) take(path.join(REPO, 'net/example', p), path.join(game, p));
  const list = path.join(game, 'workspace.blood');
  fs.writeFileSync(list, fs.readFileSync(list, 'utf8').replace('"game", ', '"game", "server", '));
});
