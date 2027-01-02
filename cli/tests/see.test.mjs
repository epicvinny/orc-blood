// orc see with the test game: pictures without a window and without a graphics card. Needs the browser.
import { soundSource } from './sound-source.mjs';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { after, test } from 'node:test';
import { launch } from '../lib/browser.mjs';
import { cameras, emptiness } from '../lib/see.mjs';
import { measure } from '../lib/sound.mjs';
import { game, narrow, says } from './kit.mjs';
import { APART, WINDOWS, importable, interrupt } from './windows.mjs';

const g = game(({ write }) => {
  write('plays/smudge.play', 'wait 5\ntap smudge\nwait 5\n');
  write('plays/ask.play', 'tap ask\nwait 5\n');
  write('plays/crash.play', 'wait 5\ntap crash\n');
});
after(g.end);
const size = (png) => [png.readUInt32BE(16), png.readUInt32BE(20)];
/** The colour of one place, 0 to 1 from the left and the top. */
async function colour(png, x, y) {
  const browser = await launch(), page = await browser.newPage();
  try {
    return await page.evaluate(async ([b64, x, y]) => {
      const i = await createImageBitmap(await (await fetch(`data:image/png;base64,${b64}`)).blob()), c = new OffscreenCanvas(i.width, i.height).getContext('2d');
      c.drawImage(i, 0, 0);
      return [...c.getImageData(Math.floor(x * i.width), Math.floor(y * i.height), 1, 1).data.slice(0, 3)];
    }, [png.toString('base64'), x, y]);
  } finally { await browser.close(); }
}
const near = (a, b) => a.every((v, i) => Math.abs(v - b[i]) <= 3);
const SQUARE = [230, 77, 26], AIR = [13, 13, 51];

test('one picture: the square in the middle, the air around it, the words on top, and the numbers', async () => {
  const { code, json } = await g.orc('see', '--size', '640x360', '--json');
  assert.equal(code, 0, JSON.stringify(json.problems));
  assert.equal(json.file, '.orc/see/picture.png');
  assert.equal(json.step, 60);
  assert.deepEqual(json.camera.eye, [0, 0, 5]);
  assert.deepEqual(json.camera.ahead, [0, 0, -1]);
  assert.equal(json.drawn.memory.wasmBytes > 0 && json.drawn.memory.wasmBytes % 65536 === 0, true, JSON.stringify(json.drawn.memory));
  assert.equal(json.drawn.memory.peakWaitingBytes > 0, true, JSON.stringify(json.drawn.memory));
  assert.deepEqual(json.drawn, {
    passes: 1, draws: 1, instances: 1, triangles: 2,
    memory: {
      textureBytes: 0, screenBytes: 0, bufferBytes: 16,
      wasmBytes: json.drawn.memory.wasmBytes, peakWaitingBytes: json.drawn.memory.peakWaitingBytes, heaviestModels: [],
    },
    words: 3, width: 640, height: 360,
  });
  assert.equal(json.numbers.state, 'playing');
  const png = g.read(json.file);
  assert.deepEqual(size(png), [640, 360]);
  assert.ok(near(await colour(png, 0.5, 0.5), SQUARE), String(await colour(png, 0.5, 0.5)));
  assert.ok(near(await colour(png, 0.9, 0.2), AIR), String(await colour(png, 0.9, 0.2)));
  // Without the words the rest is the same, and far less is in the file.
  const bare = await g.orc('see', '--size', '640x360', '--no-words', '--out', 'bare.png', '--json'), without = g.read('bare.png');
  assert.ok(bare.code === 0 && without.length < png.length * 0.8 && near(await colour(without, 0.5, 0.5), SQUARE), `${without.length} of ${png.length}`);
});

