// Ověření výpočetního jádra webové ukázky proti Python referencím.
import fs from 'fs';
import assert from 'node:assert/strict';
import './inference-core.js';

const { parseModel, evaluate } = globalThis.NNCore;
const root = new URL('../', import.meta.url);
const read = p => fs.readFileSync(new URL(p, root));
const json = p => JSON.parse(read(p));

const metaA = json('training/model.json');
const metaB = json('training/model_ternary_qat2.json');
const metaC = json('training/model_2bit.json');
const modelA = parseModel(read('training/model.bin'), metaA);
const modelB = parseModel(read('training/model_ternary_qat2.bin'), metaB);
const modelC = parseModel(read('training/model_2bit.bin'), metaC);
const refA = json('training/reference.json');
const refB = json('training/reference_ternary_qat2.json');
const refC = json('training/reference_2bit_bin.json');

const a = evaluate(modelA);
const b = evaluate(modelB);
const c = evaluate(modelC);
assert.equal(a.correct, 175);
assert.equal(b.correct, 163);
assert.equal(c.correct, 160);
assert.equal(a.total, 180);
assert.equal(b.total, 180);
assert.equal(c.total, 180);
for (let i = 0; i < 180; i++) {
  assert.equal(a.preds[i], refA.predictions[i], `int8 mismatch at ${i}`);
  assert.equal(b.preds[i], refB.predictions[i], `ternary mismatch at ${i}`);
  assert.equal(c.preds[i], refC.predictions[i], `2bit mismatch at ${i}`);
}
console.log(`CORE OK: int8 ${a.correct}/${a.total}, ternární ${b.correct}/${b.total}, 2bit ${c.correct}/${c.total}, predikce shodné s Python referencí.`);