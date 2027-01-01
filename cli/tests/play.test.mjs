// orc play with the test game. Needs what `orc doctor --install` brings, but no browser.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { after, test } from 'node:test';
import { inLine } from '../lib/line.mjs';
import { build } from '../lib/project.mjs';
import { runPlay, runPlays } from '../lib/run.mjs';
import { readPlay } from '../web/play.js';
import { game, says } from './kit.mjs';

const g = game(({ write }) => {
  write('plays/wrong.play', 'hold right 30\nexpect x = 7\nexpect state = playing\n');
  write('plays/quiet.play', 'wait 10\n');
  write('plays/crash.play', 'wait 5\n\ntap crash\nexpect x = 0\n');
  write('plays/peek.play', 'hold peek 1\nwait 30\nexpect x = 0\n');
  write('plays/ask.play', 'tap ask\nexpect x = 0\n');
  write('plays/typo.play', 'hold rihgt 30\nexpect x = 0\n');
  write('plays/unread.play', 'hold right\nexpect x = 0\n');
});
after(g.end);

test('a play that comes true passes, is kept, and tells its numbers', async () => {
  const { code, json } = await g.orc('play', 'plays/win.play', '--json', '--watch', 'x,files', '--every', '10');
  assert.equal(code, 0);
  assert.equal(json.verdict, 'pass');
  const [p] = json.plays;
  assert.equal(p.steps, 50);
  assert.equal(p.expected.length, 5);
  assert.deepEqual(p.watched.map((w) => w.x), [0, 0.625, 1.25, 1.875, 2.5, 0]);
  assert.equal(p.numbers.files, 1, 'the game got its file');
  assert.deepEqual(Object.keys(JSON.parse(g.read('plays/kept.json'))), ['plays/win.play']);
});

test('a game is built again when something in it changed, and only then', async () => {
  const its = game(), wasm = its.file('.orc/game.wasm'), when = () => fs.statSync(wasm).mtimeMs, web = its.read('game/web.blood').toString(), more = (r) => new WebAssembly.Instance(r.module, {}).exports.orc_more(), gives = (n) => `${web}\n@export("orc_more")\npub fn c_more() -> u32 { ${n} }\n`;
  try {
    const first = await build(its.at), at = when();
    assert.deepEqual(first.problems, []);
    const again = await build(its.at);
    assert.ok(again.known && again.module && again.bytes.equals(first.bytes) && when() === at, 'nothing changed');
    // a file that somebody else wrote there, and one that is cut off
    fs.writeFileSync(wasm, first.bytes.subarray(0, 100));
    assert.ok((await build(its.at)).bytes.equals(first.bytes));
    fs.writeFileSync(its.file('game/web.blood'), `${web}\nthis is no Blood\n`);
    assert.ok((await build(its.at)).problems.length, 'a mistake is told');
    assert.ok((await build(its.at)).problems.length, 'and told again');
    // the process and the time make it one that no folder ever built
    const now = `${gives(7)}// ${process.pid} ${Date.now()}\n`;
    fs.writeFileSync(its.file('game/web.blood'), now);
    // changed and put back while Blood builds: nobody knows which of the two it read, so it isn't kept
    const meanwhile = build(its.at);
    fs.writeFileSync(its.file('game/web.blood'), web);
    fs.writeFileSync(its.file('game/web.blood'), now);
    assert.ok(!(await meanwhile).known);
    const sure = await build(its.at);
    assert.ok(!sure.known, 'built again');
    assert.equal(more(sure), 7);
    assert.ok((await build(its.at)).known);
    fs.writeFileSync(its.file('game/web.blood'), web);
    assert.ok((await build(its.at)).bytes.equals(first.bytes), 'and back');
    // a second package, with a remark that looks like the end of the list
    const other = (n) => fs.writeFileSync(its.file('other/other.blood'), `namespace other\n\npub fn more() -> u32 { ${n} }\n`);
    fs.mkdirSync(its.file('other'));
    fs.writeFileSync(its.file('other/package.blood'), 'Package {\n    name: "other"\n    caps: []\n}\n');
    other(8);
    fs.writeFileSync(its.file('workspace.blood'), its.read('workspace.blood').toString().replace('["game"]', '[\n        "game", // [the rest is ours]\n        "other",\n    ]'));
    fs.writeFileSync(its.file('game/package.blood'), its.read('game/package.blood').toString().replace('caps: []', 'caps: []\n    deps: [Dep { name: "other" }]'));
    fs.writeFileSync(its.file('game/web.blood'), `${web}\n@export("orc_more")\npub fn c_more() -> u32 { other.more() }\n`);
    const both = async () => { const r = await build(its.at); assert.deepEqual(r.problems, []); return new WebAssembly.Instance(r.module, {}).exports.orc_more(); };
    assert.equal(await both(), 8);
    const kept = when();
    assert.equal(await both(), 8);
    assert.equal(when(), kept, 'nothing changed');
    other(9);
    assert.equal(await both(), 9);
  } finally { its.end(); }
});