test('words that run out of their box or out of the picture are named, and those that fit are not', async () => {
  const written = [
    'box tl 3 3 40 9 1 000000aa', 'text tl 5 5 5 ffffffff fits ${g.x}',
    'box tl 3 20 20 9 1 000000aa', 'text tl 5 22 5 ffffffff left and far too long', 'text tl 5 22 5 ffffff00 nobody sees this one, long as it is',
    'box tr 3 3 20 9 1 000000aa', 'text tr 5 5 5 ffffffff right and far too long',
    'box c 0 30 20 9 1 000000aa', 'text c 0 30 5 ffffffff middle and far too long',
    'box tl 3 40 40 6 1 101418aa', 'box tl 3 40 8 6 1 ff0000ff', 'text tl 4 40.5 4 ffffffff on a bar',
    'text tl 170 60 5 ffffffff over the edge',
    'box tl 3 70 10 7 1 000000aa', 'text tl 13 71 5 ffffffff beside its key, and long', 'box tr 3 70 10 7 1 000000aa', 'text tr 13 71 5 ffffffff beside the other key', 'text tl 5 71 5 ffffffff             ',
    // Out of both: its box ends at 150, and the picture at 177.8, far apart, so that the two numbers can't be taken for each other.
    'box tl 145 85 5 7 1 000000aa', 'text tl 145.5 86 5 ffffffff both, and far enough',
  ];
  const h = game(({ swap }) => swap('game/web.blood', '"box tl 3 3 40 9 1 000000aa\\ntext tl 5 5 5 ffffffff place ${g.x}\\ntext b 0 4 6 ffcc00ff <b>not bold</b>\\n"', `"${written.join('\\n')}\\n"`));
  try {
    const { code, json } = await h.orc('see', '--at', '10', '--at', '20', '--size', '640x360', '--json'), told = (json.hints ?? []).map((x) => x.what);
    assert.equal(code, 0, JSON.stringify(json));
    assert.deepEqual(told.map((t) => /^the words "(\w+).* run [\d.]+ out of (the box|the picture)/.exec(t)?.slice(1).join(' ')), ['left the box', 'right the box', 'middle the box', 'over the picture', 'both the picture'], JSON.stringify(told));
    const both = / run ([\d.]+) /.exec(told.at(-1))[1];
    assert.ok(both > 0.3 && both < 27, `${both}: out of the picture, and not out of its box, which ends 27.8 before it`);
    assert.equal((await h.orc('see', '--no-words', '--size', '640x360', '--json')).json.hints, undefined);
  } finally { h.end(); }
  assert.equal((await g.orc('see', '--size', '640x360', '--json')).json.hints, undefined, 'the test game\'s own words fit');
});

test('after a play the square is where the play brought it, and the same call gives the same picture', async () => {
  const a = await g.orc('see', 'win', '--at', '30', '--size', '640x360', '--out', 'a.png', '--json'), b = await g.orc('see', 'win', '--at', '30', '--size', '640x360', '--out', 'b.png', '--json');
  assert.equal(a.json.numbers.x, 1.875);
  assert.ok(g.read('a.png').equals(g.read('b.png')), 'two runs, one picture');
  // x 1.875, half of 360/640 each: 0.53 of half the width right of the middle
  assert.ok(near(await colour(g.read('a.png'), 0.5 + 1.875 * 0.28125 / 2, 0.5), SQUARE));
});

test('letters of the game\'s own are in the picture, and one that is missing or broken is told', async () => {
  const own = game(({ write, swap }) => { swap('game/game.blood', '"keys": []}]}', '"keys": []}], "font": "own.ttf"}'); write('assets/own.ttf', narrow()); });
  try {
    const see = async () => { const { json } = await own.orc('see', '--size', '640x360', '--json'); return { json, png: own.read('.orc/see/picture.png') }; }, good = await see();
    assert.deepEqual(good.json.problems, []);
    fs.writeFileSync(own.file('assets/own.ttf'), 'no font');
    const broken = await see();
    assert.ok(says(broken.json, null, /assets\/own\.ttf can't be read as a font/), JSON.stringify(broken.json.problems));
    fs.rmSync(own.file('assets/own.ttf'));
    const gone = await see();
    assert.ok(says(gone.json, /^assets\/own\.ttf$/, /not there/), JSON.stringify(gone.json.problems));
    assert.ok(broken.png.equals(gone.png) && !broken.png.equals(good.png), 'without it the words are in our letters');
  } finally { own.end(); }
});

test('a free camera moves the picture and not the game', async () => {
  const { json } = await g.orc('see', '--from', '1,0,5', '--to', '1,0,0', '--lens', '50', '--size', '640x360', '--json');
  assert.equal(json.camera.eye[0], 1);
  assert.equal(json.numbers.x, 0);
  assert.ok(near(await colour(g.read(json.file), 0.5 - 0.28125 / 2, 0.5), SQUARE));
});

test('a shader with a mistake: the line in the game\'s own file', async () => {
  const { code, json } = await g.orc('see', 'smudge', '--json');
  assert.equal(code, 1);
  const p = says(json, /^game\/game\.blood:\d+$/, /colour_of_nothing/);
  assert.ok(p, JSON.stringify(json.problems));
  assert.equal(json.problems.length, 1, 'only the mistake, and not all that follows from it');
  const line = Number(p.where.split(':')[1]);
  assert.match(g.read('game/game.blood').toString().split('\n')[line - 1], /colour_of_nothing/);
});

test('a missing file and a crash are told, with what to do', async () => {
  const [ask, crash] = [await g.orc('see', 'ask', '--json'), await g.orc('see', 'crash', '--json')];
  assert.equal(ask.code, 1);
  assert.ok(says(ask.json, /^assets\/not\/there\.png$/, /asks for this file, and it is not there/), JSON.stringify(ask.json.problems));
  assert.equal(crash.code, 1);
  const fell = says(crash.json, /^game\/game\.blood:\d+$/, /^an index past the end of a list, in game\.Game\.step: if held & CRASH/);
  assert.ok(fell, JSON.stringify(crash.json.problems));
  assert.match(g.read('game/game.blood').toString().split('\n')[Number(fell.where.split(':')[1]) - 1], /g\.wants\[7\]/);
});

test('a strip is one sheet, from the beginning to the end', async () => {
  const { code, json } = await g.orc('see', 'win', '--strip', '4', '--size', '160x90', '--json');
  assert.equal(code, 0, JSON.stringify(json.problems));
  assert.equal(json.pictures, 4);
  assert.equal(json.step, 50, 'the last picture is the very end');
  assert.deepEqual(json.expected.map((e) => e.ok), Array(5).fill(true));
  assert.deepEqual(size(g.read(json.file)), [2 * 164 - 4, 2 * 94 - 4]);
});

test('a strip and a film begin where --at says', async () => {
  const [strip, film, late, plain] = await Promise.all([['win', '--strip', '3', '--at', '20', '--for', '10', '--out', 'at.png'], ['win', '--film', '--at', '20', '--for', '10', '--out', 'at.webm'], ['win', '--strip', '3', '--at', '9s'], ['--strip', '2', '--at', '30', '--for', '6', '--out', 'plain.png']].map((a) => g.orc('see', ...a, '--size', '160x90', '--json')));
  for (const [r, step, pictures] of [[strip, 30, 3], [film, 30, 6], [plain, 36, 2]]) assert.deepEqual([r.code, r.json.step, r.json.pictures], [0, step, pictures], JSON.stringify(r.json));
  assert.match((await g.orc('see', 'win', '--strip', '2', '--at', '20', '--for', '10', '--size', '160x90', '--out', 'said.png')).text, /2 pictures of 160 x 90, from step 20 \(0\.33s\) on, the last one after 30 steps/);
  assert.equal(late.code, 2);
  const [zero, none] = await Promise.all([['--at', '0s', '--out', 'zero.png'], ['--strip', '3', '--for', '0s']].map((a) => g.orc('see', 'win', ...a, '--size', '160x90', '--json')));
  assert.deepEqual([zero.code, zero.json.step, none.code], [0, 0, 2], JSON.stringify([zero.json.problems, none.json.problems]));
  assert.match(JSON.stringify(late.json), /the play is over after 0\.83s, and --at is 9\.00s/);
});

test('several moments and cameras in one run: each camera takes each moment', async () => {
  const all = await g.orc('see', ...Array(61).fill(['--from', 'eyes']).flat(), '--json');
  assert.deepEqual([all.code, all.json.problems[0].what], [2, 'that is 61 pictures']);
  const small = ['--size', '160x90'], eyes = ['--from', 'eyes', '--from', '1,2,8', '--to', '0,0,0'];
  const [r, one, only, past, out] = await Promise.all([['win', '--at', '30', '--at', '10', ...eyes, ...small, '--json'], ['win', '--at', '30', '--out', 'one.png', ...small, '--json'], ['win', '--from', 'eyes', '--from', '0,2,8', '--to', '0,0,0', '--from', '0,9,1', '--to', '0,0,0', '--lens', '40', '--lens', '50', ...small, '--out', 'only.png', '--json'], ['win', '--at', '10', '--at', '9s', '--at', '10s', ...small, '--json'], ['--at', '10', '--at', '20', '--out', 'mine/out.png', ...small]].map((a) => g.orc('see', ...a)));
  assert.equal(r.code, 0, JSON.stringify(r.json));
  assert.deepEqual(r.json.looks.map((l) => [l.step, l.file]), [[10, '.orc/see/picture-0.17s-eyes.png'], [10, '.orc/see/picture-0.17s-camera1.png'], [30, '.orc/see/picture-0.50s-eyes.png'], [30, '.orc/see/picture-0.50s-camera1.png']]);
  assert.deepEqual([r.json.pictures, r.json.width], [4, 160]);
  // The player's eyes come back after the free camera, and the picture is the one that a run of its own takes.
  assert.ok(g.read('.orc/see/picture-0.50s-eyes.png').equals(g.read(one.json.file))); assert.ok(!g.read('.orc/see/picture-0.50s-camera1.png').equals(g.read(one.json.file)));
  assert.deepEqual([one.json.step, one.json.numbers, one.json.looks], [30, r.json.looks[2].numbers, undefined]);
  assert.deepEqual(only.json.looks.map((l) => [l.step, path.basename(l.file)]), [[50, 'only-0.83s-eyes.png'], [50, 'only-0.83s-camera1.png'], [50, 'only-0.83s-camera2.png']]);
  // Each --to and --lens belongs to the --from of the same place in the row, and the player's eyes count for neither.
  assert.deepEqual(cameras({ from: ['0,2,8', 'eyes', '0,9,1'], to: ['0,0,0', '1,1,1'], lens: ['40', '50'] }), [[[0, 2, 8], [0, 0, 0], 40], null, [[0, 9, 1], [1, 1, 1], 50]]);
  assert.deepEqual([cameras({}), cameras({ from: ['0,2,8', '0,3,8'], to: ['0,0,0', '0,0,0'], lens: ['40'] }).map((c) => c[2]), cameras({ from: ['0,2,8'], to: ['0,0,0'] })[0][2]], [[null], [40, 40], 60]);
  assert.deepEqual([past.code, past.json.looks.map((l) => l.step)], [0, [10, 50]]); assert.deepEqual(past.json.hints.map((h) => h.where), ['--at 9s', '--at 10s']); assert.match(past.json.hints[0].what, /over after 0\.83s/);
  assert.match(out.text, /mine\/out-0\.17s\.png: 160 x 90, after 10 steps[\s\S]*mine\/out-0\.33s\.png/); assert.ok(fs.existsSync(g.file('mine/out-0.33s.png')));
});
test('what doesn\'t go together is said before anything runs', async () => {
  for (const [a, why] of [[['--strip', '3', '--at', '1s', '--at', '2s'], /one beginning/], [['--film', '--from', 'eyes', '--from', '0,2,8', '--to', '0,0,0'], /one camera/], [['--from', '0,2,8', '--from', '0,3,8', '--to', '0,0,0'], /go together/], [['--to', '0,0,0'], /go together/], [['--from', '0,2,8', '--to', '0,0,0', '--lens', '50', '--lens', '60'], /2 --lens for 1/], [['--at', '1s', '--at', 'soon'], /soon is no time/], [Array.from({ length: 61 }, (_, i) => ['--at', String(i + 1)]).flat(), /61 pictures/], [['win', '--seed', '3'], /its own seed/]]) {
    const r = await g.orc('see', ...a, '--json');
    assert.equal(r.code, 2, a.join(' ')); assert.match(r.json.problems[0].what, why);
  }
});

/** What a browser says of a film: [width, height, seconds]. */
async function played(film) {
  const browser = await launch(), page = await browser.newPage();
  try {
    return await page.evaluate(async (b64) => {
      const v = document.createElement('video');
      v.src = URL.createObjectURL(await (await fetch(`data:video/webm;base64,${b64}`)).blob());
      await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(Error(v.error.message)); });
      return [v.videoWidth, v.videoHeight, v.duration];
    }, film.toString('base64'));
  } finally { await browser.close(); }
}
/** Begins orc see in a group of its own, sends `signal` as soon as `when` says so, and gives what it said until then. */
const ended = (args, signal, when, whole) => new Promise((done) => {
  const c = spawn(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'see', ...args], { cwd: g.at, stdio: ['ignore', 'pipe', 'pipe'], ...(WINDOWS ? APART : { detached: true }) });
  let out = '', err = '', sent = false;
  const looks = () => { if (!sent && when(err, out)) { sent = true; if (WINDOWS) { if (signal === 'SIGKILL') c.kill(); else interrupt(c).catch(() => {}); } else if (whole) { try { process.kill(-c.pid, signal); } catch (e) { if (e.code !== 'ESRCH') throw e; } } else c.kill(signal); } }, look = setInterval(looks, 20);
  c.stdout.on('data', (d) => { out += d; looks(); }); c.stderr.on('data', (d) => { err += d; });
  c.on('close', (code, by) => { clearInterval(look); done({ code, by, out, err }); });
});
test('a film says how long it takes, and one that is ended early stays as a film', async () => {
  const long = (name) => ['--film', '--for', '300s', '--size', '160x90', '--level', 'low', '--out', name, '--json'], told = (err) => /pictures in/.test(err);
  // one alone, the whole group with its browser (as `timeout` does it), and a kill that nobody hears
  const [term, int, group, hard] = await Promise.all([ended(long('term.webm'), 'SIGTERM', told), ended(long('int.webm'), 'SIGINT', told), ended(long('group.webm'), 'SIGTERM', told, true), ended(long('hard.webm'), 'SIGKILL', () => fs.existsSync(g.file('hard.webm')), true)]);
  assert.match(term.err, /10 pictures in \d+s: 8991 more, about \d+(s| minutes)\. term\.webm grows as it goes/);
  for (const [r, name] of [[term, 'term'], [int, 'int'], [group, 'group']]) {
    const json = JSON.parse(r.out);
    assert.deepEqual([r.code, json.verdict, json.cut, json.file, json.problems], [2, 'void', true, `${name}.webm`, []], r.out + r.err);
    const [w, h, seconds] = await played(g.read(`${name}.webm`));
    assert.deepEqual([w, h], [160, 90]); assert.ok(json.pictures >= 5 && Math.abs(seconds - json.pictures / 30) < 0.05, `${seconds} ${json.pictures}`);
  }
  assert.equal(hard.out, ''); assert.equal((await played(g.read('hard.webm')))[0], 160);
  assert.equal((await g.orc('see', 'win', '--size', '160x90', '--json')).code, 0, 'and the next one doesn\'t wait for them');
});
test('a film that is ended while its last pictures are written is cut or whole, and never broken', async () => {
  // 13 pictures, of which it speaks after the tenth. From there on the end comes a little later each time; ORC_ENDS=40 tries more moments.
  // The last one is ended at its answer, when only the process itself has yet to end.
  const many = Number(process.env.ORC_ENDS) || 8;
  await Promise.all(Array.from({ length: many + 1 }, async (_, i) => {
    let from = 0;
    const signal = i % 4 < 2 ? 'SIGTERM' : 'SIGINT', name = `end${i}.webm`, r = await ended(['--film', '--for', '24', '--size', '160x90', '--level', 'low', '--out', name, '--json'], signal, (err, out) => (i === many ? out.endsWith('}\n') : /pictures in/.test(err) && performance.now() - (from ||= performance.now()) >= i * 400 / many), i < many && i % 2 === 1), said = `${i}: ${r.code ?? r.by} ${r.out} ${r.err}`;
    assert.ok(!/broke/.test(r.out + r.err), said);
    const json = r.out ? JSON.parse(r.out) : null;      // killed after the film was whole, it says nothing more
    // with a whole film its answer stands, also when the end came between that and the exit code
    if (json) assert.deepEqual([r.code ?? r.by, json.verdict, json.problems], json.cut ? [2, 'void', []] : [r.by ? signal : 0, 'pass', []], said);
    assert.ok(!json || json.cut || json.pictures === 13, said); assert.ok(!fs.existsSync(g.file(`${name}.new`)), said);
    const seconds = (await played(g.read(name)))[2];
    assert.ok(Math.abs(seconds - (json?.pictures ?? 13) / 30) < 0.02, `${seconds} ${said}`);
  }));
});
test('if only the browser dies during a film, orc names the film so far instead of saying it broke', { skip: process.platform !== 'linux' && 'only for Linux' }, async () => {
  const descendants = (root) => {
    const seen = new Set(), stack = [root];
    while (stack.length) {
      const pid = stack.pop();
      let tasks;
      try { tasks = fs.readdirSync(`/proc/${pid}/task`); } catch { continue; }
      for (const tid of tasks) {
        let text;
        try { text = fs.readFileSync(`/proc/${pid}/task/${tid}/children`, 'utf8'); } catch { continue; }
        for (const word of text.trim().split(/\s+/)) { const child = Number(word); if (child && !seen.has(child)) { seen.add(child); stack.push(child); } }
      }
    }
    return [...seen];
  };
  const c = spawn(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), 'see', '--film', '--for', '300s', '--size', '160x90', '--level', 'low', '--out', 'died.webm', '--json'], { cwd: g.at, stdio: ['ignore', 'pipe', 'pipe'] });
  let out = '', err = '', killed = false;
  const killBrowser = () => {
    if (killed || !/pictures in/.test(err)) return;
    const kids = descendants(c.pid).filter((p) => { try { return /chrom|headless/i.test(fs.readFileSync(`/proc/${p}/comm`, 'utf8')); } catch { return false; } });
    if (!kids.length) return;
    killed = true;
    for (const p of kids) { try { process.kill(p, 'SIGKILL'); } catch (e) { if (e.code !== 'ESRCH') throw e; } }
  };
  const look = setInterval(killBrowser, 20);
  c.stdout.on('data', (d) => { out += d; }); c.stderr.on('data', (d) => { err += d; killBrowser(); });
  const r = await new Promise((done) => c.on('close', (code, by) => { clearInterval(look); done({ code, by, out, err }); }));
  assert.ok(killed, `expected to find browser child: ${r.out} ${r.err}`);
  assert.ok(!/orc itself broke/.test(r.out + r.err), r.out + r.err);
  const json = JSON.parse(r.out);
  assert.deepEqual([r.code, r.by, json.verdict, json.cut, json.file], [2, null, 'void', undefined, 'died.webm'], r.out + r.err);
  assert.equal(json.problems.length, 1, r.out);
  assert.equal(json.problems[0].where, 'browser');
  assert.match(json.problems[0].what, /died\.webm/);
  const [w, h, seconds] = await played(g.read('died.webm'));
  assert.deepEqual([w, h], [160, 90]);
  assert.ok(json.pictures >= 5 && Math.abs(seconds - json.pictures / 30) < 0.05, `${seconds} ${json.pictures}`);
});
test('a level goes together with a play', async () => {
  const [low, own] = await Promise.all([['--level', 'low', '--out', 'low.png'], ['--out', 'own.png']].map((a) => g.orc('see', 'win', ...a, '--size', '160x90', '--json')));
  assert.deepEqual([low.code, low.json.step, low.json.expected.every((e) => e.ok)], [0, own.json.step, true]);
});

