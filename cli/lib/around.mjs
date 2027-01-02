// Cameras follow the actor, including when the play makes a turn. In the kit positive yaw turns left.
import path from 'node:path';
import { cameraBasis, projectSegment } from './debug.mjs';
import { writeSafeOutput } from './compare.mjs';
import { onPage, short } from './project.mjs';
import { noLink, stopped } from './say.mjs';
import { webm } from './webm.mjs';
import { longest } from '../web/play.js';

export function spot(actor, joint, take = 'pose') {
  const w = actor.world, p = joint[take];
  return [0, 4, 8].map((k) => w[k] * p[3] + w[k + 1] * p[7] + w[k + 2] * p[11] + w[k + 3]);
}

export function around(actor, near, aspect = 1) {
  const height = actor.tall * actor.size;
  const alias = near?.replace(/^([^.]+)\.([LR])$/, '$2.$1');
  const joint = near && (actor.joints.find((j) => j.name === near) ?? actor.joints.find((j) => j.name.endsWith('.' + near) || j.name.endsWith('.' + alias)));
  if (near && !joint) throw stopped(`there is no joint ${near} on ${actor.file}`, `Use one of: ${actor.joints.map((j) => j.name).filter(Boolean).join(', ')}.`);
  const aim = joint ? spot(actor, joint) : [actor.place[0], actor.place[1] + height * 0.49, actor.place[2]];
  // Leave a square for the whole stride, including a boot beyond the toe. A fixed distance keeps the film steady.
  const far = height * (near ? 0.34 / Math.min(1, aspect / 0.8) : 2.1 / Math.min(1, aspect));
  const views = ['front', 'front left', 'left', 'back left', 'back', 'back right', 'right', 'front right', 'above', 'ground'];
  return views.map((name, i) => {
    const angle = actor.yaw + (i < 8 ? i : i === 8 ? 4 : 4.5) * Math.PI / 4;
    const y = i === 8 ? 0.995 : i === 9 ? -Math.min(0.65, (aim[1] - actor.place[1] - 0.08) / far) : 0.055;
    const d = far * Math.sqrt(Math.max(0, 1 - y * y));
    const eye = [aim[0] - d * Math.sin(angle), aim[1] + y * far, aim[2] - d * Math.cos(angle)];
    return { name, eye, aim, lens: 34 };
  });
}

// The joint is inside the skin. Leave room for the body itself before blaming a nearer surface.
export function obstruction({ camera, depth }, aim, height, joint) {
  if (!(camera?.near > 0) || !Number.isFinite(depth)) return 'depth unavailable';
  const distance = aim.reduce((d, x, k) => d + (x - camera.eye[k]) * camera.ahead[k], 0);
  const room = height * (/hand|wrist|finger|thumb|index|pinky|heel|toe|ankle/i.test(joint) ? 0.05 : 0.10);
  return depth > 0 && camera.near / depth < distance - room ? 'blocked' : '';
}

export function skeleton(actor, camera, width, height, take = 'pose') {
  const basis = cameraBasis(camera, width, height), segments = [];
  const body = new Set();
  if (take === 'raw') for (const joint of actor.joints) {
    if (!/head|hand|wrist|foot|heel|ankle|toe|finger|thumb|index|middle|ring|pinky|little/i.test(joint.name)) continue;
    for (let j = joint; j && !body.has(j); j = actor.joints[j.parent]) body.add(j);
  }
  for (const j of actor.joints) {
    if (j.parent < 0 || body.size && !body.has(j)) continue;
    const end = spot(actor, j, take);
    const line = projectSegment(basis, spot(actor, actor.joints[j.parent], take), end, width, height);
    if (!line) continue;
    const [x0, y0, x1, y1] = line;
    const depth = end.reduce((d, v, i) => d + (v - basis.eye[i]) * basis.ahead[i], 0);
    segments.push({ x0, y0, x1, y1, color: '#111b', width: 4 }, { x0, y0, x1, y1, name: j.name, depth, color: take === 'pose' ? '#6dffea' : '#ffc569', width: 2 });
  }
  return { segments };
}