test('several at once: each mistake with its line, what it is and what to do', async () => {
  const { code, json } = await g.orc('play', 'wrong', 'crash', 'peek', 'ask', 'typo', 'unread', '--json');
  assert.equal(code, 1);
  assert.deepEqual(json.plays.map((p) => p.verdict), Array(6).fill('fail'));
  assert.ok(says(json, /wrong\.play:2$/, /x = 7: it is 1\.875 after 30 steps/));
  // what falls is named by its line in the source
  const fell = says(json, /^game\/game\.blood:\d+$/, /^an index past the end of a list \(step 5, with crash held\), in game\.Game\.step: .*g\.wants\[7\]/);
  assert.match(fell.play, /crash\.play:3$/);
  assert.ok(says(json, /peek\.play:\d$/, /isn't the same every time.* x is 0 in one run/));
  assert.ok(says(json, /assets\/not\/there\.png/, /not there/));
  assert.ok(says(json, /typo\.play:1$/, /no action called rihgt/).fix.includes('right, left'));
  assert.ok(says(json, /unread\.play:1$/, /no time/));
  assert.ok(json.problems.every((p) => p.fix));
  assert.deepEqual(Object.keys(JSON.parse(g.read('plays/kept.json'))), ['plays/win.play'], 'only what passed is kept');
});

test('a play that expects nothing doesn\'t count: exit code 2', async () => {
  const { code, json } = await g.orc('play', 'quiet', '--json');
  assert.equal(code, 2);
  assert.equal(json.verdict, 'void');
  assert.ok(says(json, /quiet\.play/, /no expect or until line/).fix.includes('expect state = won'));
});

test('--auto wins, and what it writes down wins again', async () => {
  const { code, json } = await g.orc('play', '--auto', '--write', 'plays/auto.play', '--json');
  assert.equal(code, 0);
  assert.equal(json.numbers.state, 'won');
  assert.equal(json.steps, 48);
  assert.match(g.read('plays/auto.play').toString(), /hold right 48\nexpect state = won\n$/);
  assert.equal((await g.orc('play', 'auto')).code, 0);
  assert.equal((await g.orc('play', '--auto', '--for', '10')).code, 1, 'too short to win');
  // One that isn't won says what the file expects now, for its name may say something else.
  const lines = async (...more) => (await g.orc('play', '--auto', '--write', 'plays/short.play', ...more)).text;
  assert.match(await lines('--for', '10'), /Written to plays\/short\.play, 10 steps\. It wasn't won, so the play expects now: state = playing\./);
  assert.doesNotMatch(await lines(), /wasn't won/);
  fs.rmSync(g.file('plays/short.play'));
  // What somebody added at its end stays when it is written again, and is judged with it.
  const at = g.file('plays/auto.play'), first = g.read('plays/auto.play').toString();
  fs.writeFileSync(at, `${first}# mine\nexpect x > 0\n`);
  const again = await g.orc('play', '--auto', '--write', 'plays/auto.play', '--json');
  assert.deepEqual([again.code, g.read('plays/auto.play').toString()], [0, `${first}# mine\nexpect x > 0\n`], JSON.stringify(again.json.problems));
  // Also a wait, for the picture that comes a while after the win, and what is expected then.
  const later = `${first}expect x > 0\nwait 0.5s   # the end picture\nexpect state = won\n`;
  fs.writeFileSync(at, later);
  const waited = await g.orc('play', '--auto', '--write', 'plays/auto.play', '--json');
  assert.deepEqual([waited.code, g.read('plays/auto.play').toString()], [0, later], JSON.stringify(waited.json));
  // A `see` line directly before or after the final expect stays; one between steps stops so it is never lost silently.
  fs.writeFileSync(at, first.replace('expect state = won\n', 'see goal\nexpect state = won\n'));
  const keptSee = await g.orc('play', '--auto', '--write', 'plays/auto.play', '--json');
  assert.deepEqual([keptSee.code, g.read('plays/auto.play').toString()], [0, `${first}see goal\n`], JSON.stringify(keptSee.json));
  const midSee = first.replace('hold right 48', 'hold right 20\nsee mid\nhold right 28');
  fs.writeFileSync(at, midSee);
  const stopMidSee = await g.orc('play', '--auto', '--write', 'plays/auto.play', '--json');
  assert.deepEqual([stopMidSee.code, g.read('plays/auto.play').toString()], [2, midSee], JSON.stringify(stopMidSee.json));
  assert.match(JSON.stringify(stopMidSee.json), /lines of yours between its steps/);
  fs.writeFileSync(at, `${first}expect x < -5\n`);
  const wrong = await g.orc('play', '--auto', '--write', 'plays/auto.play', '--json');
  assert.ok(wrong.code === 1 && /x < -5/.test(JSON.stringify(wrong.json.problems)) && !/decimals/.test(JSON.stringify(wrong.json.problems)), JSON.stringify(wrong.json.problems));
  // One that somebody wrote, or changed in the middle, isn't lost.
  for (const text of ['hold right 48\nexpect state = won\n', first.replace('hold right 48', 'hold right 20\nexpect x > 0\nhold right 28'), `${first}until x > 0 within 1s\n`, `${first}wait 5\nhold right 5\n`, first.replace('expect state = won', 'expect x > 0\nwait 5\nexpect state = won'),
    first.replace('expect state = won', 'expect state = playing\nwait 15\nexpect state = won'), first.replace('expect state = won', 'expect x > 0\nexpect state = won\nwait 15\nexpect state = won'),
    first.replace('hold right 48', 'hold right 20\nexpect\tx > 0\nhold right 28')]) {
    fs.writeFileSync(at, text);
    const no = await g.orc('play', '--auto', '--write', 'plays/auto.play', '--json');
    assert.deepEqual([no.code, g.read('plays/auto.play').toString()], [2, text], JSON.stringify(no.json));
  }
  // The file is looked at before anything is built: here the game doesn't build at all.
  fs.writeFileSync(g.file('game/broken.blood'), 'namespace game\npub fn no( {\n');
  const early = await g.orc('play', '--auto', '--write', 'plays/auto.play', '--json');
  fs.rmSync(g.file('game/broken.blood'));
  assert.ok(early.code === 2 && /lines of yours/.test(JSON.stringify(early.json)), JSON.stringify(early.json));
  // A line that can't be read is told, and the file stays as it is.
  fs.writeFileSync(at, `${first}expect x == 5\n`);
  const odd = await g.orc('play', '--auto', '--write', 'plays/auto.play', '--json');
  assert.ok(odd.code === 1 && says(odd.json, /auto\.play: expect x == 5/, /can't read/)?.fix.includes('NAME = VALUE') && g.read('plays/auto.play').toString().endsWith('expect x == 5\n'), JSON.stringify(odd.json));
  assert.equal((await g.orc('play', '--auto', '--write', 'plays')).code, 2, 'a folder is no file');
});

test('a step that never ends is stopped', async () => {
  const h = game(({ swap, write }) => {
    swap('game/game.blood', 'if held & CRASH != 0 { g.over = g.wants[7].len().to_u32() }', 'if held & CRASH != 0 { while g.steps > 0 { g.got = g.got ^ g.steps } }');
    write('plays/hang.play', 'wait 3\ntap crash\nexpect x = 0\n');
  });
  try {
    const { code, json } = await h.orc('play', 'hang', '--json');
    assert.equal(code, 1);
    assert.ok(says(json, /hang/, /did not end within 15 seconds/), JSON.stringify(json.problems));
  } finally { h.end(); }
});

test('several plays share their world and their thread, and give the same as each alone', async () => {
  const h = game(({ swap }) => swap('game/game.blood', 'if held & CRASH != 0 { g.over = g.wants[7].len().to_u32() }', 'if held & CRASH != 0 { while g.steps > 0 { g.got = g.got ^ g.steps } }'));
  try {
    const { module } = await build(h.at), texts = ['hold right 30\nexpect x > 0\nexpect x = 7\n', 'wait 3\ntap crash\nexpect x = 0\n', 'seed 9\nhold right 20\nexpect files = 1\n', 'hold left 30\nexpect x < 0\n', 'hold right 30\nexpect x > 0\nexpect x = 7\n'];
    const plays = texts.map((t, i) => ({ ...readPlay(t), name: `play ${i}` })), plain = (r) => ({ verdict: r.verdict, steps: r.steps, numbers: r.numbers, judged: r.judged, what: r.problems.map((p) => p.what) }), patience = 2;
    const alone = [];
    for (const p of plays) alone.push(plain(await runPlay(h.at, module, p, { patience })));
    // all in one thread, and the second of them never ends
    for (const wide of [1, 3]) assert.deepEqual((await runPlays(h.at, module, plays, { wide, patience, apart: true })).map(plain), alone, `${wide} at once`);
    assert.deepEqual(alone.map((r) => r.verdict), ['fail', 'fail', 'pass', 'pass', 'fail']);
    assert.match(alone[1].what[0], /step 4 did not end within 2 seconds/);
  } finally { h.end(); }
});

test('loading that takes long has a limit of its own and is not called a loop', async () => {
  // Its file never comes to an end, and a step may take only one second here.
  const h = game(({ swap }) => swap('game/web.blood', 'if ok != 0 && bytes.len() > 0 { g.got += 1 }', 'while ok != 0 && bytes.len() > 0 { g.got = g.got ^ bytes.len().to_u32() }'));
  try {
    const { module } = await build(h.at), r = await runPlay(h.at, module, readPlay('wait 3\nexpect x = 0\n'), { name: 'slow', patience: 1, loading: 3 });
    assert.equal(r.verdict, 'fail');
    assert.equal(r.problems.length, 1);
    assert.match(r.problems[0].what, /files were not loaded within 3 seconds: it was at assets\/colours\.txt, and had asked for 1 so far/);
    assert.match(r.problems[0].fix, /only its own time .* smaller/);
    assert.doesNotMatch(r.problems[0].what + r.problems[0].fix, /step|loop/);
  } finally { h.end(); }
});

test('two at once in one folder wait for each other and both pass', async () => {
  // A play that was built before is over in a moment, so somebody else is at work until both of them stand in line.
  let both;
  await inLine(g.at, 'a test', async () => { both = Promise.all([g.orc('play', 'win'), g.orc('play', 'win')]); await new Promise((done) => { setTimeout(done, 2000); }); });
  both = await both;
  assert.deepEqual(both.map((b) => b.code), [0, 0]);
  for (const b of both) assert.match(b.said, /waiting: .* works in this folder/);
  assert.ok(!fs.readdirSync(g.file('.orc/line')).length);
});

test('drawing that changes the game late, that breaks it, and a player that isn\'t the same twice', async () => {
  const late = ['if g.peeks { g.x += 0.25 }', 'if g.steps >= 4 { g.x += 0.25 }'], all = [
    game(({ swap, write }) => { swap('game/game.blood', ...late); write('plays/a.play', 'wait 5\nexpect state = playing\n'); }),
    game(({ swap, write }) => { swap('game/game.blood', 'if g.peeks { g.x += 0.25 }', 'if g.steps >= 5 { g.got = 99 }'); swap('game/web.blood', 'pub fn c_problem(_h: u64, mut _out: [u8]) -> u32 { 0 }', 'pub fn c_problem(h: u64, mut out: [u8]) -> u32 {\n    let g = std.hot.box_take<Game>(h)\n    let bad = g.got == 99\n    std.hot.box_put(h, move g)\n    if bad { copy_out(mut out, "drawing broke it") } else { 0 }\n}'); swap('game/game.blood', 'files ${g.got}', 'files 1'); write('plays/a.play', 'wait 5\nexpect state = playing\n'); }),
    game(({ swap }) => { swap('game/web.blood', 'pub fn c_auto(_h: u64, mut out: [f32]) -> u32 {', 'pub fn c_auto(h: u64, mut out: [f32]) -> u32 {\n    let g = std.hot.box_take<Game>(h)\n    let drawn = g.out.len() > 0 || g.x > 1.0 && g.peeked\n    std.hot.box_put(h, move g)'); swap('game/web.blood', 'if out.len() > 0 { out[0] = 1.0 }', 'if out.len() > 0 { out[0] = if drawn { 2.0 } else { 1.0 } }'); swap('game/game.blood', '    peeks: bool = false\n', '    peeks: bool = false\n    pub peeked: bool = false\n'); swap('game/game.blood', 'if g.peeks { g.x += 0.25 }', 'g.peeked = true'); }),
  ];
  try {
    const [a, b, c] = await Promise.all([all[0].orc('play', 'a', '--json'), all[1].orc('play', 'a', '--json'), all[2].orc('play', '--auto', '--json')]);
    assert.ok(a.code === 1 && says(a.json, /a\.play/, /isn't the same every time/), JSON.stringify(a.json.problems));
    assert.ok(b.code === 1 && says(b.json, /a\.play/, /drawing broke it/), JSON.stringify(b.json.problems));
    assert.ok(c.code === 1 && says(c.json, null, /wants something else in a second run/), JSON.stringify(c.json.problems));
  } finally { for (const h of all) h.end(); }
});

test('a game whose numbers follow the player\'s wish for less motion is found', async () => {
  const g = game(({ swap }) => swap('game/web.blood', '@export("orc_words")', '@export("orc_calm")\npub fn c_calm(h: u64, on: u32) {\n    let g = std.hot.box_take<Game>(h)\n    if on != 0 { g.x += 0.25 }\n    std.hot.box_put(h, move g)\n}\n@export("orc_words")'));
  try {
    const { code, json } = await g.orc('play', 'win', '--json');
    assert.equal(code, 1);
    assert.ok(says(json, /win\.play/, /isn't the same every time/).fix.includes('orc_calm'), JSON.stringify(json.problems));
  } finally { g.end(); }
});

test('a game whose numbers follow the speed of the computer is found', async () => {
  const g = game(({ swap }) => swap('game/web.blood', '@export("orc_words")', '@export("orc_took")\npub fn c_took(h: u64, between: f32, _work: f32) {\n    let g = std.hot.box_take<Game>(h)\n    if between > 30.0 { g.x += 0.25 }\n    std.hot.box_put(h, move g)\n}\n@export("orc_words")'));
  try {
    const { code, json } = await g.orc('play', 'win', '--json');
    assert.equal(code, 1);
    assert.ok(says(json, /win\.play/, /isn't the same every time/).fix.includes('orc_took'), JSON.stringify(json.problems));
  } finally { g.end(); }
});

test('what is wrong with the picture of one single step is found, also when that step is not painted', async () => {
  // The 101st step is none of those that are painted.
  const words = (then) => ({ swap, write }) => { swap('game/web.blood', 'let text = "box', `if g.steps == 101 { ${then} }\n    let text = "box`); write('plays/long.play', 'wait 200\nexpect state = playing\n'); };
  const told = game((o) => { words('g.got = 99')(o); o.swap('game/game.blood', 'files ${g.got}', 'files 1'); o.swap('game/web.blood', 'pub fn c_problem(_h: u64, mut _out: [u8]) -> u32 { 0 }', 'pub fn c_problem(h: u64, mut out: [u8]) -> u32 {\n    let g = std.hot.box_take<Game>(h)\n    let bad = g.got == 99\n    std.hot.box_put(h, move g)\n    if bad { copy_out(mut out, "fox.glb has no clip Wlak") } else { 0 }\n}'); });
  const unreadable = game(({ swap, write }) => { swap('game/web.blood', 'text b 0 4 6 ffcc00ff', 'text b 0 4 ${if g.steps == 101 { "six" } else { "6" }} ffcc00ff'); write('plays/long.play', 'wait 200\nexpect state = playing\n'); });
  // And the picture before the first step, also in a play that takes none.
  const first = game(({ swap, write }) => { swap('game/web.blood', 'text b 0 4 6 ffcc00ff', 'text b 0 4 ${if g.steps == 0 { "six" } else { "6" }} ffcc00ff'); write('plays/none.play', 'expect state = playing\n'); write('plays/ten.play', 'wait 10\nexpect state = playing\n'); });
  try {
    for (const name of ['none', 'ten']) { const { code, json } = await first.orc('play', name, '--json'); assert.ok(code === 1 && says(json, new RegExp(`${name}\\.play`), /orc_words wrote a line that can't be read/), JSON.stringify(json)); }
    const [a, b] = await Promise.all([told.orc('play', 'long', '--json'), unreadable.orc('play', 'long', '--json')]);
    assert.ok(a.code === 1 && says(a.json, /long\.play/, /after 101 steps: fox\.glb has no clip Wlak/), JSON.stringify(a.json.problems));
    assert.ok(b.code === 1 && says(b.json, /long\.play/, /orc_words wrote a line that can't be read/), JSON.stringify(b.json.problems));
  } finally { told.end(); unreadable.end(); first.end(); }
});

test('a 25th action fails orc play naming action #25 instead of a generic assert', async () => {
  const extra = [...Array.from({ length: 17 }, (_, i) => `{"name": "aux${i}", "keys": []}`), '{"name": "aux18", "keys": []}'].join(', ');
  const h = game(({ swap }) => swap('game/game.blood', '{"name": "peek", "keys": []}]}', `{"name": "peek", "keys": []}, ${extra}]}`));
  try {
    const { code, json } = await h.orc('play', 'win', '--json');
    assert.equal(code, 1);
    const p = says(json, /win\.play/, /25 actions.*24.*#25.*"aux18"/);
    assert.ok(p && /24/.test(p.fix), JSON.stringify(json.problems));
    assert.doesNotMatch(JSON.stringify(json.problems), /assert was not true/);
  } finally { h.end(); }
});
