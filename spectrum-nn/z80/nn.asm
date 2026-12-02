  .org 0x8000
; ===== hlavní program =====
start:
  DI
  LD SP, 65280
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
  LD (41055), A
  LD (41056), A
  LD A, 180
  LD (41057), A
  LD HL, 46318
  LD (41053), HL

main_loop:
  LD A, (41057)
  OR A
  JP Z, main_done
  LD HL, (41053)
  LD DE, 40960
  LD BC, 64
  LDIR
  LD A, (HL)
  LD (41059), A
  INC HL
  LD (41053), HL
  CALL infer_entry
  LD (41058), A
  ; predictions[processed] = pred
  LD A, (41056)
  LD E, A
  LD D, 0
  LD HL, 61456
  ADD HL, DE
  LD A, (41058)
  LD (HL), A
  ; correct?
  LD B, A
  LD A, (41059)
  CP B
  JR NZ, not_correct
  LD A, (41055)
  INC A
  LD (41055), A
not_correct:
  LD A, (41056)
  INC A
  LD (41056), A
  LD A, (41057)
  DEC A
  LD (41057), A
  JP main_loop

main_done:
  CALL draw_screen
  LD HL, 61440
  LD (HL), 'N'
  INC HL
  LD (HL), 'N'
  INC HL
  LD A, (41055)
  LD (HL), A
  INC HL
  LD A, (41056)
  LD (HL), A
  HALT

; ===== inference: input 40960, výstup A = třída =====
infer_entry:
  LD IX, 41024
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
  LD BC, 46080
  ADD HL, BC
  LD A, (HL)
  LD (41040), A
  INC HL
  LD A, (HL)
  LD (41040+1), A
  INC HL
  LD A, (HL)
  LD (41040+2), A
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
  LD BC, 45056
  ADD HL, BC
  LD A, (HL)
  OR A
  JP Z, mac_next
  LD (41052), A
  ; mul_b = input[d]
  LD H, 0
  LD L, D
  LD BC, 40960
  ADD HL, BC
  LD A, (HL)
  LD (41051), A
  LD A, (41052)
  JP P, w1_positive
  NEG
w1_positive:
  LD (41050), A
  CALL mul8u
  LD A, (41052)
  OR A
  JP P, w1_add
  CALL sub_acc
  JP mac_next
w1_add:
  CALL add_acc
mac_next:
  INC D
  JP mac_loop
mac_done:
  ; ReLU + shift + clamp
  LD A, (41040+2)
  OR A
  JP M, act_zero
  LD HL, 41040+2
  SRL (HL)
  DEC HL
  RR (HL)
  DEC HL
  RR (HL)
  INC HL
  INC HL
  SRL (HL)
  DEC HL
  RR (HL)
  DEC HL
  RR (HL)
  INC HL
  INC HL
  SRL (HL)
  DEC HL
  RR (HL)
  DEC HL
  RR (HL)
  INC HL
  INC HL
  SRL (HL)
  DEC HL
  RR (HL)
  DEC HL
  RR (HL)
  INC HL
  INC HL
  SRL (HL)
  DEC HL
  RR (HL)
  DEC HL
  RR (HL)
  INC HL
  INC HL
  SRL (HL)
  DEC HL
  RR (HL)
  DEC HL
  RR (HL)
  INC HL
  INC HL
  LD A, (41040+2)
  OR A
  JP NZ, act_127
  LD A, (41040+1)
  OR A
  JP NZ, act_127
  LD A, (41040)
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
  LD BC, 46288
  ADD HL, BC
  LD A, (HL)
  LD (41040), A
  INC HL
  LD A, (HL)
  LD (41040+1), A
  INC HL
  LD A, (HL)
  LD (41040+2), A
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
  LD BC, 46128
  ADD HL, BC
  LD A, (HL)
  OR A
  JP Z, mac2_next
  LD (41052), A
  LD H, 0
  LD L, D
  LD BC, 41024
  ADD HL, BC
  LD A, (HL)
  LD (41051), A
  LD A, (41052)
  JP P, w2_positive
  NEG
