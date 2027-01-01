// A clip alone cannot tell whether a foot must stay put or a hand is meant to slide along a shaft.
import { stopped } from './say.mjs';

/** Each hand has its own seat, even if the shaft itself hangs on one of them. */
export function contacts(plants, grips, clips, joints) {
  const out = [];
  for (const [kind, said, example] of [
    ['plant', plants, 'Step on leg.L.foot from 0.2 to 0.5'],
    ['grip', grips, 'Chop on haft from 0 to 1 with hand.L at 0,0,0 and hand.R at 0,-0.3,0'],
  ]) for (const text of said) {
    const fail = (why) => { throw stopped(`--${kind} ${why}`, `For example: --${kind} "${example}"`); };
    const parts = /^(.+?) on (\S+) from (\S+) to (\S+)(.*)$/.exec(text.trim());
    if (!parts) fail('needs a clip, a joint and two seconds');
    const [, clip, on, start, end, both] = parts, from = Number(start), to = Number(end);
    if (!clips.includes(clip)) fail(`names no clip being judged: ${clip}`);
    if (!joints.includes(on)) fail(`names no joint of the figure: ${on}`);
    if (!(from >= 0 && to > from && to <= 20)) fail('needs an interval within the first 20 seconds');
    if (kind === 'plant') {
      if (both) fail(`can't be read at "${both.trim()}"`);
      out.push({ clip, joint: on, on: '', at: [0, 0, 0], from, to });
    } else {
      const hands = /^ with (\S+) at (\S+) and (\S+) at (\S+)$/.exec(both);
      if (!hands || hands[1] === hands[3]) fail('needs two different hands and where they hold on');
      for (const i of [1, 3]) {
        const joint = hands[i], at = hands[i + 1].split(',').map((s) => s ? Number(s) : NaN);
        if (!joints.includes(joint)) fail(`names no joint of the figure: ${joint}`);
        if (at.length !== 3 || !at.every((v) => Number.isFinite(Math.fround(v)))) fail('needs three numbers for each hand');
        out.push({ clip, joint, on, at, from, to });
      }
    }
  }
  return out;
}
