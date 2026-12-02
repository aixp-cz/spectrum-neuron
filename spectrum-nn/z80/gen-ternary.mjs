#!/usr/bin/env node
// Generátor skutečné Z80 inference (24bitový akumulátor, fixed point).
// Nahrazuje rozbitý gen.mjs. Kód i data mají pevné adresy, žádná ROM/I/O.
import fs from 'fs';
import { assemble, Z80Machine } from '@specy/z80';
import { makeTap, parseTap } from './tap.mjs';

const meta = JSON.parse(fs.readFileSync('../training/model_ternary_qat2.json', 'utf8'));
const model = fs.readFileSync('../training/model_ternary_qat2.bin');
const { s1, offsets, N_test: N } = meta;

const MODEL = 0xB000;
const W1 = MODEL + offsets.W1;
const B1 = MODEL + offsets.B1;
const W2 = MODEL + offsets.W2;
const B2 = MODEL + offsets.B2;
const TEST = MODEL + offsets.TEST;
const RAM = 0xA000;
const RESULT = 0xF000;
const PRED = 0xF010;
const STACK = 0xFF00;
const IMAGE_END = MODEL + model.length; // 0xE2A2

const v = {
  input: RAM + 0,       // 64
  hidden: RAM + 64,     // 16
  acc: RAM + 80,        // 3
  best: RAM + 83,       // 3
  diff: RAM + 86,       // 3
  best_idx: RAM + 89,
  mul_a: RAM + 90,
  mul_b: RAM + 91,
  wsign: RAM + 92,
  test_ptr: RAM + 93,   // 2
  correct: RAM + 95,
  processed: RAM + 96,
  remaining: RAM + 97,
  pred: RAM + 98,
  label: RAM + 99,
  src_ptr: RAM + 100,   // 2
  screen_line: RAM + 102,// 2
  char_base: RAM + 104, // 2
  src_rows: RAM + 106,
  subrows: RAM + 107,
};

const font = [
  [0x3C,0x66,0x66,0x66,0x66,0x66,0x3C,0x00],
  [0x18,0x38,0x18,0x18,0x18,0x18,0x7E,0x00],
  [0x3C,0x66,0x06,0x0C,0x18,0x30,0x7E,0x00],
  [0x3C,0x66,0x06,0x1C,0x06,0x66,0x3C,0x00],
  [0x0C,0x1C,0x3C,0x6C,0x7E,0x0C,0x0C,0x00],
  [0x7E,0x60,0x7C,0x06,0x06,0x66,0x3C,0x00],
  [0x3C,0x66,0x60,0x7C,0x66,0x66,0x3C,0x00],
  [0x7E,0x06,0x0C,0x18,0x30,0x30,0x30,0x00],
  [0x3C,0x66,0x66,0x3C,0x66,0x66,0x3C,0x00],
  [0x3C,0x66,0x66,0x3E,0x06,0x66,0x3C,0x00],
];

const shiftBlock = Array.from({ length: s1 }, () =>
  '  SRL (HL)\n  DEC HL\n  RR (HL)\n  DEC HL\n  RR (HL)\n  INC HL\n  INC HL'
).join('\n');

