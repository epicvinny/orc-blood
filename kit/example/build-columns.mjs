// Make the stress game outside the source tree. No third party models.
import fs from 'node:fs';
import path from 'node:path';
import { assemble } from '../../cli/lib/new.mjs';
import { packClusters } from '../../cli/lib/cluster.mjs';

function column(number) {
  const points = [], normals = [], indices = [];
  const sides = 120, rings = 128, folds = 9 + number % 8;
  const radius = 0.39 + Math.floor(number / 8) * 0.02;
  const height = 1.6 + number % 7 * 0.11;
  for (let j = 0; j < rings; j++) {
    const v = j / (rings - 1), y = height * v;
    const lip = Math.exp(-((v - 0.94) ** 2) * 600) + Math.exp(-((v - 0.06) ** 2) * 600);
    for (let i = 0; i < sides; i++) {
      const a = i * 2 * Math.PI / sides;
      const r = radius + 0.022 * Math.cos(a * folds) + 0.065 * lip;
      const dx = 0.022 * folds * Math.sin(a * folds);
      const dy = 78 * ((v - 0.94) * Math.exp(-((v - 0.94) ** 2) * 600) + (v - 0.06) * Math.exp(-((v - 0.06) ** 2) * 600)) / height;
      const x = Math.cos(a), z = Math.sin(a), h = Math.hypot(r, dx, r * dy);
      points.push(r * x, y, r * z);
      normals.push((r * x - dx * z) / h, r * dy / h, (r * z + dx * x) / h);
      if (j > 0) {
        const u = j * sides + i, w = j * sides + (i + 1) % sides;
        indices.push(u - sides, u, w, u - sides, w, w - sides);
      }
    }
  }
  for (const top of [false, true]) {
    const centre = points.length / 3, ring = top ? sides * (rings - 1) : 0;
    points.push(0, top ? height : 0, 0);
    normals.push(0, top ? 1 : -1, 0);
    for (let i = 0; i < sides; i++) {
      const a = ring + i, b = ring + (i + 1) % sides;
      if (top) indices.push(centre, b, a);
      else indices.push(centre, a, b);
    }
  }
  const parts = [new Float32Array(points), new Float32Array(normals), new Uint16Array(indices)];
  const bin = Buffer.concat(parts.map(a => Buffer.from(a.buffer)));
  const count = points.length / 3;
  let offset = 0;
  const json = {
    asset: { version: '2.0' }, scene: 0, scenes: [{ nodes: [0] }], nodes: [{ mesh: 0 }],
    meshes: [{ primitives: [{ attributes: { POSITION: 0, NORMAL: 1 }, indices: 2, material: 0 }] }],
    materials: [{ pbrMetallicRoughness: { baseColorFactor: [0.52 + number % 5 * 0.05, 0.45, 0.31, 1], roughnessFactor: 0.72, metallicFactor: 0 } }],
    buffers: [{ byteLength: bin.length }],
    bufferViews: parts.map(({ byteLength }) => {
      const byteOffset = offset;
      offset += byteLength;
      return { buffer: 0, byteOffset, byteLength };
    }),
    accessors: [
      { bufferView: 0, componentType: 5126, count, type: 'VEC3', min: [-0.6, 0, -0.6], max: [0.6, height, 0.6] },
      { bufferView: 1, componentType: 5126, count, type: 'VEC3' },
      { bufferView: 2, componentType: 5123, count: indices.length, type: 'SCALAR' },
    ],
  };
  const raw = Buffer.from(JSON.stringify(json)), text = Buffer.concat([raw, Buffer.alloc(-raw.length & 3, 32)]);
  const header = Buffer.from(new Uint32Array([0x46546c67, 2, 28 + text.length + bin.length, text.length, 0x4e4f534a]).buffer);
  return Buffer.concat([header, text, Buffer.from(new Uint32Array([bin.length, 0x004e4942]).buffer), bin]);
}

const here = import.meta.dirname;
if (!process.argv[2]) throw new Error('Give a new game folder.');
const game = path.resolve(process.argv[2]), from = path.join(here, 'columns');
const assets = path.join(game, 'assets');
if (fs.existsSync(game) && !fs.existsSync(path.join(game, '.columns'))) throw new Error('Give an unused folder or a previous build of this example.');
fs.mkdirSync(assets, { recursive: true });
fs.writeFileSync(path.join(game, '.columns'), '');
assemble(from, game, 'The colonnade');
fs.copyFileSync(path.join(here, 'game/web.blood'), path.join(game, 'game/web.blood'));
const credits = ['# The colonnade', '', '## What it began from', ''];
for (let i = 0; i < 40; i++) {
  const name = `column-${i}.glb`, dest = path.join(assets, name);
  credits.push(`- assets/${name}: made for this example, MIT or Apache-2.0`);
  if (!fs.existsSync(dest)) console.log(...packClusters(column(i), dest).lines);
}
fs.writeFileSync(path.join(game, 'CREDITS.md'), credits.join('\n') + '\n');