test('a film plays in a browser and is as long as the play', async () => {
  const { code, json } = await g.orc('see', 'win', '--film', '--size', '160x90', '--json');
  assert.equal(code, 0, JSON.stringify(json.problems));
  const got = await played(g.read(json.file));
  assert.deepEqual(got.slice(0, 2), [160, 90]);
  assert.ok(Math.abs(got[2] - json.pictures / 30) < 0.05, String(got));
});

test('a black picture under words is still a finding, and so is a strip that begins with nothing', async () => {
  const black = game(({ swap }) => swap('game/game.blood', 'g.put(17, [6, 1, 0, 0])', '')), late = game(({ swap }) => swap('game/game.blood', 'g.put(17, [6, 1, 0, 0])', 'if g.steps >= 30 { g.put(17, [6, 1, 0, 0]) }'));
  try {
    const a = await black.orc('see', '--size', '320x180', '--json'), b = await late.orc('see', 'win', '--strip', '4', '--size', '160x90', '--json');
    assert.equal(a.code, 1);
    assert.ok(says(a.json, /^the picture after 60 steps$/, /drew nothing/), JSON.stringify(a.json.problems));
    assert.equal(b.code, 1);
    assert.ok(says(b.json, /^2 of the pictures, first after 0 steps$/, /drew nothing/), JSON.stringify(b.json.problems));
  } finally { black.end(); late.end(); }
});

test('without a browser it says so and ends', async () => {
  const { spawnSync } = await import('node:child_process'), path = await import('node:path');
  const text = `import { Stage } from ${importable(path.join(import.meta.dirname, '../lib/stage.mjs'))}; await Stage.open('.', new Uint8Array(0), { width: 64, height: 64 }).catch((e) => console.log(e.name));`;
  const r = spawnSync(process.execPath, ['--input-type=module', '-e', text], { encoding: 'utf8', timeout: 10000, env: { ...process.env, ORC_HOME: g.at } });
  assert.equal(r.signal, null, 'it ended by itself');
  assert.equal(r.stdout, 'Stopped\n');
});

test('a game that never comes back holds nobody: orc see and orc check say so once and end', async () => {
  const { spawn } = await import('node:child_process'), path = await import('node:path');
  await Promise.all(['see', 'check'].map(async (command) => {
    // Without the unit test: it would run into the same loop, and Blood stops it only after 30 seconds.
    const h = game(({ swap, remove }) => { swap('game/game.blood', 'if g.steps >= 1000000 { return }', 'while g.steps == 3 { g.got = g.got ^ 1 }'); remove('game/game_tests.blood'); });
    try {
      const c = spawn(process.execPath, [path.join(import.meta.dirname, '../orc.mjs'), command, '--json'], { cwd: h.at, stdio: ['ignore', 'pipe', 'ignore'], timeout: 25000, env: { ...process.env, ORC_PATIENCE: '4' } });
      let out = '';
      c.stdout.on('data', (d) => { out += d; });
      assert.deepEqual(await new Promise((done) => { c.on('close', (code, signal) => done([code, signal])); }), [1, null], `${command} ended by itself`);
      assert.ok(says(JSON.parse(out), null, /no answer for 4 seconds/), out);
    } finally { h.end(); }
  }));
});

/** Decodes the audio track of a WebM file in Chromium and returns { sampleRate, duration, peak, rms(from, to), peakAtMs }. */
async function decodeWebmAudio(webmBytes) {
  const browser = await launch(), page = await browser.newPage();
  try {
    return await page.evaluate(async (b64) => {
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const ctx = new OfflineAudioContext(2, 1, 48000);
      const buf = await ctx.decodeAudioData(bin.buffer);
      const ch0 = buf.getChannelData(0), ch1 = buf.getChannelData(1);
      let peak = 0, peakIdx = 0;
      for (let i = 0; i < buf.length; i++) {
        const a = Math.max(Math.abs(ch0[i]), Math.abs(ch1[i]));
        if (a > peak) { peak = a; peakIdx = i; }
      }
      // Compute windowed RMS per 50 ms slice so tests can inspect energy across time.
      const sliceLen = Math.round(buf.sampleRate * 0.05), rms = [];
      for (let s = 0; s < buf.length; s += sliceLen) {
        const end = Math.min(buf.length, s + sliceLen);
        let sum = 0;
        for (let i = s; i < end; i++) sum += ch0[i] * ch0[i] + ch1[i] * ch1[i];
        rms.push(Math.sqrt(sum / ((end - s) * 2)));
      }
      return { sampleRate: buf.sampleRate, duration: buf.duration, peak, peakAtMs: peakIdx * 1000 / buf.sampleRate, rms };
    }, webmBytes.toString('base64'));
  } finally { await browser.close(); }
}

