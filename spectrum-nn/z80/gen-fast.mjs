#!/usr/bin/env node
// Rychlejší inference s 16bitovým akumulátorem. Režimy: int8, ternary, twobit.
// Použití: node gen-fast.mjs int8|ternary|twobit
import fs from 'fs';
import { assemble, Z80Machine } from '@specy/z80';
import { makeTap, parseTap } from './tap.mjs';

const mode = process.argv[2] || 'int8';
const configs = {
  int8: { meta: '../training/model.json', bin: '../training/model.bin', ref: '../training/reference.json', prefix: 'fast-int8', label: 'INT8 16BIT', ms: '280 MS' },
  ternary: { meta: '../training/model_ternary_qat2.json', bin: '../training/model_ternary_qat2.bin', ref: '../training/reference_ternary_qat2.json', prefix: 'fast-ternary', label: 'TERNARNI 16BIT', ms: '109 MS' },
  twobit: { meta: '../training/model_2bit.json', bin: '../training/model_2bit.bin', ref: '../training/reference_2bit_bin.json', prefix: 'fast-twobit', label: '2BIT 16BIT', ms: '78 MS' },
};
const cfg = configs[mode];
if (!cfg) { console.error('Neznámý režim:', mode); process.exit(1); }
if (!fs.existsSync(cfg.meta) || !fs.existsSync(cfg.bin)) { console.error('Chybí model pro', mode); process.exit(1); }
const meta = JSON.parse(fs.readFileSync(cfg.meta, 'utf8'));
const model = fs.readFileSync(cfg.bin);
const { s1, offsets, N_test: N } = meta;

const MODEL = 0xB000;
const W1 = MODEL + offsets.W1, B1 = MODEL + offsets.B1;
const W2 = MODEL + offsets.W2, B2 = MODEL + offsets.B2;
const TEST = MODEL + offsets.TEST;
const RAM = 0xA000, RESULT = 0xF000, PRED = 0xF010, STACK = 0xFF00;
const IMAGE_END = MODEL + model.length;

const v = {
  input: RAM + 0, hidden: RAM + 64, acc: RAM + 80, best: RAM + 82, diff: RAM + 84,
  best_idx: RAM + 86, mul_a: RAM + 87, mul_b: RAM + 88, wsign: RAM + 89,
  test_ptr: RAM + 90, correct: RAM + 92, processed: RAM + 93, remaining: RAM + 94,
  pred: RAM + 95, label: RAM + 96, src_ptr: RAM + 97, screen_line: RAM + 99,
  char_base: RAM + 101, src_rows: RAM + 103, subrows: RAM + 104,
  text_ptr: RAM + 105, text_screen: RAM + 107,
};

const ref = JSON.parse(fs.readFileSync(cfg.ref, 'utf8'));
let expectedCorrect = 0;
for (let i = 0; i < N; i++) if (ref.predictions[i] === ref.labels[i]) expectedCorrect++;

// Kontrola 16bitových mezí.
function i24(off) { let x = model[off] | (model[off + 1] << 8) | (model[off + 2] << 16); if (x & 0x800000) x -= 0x1000000; return x; }
for (let j = 0; j < 16; j++) {
  const b = i24(offsets.B1 + j * 3);
  if (b < -32768 || b > 32767) { console.error('B1 mimo 16 bitů', j, b); process.exit(1); }
}
for (let k = 0; k < 10; k++) {
  const b = i24(offsets.B2 + k * 3);
  if (b < -32768 || b > 32767) { console.error('B2 mimo 16 bitů', k, b); process.exit(1); }
}
if (meta.max_abs_acc1 >= 32768 || meta.max_abs_acc2 >= 32768) { console.error('Akumulátor přeteče 16 bitů'); process.exit(1); }
if (mode === 'twobit') {
  let maxW = 0;
  for (let i = 0; i < 1024; i++) { const w = model[offsets.W1 + i]; maxW = Math.max(maxW, Math.abs(w > 127 ? w - 256 : w)); }
  for (let i = 0; i < 160; i++) { const w = model[offsets.W2 + i]; maxW = Math.max(maxW, Math.abs(w > 127 ? w - 256 : w)); }
  if (maxW > 3) { console.error('2bit váha mimo rozsah ±3:', maxW); process.exit(1); }
}