w2_positive:
  LD (41050), A
  CALL mul8u
  LD A, (41052)
  OR A
  JP P, w2_add
  CALL sub_acc
  JP mac2_next
w2_add:
  CALL add_acc
mac2_next:
  INC D
  JP mac2_loop
mac2_done:
  LD A, E
  OR A
  JP Z, store_best
  ; diff = acc - best (24bit signed)
  LD HL, 41040
  LD A, (HL)
  LD HL, 41043
  SUB (HL)
  LD (41046), A
  LD HL, 41040+1
  LD A, (HL)
  LD HL, 41043+1
  SBC A, (HL)
  LD (41046+1), A
  LD HL, 41040+2
  LD A, (HL)
  LD HL, 41043+2
  SBC A, (HL)
  LD (41046+2), A
  BIT 7, A
  JP NZ, class_next
  OR A
  JP NZ, store_best
  LD A, (41046+1)
  OR A
  JP NZ, store_best
  LD A, (41046)
  OR A
  JP NZ, store_best
  JP class_next
store_best:
  LD A, (41040)
  LD (41043), A
  LD A, (41040+1)
  LD (41043+1), A
  LD A, (41040+2)
  LD (41043+2), A
  LD A, E
  LD (41049), A
class_next:
  INC E
  JP class_loop
layer2_done:
  LD A, (41049)
infer_done:
  RET

; ===== pomocné rutiny =====
; HL = mul_a * mul_b (unsigned), zachová BC, DE
mul8u:
  PUSH BC
  PUSH DE
  LD A, (41050)
  LD E, A
  LD D, 0
  LD A, (41051)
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
  LD A, (41040)
  ADD A, L
  LD (41040), A
  LD A, (41040+1)
  ADC A, H
  LD (41040+1), A
  LD A, (41040+2)
  ADC A, 0
  LD (41040+2), A
  RET

sub_acc:
  LD A, (41040)
  SUB L
  LD (41040), A
  LD A, (41040+1)
  SBC A, H
  LD (41040+1), A
  LD A, (41040+2)
  SBC A, 0
  LD (41040+2), A
  RET

; ===== kreslení posledního obrázku, predikce a pravdy =====
draw_screen:
  LD HL, 40960
  LD (41060), HL
  LD HL, 0x4000
  LD (41064), HL
  LD A, 8
  LD (41066), A
src_row_loop:
  LD HL, (41064)
  LD (41062), HL
  LD A, 8
  LD (41067), A
subrow_loop:
  LD HL, (41060)
  LD DE, (41062)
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
  LD HL, (41062)
  INC H
  LD (41062), HL
  LD A, (41067)
  DEC A
  LD (41067), A
  JP NZ, subrow_loop
  LD HL, (41060)
  LD DE, 8
  ADD HL, DE
  LD (41060), HL
  LD HL, (41064)
  LD DE, 0x20
  ADD HL, DE
  LD (41064), HL
  LD A, (41066)
  DEC A
  LD (41066), A
  JP NZ, src_row_loop
  ; atributy 8x8 = BRIGHT + PAPER 7 + INK pred
  LD A, (41058)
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
  LD A, (41058)
  LD C, 10
  CALL draw_digit
  LD A, (41059)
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
  DB 60,102,102,102,102,102,60,0
  DB 24,56,24,24,24,24,126,0
  DB 60,102,6,12,24,48,126,0
  DB 60,102,6,28,6,102,60,0
  DB 12,28,60,108,126,12,12,0
  DB 126,96,124,6,6,102,60,0
  DB 60,102,96,124,102,102,60,0
  DB 126,6,12,24,48,48,48,0
  DB 60,102,102,60,102,102,60,0
  DB 60,102,102,62,6,102,60,0
