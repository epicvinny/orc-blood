// How much goes on at once: as many plays and browsers as fit into the memory that is free now. Several commands may run on one computer, and each of them would else take all it can use.
import fs from 'node:fs';
import os from 'node:os';
import { assetsOf } from './project.mjs';

/** What a thread that plays, or a browser that draws, takes at most, in bytes. Its worlds and the copies of them are some twelve times as large as the packed files that they are made from. */
export const takes = (game) => 100e6 + 12.5 * [...assetsOf(game).values()].reduce((n, file) => n + (fs.statSync(file, { throwIfNoEntry: false })?.size ?? 0), 0);
/** So many of them fit beside all the rest, at least one and at most `most`. An eighth of this computer's memory stays for others. */
export const fits = (game, most, { free = os.freemem(), all = os.totalmem(), each = takes(game) } = {}) => Math.max(1, Math.min(most, Math.floor((free - all / 8) / each)));