// The same camera on the recording. Draw an unarmoured stick figure with round limbs
// so that a weapon, clothing or the final pose cannot hide a difference.
async function beside(stage, png, actor, camera, width, height) {
  const bars = skeleton(actor, camera, width, height, 'raw').segments.filter((_, i) => i % 2).sort((a, b) => b.depth - a.depth);
  const text = await (await stage.desk()).evaluate(async ({ bars, width, height, image }) => {
    const sheet = new OffscreenCanvas(width * 2, height), g = sheet.getContext('2d');
    const left = await createImageBitmap(new Blob([Uint8Array.from(atob(image), (c) => c.charCodeAt(0))]));
    try { g.drawImage(left, 0, 0); } finally { left.close(); }
    g.translate(width, 0);
    g.fillStyle = '#253343';
    g.fillRect(0, 0, width, height);
    g.lineCap = 'round';
    g.beginPath(); g.rect(0, 0, width, height); g.clip();
    for (const { x0, y0, x1, y1, name } of bars) {
      const trunk = /spine|chest|back/i.test(name);
      const d = trunk ? height * 0.085 : Math.max(3, Math.min(height * 0.052, Math.hypot(x1 - x0, y1 - y0) * 0.36));
      const color = /left|[._]L\b/i.test(name) ? '#76c8ea' : /right|[._]R\b/i.test(name) ? '#ffc078' : '#dbe6eb';
      g.lineWidth = d + 2;
      g.strokeStyle = '#122437';
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      g.lineWidth = d;
      g.strokeStyle = color;
      g.beginPath(); g.moveTo(x0, y0); g.lineTo(x1, y1); g.stroke();
      const head = /head/i.test(name);
      g.fillStyle = head ? color : '#293647';
      g.beginPath(); g.arc(x1, y1, head ? height * 0.044 : d * 0.20, 0, Math.PI * 2); g.fill();
    }
    const bytes = new Uint8Array(await (await sheet.convertToBlob()).arrayBuffer());
    let s = '';
    for (let i = 0; i < bytes.length; i += 32768) s += String.fromCharCode(...bytes.subarray(i, i + 32768));
    return btoa(s);
  }, { bars, width, height, image: png.toString('base64') });
  return Buffer.from(text, 'base64');
}

export function aroundOptions(named, play, width, height) {
  if (!play) throw stopped('--around needs a play', 'Use orc see PLAY --around.');
  if (named.words && named['no-words']) throw stopped('both --words and --no-words', 'Leave out --words to hide the writing.');
  for (const k of ['from', 'to', 'lens', 'truth', 'sound', 'sound-events', 'match', 'compare', 'debug', 'inspect']) {
    if (named[k] !== undefined) throw stopped(`--${k} does not go with --around`, 'Use one way of looking at a play at a time.');
  }
  const index = Number(named.actor ?? 0);
  if (!Number.isSafeInteger(index) || index < 0) throw stopped('the actor number must be a whole number from zero', 'The first is --actor 0.');
  const panel = named.beside ? width * 2 : width;
  const columns = named.beside ? 2 : 5;
  const frame = { width: columns * (panel + 4) - 4, height: 10 / columns * (height + 4) - 4 };
  if (frame.width > 8192 || frame.height > 8192 || frame.width * frame.height > 24e6) throw stopped('the ten views make too large a sheet', 'Try --size 320x360 for each view.');
  if (named.out && !named.out.toLowerCase().endsWith(named.film ? '.webm' : '.png')) throw stopped('the output needs the right ending', 'Use .png for sheets, .webm for a film.');
  return { index, panel, columns, frame };
}

