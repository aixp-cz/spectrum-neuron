# Z80 NN Inference Results — ternární QAT (1,58 bitu)

- **Accuracy (Z80, 180 obrázků)**: 163/180 = 90.56 %
- **Shoda s Python referencí**: 180/180 ✓
- **T-stavy / inference**: průměr 398814, min 398420, max 399539
- **Čas / inference @ 3,5 MHz**: 113.95 ms
- **Celkem T-stavů (180 inferencí + kreslení)**: 72273002
- **Velikost nn.bin**: 25250 B (kód končí 0x8341)
- **Velikost nn.tap**: 25323 B, 4 bloky, checksums OK
- **Kreslení bitmapy**: OK, atributy: OK
- **Halted**: true, processed: 180, correct: 163
- **Status**: PASS

Pro srovnání: stejná integer inference v JS na současném CPU ~1,68 µs (bench-2026.mjs).
Z80 je tedy zhruba 67,664× pomalejší — ale běží na 3,5 MHz z roku 1982.