const font = [
  [0x3C,0x66,0x66,0x66,0x66,0x66,0x3C,0x00], [0x18,0x38,0x18,0x18,0x18,0x18,0x7E,0x00],
  [0x3C,0x66,0x06,0x0C,0x18,0x30,0x7E,0x00], [0x3C,0x66,0x06,0x1C,0x06,0x66,0x3C,0x00],
  [0x0C,0x1C,0x3C,0x6C,0x7E,0x0C,0x0C,0x00], [0x7E,0x60,0x7C,0x06,0x06,0x66,0x3C,0x00],
  [0x3C,0x66,0x60,0x7C,0x66,0x66,0x3C,0x00], [0x7E,0x06,0x0C,0x18,0x30,0x30,0x30,0x00],
  [0x3C,0x66,0x66,0x3C,0x66,0x66,0x3C,0x00], [0x3C,0x66,0x66,0x3E,0x06,0x66,0x3C,0x00],
];

// 5×7 font pro vysvětlivky na obrazovce (vlastní bitmapy, ne ROM).
const FONT = {
  A:['01110','10001','10001','11111','10001','10001','10001'], B:['11110','10001','10001','11110','10001','10001','11110'],
  C:['01110','10001','10000','10000','10000','10001','01110'], D:['11110','10001','10001','10001','10001','10001','11110'],
  E:['11111','10000','10000','11110','10000','10000','11111'], F:['11111','10000','10000','11110','10000','10000','10000'],
  G:['01110','10001','10000','10111','10001','10001','01110'], H:['10001','10001','10001','11111','10001','10001','10001'],
  I:['11111','00100','00100','00100','00100','00100','11111'], J:['00111','00010','00010','00010','00010','10010','01100'],
  K:['10001','10010','10100','11000','10100','10010','10001'], L:['10000','10000','10000','10000','10000','10000','11111'],
  M:['10001','11011','10101','10101','10001','10001','10001'], N:['10001','11001','10101','10011','10001','10001','10001'],
  O:['01110','10001','10001','10001','10001','10001','01110'], P:['11110','10001','10001','11110','10000','10000','10000'],
  Q:['01110','10001','10001','10001','10101','10010','01101'], R:['11110','10001','10001','11110','10100','10010','10001'],
  S:['01111','10000','10000','01110','00001','00001','11110'], T:['11111','00100','00100','00100','00100','00100','00100'],
  U:['10001','10001','10001','10001','10001','10001','01110'], V:['10001','10001','10001','10001','10001','01010','00100'],
  W:['10001','10001','10001','10101','10101','10101','01010'], X:['10001','10001','01010','00100','01010','10001','10001'],
  Y:['10001','10001','01010','00100','00100','00100','00100'], Z:['11111','00001','00010','00100','01000','10000','11111'],
  '0':['01110','10001','10011','10101','11001','10001','01110'], '1':['00100','01100','00100','00100','00100','00100','01110'],
  '2':['01110','10001','00001','00010','00100','01000','11111'], '3':['11110','00001','00001','01110','00001','00001','11110'],
  '4':['00010','00110','01010','10010','11111','00010','00010'], '5':['11111','10000','10000','11110','00001','00001','11110'],
  '6':['01110','10000','10000','11110','10001','10001','01110'], '7':['11111','00001','00010','00100','01000','01000','01000'],
  '8':['01110','10001','10001','01110','10001','10001','01110'], '9':['01110','10001','10001','01111','00001','00001','01110'],
  ' ':['00000','00000','00000','00000','00000','00000','00000'],
  ':':['00000','00100','00100','00000','00100','00100','00000'],
  '.':['00000','00000','00000','00000','00000','00100','00100'],
  '/':['00001','00010','00010','00100','01000','01000','10000'],
  '-':['00000','00000','00000','11111','00000','00000','00000'],
  '(':['00010','00100','01000','01000','01000','00100','00010'],
  ')':['01000','00100','00010','00010','00010','00100','01000'],
  '%':['11001','11010','00010','00100','01000','01011','10011'],
};
const GLYPHS = Object.keys(FONT);
const glyphIndex = ch => {
  const i = GLYPHS.indexOf(ch.toUpperCase());
  if (i < 0) throw new Error('Chybí glyph: ' + ch);
  return i;
};
const fontBytes = GLYPHS.flatMap(ch => [...FONT[ch].map(row => parseInt(row + '000', 2)), 0]);
const textDefs = [];
function textCall(text, row, col) {
  const label = `text_${textDefs.length}`;
  textDefs.push({ label, text });
  const addr = 0x4000 + (row & 0x18) * 0x100 + (row & 7) * 0x20 + col;
  return `  LD DE, ${label}\n  LD HL, ${addr}\n  CALL draw_text`;
}