/** Finds the timestamp (ms) of the first bright white video frame in a WebM file. */
async function whiteFlashAtMs(webmBytes) {
  const browser = await launch(), page = await browser.newPage();
  try {
    return await page.evaluate(async (b64) => {
      const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
      const v = document.createElement('video');
      v.muted = true;
      v.src = URL.createObjectURL(new Blob([bin], { type: 'video/webm' }));
      await new Promise((ok, no) => { v.onloadeddata = ok; v.onerror = () => no(Error(v.error?.message || 'video error')); });
      const c = new OffscreenCanvas(v.videoWidth, v.videoHeight).getContext('2d');
      const total = Math.ceil(v.duration * 30);
      for (let f = 0; f <= total; f++) {
        const ms = Math.round(f * 1000 / 30);
        v.currentTime = Math.min(v.duration, (f + 0.25) / 30);
        // the picture itself comes a little later than the word that it is there
        await new Promise((ok) => { v.requestVideoFrameCallback(ok); v.onseeked = () => setTimeout(ok, 1000); });
        c.drawImage(v, 0, 0);
        const [r, g, b] = c.getImageData(Math.floor(v.videoWidth * 0.9), Math.floor(v.videoHeight * 0.2), 1, 1).data;
        if (r > 230 && g > 230 && b > 230) return ms;
      }
      return null;
    }, webmBytes.toString('base64'));
  } finally { await browser.close(); }
}

const SOUND_EXPORTS = `
@export("orc_sounds")
pub fn c_sounds(mut out: [u8]) -> u32 {
    copy_out(mut out, r#"[{"name":"click","loops":false,"vary":0},{"name":"hum","loops":true,"vary":0}]"#)
}
@export("orc_sound")
pub fn c_sound(i: u32, mut out: [f32]) -> u32 {
    let n = if i == 0 { 4800u64 } else { 48000u64 }
    if out.len() >= n {
        for k in 0..n {
            let t = k.to_f32() / 48000.0
            let env = if i == 0 { if k < 2400 { 1.0 - k.to_f32() / 2400.0 } else { 0.0 } } else { 0.6 }
            let hz = if i == 0 { 1000.0f32 } else { 440.0f32 }
            out[k] = (t * std.f32.TAU * hz).sin() * env
        }
    }
    n.to_u32()
}
@export("orc_heard")
pub fn c_heard(h: u64, mut out: [u8]) -> u32 {
    let g = std.hot.box_take<Game>(h)
    let text = ""
    if g.steps == 30 { text.push("play click 1 1\\n") }
    if g.steps >= 1 && g.steps <= 180 && g.x > 0.0 { text.push("hold hum 0.8 1\\n") }
    std.hot.box_put(h, move g)
    copy_out(mut out, text)
}
@export("orc_words")`;