const asm = `  .org 0x8000
; ===== hlavní program =====
start:
  DI
  LD SP, ${STACK}
  ; clear bitmap
  LD HL, 0x4000
  LD DE, 0x4001
  LD BC, 0x17FF
  LD (HL), 0
  LDIR
  ; clear attrs: bílá paper, černý ink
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
  ; predictions[processed] = pred
  LD A, (${v.processed})
  LD E, A
  LD D, 0
  LD HL, ${PRED}
  ADD HL, DE
  LD A, (${v.pred})
  LD (HL), A
  ; correct?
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

; ===== inference: input ${v.input}, výstup A = třída =====
infer_entry:
  LD IX, ${v.hidden}
  LD E, 0
neuron_loop:
  LD A, E
  CP 16
  JP Z, layer1_done
  ; acc = B1[e]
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
  INC HL
  LD A, (HL)
  LD (${v.acc}+2), A
  LD D, 0
mac_loop:
  LD A, D
  CP 64
  JP Z, mac_done
  ; HL = W1 + e*64 + d
  LD H, 0
  LD L, E
  ADD HL, HL
  ADD HL, HL
  ADD HL, HL
  ADD HL, HL
  ADD HL, HL
  ADD HL, HL
  LD B, 0
  LD C, D
  ADD HL, BC
  LD BC, ${W1}
  ADD HL, BC
  LD A, (HL)
  OR A
  JP Z, mac_next
  LD (${v.wsign}), A
  ; mul_b = input[d]
  LD H, 0
  LD L, D
  LD BC, ${v.input}
  ADD HL, BC
  LD A, (HL)
  LD (${v.mul_b}), A
  LD A, (${v.wsign})
  OR A
  JP P, w1_add
  LD A, (${v.mul_b})
  LD L, A
  LD H, 0
  CALL sub_acc
  JP mac_next
w1_add:
  LD A, (${v.mul_b})
  LD L, A
  LD H, 0
  CALL add_acc
mac_next:
  INC D
  JP mac_loop
mac_done:
  ; ReLU + shift + clamp
  LD A, (${v.acc}+2)
  OR A
  JP M, act_zero
  LD HL, ${v.acc}+2
${shiftBlock}
  LD A, (${v.acc}+2)
  OR A
  JP NZ, act_127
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
  ; acc = B2[e]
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
  INC HL
  LD A, (HL)
  LD (${v.acc}+2), A
  LD D, 0
mac2_loop:
  LD A, D
  CP 16
  JP Z, mac2_done
  ; HL = W2 + e*16 + d
  LD H, 0
  LD L, E
  ADD HL, HL
  ADD HL, HL
  ADD HL, HL
  ADD HL, HL
  LD B, 0
  LD C, D
  ADD HL, BC
  LD BC, ${W2}
  ADD HL, BC
  LD A, (HL)
  OR A
  JP Z, mac2_next
  LD (${v.wsign}), A
  LD H, 0
  LD L, D
  LD BC, ${v.hidden}
  ADD HL, BC
  LD A, (HL)
  LD (${v.mul_b}), A
  LD A, (${v.wsign})
  OR A
  JP P, w2_add
  LD A, (${v.mul_b})
  LD L, A
  LD H, 0
  CALL sub_acc
  JP mac2_next
w2_add:
  LD A, (${v.mul_b})
  LD L, A
  LD H, 0
  CALL add_acc
mac2_next:
  INC D
  JP mac2_loop
mac2_done:
  LD A, E
  OR A
  JP Z, store_best
  ; diff = acc - best (24bit signed)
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
  LD HL, ${v.acc}+2
  LD A, (HL)
  LD HL, ${v.best}+2
  SBC A, (HL)
  LD (${v.diff}+2), A
  BIT 7, A
  JP NZ, class_next
  OR A
  JP NZ, store_best
  LD A, (${v.diff}+1)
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
  LD A, (${v.acc}+2)
  LD (${v.best}+2), A
  LD A, E
  LD (${v.best_idx}), A
class_next:
  INC E
  JP class_loop
layer2_done:
  LD A, (${v.best_idx})
infer_done:
  RET

; ===== pomocné rutiny =====
; HL = mul_a * mul_b (unsigned), zachová BC, DE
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

add_acc:
  LD A, (${v.acc})
  ADD A, L
  LD (${v.acc}), A
  LD A, (${v.acc}+1)
  ADC A, H
  LD (${v.acc}+1), A
  LD A, (${v.acc}+2)
  ADC A, 0
  LD (${v.acc}+2), A
  RET

sub_acc:
  LD A, (${v.acc})
  SUB L
  LD (${v.acc}), A
  LD A, (${v.acc}+1)
  SBC A, H
  LD (${v.acc}+1), A
  LD A, (${v.acc}+2)
  SBC A, 0
  LD (${v.acc}+2), A
  RET

; ===== kreslení posledního obrázku, predikce a pravdy =====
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
  ; atributy 8x8 = BRIGHT + PAPER 7 + INK pred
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
  ; číslice pred a label
  LD A, (${v.pred})
  LD C, 10
  CALL draw_digit
  LD A, (${v.label})
  LD C, 12
  CALL draw_digit
  RET

; A = číslice 0..9, C = sloupec 0..31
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

font_data:
${font.map(row => '  DB ' + row.join(',')).join('\n')}
`;

const result = assemble(asm);
if (result.hasErrors()) {
  console.error(result.diagnostics);
  process.exit(1);
}
let codeEnd = 0;
for (const line of result.sourceFile.assembledLines) {
  const len = line.rolledUpBinary?.length ?? 0;
  if (line.address >= 0x8000) codeEnd = Math.max(codeEnd, line.address + len);
}
if (codeEnd >= RAM) {
  console.error(`Kód přetéká do proměnných: konec 0x${codeEnd.toString(16)}`);
  process.exit(1);
}
const machine = new Z80Machine();
machine.loadAssembly(result);
for (let i = 0; i < model.length; i++) machine.memory[MODEL + i] = model[i];
const image = Buffer.from(machine.memory.slice(0x8000, IMAGE_END));
fs.writeFileSync('nn_ternary.asm', asm);
fs.writeFileSync('nn_ternary.bin', image);
const symbols = Object.fromEntries(result.asm.symbols.map(s => [s.name, s.value]));
fs.writeFileSync('nn_ternary-meta.json', JSON.stringify({ codeEnd, imageSize: image.length, symbols, s1, N, W1, B1, W2, B2, TEST, quantization: 'ternary QAT' }, null, 2));
const tap = makeTap({ code: image, loadAddr: 0x8000, name: 'NN' });
fs.writeFileSync('nn_ternary.tap', tap);
const blocks = parseTap(tap);
const tapOk = blocks.length === 4 && blocks.every(b => b.checksumOk) && blocks[2].length === image.length;
console.log(`code end 0x${codeEnd.toString(16)}, image ${image.length} B, TAP ${tap.length} B, blocks OK: ${tapOk}`);
console.log('infer_entry', symbols.infer_entry?.toString(16), 'infer_done', symbols.infer_done?.toString(16));
if (!tapOk) process.exit(1);