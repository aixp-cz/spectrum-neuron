  .org 0x8000
start:
  DI
  LD SP, 65280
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
  LD (41052), A
  LD (41053), A
  LD A, 180
  LD (41054), A
  LD HL, 46318
  LD (41050), HL
main_loop:
  LD A, (41054)
  OR A
  JP Z, main_done
  LD HL, (41050)
  LD DE, 40960
  LD BC, 64
  LDIR
  LD A, (HL)
  LD (41056), A
  INC HL
  LD (41050), HL
  CALL infer_entry
  LD (41055), A
  LD A, (41053)
  LD E, A
  LD D, 0
  LD HL, 61456
  ADD HL, DE
  LD A, (41055)
  LD (HL), A
  LD B, A
  LD A, (41056)
  CP B
  JR NZ, not_correct
  LD A, (41052)
  INC A
  LD (41052), A
not_correct:
  LD A, (41053)
  INC A
  LD (41053), A
  LD A, (41054)
  DEC A
  LD (41054), A
  JP main_loop
main_done:
  CALL draw_screen
  LD HL, 61440
  LD (HL), 'N'
  INC HL
  LD (HL), 'N'
  INC HL
  LD A, (41052)
  LD (HL), A
  INC HL
  LD A, (41053)
  LD (HL), A
  HALT

infer_entry:
  LD IX, 41024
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
  LD BC, 46080
  ADD HL, BC
  LD A, (HL)
  LD (41040), A
  INC HL
  LD A, (HL)
  LD (41040+1), A
  LD D, 0
mac_loop_l1:
  LD A, D
  CP 64
  JP Z, mac_done_l1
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
  JP Z, mac_next_l1
  LD (41049), A
  LD H, 0
  LD L, D
  LD BC, 40960
  ADD HL, BC
  LD A, (HL)
  LD (41048), A
  LD A, (41049)
  OR A
  JP P, mac_add_l1
  NEG
  LD (41047), A
  CALL mul8u
  CALL sub_acc
  JP mac_next_l1
mac_add_l1:
  LD A, (41049)
  LD (41047), A
  CALL mul8u
  CALL add_acc
mac_next_l1:
  INC D
  JP mac_loop_l1
mac_done_l1:
  LD A, (41040+1)
  OR A
  JP M, act_zero
  LD HL, 41040+1
  SRL (HL)
  DEC HL
  RR (HL)
  INC HL
  SRL (HL)
  DEC HL
  RR (HL)
  INC HL
  SRL (HL)
  DEC HL
  RR (HL)
  INC HL
  SRL (HL)
  DEC HL
  RR (HL)
  INC HL
  SRL (HL)
  DEC HL
  RR (HL)
  INC HL
  SRL (HL)
  DEC HL
  RR (HL)
  INC HL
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
  LD D, 0
mac_loop_l2:
  LD A, D
  CP 16
  JP Z, mac_done_l2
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
  JP Z, mac_next_l2
  LD (41049), A
  LD H, 0
  LD L, D
  LD BC, 41024
  ADD HL, BC
  LD A, (HL)
  LD (41048), A
  LD A, (41049)
  OR A
  JP P, mac_add_l2
  NEG
  LD (41047), A
  CALL mul8u
  CALL sub_acc
  JP mac_next_l2
mac_add_l2:
  LD A, (41049)
  LD (41047), A
  CALL mul8u
  CALL add_acc
mac_next_l2:
  INC D
  JP mac_loop_l2
mac_done_l2:
  LD A, E
  OR A
  JP Z, store_best
  LD HL, 41040
  LD A, (HL)
  LD HL, 41042
  SUB (HL)
  LD (41044), A
  LD HL, 41040+1
  LD A, (HL)
  LD HL, 41042+1
  SBC A, (HL)
  LD (41044+1), A
  BIT 7, A
  JP NZ, class_next
  OR A
  JP NZ, store_best
  LD A, (41044)
  OR A
  JP NZ, store_best
  JP class_next
store_best:
  LD A, (41040)
  LD (41042), A
  LD A, (41040+1)
  LD (41042+1), A
  LD A, E
  LD (41046), A
class_next:
  INC E
  JP class_loop
layer2_done:
  LD A, (41046)
infer_done:
  RET

