// Stejná integer inference jako na Z80, ale v JS na současném CPU.
// Slouží jen pro kontext: kolik stojí 1 inference v roce 2026 vs Z80 @ 3,5 MHz.
import fs from 'fs';

const buf = fs.readFileSync(new URL('./training/model.bin', import.meta.url));
const meta = JSON.parse(fs.readFileSync(new URL('./training/model.json', import.meta.url), 'utf8'));
const ref = JSON.parse(fs.readFileSync(new URL('./training/reference.json', import.meta.url), 'utf8'));
const { W1, B1, W2, B2, TEST } = meta.offsets;
const s1 = meta.s1;
const N = meta.N_test;

const i8 = b => (b > 127 ? b - 256 : b);
const i24 = o => {
  let v = buf[o] | (buf[o + 1] << 8) | (buf[o + 2] << 16);
  if (v & 0x800000) v -= 0x1000000;
  return v;
};
const w1 = Array.from({ length: 16 }, (_, j) => Array.from({ length: 64 }, (_, i) => i8(buf[W1 + j * 64 + i])));
const b1 = Array.from({ length: 16 }, (_, j) => i24(B1 + j * 3));
const w2 = Array.from({ length: 10 }, (_, k) => Array.from({ length: 16 }, (_, j) => i8(buf[W2 + k * 16 + j])));
const b2 = Array.from({ length: 10 }, (_, k) => i24(B2 + k * 3));

function infer(x) {
  const hidden = new Int32Array(16);
  for (let j = 0; j < 16; j++) {
    let acc = b1[j];
    for (let i = 0; i < 64; i++) acc += w1[j][i] * x[i];
    hidden[j] = Math.min(127, Math.max(0, acc) >> s1);
  }
  let best = -Infinity, pred = 0;
  for (let k = 0; k < 10; k++) {
    let acc = b2[k];
    for (let j = 0; j < 16; j++) acc += w2[k][j] * hidden[j];
    if (acc > best) { best = acc; pred = k; }
  }
  return pred;
}

const images = [];
for (let n = 0; n < N; n++) {
  const off = TEST + n * 65;
  images.push({ x: Array.from(buf.subarray(off, off + 64)), label: buf[off + 64] });
}
let correct = 0, match = 0;
for (let n = 0; n < N; n++) {
  const p = infer(images[n].x);
  if (p === images[n].label) correct++;
  if (p === ref.predictions[n]) match++;
}
console.log(`JS integer inference: ${correct}/${N} correct, ${match}/${N} match with Python reference`);

const t0 = process.hrtime.bigint();
let sink = 0;
const REPEAT = 2000;
for (let r = 0; r < REPEAT; r++) {
  for (let n = 0; n < N; n++) sink += infer(images[n].x);
}
const t1 = process.hrtime.bigint();
const totalNs = Number(t1 - t0);
const perInfNs = totalNs / (REPEAT * N);
console.log(`2026 JS: ${perInfNs.toFixed(1)} ns/inference (${(perInfNs / 1000).toFixed(3)} µs), sink=${sink}`);
console.log(`Z80 @3.5MHz: if T T-states/inference, ratio = T/3.5e6 / ${perInfNs.toExponential(3)} s`);