export async function turntable(stage, { game, play, width, height, moments, count, long, named, layout }) {
  const { index, panel, columns, frame } = layout;
  const out = path.resolve(named.out ?? path.join(game, '.orc/see', named.film ? 'around.webm' : 'around.png'));
  const save = (target, bytes) => {
    noLink(game, target);
    const r = writeSafeOutput(target, bytes, [], short(game, target));
    if (r.error) throw stopped(r.error, 'Choose a regular file for the pictures.');
    files.push(short(game, target));
  };
  const files = [], shown = [], coded = [];
  const ask = async (...args) => {
    const r = await stage.do(...args);
    if (!r || r.problem) {
      const problem = (await stage.problems())[0];
      throw stopped(problem?.what ?? r?.problem ?? 'the page could not draw the pose', problem?.fix ?? 'Look at this step with orc see.');
    }
    return r;
  };
  await ask('start', onPage(play));
  const start = moments[0] ?? 0, end = Math.min(longest(play), start + (long ?? Infinity));
  if (start > end || count && end - start + 1 < count) throw stopped('there are too few steps in the play', 'Use an earlier --at or fewer pictures.');
  const times = count ? Array.from({ length: count }, (_, i) => Math.round(start + (end - start) * i / (count - 1))) : moments.length ? moments : [end];
  const film = named.film ? await stage.film({ ...frame, rate: 30 }) : null;
  let step = 0;
  for (let i = 0; film ? start + i * 2 <= end : i < times.length; i++) {
    const target = film ? start + 2 * i : times[i];
    await ask('look', null, null);
    while (step < target) {
      const r = await ask('go', Math.min(300, target - step));
      step += r.gone;
      if (step < target && (r.over || !r.gone)) break;
    }
    if (step < target && (film || !moments.length)) {
      if (shown.at(-1)?.step === step) break;
    } else if (step < target) throw stopped(`the play ended at step ${step}`, 'Choose a step in the play.');
    const row = await ask('draw', { poses: true, beside: named.beside });
    if (row.step !== step) throw stopped(`the pose is at step ${row.step}, the camera at ${step}`, 'Start the play in a fresh game.');
    const actor = row.poses?.actors[index];
    if (!actor) throw stopped(`step ${step} has no actor ${index}`, 'Choose another --at or --actor. Actor numbers begin at zero.');
    if (named.beside && (!actor.length || actor.clip !== named.beside)) throw stopped(`no recording ${named.beside} on ${actor.file}`, 'Use the name of a clip of this actor.');
    const pictures = [], warnings = [];
    for (const v of around(actor, named.near, width / height)) {
      await ask('look', v.eye, v.aim, v.lens);
      const r = await ask('draw', { ...(named.studio && { studio: index }), hideSigns: !named.words, sight: !!named.near });
      const warning = named.near && obstruction(r, v.aim, actor.size * actor.tall, named.near);
      if (warning) warnings.push({ view: v.name, warning });
      let png = named.words ? await stage.picture() : await stage.bare();
      if (named.bones) png = await stage.debugOverlay(png, skeleton(actor, r.camera, width, height));
      if (named.beside) png = await beside(stage, png, actor, r.camera, width, height);
      pictures.push({ png, label: `${warning ? warning + '  ' : ''}${step}  ${v.name}${named.beside ? '  |  ' + actor.clip + '  ' + actor.second.toFixed(3) + ' s' : ''}` });
    }
    const sheet = await stage.sheet(pictures, { width: panel, height, columns });
    shown.push({ step, file: actor.file, clip: actor.clip, second: actor.second, ...(warnings.length && { warnings }) });
    if (film) coded.push(...await film.add(sheet));
    else save(times.length === 1 ? out : out.slice(0, -4) + '-' + step + '.png', sheet);
    if (step < target) break;
  }
  if (film) {
    coded.push(...await film.end());
    if (!coded.length || coded.length !== shown.length) throw stopped('the film lost pictures', 'Use --strip instead.');
    save(out, webm(coded, { ...frame, long: coded.length * 1000 / 30 }));
  }
  const problems = await stage.problems();
  const notes = shown.filter((s) => s.warnings).map((s) => `Step ${s.step}: ${s.warnings.map((w) => w.view + ' ' + w.warning).join(', ')}.`);
  return { verdict: problems.length ? 'fail' : 'pass', problems, shown, files, lines: [`Actor ${index} from ten sides at ${shown.length} ${shown.length === 1 ? 'step' : 'steps'}.`, ...notes, ...files] };
}