mul8u:
  PUSH BC
  PUSH DE
  LD A, (41047)
  LD E, A
  LD D, 0
  LD A, (41048)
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
  LD A, (41048)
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
  LD A, (41040)
  ADD A, L
  LD (41040), A
  LD A, (41040+1)
  ADC A, H
  LD (41040+1), A
  RET

sub_acc:
  LD A, (41040)
  SUB L
  LD (41040), A
  LD A, (41040+1)
  SBC A, H
  LD (41040+1), A
  RET

draw_screen:
  LD HL, 40960
  LD (41057), HL
  LD HL, 0x4000
  LD (41061), HL
  LD A, 8
  LD (41063), A
src_row_loop:
  LD HL, (41061)
  LD (41059), HL
  LD A, 8
  LD (41064), A
subrow_loop:
  LD HL, (41057)
  LD DE, (41059)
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
  LD HL, (41059)
  INC H
  LD (41059), HL
  LD A, (41064)
  DEC A
  LD (41064), A
  JP NZ, subrow_loop
  LD HL, (41057)
  LD DE, 8
  ADD HL, DE
  LD (41057), HL
  LD HL, (41061)
  LD DE, 0x20
  ADD HL, DE
  LD (41061), HL
  LD A, (41063)
  DEC A
  LD (41063), A
  JP NZ, src_row_loop
  LD A, (41055)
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
  LD A, (41055)
  LD C, 10
  CALL draw_digit
  LD A, (41056)
  LD C, 14
  CALL draw_digit
  LD DE, text_0
  LD HL, 18441
  CALL draw_text
  LD DE, text_1
  LD HL, 18446
  CALL draw_text
  LD DE, text_2
  LD HL, 18496
  CALL draw_text
  LD DE, text_3
  LD HL, 18560
  CALL draw_text
  LD DE, text_4
  LD HL, 18624
  CALL draw_text
  LD DE, text_5
  LD HL, 20480
  CALL draw_text
  LD DE, text_6
  LD HL, 20544
  CALL draw_text
  LD DE, text_7
  LD HL, 20608
  CALL draw_text
  LD DE, text_8
  LD HL, 20672
  CALL draw_text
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
  LD (41065), DE
  LD (41067), HL
text_loop:
  LD DE, (41065)
  LD A, (DE)
  CP 255
  RET Z
  INC DE
  LD (41065), DE
  LD L, A
  LD H, 0
  ADD HL, HL
  ADD HL, HL
  ADD HL, HL
  LD BC, font_data
  ADD HL, BC
  LD DE, (41067)
  LD B, 8
text_row:
  LD A, (HL)
  LD (DE), A
  INC HL
  INC D
  DJNZ text_row
  LD HL, (41067)
  INC HL
  LD (41067), HL
  JP text_loop

