// orc pose --film: what a figure does in a play beside a film of somebody else, both at the same moment, as a film and as a sheet of ten moments. The page draws and codes (studio/film.js).
import fs from 'node:fs';
import path from 'node:path';
import { STEPS } from '../web/game.js';
import { SIDES } from '../studio/scene.js';
import { onCard } from './browser.mjs';
import { where } from './pose-page.mjs';
import { noLink, stopped } from './say.mjs';
import { webm } from './webm.mjs';

/** So long at most, in seconds: every picture of it is drawn. */
const LONGEST = 12;
/** What was asked for: { file, second, long, crop, side, slow }, in seconds. */
export function filmAsked(named) {
  const number = (k, or, least, most, example) => { const n = named[k] === undefined ? or : Number(String(named[k]).replace(/s$/, '')); if (!(n >= least && n <= most)) throw stopped(`--${k} is a number from ${least} to ${most}`, `For example: --${k} ${example}`); return n; };
  const file = path.resolve(named.film), crop = named.crop === undefined ? null : named.crop.split(',').map(Number), side = (named.sides ?? 'right').trim().replace(/[-_]/g, ' ');
  if (!fs.statSync(file, { throwIfNoEntry: false })?.isFile()) throw stopped(`there is no film ${named.film}`, 'Name a .mp4, .webm or .mov on this computer.');
  if (crop && !(crop.length === 4 && crop.every((n) => Number.isInteger(n) && n >= 0) && crop[2] > 7 && crop[3] > 7)) throw stopped('--crop is the part of the film that counts, in its own pixels: from the left, from the top, width, height', 'For example: --crop 0,100,318,554');
  if (!(side in SIDES)) throw stopped(named.sides?.includes(',') ? 'a film is seen from one side' : `there is no side "${named.sides}"`, `Take the one from which the film shows him: ${Object.keys(SIDES).join(', ')}.`);
  if (named.from !== undefined || named.to !== undefined || named.every !== undefined) throw stopped('a film begins at --at and is --for long', 'For example: orc pose win --film other.mp4 --at-ref 1.0 --at 1s --for 3s');
  if (named.out !== undefined && !/\.webm$/i.test(named.out)) throw stopped('the output of a film ends in .webm', 'For example: --out beside.webm. The sheet of moments lies beside it as .png.');
  return { file, second: number('at-ref', 0, 0, 1e5, '1.0'), long: number('for', LONGEST, 0.02, LONGEST, '3s'), crop, side, slow: number('slow', 3, 1, 20, '3') };
}

/** Draws it and writes it down: { film, sheet, lines, ... }. `at`: the frame of the take that belongs to the second of the film. */
export async function filmed(browser, server, { game, named, asked, at, frames, title, first }) {
  const page = await browser.newPage(), out = named.out ? path.resolve(named.out) : path.join(game ?? process.cwd(), game ? '.orc/pose/film.webm' : 'film.webm'), name = path.basename(asked.file);
  page.setDefaultTimeout(0);
  await page.goto(where(server, `?sheet${onCard() ? '' : '&software'}`));
  await page.waitForFunction(() => window.film);
  const r = await page.evaluate((spec) => window.film(spec), { url: 'film', name, at, second: asked.second, many: Math.min(Math.round(asked.long * STEPS), frames - at), crop: asked.crop, side: asked.side, slow: asked.slow, title });
  if (r.unread !== undefined) throw stopped(`${name} can't be read: ${r.unread}`, 'Save it as .webm, or as .mp4 with H.264. With ffmpeg: ffmpeg -i FILM -c:v libx264 -pix_fmt yuv420p film.mp4');
  if (r.outside) throw stopped(`--crop ${asked.crop.join(',')} goes beyond the film, which is ${r.wide} x ${r.high}`, 'It is: from the left, from the top, width, height.');
  if (r.late) throw stopped(`${name} is only ${r.long.toFixed(2)} s long`, `Name an earlier --at-ref than ${asked.second}.`);
  const sheet = out.replace(/\.webm$/i, '.png'), pictures = r.pictures.map((p) => ({ ...p, data: Buffer.from(p.data, 'base64') }));
  for (const f of [out, sheet]) if (game) noLink(game, f);
  fs.mkdirSync(path.dirname(out), { recursive: true });
  fs.writeFileSync(out, webm(pictures, { width: r.width, height: r.height, long: r.seconds * 1000 }));
  fs.writeFileSync(sheet, Buffer.from(r.sheet, 'base64'));
  return { film: out, sheet, width: r.width, height: r.height, pictures: r.many, seconds: r.seconds, of: { file: name, from: asked.second, to: asked.second + (r.many - 1) / STEPS, width: r.wide, height: r.high, long: r.long }, steps: [at + first, at + first + r.many - 1], sheetSize: r.sheetSize };
}
