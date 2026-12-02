#!/usr/bin/env node
// Ověření skutečné Z80 inference proti Python referenci + měření T-stavů.
import fs from 'fs';
import { runCode } from '../toolchain/runner.mjs';
import { parseTap } from './tap.mjs';

const meta = JSON.parse(fs.readFileSync('nn_ternary-meta.json', 'utf8'));
const modelMeta = JSON.parse(fs.readFileSync('../training/model_ternary_qat2.json', 'utf8'));
const model = fs.readFileSync('../training/model_ternary_qat2.bin');
const ref = JSON.parse(fs.readFileSync('../training/reference_ternary_qat2.json', 'utf8'));
const nnBin = fs.readFileSync('nn_ternary.bin');
const N = meta.N;

const res = await runCode({
  bin: nnBin,
  loadAddr: 0x8000,
  startAddr: 0x8000,
  sp: 0xFF00,
  maxTStates: 3_000_000_000,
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
const marker = res.reads.result.toString('ascii', 0, 2);
const zCorrect = res.reads.result[2];
const processed = res.reads.result[3];

// T-stavy inference: trace alternates entry, done.
const times = [];
for (let i = 0; i + 1 < res.trace.length; i += 2) {
  if (res.trace[i].addr === meta.symbols.infer_entry && res.trace[i + 1].addr === meta.symbols.infer_done) {
    times.push(res.trace[i + 1].tStates - res.trace[i].tStates);
  }
}
const avgT = times.reduce((a, b) => a + b, 0) / times.length;
const minT = Math.min(...times);
const maxT = Math.max(...times);
const avgMs = avgT / 3500;

// Kontrola kreslení posledního obrázku.
const lastOff = modelMeta.offsets.TEST + (N - 1) * 65;
const lastPix = [...model.subarray(lastOff, lastOff + 64)];
const lastLabel = model[lastOff + 64];
let bitmapOk = true;
for (let y = 0; y < 8 && bitmapOk; y++) {
  for (let sy = 0; sy < 8 && bitmapOk; sy++) {
    for (let x = 0; x < 8; x++) {
      const addr = 0x4000 + y * 0x20 + sy * 0x100 + x;
      const expected = lastPix[y * 8 + x] >= 8 ? 0xFF : 0x00;
      if (res.reads.screen[addr - 0x4000] !== expected) { bitmapOk = false; break; }
    }
  }
}
const lastPred = preds[N - 1];
let attrOk = true;
for (let y = 0; y < 8 && attrOk; y++) {
  for (let x = 0; x < 8; x++) {
    const addr = 0x5800 + y * 32 + x;
    if (res.reads.screen[addr - 0x4000] !== (0x78 | (lastPred & 7))) { attrOk = false; break; }
  }
}

const tap = fs.readFileSync('nn_ternary.tap');
const tapBlocks = parseTap(tap);
const tapOk = tapBlocks.length === 4 && tapBlocks.every(b => b.checksumOk)
  && tapBlocks[2].type === 'CODE' && tapBlocks[2].length === nnBin.length;

const ok = res.halted && marker === 'NN' && processed === N && zCorrect === correct
  && match === N && bitmapOk && attrOk && tapOk;

const lines = [
  '# Z80 NN Inference Results — ternární QAT (1,58 bitu)',
  '',
  `- **Accuracy (Z80, ${N} obrázků)**: ${correct}/${N} = ${(100 * correct / N).toFixed(2)} %`,
  `- **Shoda s Python referencí**: ${match}/${N} ${match === N ? '✓' : '✗'}`,
  `- **T-stavy / inference**: průměr ${avgT.toFixed(0)}, min ${minT}, max ${maxT}`,
  `- **Čas / inference @ 3,5 MHz**: ${avgMs.toFixed(2)} ms`,
  `- **Celkem T-stavů (180 inferencí + kreslení)**: ${res.tStates}`,
  `- **Velikost nn.bin**: ${nnBin.length} B (kód končí 0x${meta.codeEnd.toString(16)})`,
  `- **Velikost nn.tap**: ${tap.length} B, ${tapBlocks.length} bloky, checksums ${tapOk ? 'OK' : 'FAIL'}`,
  `- **Kreslení bitmapy**: ${bitmapOk ? 'OK' : 'FAIL'}, atributy: ${attrOk ? 'OK' : 'FAIL'}`,
  `- **Halted**: ${res.halted}, processed: ${processed}, correct: ${zCorrect}`,
  `- **Status**: ${ok ? 'PASS' : 'FAIL'}`,
  '',
  'Pro srovnání: stejná integer inference v JS na současném CPU ~1,68 µs (bench-2026.mjs).',
  `Z80 je tedy zhruba ${Math.round((avgMs * 1000) / 1.684).toLocaleString('en-US')}× pomalejší — ale běží na 3,5 MHz z roku 1982.`,
  '',
];
fs.writeFileSync('RESULTS_TERNARY.md', lines.join('\n'));
console.log(lines.join('\n'));
if (!ok) process.exit(1);