const shiftBlock = Array.from({ length: s1 }, () => '  SRL (HL)\n  DEC HL\n  RR (HL)\n  INC HL').join('\n');

// Produkt pro režimy bez násobičky. Vstup: A = |w|, (mul_b) = x, výstup HL = |w|*x.
const smallProduct = mode === 'ternary'
  ? `  LD A, (${v.mul_b})
  LD L, A
  LD H, 0`
  : `  LD B, A
  CALL small_mul`;

function macBlock(p, wBase, xBase, count, shifts) {
  const shift = Array.from({ length: shifts }, () => '  ADD HL, HL').join('\n');
  if (mode === 'int8') {
    return `  LD D, 0
mac_loop_${p}:
  LD A, D
  CP ${count}
  JP Z, mac_done_${p}
  LD H, 0
  LD L, E
${shift}
  LD B, 0
  LD C, D
  ADD HL, BC
  LD BC, ${wBase}
  ADD HL, BC
  LD A, (HL)
  OR A
  JP Z, mac_next_${p}
  LD (${v.wsign}), A
  LD H, 0
  LD L, D
  LD BC, ${xBase}
  ADD HL, BC
  LD A, (HL)
  LD (${v.mul_b}), A
  LD A, (${v.wsign})
  OR A
  JP P, mac_add_${p}
  NEG
  LD (${v.mul_a}), A
  CALL mul8u
  CALL sub_acc
  JP mac_next_${p}
mac_add_${p}:
  LD A, (${v.wsign})
  LD (${v.mul_a}), A
  CALL mul8u
  CALL add_acc
mac_next_${p}:
  INC D
  JP mac_loop_${p}
mac_done_${p}:`;
  }
  return `  LD D, 0
mac_loop_${p}:
  LD A, D
  CP ${count}
  JP Z, mac_done_${p}
  LD H, 0
  LD L, E
${shift}
  LD B, 0
  LD C, D
  ADD HL, BC
  LD BC, ${wBase}
  ADD HL, BC
  LD A, (HL)
  OR A
  JP Z, mac_next_${p}
  LD (${v.wsign}), A
  LD H, 0
  LD L, D
  LD BC, ${xBase}
  ADD HL, BC
  LD A, (HL)
  LD (${v.mul_b}), A
  LD A, (${v.wsign})
  OR A
  JP P, mac_add_${p}
  NEG
${smallProduct}
  CALL sub_acc
  JP mac_next_${p}
mac_add_${p}:
  LD A, (${v.wsign})
${smallProduct}
  CALL add_acc
mac_next_${p}:
  INC D
  JP mac_loop_${p}
mac_done_${p}:`;
}

