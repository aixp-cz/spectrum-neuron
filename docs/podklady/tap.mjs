// ZX Spectrum 48K TAP: BASIC loader + CODE blok.
// Odvozeno ze zdrojového kódu bas2tap 2.6 (Martijn van der Heide):
// https://github.com/lexbailey/bas2tap/blob/main/bas2tap.c
// - čísla v BASIC řádku: ASCII zápis, marker 0x0E, 5bajtový integer (00 sign lo hi 00)
// - token USR = 0xC0 (nikoli 0xF6, to je PLOT)
// - řádek: číslo big-endian, délka little-endian, text, 0x0D

const TOKEN_LOAD = 0xEF;
const TOKEN_CODE = 0xAF;
const TOKEN_RANDOMIZE = 0xF9;
const TOKEN_USR = 0xC0;

function u16(n) {
  const b = Buffer.alloc(2);
  b.writeUInt16LE(n & 0xFFFF, 0);
  return b;
}

function basicLoader(loadAddr) {
  if (loadAddr < 0 || loadAddr > 65535) throw new Error('loadAddr mimo rozsah');
  const ascii = Buffer.from(String(loadAddr), 'ascii');
  const text = Buffer.concat([
    Buffer.from([TOKEN_LOAD, 0x22, 0x22, TOKEN_CODE, 0x3A, TOKEN_RANDOMIZE, TOKEN_USR]),
    ascii,
    Buffer.from([0x0E, 0x00, 0x00, loadAddr & 0xFF, (loadAddr >> 8) & 0xFF, 0x00, 0x0D]),
  ]);
  const lineNo = 10;
  return Buffer.concat([
    Buffer.from([(lineNo >> 8) & 0xFF, lineNo & 0xFF]),
    u16(text.length),
    text,
  ]);
}

function block(flag, content) {
  let parity = flag;
  for (const b of content) parity ^= b;
  const body = Buffer.concat([Buffer.from([flag]), content, Buffer.from([parity])]);
  return Buffer.concat([u16(body.length), body]);
}

function header({ type, name, length, param1, param2 }) {
  const h = Buffer.alloc(17);
  h[0] = type;
  Buffer.from(name.padEnd(10, ' ').slice(0, 10), 'ascii').copy(h, 1);
  h.writeUInt16LE(length & 0xFFFF, 11);
  h.writeUInt16LE(param1 & 0xFFFF, 13);
  h.writeUInt16LE(param2 & 0xFFFF, 15);
  return block(0x00, h);
}

export function makeTap({ code, loadAddr = 0x8000, name = 'NN' }) {
  if (!Buffer.isBuffer(code)) throw new Error('code musí být Buffer');
  const program = basicLoader(loadAddr);
  return Buffer.concat([
    header({ type: 0x00, name: 'LOADER', length: program.length, param1: 10, param2: program.length }),
    block(0xFF, program),
    header({ type: 0x03, name, length: code.length, param1: loadAddr, param2: 0x8000 }),
    block(0xFF, code),
  ]);
}

export function parseTap(buf) {
  const blocks = [];
  let offset = 0;
  while (offset < buf.length) {
    if (offset + 2 > buf.length) throw new Error('useknutá délka bloku');
    const len = buf.readUInt16LE(offset);
    offset += 2;
    if (offset + len > buf.length) throw new Error('blok přesahuje buffer');
    const body = buf.subarray(offset, offset + len);
    offset += len;
    const flag = body[0];
    const content = body.subarray(1, body.length - 1);
    const stored = body[body.length - 1];
    let parity = 0;
    for (let i = 0; i < body.length - 1; i++) parity ^= body[i];
    const checksumOk = parity === stored;
    if (flag === 0x00) {
      const type = content[0];
      blocks.push({
        kind: 'header',
        type: { 0: 'PROGRAM', 1: 'NUMBER ARRAY', 2: 'CHARACTER ARRAY', 3: 'CODE' }[type] ?? `TYPE ${type}`,
        name: content.subarray(1, 11).toString('ascii').trimEnd(),
        length: content.readUInt16LE(11),
        param1: content.readUInt16LE(13),
        param2: content.readUInt16LE(15),
        checksumOk,
      });
    } else {
      blocks.push({ kind: 'data', flag, length: content.length, checksumOk });
    }
  }
  return blocks;
}

// self-test: node tap.mjs
if (process.argv[1] && process.argv[1].endsWith('tap.mjs')) {
  const code = Buffer.from([0x3E, 0x2A, 0x76]); // LD A,42; HALT
  const tap = makeTap({ code, loadAddr: 0x8000, name: 'TEST' });
  const blocks = parseTap(tap);
  console.log(blocks);
  const expectedProgram = '000A1300EF2222AF3AF9C033323736380E00000080000D';
  const programHex = Buffer.concat([
    Buffer.from([0x00, 0x0A]),
    u16(19),
    Buffer.from('EF2222AF3AF9C0', 'hex'),
    Buffer.from('32768', 'ascii'),
    Buffer.from([0x0E, 0x00, 0x00, 0x00, 0x80, 0x00, 0x0D]),
  ]).toString('hex').toUpperCase();
  const ok = blocks.length === 4
    && blocks.every(b => b.checksumOk)
    && blocks[0].type === 'PROGRAM' && blocks[0].param1 === 10 && blocks[0].length === 23
    && blocks[2].type === 'CODE' && blocks[2].param1 === 0x8000 && blocks[2].length === code.length
    && programHex === expectedProgram;
  console.log(ok ? 'TAP SELF-TEST OK' : `TAP SELF-TEST FAIL\n${programHex}\n${expectedProgram}`);
  if (!ok) process.exit(1);
}