font_data:
  DB 112
  DB 136
  DB 152
  DB 168
  DB 200
  DB 136
  DB 112
  DB 0
  DB 32
  DB 96
  DB 32
  DB 32
  DB 32
  DB 32
  DB 112
  DB 0
  DB 112
  DB 136
  DB 8
  DB 16
  DB 32
  DB 64
  DB 248
  DB 0
  DB 240
  DB 8
  DB 8
  DB 112
  DB 8
  DB 8
  DB 240
  DB 0
  DB 16
  DB 48
  DB 80
  DB 144
  DB 248
  DB 16
  DB 16
  DB 0
  DB 248
  DB 128
  DB 128
  DB 240
  DB 8
  DB 8
  DB 240
  DB 0
  DB 112
  DB 128
  DB 128
  DB 240
  DB 136
  DB 136
  DB 112
  DB 0
  DB 248
  DB 8
  DB 16
  DB 32
  DB 64
  DB 64
  DB 64
  DB 0
  DB 112
  DB 136
  DB 136
  DB 112
  DB 136
  DB 136
  DB 112
  DB 0
  DB 112
  DB 136
  DB 136
  DB 120
  DB 8
  DB 8
  DB 112
  DB 0
  DB 112
  DB 136
  DB 136
  DB 248
  DB 136
  DB 136
  DB 136
  DB 0
  DB 240
  DB 136
  DB 136
  DB 240
  DB 136
  DB 136
  DB 240
  DB 0
  DB 112
  DB 136
  DB 128
  DB 128
  DB 128
  DB 136
  DB 112
  DB 0
  DB 240
  DB 136
  DB 136
  DB 136
  DB 136
  DB 136
  DB 240
  DB 0
  DB 248
  DB 128
  DB 128
  DB 240
  DB 128
  DB 128
  DB 248
  DB 0
  DB 248
  DB 128
  DB 128
  DB 240
  DB 128
  DB 128
  DB 128
  DB 0
  DB 112
  DB 136
  DB 128
  DB 184
  DB 136
  DB 136
  DB 112
  DB 0
  DB 136
  DB 136
  DB 136
  DB 248
  DB 136
  DB 136
  DB 136
  DB 0
  DB 248
  DB 32
  DB 32
  DB 32
  DB 32
  DB 32
  DB 248
  DB 0
  DB 56
  DB 16
  DB 16
  DB 16
  DB 16
  DB 144
  DB 96
  DB 0
  DB 136
  DB 144
  DB 160
  DB 192
  DB 160
  DB 144
  DB 136
  DB 0
  DB 128
  DB 128
  DB 128
  DB 128
  DB 128
  DB 128
  DB 248
  DB 0
  DB 136
  DB 216
  DB 168
  DB 168
  DB 136
  DB 136
  DB 136
  DB 0
  DB 136
  DB 200
  DB 168
  DB 152
  DB 136
  DB 136
  DB 136
  DB 0
  DB 112
  DB 136
  DB 136
  DB 136
  DB 136
  DB 136
  DB 112
  DB 0
  DB 240
  DB 136
  DB 136
  DB 240
  DB 128
  DB 128
  DB 128
  DB 0
  DB 112
  DB 136
  DB 136
  DB 136
  DB 168
  DB 144
  DB 104
  DB 0
  DB 240
  DB 136
  DB 136
  DB 240
  DB 160
  DB 144
  DB 136
  DB 0
  DB 120
  DB 128
  DB 128
  DB 112
  DB 8
  DB 8
  DB 240
  DB 0
  DB 248
  DB 32
  DB 32
  DB 32
  DB 32
  DB 32
  DB 32
  DB 0
  DB 136
  DB 136
  DB 136
  DB 136
  DB 136
  DB 136
  DB 112
  DB 0
  DB 136
  DB 136
  DB 136
  DB 136
  DB 136
  DB 80
  DB 32
  DB 0
  DB 136
  DB 136
  DB 136
  DB 168
  DB 168
  DB 168
  DB 80
  DB 0
  DB 136
  DB 136
  DB 80
  DB 32
  DB 80
  DB 136
  DB 136
  DB 0
  DB 136
  DB 136
  DB 80
  DB 32
  DB 32
  DB 32
  DB 32
  DB 0
  DB 248
  DB 8
  DB 16
  DB 32
  DB 64
  DB 128
  DB 248
  DB 0
  DB 0
  DB 0
  DB 0
  DB 0
  DB 0
  DB 0
  DB 0
  DB 0
  DB 0
  DB 32
  DB 32
  DB 0
  DB 32
  DB 32
  DB 0
  DB 0
  DB 0
  DB 0
  DB 0
  DB 0
  DB 0
  DB 32
  DB 32
  DB 0
  DB 8
  DB 16
  DB 16
  DB 32
  DB 64
  DB 64
  DB 128
  DB 0
  DB 0
  DB 0
  DB 0
  DB 248
  DB 0
  DB 0
  DB 0
  DB 0
  DB 16
  DB 32
  DB 64
  DB 64
  DB 64
  DB 32
  DB 16
  DB 0
  DB 64
  DB 32
  DB 16
  DB 16
  DB 16
  DB 32
  DB 64
  DB 0
  DB 200
  DB 208
  DB 16
  DB 32
  DB 64
  DB 88
  DB 152
  DB 0
text_0:
  DB 25,27,14,13,38,255
text_1:
  DB 28,20,30,29,38,255
text_2:
  DB 31,21,14,31,24,37,36,29,14,28,29,36,8,33,8,255
text_3:
  DB 23,14,30,27,24,23,20,10,36,23,10,36,35,33,36,28,25,14,12,29,27,30,255
text_4:
  DB 22,24,13,14,21,37,36,18,23,29,8,36,1,6,11,18,29,255
text_5:
  DB 25,27,14,28,23,24,28,29,37,36,1,7,5,39,1,8,0,255
text_6:
  DB 12,10,28,37,36,2,8,0,36,22,28,255
text_7:
  DB 10,18,33,25,38,12,35,39,28,25,14,12,29,27,30,22,40,23,14,30,27,24,23,255
text_8:
  DB 17,24,29,24,31,24,255