const asm = `  .org 0x8000
start:
  DI
  LD SP, ${STACK}
  LD HL, 0x4000
  LD DE, 0x4001
  LD BC, 0x17FF
  LD (HL), 0
  LDIR
  LD HL, 0x5800
  LD DE, 0x5801
  LD BC, 0x02FF
  LD (HL), 0x38
  LDIR
  XOR A
  LD (${v.correct}), A
  LD (${v.processed}), A
  LD A, ${N}
  LD (${v.remaining}), A
  LD HL, ${TEST}
  LD (${v.test_ptr}), HL
main_loop:
  LD A, (${v.remaining})
  OR A
  JP Z, main_done
  LD HL, (${v.test_ptr})
  LD DE, ${v.input}
  LD BC, 64
  LDIR
  LD A, (HL)
  LD (${v.label}), A
  INC HL
  LD (${v.test_ptr}), HL
  CALL infer_entry
  LD (${v.pred}), A
  LD A, (${v.processed})
  LD E, A
  LD D, 0
  LD HL, ${PRED}
  ADD HL, DE
  LD A, (${v.pred})
  LD (HL), A
  LD B, A
  LD A, (${v.label})
  CP B
  JR NZ, not_correct
  LD A, (${v.correct})
  INC A
  LD (${v.correct}), A
not_correct:
  LD A, (${v.processed})
  INC A
  LD (${v.processed}), A
  LD A, (${v.remaining})
  DEC A
  LD (${v.remaining}), A
  JP main_loop
main_done:
  CALL draw_screen
  LD HL, ${RESULT}
  LD (HL), 'N'
  INC HL
  LD (HL), 'N'
  INC HL
  LD A, (${v.correct})
  LD (HL), A
  INC HL
  LD A, (${v.processed})
  LD (HL), A
  HALT

infer_entry:
  LD IX, ${v.hidden}
  LD E, 0
neuron_loop:
  LD A, E
  CP 16
  JP Z, layer1_done
  LD H, 0
  LD L, E
  LD B, H
  LD C, L
  ADD HL, HL
  ADD HL, BC
  LD BC, ${B1}
  ADD HL, BC
  LD A, (HL)
  LD (${v.acc}), A
  INC HL
  LD A, (HL)
  LD (${v.acc}+1), A
${macBlock('l1', W1, v.input, 64, 6)}
  LD A, (${v.acc}+1)
  OR A
  JP M, act_zero
  LD HL, ${v.acc}+1
${shiftBlock}
  LD A, (${v.acc}+1)
  OR A
  JP NZ, act_127
  LD A, (${v.acc})
  CP 128
  JP NC, act_127
  JP act_store
act_zero:
  XOR A
  JP act_store
act_127:
  LD A, 127
act_store:
  LD (IX+0), A
  INC IX
  INC E
  JP neuron_loop
layer1_done:
  LD E, 0
class_loop:
  LD A, E
  CP 10
  JP Z, layer2_done
  LD H, 0
  LD L, E
  LD B, H
  LD C, L
  ADD HL, HL
  ADD HL, BC
  LD BC, ${B2}
  ADD HL, BC
  LD A, (HL)
  LD (${v.acc}), A
  INC HL
  LD A, (HL)
  LD (${v.acc}+1), A
${macBlock('l2', W2, v.hidden, 16, 4)}
  LD A, E
  OR A
  JP Z, store_best
  LD HL, ${v.acc}
  LD A, (HL)
  LD HL, ${v.best}
  SUB (HL)
  LD (${v.diff}), A
  LD HL, ${v.acc}+1
  LD A, (HL)
  LD HL, ${v.best}+1
  SBC A, (HL)
  LD (${v.diff}+1), A
  BIT 7, A
  JP NZ, class_next
  OR A
  JP NZ, store_best
  LD A, (${v.diff})
  OR A
  JP NZ, store_best
  JP class_next
store_best:
  LD A, (${v.acc})
  LD (${v.best}), A
  LD A, (${v.acc}+1)
  LD (${v.best}+1), A
  LD A, E
  LD (${v.best_idx}), A
class_next:
  INC E
  JP class_loop
layer2_done:
  LD A, (${v.best_idx})
infer_done:
  RET

mul8u:
  PUSH BC
  PUSH DE
  LD A, (${v.mul_a})
  LD E, A
  LD D, 0
  LD A, (${v.mul_b})
  LD HL, 0
  LD B, 8
mul_loop:
  SRL A
  JP NC, mul_noadd
  ADD HL, DE
mul_noadd:
  SLA E
  RL D
  DJNZ mul_loop
  POP DE
  POP BC
  RET

small_mul:
  LD HL, 0
  LD A, (${v.mul_b})
  LD C, A
small_mul_loop:
  LD A, L
  ADD A, C
  LD L, A
  LD A, H
  ADC A, 0
  LD H, A
  DJNZ small_mul_loop
  RET

add_acc:
  LD A, (${v.acc})
  ADD A, L
  LD (${v.acc}), A
  LD A, (${v.acc}+1)
  ADC A, H
  LD (${v.acc}+1), A
  RET

sub_acc:
  LD A, (${v.acc})
  SUB L
  LD (${v.acc}), A
  LD A, (${v.acc}+1)
  SBC A, H
  LD (${v.acc}+1), A
  RET

draw_screen:
  LD HL, ${v.input}
  LD (${v.src_ptr}), HL
  LD HL, 0x4000
  LD (${v.char_base}), HL
  LD A, 8
  LD (${v.src_rows}), A
src_row_loop:
  LD HL, (${v.char_base})
  LD (${v.screen_line}), HL
  LD A, 8
  LD (${v.subrows}), A
subrow_loop:
  LD HL, (${v.src_ptr})
  LD DE, (${v.screen_line})
  LD B, 8
pixel_loop:
  LD A, (HL)
  CP 8
  SBC A, A
  CPL
  LD (DE), A
  INC HL
  INC DE
  DJNZ pixel_loop
  LD HL, (${v.screen_line})
  INC H
  LD (${v.screen_line}), HL
  LD A, (${v.subrows})
  DEC A
  LD (${v.subrows}), A
  JP NZ, subrow_loop
  LD HL, (${v.src_ptr})
  LD DE, 8
  ADD HL, DE
  LD (${v.src_ptr}), HL
  LD HL, (${v.char_base})
  LD DE, 0x20
  ADD HL, DE
  LD (${v.char_base}), HL
  LD A, (${v.src_rows})
  DEC A
  LD (${v.src_rows}), A
  JP NZ, src_row_loop
  LD A, (${v.pred})
  AND 7
  OR 0x78
  LD HL, 0x5800
  LD B, 8
attr_row:
  LD C, 8
attr_col:
  LD (HL), A
  INC HL
  DEC C
  JP NZ, attr_col
  LD DE, 24
  ADD HL, DE
  DJNZ attr_row
  LD A, (${v.pred})
  LD C, 10
  CALL draw_digit
  LD A, (${v.label})
  LD C, 14
  CALL draw_digit
${textCall('PRED.', 8, 9)}
${textCall('SKUT.', 8, 14)}
${textCall('VLEVO: TEST 8x8', 10, 0)}
${textCall('NEURONKA NA ZX SPECTRU', 12, 0)}
${textCall('MODEL: ' + cfg.label, 14, 0)}
${textCall('PRESNOST: ' + expectedCorrect + '/' + N, 16, 0)}
${textCall('CAS: ' + cfg.ms, 18, 0)}
${textCall('AIXP.CZ/SPECTRUM-NEURON', 20, 0)}
${textCall('HOTOVO', 22, 0)}
  RET

draw_digit:
  LD L, A
  LD H, 0
  ADD HL, HL
  ADD HL, HL
  ADD HL, HL
  LD DE, font_data
  ADD HL, DE
  PUSH HL
  LD H, 0
  LD L, C
  LD BC, 0x4000
  ADD HL, BC
  POP DE
  LD B, 8
digit_row:
  LD A, (DE)
  LD (HL), A
  INC DE
  INC H
  DJNZ digit_row
  RET

draw_text:
  LD (${v.text_ptr}), DE
  LD (${v.text_screen}), HL
text_loop:
  LD DE, (${v.text_ptr})
  LD A, (DE)
  CP 255
  RET Z
  INC DE
  LD (${v.text_ptr}), DE
  LD L, A
  LD H, 0
  ADD HL, HL
  ADD HL, HL
  ADD HL, HL
  LD BC, font_data
  ADD HL, BC
  LD DE, (${v.text_screen})
  LD B, 8
text_row:
  LD A, (HL)
  LD (DE), A
  INC HL
  INC D
  DJNZ text_row
  LD HL, (${v.text_screen})
  INC HL
  LD (${v.text_screen}), HL
  JP text_loop

font_data:
${fontBytes.map(b => '  DB ' + b).join('\n')}
${textDefs.map(t => `${t.label}:\n  DB ${Array.from(t.text).map(glyphIndex).join(',')},255`).join('\n')}
`;

