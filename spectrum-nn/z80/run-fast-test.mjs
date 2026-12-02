#!/usr/bin/env node
// Test 16bitových variant: node run-fast-test.mjs int8|ternary|twobit
import fs from 'fs';
import { runCode } from '../toolchain/runner.mjs';
import { parseTap } from './tap.mjs';

const mode = process.argv[2] || 'int8';
const cfg = {
  int8: { prefix: 'fast-int8', meta: '../training/model.json', bin: '../training/model.bin', ref: '../training/reference.json' },
  ternary: { prefix: 'fast-ternary', meta: '../training/model_ternary_qat2.json', bin: '../training/model_ternary_qat2.bin', ref: '../training/reference_ternary_qat2.json' },
  twobit: { prefix: 'fast-twobit', meta: '../training/model_2bit.json', bin: '../training/model_2bit.bin', ref: '../training/reference_2bit_bin.json' },
}[mode];
if (!cfg) { console.error('Neznámý režim'); process.exit(1); }
const meta = JSON.parse(fs.readFileSync(`${cfg.prefix}-meta.json`, 'utf8'));
const modelMeta = JSON.parse(fs.readFileSync(cfg.meta, 'utf8'));
const model = fs.readFileSync(cfg.bin);
const ref = JSON.parse(fs.readFileSync(cfg.ref, 'utf8'));
const nnBin = fs.readFileSync(`${cfg.prefix}.bin`);
const N = meta.N;

const res = await runCode({
  bin: nnBin, loadAddr: 0x8000, startAddr: 0x8000, sp: 0xFF00, maxTStates: 3_000_000_000,
  traceAddrs: [meta.symbols.infer_entry, meta.symbols.infer_done],
  readRanges: [
    { name: 'result', addr: 0xF000, len: 4 },
    { name: 'pred', addr: 0xF010, len: N },
    { name: 'screen', addr: 0x4000, len: 0x1B00 },
  ],
});
const preds = [...res.reads.pred];
let match = 0, correct = 0;
for (let i = 0; i < N; i++) {
  if (preds[i] === ref.predictions[i]) match++;
  if (preds[i] === ref.labels[i]) correct++;
}
const times = [];
for (let i = 0; i + 1 < res.trace.length; i += 2) {
  if (res.trace[i].addr === meta.symbols.infer_entry && res.trace[i + 1].addr === meta.symbols.infer_done) {
    times.push(res.trace[i + 1].tStates - res.trace[i].tStates);
  }
}
const avgT = times.reduce((a, b) => a + b, 0) / times.length;
const lastOff = modelMeta.offsets.TEST + (N - 1) * 65;
const lastPix = [...model.subarray(lastOff, lastOff + 64)];
let bitmapOk = true;
for (let y = 0; y < 8 && bitmapOk; y++) for (let sy = 0; sy < 8 && bitmapOk; sy++) for (let x = 0; x < 8; x++) {
  const addr = 0x4000 + y * 0x20 + sy * 0x100 + x;
  const expected = lastPix[y * 8 + x] >= 8 ? 0xFF : 0x00;
  if (res.reads.screen[addr - 0x4000] !== expected) { bitmapOk = false; break; }
}
const tap = fs.readFileSync(`${cfg.prefix}.tap`);
const tapOk = parseTap(tap).every(b => b.checksumOk);
const marker = res.reads.result.toString('ascii', 0, 2);
const ok = res.halted && marker === 'NN' && res.reads.result[3] === N && res.reads.result[2] === correct && match === N && bitmapOk && tapOk;
const out = {
  mode, correct, total: N, accuracy: correct / N, referenceMatch: match,
  avgTStates: Math.round(avgT), minT: Math.min(...times), maxT: Math.max(...times),
  ms: avgT / 3500, codeBytes: meta.codeEnd - 0x8000, imageBytes: nnBin.length,
  bitmapOk, tapOk, status: ok ? 'PASS' : 'FAIL',
};
fs.writeFileSync(`${cfg.prefix}-results.json`, JSON.stringify(out, null, 2));
console.log(out);
if (!ok) process.exit(1);