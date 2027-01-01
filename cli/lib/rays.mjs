// Only the development page asks for this module. A published game carries none of the tracer.
import fs from 'node:fs';
import path from 'node:path';
import { REPO } from './version.mjs';

export function raysPage() {
  const shader = (file) => fs.readFileSync(path.join(REPO, file + '.wgsl'), 'utf8');
  const sources = {
    walk: shader('kit/plain/rays'), build: shader('kit/plain/rays_refit'),
    shade: ['kit/plain/frame', 'packages/sun/head', 'packages/sun/light', 'kit/plain/air', 'kit/plain/rays/path'].map(shader).join('\n'),
  };
  return 'const shaders = ' + JSON.stringify(sources) + ';\n' + fs.readFileSync(new URL('rays-page.mjs', import.meta.url), 'utf8');
}