fs.writeFileSync(`${cfg.prefix}.asm`, asm);
const result = assemble(asm);
if (result.hasErrors()) { console.error(result.diagnostics); process.exit(1); }
let codeEnd = 0;
for (const line of result.sourceFile.assembledLines) {
  const len = line.rolledUpBinary?.length ?? 0;
  if (line.address >= 0x8000) codeEnd = Math.max(codeEnd, line.address + len);
}
if (codeEnd >= RAM) { console.error('Kód přetéká', codeEnd.toString(16)); process.exit(1); }
const machine = new Z80Machine();
machine.loadAssembly(result);
for (let i = 0; i < model.length; i++) machine.memory[MODEL + i] = model[i];
const image = Buffer.from(machine.memory.slice(0x8000, IMAGE_END));
fs.writeFileSync(`${cfg.prefix}.asm`, asm);
fs.writeFileSync(`${cfg.prefix}.bin`, image);
const symbols = Object.fromEntries(result.asm.symbols.map(s => [s.name, s.value]));
fs.writeFileSync(`${cfg.prefix}-meta.json`, JSON.stringify({ mode, codeEnd, imageSize: image.length, symbols, s1, N, W1, B1, W2, B2, TEST }, null, 2));
const tap = makeTap({ code: image, loadAddr: 0x8000, name: 'NN' });
fs.writeFileSync(`${cfg.prefix}.tap`, tap);
const blocks = parseTap(tap);
const tapOk = blocks.length === 4 && blocks.every(b => b.checksumOk) && blocks[2].length === image.length;
console.log(`${mode}: code end 0x${codeEnd.toString(16)} (${codeEnd - 0x8000} B), image ${image.length} B, TAP OK ${tapOk}`);
if (!tapOk) process.exit(1);