test('orc see --film --sound: audio/video sync, mid-loop entry and fade-out, post-click exclusion, backwards compatibility, and missing sound files', async () => {
  // Rejects --sound and --sound-events without --film, and rejects a folder for --sound-events before filming.
  assert.equal((await g.orc('see', '--sound', '--json')).code, 2);
  assert.equal((await g.orc('see', '--sound-events', 'e.json', '--json')).code, 2);
  const badDir = await g.orc('see', '--film', '--sound-events', 'plays', '--json');
  assert.equal(badDir.code, 2, JSON.stringify(badDir.json));
  assert.match(badDir.json.problems[0].what, /is a folder/);

  // Silent game with --sound says in plain text that the game has no sounds.
  const noSounds = await g.orc('see', '--film', '--sound', '--for', '6', '--size', '160x90', '--out', 'nosounds.webm');
  assert.equal(noSounds.code, 0, noSounds.text + noSounds.said);
  assert.match(noSounds.text, /sound: the game has no sounds \(48 kHz stereo silent track\)/);

  // Film ended early with --sound and --sound-events says plainly (text and JSON) that sound was not mixed and no events file was written.
  const [cutSound, cutJson] = await Promise.all([
    ended(['--film', '--sound', '--sound-events', 'cut-events.json', '--for', '300s', '--size', '160x90', '--level', 'low', '--out', 'cut-sound.webm'], 'SIGTERM', (err) => /pictures in/.test(err)),
    ended(['--film', '--sound', '--sound-events', 'cut-events2.json', '--for', '300s', '--size', '160x90', '--level', 'low', '--out', 'cut-sound2.webm', '--json'], 'SIGTERM', (err) => /pictures in/.test(err)),
  ]);
  assert.equal(cutSound.code, 2, cutSound.out + cutSound.err);
  assert.match(cutSound.out, /without sound \(sound is mixed at the end\)/);
  assert.match(cutSound.out, /no --sound-events file was written/);
  assert.ok(!fs.existsSync(g.file('cut-events.json')), 'cut-events.json not written on early stop');
  assert.ok(!g.read('cut-sound.webm').includes(Buffer.from('A_OPUS')), 'early-ended film has no audio track');
  const cutParsed = JSON.parse(cutJson.out);
  assert.deepEqual([cutJson.code, cutParsed.verdict, cutParsed.cut, cutParsed.sound, cutParsed.soundEventsWritten], [2, 'void', true, false, false], cutJson.out);
  assert.match(cutParsed.soundOmitted, /ended early/);
  assert.ok(!fs.existsSync(g.file('cut-events2.json')), 'cut-events2.json not written on early stop');

  // Fixture: flashes bright white on step 30 (0.5s) alongside Click; holds loop steps 1..180 (0s..3s) when x > 0.
  const s = game(({ swap, write }) => {
    swap('game/web.blood', '@export("orc_words")', SOUND_EXPORTS);
    swap('game/game.blood',
      'let (r, b, a) = (0.05f32, 0.2f32, 1.0f32)\n    g.put(12, [1, 0, 0, 0, 0, 1, r.to_bits(), r.to_bits(), b.to_bits(), a.to_bits(), 0])',
      'let flash = g.steps == 30\n    let (r, gr, b, a) = if flash { (1.0f32, 1.0f32, 1.0f32, 1.0f32) } else { (0.05f32, 0.05f32, 0.2f32, 1.0f32) }\n    g.put(12, [1, 0, 0, 0, 0, 1, r.to_bits(), gr.to_bits(), b.to_bits(), a.to_bits(), 0])');
    write('plays/loop.play', 'hold right 1\nwait 250\nexpect state = playing\n');
    write('plays/clickonly.play', 'wait 160\nexpect state = playing\n');
  });
  try {
    // 1. Backwards compatibility: --film without --sound has no A_OPUS track.
    const silent = await s.orc('see', 'clickonly', '--film', '--for', '1s', '--size', '160x90', '--out', 'silent.webm', '--json');
    assert.equal(silent.code, 0, JSON.stringify(silent.json));
    assert.equal(silent.json.sound, undefined);
    assert.ok(!s.read('silent.webm').includes(Buffer.from('A_OPUS')), 'silent film stays single-track');

    // 2. Sync test: Click and bright white screen flash on step 30 (500 ms) land within 1 video frame (<= 33.3 ms),
    //    and plain-text output reports sound summary and --sound-events path.
    const syncText = await s.orc('see', 'clickonly', '--film', '--sound', '--sound-events', 'events-text.json', '--for', '1s', '--size', '160x90', '--out', 'sync-text.webm');
    assert.equal(syncText.code, 0, syncText.text + syncText.said);
    assert.match(syncText.text, /sound: 1 event in clip \(1 total\), 48 kHz stereo/);
    assert.match(syncText.text, /sound events: events-text\.json/);
    const sync = await s.orc('see', 'clickonly', '--film', '--sound', '--sound-events', 'events.json', '--for', '1s', '--size', '160x90', '--out', 'sync.webm', '--json');
    assert.equal(sync.code, 0, JSON.stringify(sync.json));
    assert.ok(sync.json.sound?.packets > 0, JSON.stringify(sync.json.sound));
    const eventsJson = JSON.parse(s.read('events.json').toString());
    assert.ok(eventsJson.events.some((e) => e.kind === 'play' && e.name === 'click' && e.step === 30), JSON.stringify(eventsJson.events));
    const syncBytes = s.read('sync.webm');
    assert.ok(syncBytes.includes(Buffer.from('A_OPUS')), '2-track WebM has A_OPUS');
    const [audioSync, videoFlashMs] = await Promise.all([decodeWebmAudio(syncBytes), whiteFlashAtMs(syncBytes)]);
    assert.ok(audioSync.peak > 0.1, `expected loud click, got peak ${audioSync.peak}`);
    assert.ok(videoFlashMs !== null, 'expected bright white flash frame');
    assert.ok(Math.abs(audioSync.peakAtMs - videoFlashMs) <= 33.3, `audio click at ${audioSync.peakAtMs}ms vs white flash at ${videoFlashMs}ms`);

    // 3. Post-click exclusion test: --at 1.5s after click at 0.5s stays silent and says so in text output.
    const postText = await s.orc('see', 'clickonly', '--film', '--sound', '--at', '1.5s', '--for', '1s', '--size', '160x90', '--out', 'post.webm');
    assert.equal(postText.code, 0, postText.text + postText.said);
    assert.match(postText.text, /sound: nothing was heard in this part \(48 kHz stereo silent track\)/);
    const postAudio = await decodeWebmAudio(s.read('post.webm'));
    assert.ok(postAudio.peak < 0.002, `expected silence after earlier click, got peak ${postAudio.peak}`);

    // 4. Mid-loop test: --at 1s --for 3s on a 0s..3s loop is active at t=0 and fades out after 3s (t=2s in clip).
    const mid = await s.orc('see', 'loop', '--film', '--sound', '--at', '1s', '--for', '3s', '--size', '160x90', '--out', 'mid.webm', '--json');
    assert.equal(mid.code, 0, JSON.stringify(mid.json));
    const midAudio = await decodeWebmAudio(s.read('mid.webm'));
    // Slices are 50 ms each: slice 1..6 = 50ms..350ms (active at t=0), slice 30..36 = 1.5s..1.8s (still active), slice 54..58 = 2.7s..2.9s (faded out after 2.0s release).
    const avg = (arr) => arr.reduce((a, b) => a + b, 0) / arr.length;
    assert.ok(avg(midAudio.rms.slice(1, 6)) > 0.05, `loop should be active at t=0: ${midAudio.rms.slice(0, 8)}`);
    assert.ok(avg(midAudio.rms.slice(30, 36)) > 0.05, `loop should still be active before 3s: ${midAudio.rms.slice(28, 38)}`);
    assert.ok(avg(midAudio.rms.slice(54, 58)) < 0.005, `loop should fade out after 3s: ${midAudio.rms.slice(40, 59)}`);
  } finally { s.end(); }

  // 5. Missing and unreadable sound files are reported explicitly during --film --sound.
  const badFile = game(({ swap, write }) => {
    swap('game/web.blood', '@export("orc_words")', `
@export("orc_sounds")
pub fn c_sounds(mut out: [u8]) -> u32 {
    copy_out(mut out, r#"[{"name":"boom","loops":false,"vary":0,"file":"boom.wav"}]"#)
}
@export("orc_sound")
pub fn c_sound(_i: u32, mut _out: [f32]) -> u32 { 0 }
@export("orc_heard")
pub fn c_heard(h: u64, mut out: [u8]) -> u32 {
    let g = std.hot.box_take<Game>(h)
    let text = if g.steps == 10 { "play boom 1 1\\n" } else { "" }
    std.hot.box_put(h, move g)
    copy_out(mut out, text)
}
@export("orc_words")`);
    write('plays/one.play', 'wait 20\nexpect state = playing\n');
  });
  try {
    const missing = await badFile.orc('see', 'one', '--film', '--sound', '--size', '160x90', '--out', 'm.webm', '--json');
    assert.equal(missing.code, 1, JSON.stringify(missing.json));
    assert.ok(says(missing.json, /^assets\/boom\.wav$/, /not there/), JSON.stringify(missing.json.problems));
    fs.writeFileSync(badFile.file('assets/boom.wav'), 'not a valid wav');
    const corrupt = await badFile.orc('see', 'one', '--film', '--sound', '--size', '160x90', '--out', 'c.webm', '--json');
    assert.equal(corrupt.code, 1, JSON.stringify(corrupt.json));
    assert.ok(says(corrupt.json, null, /assets\/boom\.wav can't be read as a sound/), JSON.stringify(corrupt.json.problems));
  } finally { badFile.end(); }
});

test('orc see says how many things are in sight, and when none of them is', async () => {
  const stats = (seen) => `@export("orc_draw_stats")\npub fn c_draw_stats(_h: u64, mut out: [u8]) -> u32 {\n    copy_out(mut out, std.bytes.of_str("{\\"things\\":{\\"total\\":7,\\"seen\\":${seen}}}"))\n}\n@export("orc_words")`;
  const h = game(({ swap }) => swap('game/web.blood', '@export("orc_words")', stats(3)));
  try {
    const r = await h.orc('see', '--size', '320x180', '--json');
    assert.equal(r.code, 0, JSON.stringify(r.json));
    assert.deepEqual(r.json.drawn.things, { total: 7, seen: 3 });
    assert.match((await h.orc('see', '--size', '320x180')).text, /, 3\/7 things in sight, /);
  } finally { h.end(); }
  const bad = game(({ swap }) => swap('game/web.blood', '@export("orc_words")', stats(-1)));
  try {
    const r = await bad.orc('see', '--size', '320x180', '--json');
    assert.ok(r.code === 1 && says(r.json, null, /orc_draw_stats\.things/), JSON.stringify(r.json));
  } finally { bad.end(); }
  const seen = { camera: { eye: [0, 0, 0], ahead: [0, 0, -1], near: 0.1 }, drawn: { draws: 9, triangles: 9, words: 0, things: { total: 7, seen: 0 } } }, grey = { colours: 1, most: '#808080' };
  assert.match(emptiness(seen, grey).what, /all 7 things of the game stand outside of it/);
  assert.match(emptiness({ ...seen, drawn: { ...seen.drawn, things: { total: 7, seen: 7 } } }, grey).what, /though 9 triangles were drawn/);
});

test('orc_draw_stats reports light counts in orc see json and text output', async () => {
  const stats = '@export("orc_draw_stats")\npub fn c_draw_stats(_h: u64, mut out: [u8]) -> u32 {\n    copy_out(mut out, std.bytes.of_str("{\\"lights\\":{\\"selected\\":4,\\"total\\":6,\\"rejected\\":2,\\"prioritySelected\\":4,\\"priorityRejected\\":1,\\"cap\\":4}}"))\n}\n@export("orc_words")';
  const h = game(({ swap }) => swap('game/web.blood', '@export("orc_words")', stats));
  try {
    const r = await h.orc('see', '--size', '320x180', '--json');
    assert.equal(r.code, 0, JSON.stringify(r.json));
    assert.deepEqual(r.json.drawn.lights, { selected: 4, total: 6, rejected: 2, prioritySelected: 4, priorityRejected: 1, cap: 4 });
    const plain = await h.orc('see', '--size', '320x180');
    assert.equal(plain.code, 0, plain.text);
    assert.match(plain.text, /4\/6 lights \(cap 4, 2 left out, 1 priority left out\)/);
  } finally { h.end(); }
  const bad = '@export("orc_draw_stats")\npub fn c_draw_stats(_h: u64, mut out: [u8]) -> u32 {\n    copy_out(mut out, std.bytes.of_str("{\\"lights\\":{\\"selected\\":-1}}"))\n}\n@export("orc_words")';
  const hb = game(({ swap }) => swap('game/web.blood', '@export("orc_words")', bad));
  try {
    const r = await hb.orc('see', '--size', '320x180', '--json');
    assert.equal(r.code, 1, JSON.stringify(r.json));
    assert.ok(says(r.json, null, /orc_draw_stats\.lights/), JSON.stringify(r.json));
  } finally { hb.end(); }
});

const TINY_RED_PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR4nGP4z8DwHwAFAAH/iZk9HQAAAABJRU5ErkJggg==', 'base64');

test('orc see decodes HUD images before draw resolves, reports missing/corrupt images once, and hints on image/icon overrun', async () => {
  // 1. Valid image decodes before screenshot and an edge-overflowing image + icon emit overrun hints.
  const ok = game(({ swap }) => {
    swap('game/web.blood', 'text b 0 4 6 ffcc00ff <b>not bold</b>',
      'image tl 2 2 20 12 ui/red.png\\nimage tr -5 2 10 10 ui/red.png\\nicon br -4 2 8 ffffffff M0 0L100 0L50 100Z');
  });
  fs.mkdirSync(ok.file('assets/ui'), { recursive: true });
  fs.writeFileSync(ok.file('assets/ui/red.png'), TINY_RED_PNG);
  try {
    const r = await ok.orc('see', '--size', '320x180', '--out', 'hud.png', '--json');
    assert.equal(r.code, 0, JSON.stringify(r.json));
    assert.ok(r.json.hints?.some((h) => /the image "ui\/red\.png" runs .* out of the picture/.test(h.what)), JSON.stringify(r.json.hints));
    assert.ok(r.json.hints?.some((h) => /an icon runs .* out of the picture/.test(h.what)), JSON.stringify(r.json.hints));
  } finally { ok.end(); }

  // 2. Missing image and corrupt image fail orc see with one actionable problem each.
  const bad = game(({ swap }) => {
    swap('game/web.blood', 'text b 0 4 6 ffcc00ff <b>not bold</b>', 'image tl 2 2 12 12 ui/missing.png');
  });
  try {
    const miss = await bad.orc('see', '--size', '320x180', '--json');
    assert.equal(miss.code, 1, JSON.stringify(miss.json));
    assert.equal(miss.json.problems.length, 1, JSON.stringify(miss.json.problems));
    assert.ok(says(miss.json, /^assets\/ui\/missing\.png$/, /not there/), JSON.stringify(miss.json.problems));

    fs.mkdirSync(bad.file('assets/ui'), { recursive: true });
    fs.writeFileSync(bad.file('assets/ui/missing.png'), 'not a png');
    const corrupt = await bad.orc('see', '--size', '320x180', '--json');
    assert.equal(corrupt.code, 1, JSON.stringify(corrupt.json));
    assert.equal(corrupt.json.problems.length, 1, JSON.stringify(corrupt.json.problems));
    assert.ok(says(corrupt.json, null, /assets\/ui\/missing\.png didn't come/), JSON.stringify(corrupt.json.problems));
    assert.match(corrupt.json.problems[0].fix, /valid \.webp, \.jpg or \.png/);
  } finally { bad.end(); }
});

test('mixOffline: sample-for-sample parity without channels, measured ducking before/during/after speech with no clicks or clipping, inaudible speech ignored, and dialogue survives 30 SFX', async (t) => {
  const soundSrc = soundSource();
  const browser = await launch(), page = await browser.newPage();
  try {
    const r = await page.evaluate(async (src) => {
      const url = URL.createObjectURL(new Blob([src], { type: 'text/javascript' }));
      const mod = await import(url);
      URL.revokeObjectURL(url);
      const { RATE, COMPRESSOR, FADE, SOFT, SoundLog, clipSoundEvents, mixOffline } = mod;
      const sine = (hz, sec, amp = 1, fade = 0) => Float32Array.from({ length: Math.round(RATE * sec) }, (_, i) => {
        const t = i / RATE, env = fade ? Math.min(1, t / fade, (sec - (i + 1) / RATE) / fade) : 1;
        return Math.sin(2 * Math.PI * hz * t) * amp * Math.max(0, env);
      });
      // Exact DFT magnitude (dB) at a target frequency over [fromSec, toSec] of channel 0.
      const bandDb = (ch, hz, fromSec, toSec) => {
        const a = Math.round(fromSec * RATE), b = Math.round(toSec * RATE), n = b - a;
        let re = 0, im = 0;
        for (let i = a; i < b; i++) {
          const ph = 2 * Math.PI * hz * (i - a) / RATE;
          re += ch[i] * Math.cos(ph);
          im += ch[i] * Math.sin(ph);
        }
        const rms = Math.hypot(re, im) * Math.SQRT2 / n;
        return 20 * Math.log10(rms + 1e-12);
      };
      const maxJump = (ch, fromSec, toSec) => {
        const a = Math.max(1, Math.round(fromSec * RATE)), b = Math.min(ch.length, Math.round(toSec * RATE));
        let m = 0;
        for (let i = a; i < b; i++) m = Math.max(m, Math.abs(ch[i] - ch[i - 1]));
        return m;
      };
      const cam = { eye: [0, 0, 0], ahead: [0, 0, -1], up: [0, 1, 0] };

      // 1. Sample-for-sample parity against the v0.3.0 single-bus graph (no channels, no mix).
      const renderRef = async (clip, bufs, dur) => {
        const refCtx = new OfflineAudioContext(2, Math.round(dur * RATE), RATE);
        const refEnd = refCtx.createDynamicsCompressor(), refOut = refCtx.createGain();
        refOut.gain.value = 0.9;
        for (const [k, v] of Object.entries(COMPRESSOR)) refEnd[k].value = v;
        refOut.connect(refEnd); refEnd.connect(refCtx.destination);
        const refBuf = (name) => { const raw = bufs.get(name), b = refCtx.createBuffer(1, raw.length, RATE); b.getChannelData(0).set(raw); return b; };
        const refVoice = (buf) => { const s = refCtx.createBufferSource(), g = refCtx.createGain(), d = refCtx.createBiquadFilter(), p = refCtx.createStereoPanner(); s.buffer = buf; d.type = 'lowpass'; g.gain.value = 0; s.connect(d); d.connect(g); g.connect(p); p.connect(refOut); return { s, g, d, p }; };
        for (const e of clip.plays) { const v = refVoice(refBuf(e.name)); v.s.playbackRate.value = e.pitch; v.d.frequency.value = e.open; v.p.pan.value = e.side; v.g.gain.setValueAtTime(e.gain, e.clipTime); v.s.start(e.clipTime); }
        for (const h of clip.holds) {
          const v = refVoice(refBuf(h.name));
          v.s.loop = true;
          v.s.playbackRate.value = h.init.pitch; v.d.frequency.value = h.init.open; v.p.pan.value = h.init.side;
          v.s.playbackRate.setValueAtTime(h.init.pitch, h.clipStart); v.d.frequency.setValueAtTime(h.init.open, h.clipStart); v.p.pan.setValueAtTime(h.init.side, h.clipStart);
          v.g.gain.setValueAtTime(0, h.clipStart); v.g.gain.setTargetAtTime(h.init.gain, h.clipStart, FADE);
          v.g.gain.setTargetAtTime(h.init.gain, h.clipStart + 1 / 60, SOFT);      // as the page does with every step after the first
          v.s.start(h.clipStart, 0);
          if (h.clipStop !== null && h.clipStop < dur) { v.g.gain.setTargetAtTime(0, h.clipStop, FADE); v.s.stop(h.clipStop + FADE * 7); }
        }
        return refCtx.startRendering();
      };
      const diffBuffers = (x, y) => {
        let m = 0;
        for (let c = 0; c < 2; c++) {
          const a = x.getChannelData(c), b = y.getChannelData(c);
          for (let i = 0; i < a.length; i++) m = Math.max(m, Math.abs(a[i] - b[i]));
        }
        return m;
      };
      const plainList = [{ name: 'hum', loops: true, vary: 0 }, { name: 'hit', loops: false, vary: 0 }];
      const plainBufs = new Map([['hum', sine(220, 1, 0.5)], ['hit', sine(500, 0.25, 0.6, 0.01)]]);
      // 1a. Non-overlapping fixture (loop stops before 3D one-shots): exact bit-for-bit equality (maxAbsDiff === 0).
      const soloLog = new SoundLog(plainList, 60);
      for (let step = 1; step <= 120; step++) {
        let lines = '';
        if (step <= 20) lines += 'hold hum 0.45 1\n';
        if (step === 70) lines += 'play hit 0.8 1 3 0 -5 25\n';
        if (step === 95) lines += 'play hit 0.6 1.2 -4 0 -8 25\n';
        soloLog.record(lines, step, () => cam);
      }
      const soloClip = clipSoundEvents(soloLog.events, { begin: 0, duration: 2.0, stepRate: 60 });
      const soloDiff = diffBuffers(await mixOffline(soloClip, { list: plainList, buffers: plainBufs, duration: 2.0 }), await renderRef(soloClip, plainBufs, 2.0));
      // 1b. Overlapping fixture (loop + simultaneous 3D one-shots): measure against same-reference control (WebAudio may sum simultaneous inputs in pointer order to 1 float32 ULP).
      const plainLog = new SoundLog(plainList, 60);
      for (let step = 1; step <= 90; step++) {
        let lines = 'hold hum 0.45 1\n';
        if (step === 10) lines += 'play hit 0.7 1\n';
        if (step === 20) lines += 'play hit 0.8 1 3 0 -5 25\n';
        if (step === 35) lines += 'play hit 0.6 1.2 -4 0 -8 25\n';
        plainLog.record(lines, step, () => cam);
      }
      const plainClip = clipSoundEvents(plainLog.events, { begin: 0, duration: 1.5, stepRate: 60 });
      const gotPlain = await mixOffline(plainClip, { list: plainList, buffers: plainBufs, duration: 1.5 });
      const ref1 = await renderRef(plainClip, plainBufs, 1.5), ref2 = await renderRef(plainClip, plainBufs, 1.5);
      const overlapDiff = diffBuffers(gotPlain, ref1), refSelfDiff = diffBuffers(ref1, ref2);

      // 2. Measured ducking before / during / after speech, plus channel mix scaling, no clicks, no clipping.
      const mixList = [
        { name: 'music', loops: true, vary: 0, channel: 'music' },
        { name: 'radio', loops: false, vary: 0, channel: 'dialogue' },
        { name: 'hit', loops: false, vary: 0, channel: 'sfx' },
      ];
      const duckBufs = new Map([
        ['music', sine(220, 1, 0.4)],
        ['radio', sine(1100, 1.2, 0.4, 0.015)],
        ['hit', sine(200, 1.0, 0.3, 0.01)],
      ]);
      const renderScenario = async (stepsFn, duration) => {
        const log = new SoundLog(mixList, 60);
        for (let step = 1; step <= Math.round(duration * 60); step++) log.record(stepsFn(step), step, () => cam);
        return mixOffline(clipSoundEvents(log.events, { begin: 0, duration, stepRate: 60 }), { list: mixList, buffers: duckBufs, duration });
      };
      const ducked = await renderScenario((s) => `hold music 1 1\n${s === 60 ? 'play radio 1 1\n' : ''}`, 4.6);
      const d0 = ducked.getChannelData(0), d1 = ducked.getChannelData(1);
      const duckLevels = {
        before: bandDb(d0, 220, 0.3, 0.8),
        during: bandDb(d0, 220, 1.4, 2.0),
        after: bandDb(d0, 220, 3.8, 4.4),
        speechDuring: bandDb(d0, 1100, 1.4, 2.0),
        attackJump: maxJump(d0, 0.98, 1.25),
        releaseJump: maxJump(d0, 2.15, 2.65),
        samples0: Array.from(d0.subarray(0, 1)),
        ch0Len: d0.length,
      };
      // Also measure exact peak & clipping counts using the same rule as cli/lib/sound.mjs `measure`.
      const peakClip = (ch) => {
        let peak = 0, clipped = 0, odd = 0, row = 0;
        for (let i = 0; i < ch.length; i++) {
          const a = Math.abs(ch[i]);
          if (!Number.isFinite(a)) { odd += 1; continue; }
          if (a > peak) peak = a;
          row = a >= 0.999 ? row + 1 : 0;
          if (row >= 3) clipped += row === 3 ? 3 : 1;
        }
        return { peak, clipped, odd };
      };
      duckLevels.ch0 = peakClip(d0);
      duckLevels.ch1 = peakClip(d1);

      // 3. Independent channel mix scaling (mix music 0.5 -> -6 dB).
      const halfMusic = await renderScenario(() => 'hold music 1 1\nmix music 0.5\n', 1.2);
      const halfMusicDb = bandDb(halfMusic.getChannelData(0), 220, 0.3, 0.9);

      // 4. Far speech (beyond 2x reach -> gain 0) and muted dialogue channel (mix dialogue 0) do NOT duck music.
      const farSpeech = await renderScenario((s) => `hold music 1 1\n${s === 60 ? 'play radio 1 1 0 0 -60 25\n' : ''}`, 2.5);
      const mutedSpeech = await renderScenario((s) => `hold music 1 1\nmix dialogue 0\n${s === 60 ? 'play radio 1 1\n' : ''}`, 2.5);
      const farDuring = bandDb(farSpeech.getChannelData(0), 220, 1.4, 2.0);
      const mutedDuring = bandDb(mutedSpeech.getChannelData(0), 220, 1.4, 2.0);

      // 5. Quiet dialogue survives 30 simultaneous loud SFX in mixOffline.
      const crowd = (s) => {
        let lines = s === 12 ? 'play radio 0.25 1\n' : '';
        if (s >= 18 && s < 48) lines += 'play hit 1 1\n';
        return lines;
      };
      const busy = await renderScenario(crowd, 1.6);
      const busySpeechDb = bandDb(busy.getChannelData(0), 1100, 0.8, 1.25);
      const busyClip = peakClip(busy.getChannelData(0));

      // Same recording at two pitches. Hushing one voice leaves the other playing.
      const pair = await renderScenario((s) => {
        if (s === 1) return 'play radio 0.3 1 who=0\nplay radio 0.3 0.5 who=2\n';
        if (s === 18) return 'hush 0\n';
        if (s === 36) return 'hush 2\nplay hit 1 1 who=2 late=0.1\n';
        return s === 37 ? 'hush 2\n' : '';
      }, 1);
      const ch = pair.getChannelData(0);
      const voices = [bandDb(ch, 1100, 0.1, 0.2), bandDb(ch, 1100, 0.45, 0.55), bandDb(ch, 550, 0.45, 0.55), bandDb(ch, 200, 0.8, 0.9)];
      // A high tone in the effects bus loses its top, then comes back on the first clear steps.
      const high = new SoundLog(mixList, 60);
      for (let s = 1; s <= 60; s++) high.record((s === 1 ? 'play hit 1 1\n' : '') + (s >= 12 && s < 36 ? 'muffle sfx 500\n' : ''), s);
      const muffled = clipSoundEvents(high.events, { begin: 0, duration: 1, stepRate: 60 });
      // Compare the same instants, as the compressor also changes the level at the start.
      const highMix = { list: mixList, buffers: new Map([['hit', sine(6000, 1, 0.1)]]), duration: 1 };
      const rms = (buffer) => [0.08, 0.5, 0.9].map((at) => {
        const samples = buffer.getChannelData(0).subarray(Math.round(at * RATE), Math.round((at + 0.06) * RATE));
        return 10 * Math.log10(samples.reduce((sum, x) => sum + x * x, 0) / samples.length);
      });
      const control = rms(await mixOffline({ ...muffled, muffles: [] }, highMix));
      const levels = rms(await mixOffline(muffled, highMix));
      // Play that same signal as an ordinary effect, then give it priority.
      const radio = mixList.find((s) => s.name === 'radio');
      radio.channel = 'sfx';
      const signal = async (steps = crowd) => bandDb((await renderScenario(steps, 1.6)).getChannelData(0), 1100, 0.8, 1.25);
      const cut = await signal();
      radio.priority = 1;
      const kept = await signal();
      mixList.find((s) => s.name === 'hit').priority = 255;
      const distant = await signal((s) => crowd(s).replace('play hit 1 1', 'play hit 1 1 0 0 -500 25'));
      return { voices, levels, control, soloDiff, overlapDiff, refSelfDiff, duckLevels, halfMusicDb, farDuring, mutedDuring, busySpeechDb, busyClip, cut, kept, distant };
    }, soundSrc);

    // Non-overlapping plain game is bit-exact sample-for-sample (0.0); overlapping matches same-reference WebAudio float-summing control.
    t.diagnostic(`soloDiff=${r.soloDiff} overlapDiff=${r.overlapDiff} refSelfDiff=${r.refSelfDiff} music(dB): before=${r.duckLevels.before.toFixed(2)} during=${r.duckLevels.during.toFixed(2)} after=${r.duckLevels.after.toFixed(2)} speech=${r.duckLevels.speechDuring.toFixed(2)} half=${r.halfMusicDb.toFixed(2)} far=${r.farDuring.toFixed(2)} muted=${r.mutedDuring.toFixed(2)} busySpeech=${r.busySpeechDb.toFixed(2)} jumps=${r.duckLevels.attackJump.toFixed(4)}/${r.duckLevels.releaseJump.toFixed(4)} peak=${r.duckLevels.ch0.peak.toFixed(3)} clipped=${r.duckLevels.ch0.clipped}`);
    const [first, ended, other, late] = r.voices;
    t.diagnostic(`Voices in dB before and after hush, other owner, delayed ${r.voices.map((v) => v.toFixed(2)).join(', ')}`);
    assert.ok(first > -40 && ended < first - 40 && other > -40 && late < -80);
    const [open, low, clear] = r.levels;
    t.diagnostic(`6 kHz RMS in dB before, at 500 Hz and after ${r.levels.map((n) => n.toFixed(2)).join(', ')} vs ${r.control.map((n) => n.toFixed(2)).join(', ')}`);
    assert.ok(open > -40 && Math.abs(open - r.control[0]) < 0.01);
    assert.ok(low < open - 12 && low < r.control[1] - 12);
    assert.ok(Math.abs(clear - r.control[2]) < 1);
    assert.equal(r.soloDiff, 0, `expected bit-identical non-overlapping parity, got soloDiff=${r.soloDiff}`);
    assert.ok(r.overlapDiff <= Math.max(r.refSelfDiff, 1e-6), `overlapping diff ${r.overlapDiff} exceeded control ${r.refSelfDiff}`);

    // Ducking levels before / during / after speech, no clicks, no clipping.
    const dropDb = r.duckLevels.during - r.duckLevels.before;
    const recoverDiff = Math.abs(r.duckLevels.after - r.duckLevels.before);
    assert.ok(dropDb < -10 && dropDb > -13.5, `expected ~-12 dB music ducking, got ${dropDb.toFixed(2)} dB (before=${r.duckLevels.before.toFixed(2)}, during=${r.duckLevels.during.toFixed(2)})`);
    assert.ok(recoverDiff < 0.8, `expected music to recover within 0.8 dB, got diff ${recoverDiff.toFixed(2)} dB (before=${r.duckLevels.before.toFixed(2)}, after=${r.duckLevels.after.toFixed(2)})`);
    assert.ok(r.duckLevels.speechDuring > -18, `expected audible speech during ducking, got ${r.duckLevels.speechDuring.toFixed(2)} dB`);
    assert.ok(r.duckLevels.attackJump < 0.12 && r.duckLevels.releaseJump < 0.12, `click detected: attackJump=${r.duckLevels.attackJump}, releaseJump=${r.duckLevels.releaseJump}`);
    assert.equal(r.duckLevels.ch0.clipped, 0);
    assert.equal(r.duckLevels.ch1.clipped, 0);
    assert.equal(r.duckLevels.ch0.odd, 0);
    assert.ok(r.duckLevels.ch0.peak < 1 && r.duckLevels.ch1.peak < 1);

    // Independent channel mix scaling (-6 dB at 0.5).
    const halfDrop = r.halfMusicDb - r.duckLevels.before;
    assert.ok(Math.abs(halfDrop - -6.02) < 0.5, `expected ~-6 dB for mix music 0.5, got ${halfDrop.toFixed(2)} dB`);

    // Far speech and mix dialogue 0 leave music untouched.
    assert.ok(Math.abs(r.farDuring - r.duckLevels.before) < 0.2, `far speech ducked music: ${r.farDuring} vs ${r.duckLevels.before}`);
    assert.ok(Math.abs(r.mutedDuring - r.duckLevels.before) < 0.2, `muted dialogue ducked music: ${r.mutedDuring} vs ${r.duckLevels.before}`);

    // Quiet dialogue survives 30 simultaneous loud SFX without being cut off or clipping.
    assert.ok(r.busySpeechDb > -32, `dialogue was cut off by 30 SFX: ${r.busySpeechDb.toFixed(2)} dB`);
    assert.equal(r.busyClip.clipped, 0);
    t.diagnostic(`quiet effect at the cap in dB, default ${r.cut.toFixed(2)}, priority 1 ${r.kept.toFixed(2)}`);
    assert.ok(r.distant > -32, `inaudible sounds displaced a nearby one: ${r.distant} dB`);
    assert.ok(r.kept > -32 && r.kept > r.cut + 12, `priority effect at the cap: ${r.kept} dB vs ${r.cut} dB`);
  } finally { await browser.close(); }
});

test('orc see --film --sound: channels, --sound-events mix lines, mid-clip parity with music turned down, and speech ducking', async () => {
  const MIX_EXPORTS = `
@export("orc_sounds")
pub fn c_sounds(mut out: [u8]) -> u32 {
    copy_out(mut out, r#"[{"name":"music","loops":true,"vary":0,"channel":"music"},{"name":"radio","loops":false,"vary":0,"channel":"dialogue"}]"#)
}
@export("orc_sound")
pub fn c_sound(i: u32, mut out: [f32]) -> u32 {
    let n = if i == 0 { 48000u64 } else { 57600u64 }
    if out.len() >= n {
        for k in 0..n {
            let t = k.to_f32() / 48000.0
            let fade = if i == 0 { 1.0f32 } else { (t / 0.015).min(((n.to_f32() / 48000.0) - t) / 0.015).min(1.0).max(0.0) }
            let hz = if i == 0 { 220.0f32 } else { 1100.0f32 }
            out[k] = (t * std.f32.TAU * hz).sin() * 0.4 * fade
        }
    }
    n.to_u32()
}
@export("orc_heard")
pub fn c_heard(h: u64, mut out: [u8]) -> u32 {
    let g = std.hot.box_take<Game>(h)
    let text = "hold music 1 1\\n"
    if g.x > 0.0 && g.steps <= 150 { text.push("mix music 0.35\\n") }
    if g.x == 0.0 && g.steps == 60 { text.push("play radio 1 1\\n") }
    std.hot.box_put(h, move g)
    copy_out(mut out, text)
}
@export("orc_words")`;

  const m = game(({ swap, write }) => {
    swap('game/web.blood', '@export("orc_words")', MIX_EXPORTS);
    write('plays/duck.play', 'wait 270\nexpect state = playing\n');
    write('plays/mix.play', 'hold right 1\nwait 210\nexpect state = playing\n');
  });
  // Helper: decode WebM audio and compute 220 Hz music band dB over windows plus measure() clipping check.
  const inspectWebm = async (bytes, windows) => {
    const browser = await launch(), page = await browser.newPage();
    try {
      const { ch0, bands } = await page.evaluate(async ([b64, wins]) => {
        const bin = Uint8Array.from(atob(b64), (c) => c.charCodeAt(0));
        const ctx = new OfflineAudioContext(2, 1, 48000);
        const buf = await ctx.decodeAudioData(bin.buffer);
        const c0 = buf.getChannelData(0), rate = buf.sampleRate;
        const bands = wins.map(([hz, from, to]) => {
          const a = Math.round(from * rate), b = Math.min(c0.length, Math.round(to * rate)), n = Math.max(1, b - a);
          let re = 0, im = 0;
          for (let i = a; i < b; i++) { const ph = 2 * Math.PI * hz * (i - a) / rate; re += c0[i] * Math.cos(ph); im += c0[i] * Math.sin(ph); }
          return 20 * Math.log10(Math.hypot(re, im) * Math.SQRT2 / n + 1e-12);
        });
        return { ch0: Array.from(c0), bands };
      }, [bytes.toString('base64'), windows]);
      return { m: measure(Float32Array.from(ch0)), bands };
    } finally { await browser.close(); }
  };
  try {
    // 1. Film with speech ducking: music drops during speech and recovers cleanly after, with zero clipping.
    const duckRes = await m.orc('see', 'duck', '--film', '--sound', '--for', '4.4s', '--size', '160x90', '--out', 'duck.webm', '--json');
    assert.equal(duckRes.code, 0, JSON.stringify(duckRes.json));
    const duck = await inspectWebm(m.read('duck.webm'), [[220, 0.3, 0.8], [220, 1.4, 2.0], [220, 3.7, 4.3]]);
    assert.equal(duck.m.clipped, 0, JSON.stringify(duck.m));
    assert.ok(duck.bands[1] - duck.bands[0] < -9.5, `expected music ducking in film: ${duck.bands}`);
    assert.ok(Math.abs(duck.bands[2] - duck.bands[0]) < 1.2, `expected music recovery in film: ${duck.bands}`);

    // 2. Same second in a film from 0s and one starting at 1s while music is turned down, plus --sound-events mix lines and return to 1.0 after step 150.
    const fullRes = await m.orc('see', 'mix', '--film', '--sound', '--sound-events', 'mix-events.json', '--for', '3.4s', '--size', '160x90', '--out', 'mix-full.webm', '--json');
    assert.equal(fullRes.code, 0, JSON.stringify(fullRes.json));
    const midRes = await m.orc('see', 'mix', '--film', '--sound', '--at', '1s', '--for', '1.2s', '--size', '160x90', '--out', 'mix-mid.webm', '--json');
    assert.equal(midRes.code, 0, JSON.stringify(midRes.json));

    const ev = JSON.parse(m.read('mix-events.json').toString());
    const mixEv = ev.events.filter((e) => e.kind === 'mix');
    assert.deepEqual(mixEv.map((e) => [e.step, e.channel, e.loud]), [[1, 'music', 0.35], [151, 'music', 1]], JSON.stringify(mixEv));

    const full = await inspectWebm(m.read('mix-full.webm'), [[220, 1.3, 1.9], [220, 2.8, 3.3]]);
    const mid = await inspectWebm(m.read('mix-mid.webm'), [[220, 0.3, 0.9]]);
    assert.ok(Math.abs(full.bands[0] - mid.bands[0]) < 1.0, `mid-clip at 1s should match full film at same second: full=${full.bands[0].toFixed(2)} dB vs mid=${mid.bands[0].toFixed(2)} dB`);
    assert.ok(full.bands[1] - full.bands[0] > 7.5, `expected full music after mix omitted (step 151): ${full.bands}`);
  } finally { m.end(); }
});

test('orc see reports drawn.memory and ranks only loaded .glb models', async () => {
  const mkPng = (w, h) => {
    const b = Buffer.alloc(33);
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
    b.writeUInt32BE(13, 8); b.write('IHDR', 12, 'ascii'); b.writeUInt32BE(w, 16); b.writeUInt32BE(h, 20);
    return b;
  };
  const mkGlb = (dims) => {
    const chunks = dims.map(([w, h]) => mkPng(w, h)), binRaw = Buffer.concat(chunks);
    const binBuf = Buffer.concat([binRaw, Buffer.alloc((4 - (binRaw.length % 4)) % 4)]);
    let off = 0;
    const bufferViews = chunks.map((c) => { const v = { buffer: 0, byteOffset: off, byteLength: c.length }; off += c.length; return v; });
    const jsonRaw = Buffer.from(JSON.stringify({
      asset: { version: '2.0' }, buffers: [{ byteLength: off }], bufferViews,
      images: chunks.map((_, i) => ({ bufferView: i, mimeType: 'image/png' })),
      textures: chunks.map((_, i) => ({ source: i })),
      materials: chunks.map((_, i) => ({ pbrMetallicRoughness: { baseColorTexture: { index: i } } })),
      accessors: [{ componentType: 5126, count: 12, type: 'VEC3' }],
      meshes: [{ primitives: chunks.map((_, i) => ({ attributes: { POSITION: 0 }, material: i })) }],
      nodes: [{ mesh: 0 }],
    }));
    const jsonBuf = Buffer.concat([jsonRaw, Buffer.alloc((4 - (jsonRaw.length % 4)) % 4, 0x20)]);
    const total = 20 + jsonBuf.length + 8 + binBuf.length, out = Buffer.alloc(total);
    out.write('glTF', 0, 'ascii'); out.writeUInt32LE(2, 4); out.writeUInt32LE(total, 8);
    out.writeUInt32LE(jsonBuf.length, 12); out.writeUInt32LE(0x4e4f534a, 16); jsonBuf.copy(out, 20);
    out.writeUInt32LE(binBuf.length, 20 + jsonBuf.length); out.writeUInt32LE(0x004e4942, 24 + jsonBuf.length); binBuf.copy(out, 28 + jsonBuf.length);
    return out;
  };
  const m = game(({ swap, write }) => {
    swap('game/game.blood', '"colours.txt"', '"used.glb"');
    write('assets/used.glb', mkGlb([[1024, 1024]]));
    write('assets/unused.glb', mkGlb([[2048, 2048], [2048, 2048], [2048, 2048]]));
  });
  try {
    const r = await m.orc('see', '--size', '320x180', '--json');
    assert.equal(r.code, 0, JSON.stringify(r.json));
    const mem = r.json.drawn.memory;
    assert.equal(mem.bufferBytes, 16);
    assert.ok(mem.wasmBytes > 0 && mem.peakWaitingBytes > 0);
    assert.deepEqual(mem.heaviestModels.map((x) => x.path), ['assets/used.glb']);
    assert.equal(mem.heaviestModels[0].textureBytes, 5592404);
    const plain = await m.orc('see', '--size', '320x180');
    assert.equal(plain.code, 0, plain.text);
    assert.match(plain.text, /memory: .*MB textures, .*MB screen\/shadows, .*MB buffers, .*MB wasm, .*MB largest hand-over; heaviest: assets\/used\.glb/);
  } finally { m.end(); }
});
