// Puts coded pictures (and optional Opus audio) into a WebM file.
const number = (n, size) => { const b = Buffer.alloc(size); b.writeUIntBE(n, 0, size); return b; };
const element = (id, body) => {
  const data = Array.isArray(body) ? Buffer.concat(body) : body, head = Buffer.alloc(8);
  head.writeUInt32BE(0x01000000 + Math.floor(data.length / 2 ** 32), 0);      // sizes are always eight bytes long
  head.writeUInt32BE(data.length % 2 ** 32, 4);
  return Buffer.concat([Buffer.from(id, 'hex'), head, data]);
};
const float = (x) => { const b = Buffer.alloc(8); b.writeDoubleBE(x); return b; };

/** 19-byte RFC 7845 OpusHead CodecPrivate header for Matroska/WebM A_OPUS tracks. */
export function opusHead(channels = 2, rate = 48000, preSkip = 312) {
  const b = Buffer.alloc(19);
  b.write('OpusHead', 0, 'ascii');
  b[8] = 1;
  b[9] = channels;
  b.writeUInt16LE(preSkip, 10);
  b.writeUInt32LE(rate, 12);
  b.writeInt16LE(0, 16);
  b[18] = 0;
  return b;
}

/** How the numbers of a picture become colours, by the codes of H.273. A player that isn't told takes them for a television's, from 16 to 235: what was written from 0 to 255 gets
 *  black shadows and burnt lights. */
const MATRIX = { rgb: 0, bt709: 1, bt470bg: 5, smpte170m: 6, 'bt2020-ncl': 9 }, LIGHT = { bt709: 1, smpte170m: 6, linear: 8, 'iec61966-2-1': 13, pq: 16, hlg: 18 }, GROUND = { bt709: 1, bt470bg: 5, smpte170m: 6, bt2020: 9, smpte432: 12 };
function coloured(c) {
  if (!c) return [];
  const one = (id, code) => (code === undefined ? [] : [element(id, number(code, 1))]);
  return [element('55b0', [...one('55b1', MATRIX[c.matrix]), ...one('55b9', c.fullRange === undefined || c.fullRange === null ? undefined : c.fullRange ? 2 : 1), ...one('55ba', LIGHT[c.transfer]), ...one('55bb', GROUND[c.primaries])])];
}

/** `pictures`: [{ at (milliseconds), key, data, colour? }], the first one a key picture. `colour`: what the coder said of its colours (VideoColorSpace).
 *  `long`: milliseconds.
 *  Optional `audio`: { packets: [{ at (milliseconds), data }], rate?, channels?, codec?, codecPrivate? }. */
export function webm(pictures, { width, height, long, codec = 'V_VP8', audio = null }) {
  const blocks = pictures.map((p, i) => ({ track: 1, at: p.at, key: p.key, data: p.data, order: i }));
  let tracks = [
    element('ae', [element('d7', number(1, 1)), element('73c5', number(1, 1)), element('83', number(1, 1)), element('86', Buffer.from(codec)), element('e0', [element('b0', number(width, 2)), element('ba', number(height, 2)), ...coloured(pictures.find((p) => p.colour)?.colour)])]),
  ];
  if (audio) {
    const rate = audio.rate ?? 48000, channels = audio.channels ?? 2;
    const head = audio.codecPrivate && audio.codecPrivate.length === 19 && audio.codecPrivate.subarray(0, 8).toString('ascii') === 'OpusHead'
      ? Buffer.from(audio.codecPrivate)
      : opusHead(channels, rate);
    const preSkip = head.readUInt16LE(10), codecDelay = Math.round(preSkip * 1e9 / 48000);
    tracks.push(element('ae', [
      element('d7', number(2, 1)),
      element('73c5', number(2, 1)),
      element('83', number(2, 1)),
      element('86', Buffer.from(audio.codec ?? 'A_OPUS')),
      element('63a2', head),
      element('56aa', number(codecDelay, 4)),
      element('56bb', number(80000000, 4)),
      element('e1', [element('b5', float(rate)), element('9f', number(channels, 1))]),
    ]));
    for (let i = 0; i < (audio.packets?.length ?? 0); i++) {
      const a = audio.packets[i];
      blocks.push({ track: 2, at: a.at, key: true, data: a.data, order: i });
    }
    blocks.sort((a, b) => a.at - b.at || a.track - b.track || a.order - b.order);
  }
  const clusters = [];
  let open = null;
  for (const p of blocks) {
    // A block's time in its cluster has 16 bits.
    if ((p.track === 1 && p.key) || !open || p.at - open.at > 30000) { open = { at: p.at, blocks: [element('e7', number(p.at, 4))] }; clusters.push(open); }
    const head = Buffer.alloc(4);
    head[0] = 0x80 | p.track;
    head.writeInt16BE(p.at - open.at, 1);
    head[3] = p.key ? 0x80 : 0;
    open.blocks.push(element('a3', [head, p.data]));
  }
  return Buffer.concat([
    element('1a45dfa3', [element('4286', number(1, 1)), element('42f7', number(1, 1)), element('42f2', number(4, 1)), element('42f3', number(8, 1)), element('4282', Buffer.from('webm')), element('4287', number(4, 1)), element('4285', number(2, 1))]),
    element('18538067', [
      element('1549a966', [element('2ad7b1', number(1000000, 3)), element('4489', float(long)), element('4d80', Buffer.from('orc')), element('5741', Buffer.from('orc'))]),
      element('1654ae6b', tracks),
      ...clusters.map((c) => element('1f43b675', c.blocks)),
    ]),
  ]);
}
